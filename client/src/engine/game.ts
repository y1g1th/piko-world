import * as THREE from 'three';
import {
  DEFAULT_AVATAR,
  DEFAULT_PET,
  SAFE_CHAT_PHRASES,
  type AvatarConfig,
  type EmoteType,
  type GameMode,
  type PetConfig,
  type VehicleId
} from '../../../shared/types';
import { AvatarMesh } from './avatar';
import { PetCompanion } from './pet';
import { VehicleMesh } from './vehicle';
import {
  BANK_POS,
  HOME_CENTER,
  HOSPITAL_POS,
  PET_PARK_CENTER,
  PIZZA_POS,
  PlazaWorld,
  POLICE_POS,
  PORTAL_CENTER,
  SCHOOL_POS,
  TOWN_CENTER
} from './world';
import { VEHICLE_CATALOG } from '../data/catalog';
import { HouseSystem } from './houseEditor';
import { PARKOUR_ORIGIN, ParkourSystem } from './parkour';
import { MultiplayerClient, type RemotePlayerSnapshot } from '../net/multiplayer';
import { sound } from '../audio/sound';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

interface RemoteEntity {
  avatar: AvatarMesh;
  pet: PetCompanion;
  vehicle: VehicleMesh;
  vehicleId: VehicleId;
  targetPos: THREE.Vector3;
  targetRotY: number;
  isMoving: boolean;
  isJumping: boolean;
  lastChatTs: number;
  lastAvatarJson: string;
  lastPetJson: string;
}

export interface GameStateSnapshot {
  mode: GameMode;
  stars: number;
  avatar: AvatarConfig;
  pet: PetConfig;
  vehicle: VehicleId;
  online: boolean;
  playerCount: number;
  parkourTime: number;
  parkourFinished: boolean;
  buildY: number;
  unlockedIds: string[];
}

const SAVE_KEY = 'piko_world_profile_v1';

export class PikoGame {
  private container: HTMLElement;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;

  public world = new PlazaWorld();
  public house = new HouseSystem();
  public parkour = new ParkourSystem();
  public net = new MultiplayerClient();

  public mode: GameMode = 'plaza';
  public stars = 60;
  public unlockedIds = new Set<string>(['none', 'cat_ears', 'cap', 'backpack', 'wings', 'cat', 'dog', 'sofa', 'table', 'bed', 'chair', 'lamp', 'plant', 'rug']);

  public avatarConfig: AvatarConfig;
  public petConfig: PetConfig;
  public playerAvatar: AvatarMesh;
  public playerPet: PetCompanion;
  public playerVehicle = new VehicleMesh();
  public currentVehicle: VehicleId = 'none';

  private remotePlayers = new Map<string, RemoteEntity>();
  private particles: Particle[] = [];

  // Physics & movement
  private playerPos = new THREE.Vector3(0, 0, 12);
  private playerVelY = 0;
  private playerRotY = Math.PI;
  private grounded = true;
  private keys = new Set<string>();
  public mobileMove = { x: 0, y: 0 };

  // Camera orbit
  private camYaw = 0;
  private camPitch = 0.42;
  private camDist = 11;
  private draggingCam = false;
  private lastMouse = { x: 0, y: 0 };
  private portalCooldown = 0;

  // Raycaster for editors
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  private clock = new THREE.Clock();
  private onStateChange?: (snap: GameStateSnapshot) => void;
  private onToast?: (msg: string) => void;

  constructor(
    container: HTMLElement,
    hooks: {
      onStateChange: (snap: GameStateSnapshot) => void;
      onToast: (msg: string) => void;
    }
  ) {
    this.container = container;
    this.onStateChange = hooks.onStateChange;
    this.onToast = hooks.onToast;

    const loaded = this.loadProfile();
    this.avatarConfig = loaded.avatar;
    this.petConfig = loaded.pet;
    this.stars = loaded.stars;
    loaded.unlocked.forEach((id: string) => this.unlockedIds.add(id));

    // Scene & crisp bright Brookhaven daytime sky
    this.scene.background = new THREE.Color('#7ec8f8');
    this.scene.fog = new THREE.Fog('#b8e4ff', 75, 195);

    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.1, 300);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.setupLighting();

    // Add world systems
    this.scene.add(this.world.group);
    this.scene.add(this.house.group);
    this.scene.add(this.parkour.group);

    // Local player, vehicle & pet
    this.playerAvatar = new AvatarMesh(this.avatarConfig);
    this.playerAvatar.root.position.copy(this.playerPos);
    this.scene.add(this.playerAvatar.root);

    this.playerVehicle.root.position.copy(this.playerPos);
    this.scene.add(this.playerVehicle.root);

    this.playerPet = new PetCompanion(this.petConfig);
    this.playerPet.root.position.set(1.5, 0, 13.2);
    this.scene.add(this.playerPet.root);

    this.bindInputs();
    this.connectMultiplayer();
    this.emitState();
    this.animate();
  }

  private setupLighting() {
    // Soft pastel hemisphere light (warm sky + mint bounce)
    const hemi = new THREE.HemisphereLight('#fffdf5', '#8fd9a8', 1.15);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff5dc', 1.35);
    sun.position.set(28, 45, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 140;
    const d = 48;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    this.scene.add(sun);
  }

  private loadProfile() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          avatar: { ...DEFAULT_AVATAR, ...(parsed.avatar || {}) },
          pet: { ...DEFAULT_PET, ...(parsed.pet || {}) },
          stars: typeof parsed.stars === 'number' ? parsed.stars : 60,
          unlocked: Array.isArray(parsed.unlocked) ? parsed.unlocked : []
        };
      }
    } catch {
      // fallback
    }
    return { avatar: { ...DEFAULT_AVATAR }, pet: { ...DEFAULT_PET }, stars: 60, unlocked: [] as string[] };
  }

  private saveProfile() {
    try {
      localStorage.setItem(
        SAVE_KEY,
        JSON.stringify({
          avatar: this.avatarConfig,
          pet: this.petConfig,
          stars: this.stars,
          unlocked: Array.from(this.unlockedIds)
        })
      );
    } catch {
      // ignore
    }
  }

  private connectMultiplayer() {
    this.net.connect(this.avatarConfig, this.petConfig, {
      onPlayerAdd: (id, data) => this.spawnRemotePlayer(id, data),
      onPlayerUpdate: (id, data) => this.updateRemotePlayer(id, data),
      onPlayerRemove: (id) => this.removeRemotePlayer(id),
      onStatusChange: () => this.emitState()
    });
  }

  private spawnRemotePlayer(id: string, data: RemotePlayerSnapshot) {
    if (this.remotePlayers.has(id)) return;
    let cfg: AvatarConfig = { ...DEFAULT_AVATAR, name: data.name || 'Arkadaş' };
    let petCfg: PetConfig = { ...DEFAULT_PET };
    try {
      if (data.avatarJson) cfg = { ...cfg, ...JSON.parse(data.avatarJson) };
      if (data.petJson) petCfg = { ...petCfg, ...JSON.parse(data.petJson) };
    } catch {
      // ignore
    }
    const avatar = new AvatarMesh(cfg);
    avatar.root.position.set(data.x, data.y, data.z);
    this.scene.add(avatar.root);

    const pet = new PetCompanion(petCfg);
    pet.root.position.set(data.x + 1.4, data.y, data.z + 1.2);
    this.scene.add(pet.root);

    const vehicle = new VehicleMesh();
    const vId = (cfg.vehicle || 'none') as VehicleId;
    vehicle.setVehicle(vId);
    vehicle.root.position.set(data.x, data.y, data.z);
    this.scene.add(vehicle.root);

    this.remotePlayers.set(id, {
      avatar,
      pet,
      vehicle,
      vehicleId: vId,
      targetPos: new THREE.Vector3(data.x, data.y, data.z),
      targetRotY: data.rotY,
      isMoving: data.isMoving,
      isJumping: data.isJumping,
      lastChatTs: data.chatTimestamp || 0,
      lastAvatarJson: data.avatarJson || '',
      lastPetJson: data.petJson || ''
    });
  }

  private updateRemotePlayer(id: string, data: RemotePlayerSnapshot) {
    const ent = this.remotePlayers.get(id);
    if (!ent) return;
    ent.targetPos.set(data.x, data.y, data.z);
    ent.targetRotY = data.rotY;
    ent.isMoving = data.isMoving;
    ent.isJumping = data.isJumping;

    if (data.emote && data.emote !== 'none' && ent.avatar.currentEmote !== data.emote) {
      ent.avatar.playEmote(data.emote, 2.2);
    }
    if (data.chatText && data.chatTimestamp && data.chatTimestamp !== ent.lastChatTs) {
      ent.lastChatTs = data.chatTimestamp;
      ent.avatar.showChat(data.chatText);
    }
    if (data.avatarJson && data.avatarJson !== ent.lastAvatarJson) {
      ent.lastAvatarJson = data.avatarJson;
      try {
        const parsed = { ...DEFAULT_AVATAR, ...JSON.parse(data.avatarJson) };
        ent.avatar.rebuild(parsed);
        const vId = (parsed.vehicle || 'none') as VehicleId;
        if (vId !== ent.vehicleId) {
          ent.vehicleId = vId;
          ent.vehicle.setVehicle(vId);
        }
      } catch {
        // ignore
      }
    }
    if (data.petJson && data.petJson !== ent.lastPetJson) {
      ent.lastPetJson = data.petJson;
      try {
        ent.pet.rebuild({ ...DEFAULT_PET, ...JSON.parse(data.petJson) });
      } catch {
        // ignore
      }
    }
  }

  private removeRemotePlayer(id: string) {
    const ent = this.remotePlayers.get(id);
    if (!ent) return;
    this.scene.remove(ent.avatar.root);
    this.scene.remove(ent.pet.root);
    this.scene.remove(ent.vehicle.root);
    this.remotePlayers.delete(id);
  }

  private bindInputs() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      const k = e.code;
      this.keys.add(k);

      if (k === 'Space' && (this.mode === 'plaza' || this.mode === 'parkour_play')) {
        this.triggerJump();
      } else if (k === 'KeyH' && this.currentVehicle !== 'none') {
        this.honkHorn();
      } else if (k === 'KeyR' && this.mode === 'house_edit') {
        this.house.rotatePreview();
        sound.placeBlock();
      } else if (k === 'KeyE' && this.mode === 'parkour_build') {
        this.changeBuildHeight(1);
      } else if (k === 'KeyQ' && this.mode === 'parkour_build') {
        this.changeBuildHeight(-1);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    const dom = this.renderer.domElement;
    dom.addEventListener('contextmenu', (e) => e.preventDefault());

    dom.addEventListener('pointerdown', (e) => {
      this.updatePointer(e);
      if (this.mode === 'house_edit' || this.mode === 'parkour_build') {
        if (e.button === 2 && !e.shiftKey) {
          this.draggingCam = true;
          this.lastMouse = { x: e.clientX, y: e.clientY };
          return;
        }
        if (e.button === 0) {
          this.raycaster.setFromCamera(this.pointer, this.camera);
          if (this.mode === 'house_edit') {
            const res = this.house.handleClick(this.raycaster, e.shiftKey);
            if (res === 'placed') sound.placeBlock();
            if (res === 'deleted') sound.deleteBlock();
          } else {
            const res = this.parkour.handleBuildClick(this.raycaster, e.shiftKey);
            if (res === 'placed') sound.placeBlock();
            if (res === 'deleted') sound.deleteBlock();
          }
          return;
        }
      }

      this.draggingCam = true;
      this.lastMouse = { x: e.clientX, y: e.clientY };
    });

    window.addEventListener('pointermove', (e) => {
      this.updatePointer(e);
      if (this.draggingCam) {
        const dx = e.clientX - this.lastMouse.x;
        const dy = e.clientY - this.lastMouse.y;
        this.lastMouse = { x: e.clientX, y: e.clientY };
        this.camYaw -= dx * 0.0065;
        this.camPitch = Math.max(0.15, Math.min(1.25, this.camPitch + dy * 0.005));
      }
    });

    window.addEventListener('pointerup', () => {
      this.draggingCam = false;
    });

    dom.addEventListener(
      'wheel',
      (e) => {
        this.camDist = Math.max(6, Math.min(26, this.camDist + e.deltaY * 0.01));
      },
      { passive: true }
    );
  }

  private updatePointer(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  public triggerJump() {
    if (this.grounded) {
      this.playerVelY = 10.6;
      this.grounded = false;
      sound.jump();
      this.playerPet.celebrateHop();
    }
  }

  public setMode(newMode: GameMode) {
    this.mode = newMode;
    this.house.setEditMode(newMode === 'house_edit');
    this.parkour.setBuildMode(newMode === 'parkour_build');

    if (newMode === 'plaza') {
      if (this.playerPos.y > 20) {
        this.playerPos.set(22, 0.16, 0);
      }
      this.playerVelY = 0;
      this.camDist = 12;
      this.camPitch = 0.4;
      this.notify('🏙️ Brookhaven Kasaba Meydanındasın!');
    } else if (newMode === 'house_edit') {
      this.setVehicle('none', true);
      this.playerPos.set(HOME_CENTER.x, 0.22, HOME_CENTER.z + 5.8);
      this.camYaw = 0;
      this.camPitch = 0.85;
      this.camDist = 15;
      this.notify('🏠 Modern Villa Dekorasyonu! Tıkla yerleştir, R ile döndür, Sağ Tık ile kamerayı çevir.');
    } else if (newMode === 'parkour_play') {
      this.setVehicle('none', true);
      this.parkour.startRun();
      this.playerPos.copy(this.parkour.spawnPos);
      this.playerVelY = 0;
      this.camYaw = 0;
      this.camPitch = 0.4;
      this.camDist = 11;
      this.notify('🌈 Gökyüzü Parkuru başladı! Yıldızları topla ve bitiş kemerine ulaş!');
    } else if (newMode === 'parkour_build') {
      this.setVehicle('none', true);
      this.camYaw = 0.45;
      this.camPitch = 0.78;
      this.camDist = 22;
      this.notify('🧱 Parkur İnşa Modu! Tıkla blok koy, Q/E ile yükseklik değiştir, OYNA ile hemen test et!');
    }

    this.emitState();
  }

  public setVehicle(v: VehicleId, silent = false) {
    if (this.mode !== 'plaza' && v !== 'none') {
      this.setMode('plaza');
    }
    this.currentVehicle = v;
    this.playerVehicle.setVehicle(v);
    this.avatarConfig = { ...this.avatarConfig, vehicle: v };
    this.net.sendAvatar(this.avatarConfig);
    if (!silent) {
      if (v === 'none') {
        this.notify('🚶 Araçtan indin.');
      } else {
        const meta = VEHICLE_CATALOG.find((x) => x.id === v);
        sound.horn();
        this.notify(`${meta?.icon || '🚗'} ${meta?.label || 'Araç'} çağırıldı! Korna için H tuşuna bas!`);
      }
    }
    this.emitState();
  }

  public honkHorn() {
    sound.horn();
    this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.2, 0)), '#ffd23f', 8);
  }

  public teleportToPlace(place: 'square' | 'house' | 'hospital' | 'police' | 'school' | 'pizza' | 'bank' | 'petpark' | 'parkour') {
    if (place === 'parkour') {
      this.setMode('parkour_play');
      return;
    }
    if (this.mode !== 'plaza') this.setMode('plaza');

    const map: Record<string, { pos: THREE.Vector3; msg: string }> = {
      square: { pos: new THREE.Vector3(TOWN_CENTER.x, 0.16, 11), msg: '⛲ Kasaba Meydanına ışınlandın!' },
      house: { pos: new THREE.Vector3(HOME_CENTER.x + 8, 0.16, HOME_CENTER.z), msg: '🏠 Modern Villanın önündesin!' },
      hospital: { pos: new THREE.Vector3(HOSPITAL_POS.x, 0.16, HOSPITAL_POS.z + 11), msg: '🏥 Hastane önündesin!' },
      police: { pos: new THREE.Vector3(POLICE_POS.x, 0.16, POLICE_POS.z + 11), msg: '🚓 Polis Merkezi önündesin!' },
      school: { pos: new THREE.Vector3(SCHOOL_POS.x, 0.16, SCHOOL_POS.z + 13), msg: '🏫 Piko Okulu önündesin!' },
      pizza: { pos: new THREE.Vector3(PIZZA_POS.x, 0.16, PIZZA_POS.z - 10), msg: '🍕 Pizza & Dondurma Kafesindesin!' },
      bank: { pos: new THREE.Vector3(BANK_POS.x, 0.16, BANK_POS.z - 10), msg: '🏦 Şehir Bankası önündesin!' },
      petpark: { pos: new THREE.Vector3(PET_PARK_CENTER.x, 0.16, PET_PARK_CENTER.z - 5), msg: '🐾 Pati Parkındasın!' }
    };
    const target = map[place];
    if (target) {
      this.playerPos.copy(target.pos);
      this.playerVelY = 0;
      this.notify(target.msg);
    }
  }

  public teleportToPetPark() {
    this.teleportToPlace('petpark');
  }

  public changeBuildHeight(delta: number) {
    this.parkour.updateBuildHeight(this.parkour.buildY + delta);
    this.emitState();
  }

  public updateAvatar(partial: Partial<AvatarConfig>) {
    this.avatarConfig = { ...this.avatarConfig, ...partial };
    this.playerAvatar.rebuild(this.avatarConfig);
    this.saveProfile();
    this.net.sendAvatar(this.avatarConfig);
    this.emitState();
  }

  public updatePet(partial: Partial<PetConfig>) {
    this.petConfig = { ...this.petConfig, ...partial };
    this.playerPet.rebuild(this.petConfig);
    this.saveProfile();
    this.net.sendPet(this.petConfig);
    this.emitState();
  }

  public careForPet() {
    const prevStage = this.petConfig.stage;
    const newJoy = Math.min(100, this.petConfig.joy + 18);
    const newStage: 1 | 2 | 3 = newJoy >= 90 ? 3 : newJoy >= 50 ? 2 : 1;
    this.petConfig = { ...this.petConfig, joy: newJoy, stage: newStage };
    this.playerPet.rebuild(this.petConfig);
    this.playerPet.celebrateHop();
    sound.petHappy();
    this.spawnBurst(this.playerPet.root.position.clone().add(new THREE.Vector3(0, 0.9, 0)), '#ff5d9e', 14);
    this.addStars(5);

    if (newStage > prevStage) {
      sound.victory();
      this.notify(`✨ Harika! ${this.petConfig.name} Seviye ${newStage} formuna evrimleşti!`);
    } else {
      this.notify(`❤️ ${this.petConfig.name} çok mutlu! (+5 ⭐)`);
    }
    this.saveProfile();
    this.net.sendPet(this.petConfig);
    this.emitState();
  }

  public unlockAndSelect(id: string, cost: number): boolean {
    if (this.unlockedIds.has(id)) return true;
    if (this.stars < cost) {
      this.notify(`⭐ Yeterli Yıldız yok! (${cost} ⭐ gerekiyor — Parkur veya Meydan'dan topla!)`);
      return false;
    }
    this.stars -= cost;
    this.unlockedIds.add(id);
    sound.star();
    this.saveProfile();
    this.emitState();
    return true;
  }

  public addStars(amount: number) {
    this.stars += amount;
    this.saveProfile();
    this.emitState();
  }

  public triggerEmote(emote: EmoteType) {
    this.playerAvatar.playEmote(emote, 2.6);
    this.net.sendEmote(emote);
    sound.chatPop();
    if (emote === 'heart' || emote === 'cheer') {
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.0, 0)), '#ff5d9e', 16);
    }
  }

  public sendSafeChat(phraseId: string) {
    const found = SAFE_CHAT_PHRASES.find((p) => p.id === phraseId);
    if (!found) return;
    this.playerAvatar.showChat(`${found.emoji} ${found.text}`);
    this.net.sendSafeChat(phraseId);
    sound.chatPop();
  }

  public spawnBurst(origin: THREE.Vector3, colorHex: string, count = 18, rainbow = false) {
    const palette = ['#ff5d9e', '#ffd23f', '#4cd97b', '#4d96ff', '#9b6bff', '#ff8c42'];
    for (let i = 0; i < count; i++) {
      const col = rainbow ? palette[i % palette.length] : colorHex;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.18, 0.18),
        new THREE.MeshBasicMaterial({ color: col })
      );
      mesh.position.copy(origin);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 6, 3.5 + Math.random() * 5.5, (Math.random() - 0.5) * 6),
        life: 1.1 + Math.random() * 0.6
      });
    }
  }

  private notify(msg: string) {
    this.onToast?.(msg);
  }

  public emitState() {
    this.onStateChange?.({
      mode: this.mode,
      stars: this.stars,
      avatar: { ...this.avatarConfig },
      pet: { ...this.petConfig },
      vehicle: this.currentVehicle,
      online: this.net.connected,
      playerCount: this.net.playerCount,
      parkourTime: this.parkour.elapsedSec,
      parkourFinished: this.parkour.finished,
      buildY: this.parkour.buildY,
      unlockedIds: Array.from(this.unlockedIds)
    });
  }

  private updatePlayerMovement(dt: number) {
    if (this.mode === 'house_edit' || this.mode === 'parkour_build') {
      this.playerAvatar.update(dt, false, false);
      return;
    }

    let moveX = this.mobileMove.x;
    let moveZ = this.mobileMove.y;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;

    const len = Math.hypot(moveX, moveZ);
    const isMoving = len > 0.08;

    if (isMoving) {
      moveX /= len;
      moveZ /= len;
      const sin = Math.sin(this.camYaw);
      const cos = Math.cos(this.camYaw);
      const worldX = moveX * cos + moveZ * sin;
      const worldZ = -moveX * sin + moveZ * cos;

      const vMeta = VEHICLE_CATALOG.find((x) => x.id === this.currentVehicle);
      const speed = this.mode === 'plaza' && vMeta ? vMeta.speed : 8.6;
      this.playerPos.x += worldX * speed * dt;
      this.playerPos.z += worldZ * speed * dt;
      this.playerRotY = Math.atan2(worldX, worldZ);
    }

    // Gravity
    this.playerVelY -= 24.5 * dt;
    this.playerPos.y += this.playerVelY * dt;

    if (this.mode === 'plaza') {
      // Keep inside Brookhaven town perimeter
      this.playerPos.x = Math.max(-68, Math.min(68, this.playerPos.x));
      this.playerPos.z = Math.max(-62, Math.min(62, this.playerPos.z));

      if (this.playerPos.y <= 0.14) {
        this.playerPos.y = 0.14;
        this.playerVelY = 0;
        this.grounded = true;
      }

      // Check Musical Fountain Pads
      for (const pad of this.world.fountainPads) {
        if (pad.cooldown <= 0 && this.playerPos.distanceTo(pad.pos) < pad.radius && this.playerPos.y < 1.2) {
          pad.cooldown = 0.65;
          sound.fountainNote(pad.noteIndex);
          this.spawnBurst(pad.pos.clone().add(new THREE.Vector3(0, 0.5, 0)), '#48cae4', 8);
        }
      }

      // Check House Trampolines
      for (const tPos of this.house.getTrampolinePositions()) {
        if (Math.hypot(this.playerPos.x - tPos.x, this.playerPos.z - tPos.z) < 1.1 && this.playerPos.y < 0.8 && this.playerVelY <= 0) {
          this.playerVelY = 14.5;
          this.grounded = false;
          sound.trampoline();
          this.spawnBurst(tPos, '#4cd97b', 10);
        }
      }

      // Check Plaza Collectible Stars
      for (const s of this.world.stars) {
        if (s.active && Math.hypot(this.playerPos.x - s.mesh.position.x, this.playerPos.z - s.mesh.position.z) < 1.4) {
          s.active = false;
          s.mesh.visible = false;
          s.respawnAt = performance.now() + 18000;
          sound.star();
          this.addStars(5);
          this.spawnBurst(s.mesh.position, '#ffd23f', 12);
          this.notify('⭐ +5 Yıldız topladın!');
        }
      }

      // Walk into Portal -> Enter Sky Parkour!
      if (this.portalCooldown > 0) this.portalCooldown -= dt;
      if (this.portalCooldown <= 0 && this.playerPos.distanceTo(PORTAL_CENTER) < 3.0) {
        this.portalCooldown = 3.0;
        this.setMode('parkour_play');
        return;
      }
    } else if (this.mode === 'parkour_play') {
      const res = this.parkour.resolvePhysics(this.playerPos, this.playerVelY, {
        onTrampoline: () => {
          this.playerVelY = 16.5;
          this.grounded = false;
          sound.trampoline();
          this.spawnBurst(this.playerPos.clone(), '#4cd97b', 14);
        },
        onCheckpoint: (cp) => {
          sound.checkpoint();
          this.spawnBurst(cp, '#ffd23f', 18);
          this.notify('🚩 Kontrol Noktası kaydedildi!');
        },
        onStar: () => {
          sound.star();
          this.addStars(5);
          this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.2, 0)), '#ffd23f', 12);
          this.notify('⭐ Parkur Yıldızı! (+5 ⭐)');
        },
        onFinish: (timeSec) => {
          sound.victory();
          this.addStars(25);
          this.playerAvatar.playEmote('cheer', 3.5);
          this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.2, 0)), '#ff5d9e', 45, true);
          this.notify(`🏆 Tebrikler! Parkuru ${timeSec.toFixed(1)} sn'de bitirdin! (+25 ⭐)`);
          this.emitState();
        },
        onFall: () => {
          this.playerPos.copy(this.parkour.checkpointPos);
          this.playerVelY = 0;
          this.grounded = false;
          this.notify('☁️ Buluttan düştün, kontrol noktasına ışınlandın!');
        }
      });

      if (res.groundY !== null) {
        this.playerPos.y = res.groundY;
        this.playerVelY = 0;
        this.grounded = true;
      } else {
        this.grounded = false;
      }
    }

    const inCar = this.currentVehicle !== 'none' && this.currentVehicle !== 'scooter';
    this.playerAvatar.root.position.copy(this.playerPos);
    if (this.currentVehicle === 'scooter') {
      this.playerAvatar.root.position.y += 0.25;
    }
    this.playerAvatar.root.rotation.y = this.playerRotY;
    this.playerAvatar.update(dt, isMoving, !this.grounded, inCar);

    this.playerVehicle.root.position.copy(this.playerPos);
    this.playerVehicle.root.rotation.y = this.playerRotY;
    this.playerVehicle.update(dt, isMoving);

    this.playerPet.update(dt, this.playerPos);

    this.net.sendMove(this.playerPos.x, this.playerPos.y, this.playerPos.z, this.playerRotY, isMoving, !this.grounded, this.mode);
  }

  private updateCamera() {
    let focus = this.playerPos.clone().add(new THREE.Vector3(0, 1.6, 0));
    if (this.mode === 'house_edit') {
      focus = HOME_CENTER.clone().add(new THREE.Vector3(0, 0.8, 0));
    } else if (this.mode === 'parkour_build') {
      focus = new THREE.Vector3(PARKOUR_ORIGIN.x, PARKOUR_ORIGIN.y + this.parkour.buildY, PARKOUR_ORIGIN.z - 16);
    }

    const horiz = Math.cos(this.camPitch) * this.camDist;
    const camX = focus.x + Math.sin(this.camYaw) * horiz;
    const camY = focus.y + Math.sin(this.camPitch) * this.camDist;
    const camZ = focus.z + Math.cos(this.camYaw) * horiz;

    this.camera.position.lerp(new THREE.Vector3(camX, camY, camZ), 0.14);
    this.camera.lookAt(focus);
  }

  private updateParticles(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vel.y -= 14 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += dt * 6;
      p.mesh.rotation.y += dt * 5;
      p.mesh.scale.setScalar(Math.max(0.01, p.life));
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
      }
    }
  }

  private animate = () => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());

    this.world.update(dt);
    this.parkour.update(dt);
    this.updatePlayerMovement(dt);

    // Update remote multiplayer players smoothly
    for (const ent of this.remotePlayers.values()) {
      ent.avatar.root.position.lerp(ent.targetPos, Math.min(1, dt * 10));
      ent.avatar.root.rotation.y = ent.targetRotY;
      const rInCar = ent.vehicleId !== 'none' && ent.vehicleId !== 'scooter';
      ent.avatar.update(dt, ent.isMoving, ent.isJumping, rInCar);
      ent.vehicle.root.position.copy(ent.avatar.root.position);
      ent.vehicle.root.rotation.y = ent.targetRotY;
      ent.vehicle.update(dt, ent.isMoving);
      ent.pet.update(dt, ent.avatar.root.position);
    }

    // Update editor placement ghosts
    if (this.mode === 'house_edit' || this.mode === 'parkour_build') {
      this.raycaster.setFromCamera(this.pointer, this.camera);
      this.house.updateGhostFromRay(this.raycaster, this.mode === 'house_edit');
      this.parkour.updateGhostFromRay(this.raycaster, this.mode === 'parkour_build');
    }

    this.updateParticles(dt);
    this.updateCamera();
    this.renderer.render(this.scene, this.camera);
  };
}
