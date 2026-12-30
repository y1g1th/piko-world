import * as THREE from 'three';
import {
  DEFAULT_AVATAR,
  DEFAULT_PET,
  SAFE_CHAT_PHRASES,
  type AvatarConfig,
  type EmoteType,
  type GameMode,
  type HeldItemId,
  type PetConfig,
  type VehicleId
} from '../../../shared/types';
import { AvatarMesh } from './avatar';
import { PetCompanion } from './pet';
import { VehicleMesh } from './vehicle';
import { AtmosphereSystem, type TimePreset } from './atmosphere';
import { getTownTextures } from './textures';
import type { InteractableStation } from './interiors';
import { VILLA_STYLE_CATALOG, type VillaStyleId } from './houses';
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
import { AI_DIRECTOR_CHALLENGES, VEHICLE_CATALOG } from '../data/catalog';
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
  villaStyle: VillaStyleId;
  heldItem: HeldItemId;
  flashlightOn: boolean;
  timePreset: TimePreset;
  autoCycle: boolean;
  activeBuildingName: string;
  nearestStation: { id: string; icon: string; label: string } | null;
  online: boolean;
  playerCount: number;
  parkourTime: number;
  parkourFinished: boolean;
  parkourTheme: 'rainbow' | 'lava';
  photoMode: boolean;
  buildY: number;
  unlockedIds: string[];
  claimedAiIndices: number[];
  chatHistory: { sender: string; text: string }[];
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
  public atmosphere: AtmosphereSystem;

  public mode: GameMode = 'plaza';
  public stars = 60;
  public unlockedIds = new Set<string>(['none', 'cat_ears', 'cap', 'backpack', 'wings', 'cat', 'dog', 'bunny', 'dragon', 'sofa', 'table', 'bed', 'chair', 'lamp', 'plant', 'rug']);

  public avatarConfig: AvatarConfig;
  public petConfig: PetConfig;
  public playerAvatar: AvatarMesh;
  public playerPet: PetCompanion;
  public playerVehicle = new VehicleMesh(true);
  public currentVehicle: VehicleId = 'none';
  public speedBoostUntil = 0;
  public jumpBoostUntil = 0;
  private nearestStation: { id: string; icon: string; label: string; kind: 'town' | 'villa' } | null = null;
  private lastStationId = '';
  private lastBuildingName = '';
  private lastPresetSent: TimePreset = 'day';

  // Balcony-to-Pool Water Slide Ride State!
  private slideActive = false;
  private slideT = 0;
  public photoMode = false;
  public claimedAiChallenges = new Set<number>();
  public chatHistory: { sender: string; text: string }[] = [];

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
  private camDist = 12.5;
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

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.atmosphere = new AtmosphereSystem(this.scene);

    // Add world systems
    this.scene.add(this.world.group);
    this.scene.add(this.house.group);
    this.scene.add(this.parkour.group);

    // Local player, vehicle & pet
    this.playerAvatar = new AvatarMesh(this.avatarConfig, true);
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
      this.pushChatHistory(data.name || 'Arkadaş', data.chatText);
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
      } else if (k === 'KeyE' && this.mode === 'plaza') {
        this.interactNearestStation();
      } else if (k === 'KeyF' && (this.mode === 'plaza' || this.mode === 'parkour_play')) {
        this.useHeldItem();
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
      const jumpPower = performance.now() < this.jumpBoostUntil ? 13.8 : 10.6;
      this.playerVelY = jumpPower;
      this.grounded = false;
      sound.jump();
      this.playerPet.celebrateHop();
      if (this.avatarConfig.heldItem === 'skateboard') {
        this.playerAvatar.triggerKickflip();
        this.spawnBurst(this.playerPos.clone(), '#ff5d9e', 10, true);
      }
    }
  }

  public setMode(newMode: GameMode) {
    const prevMode = this.mode;
    this.mode = newMode;
    this.house.setEditMode(newMode === 'house_edit');
    this.parkour.setBuildMode(newMode === 'parkour_build');

    if (newMode === 'plaza') {
      if (this.playerPos.y > 20) {
        this.playerPos.set(22, 0.16, 0);
        this.playerRotY = -Math.PI / 2;
        this.camYaw = Math.PI / 2;
      } else if (prevMode === 'house_edit') {
        this.playerPos.set(-23.5, 0.16, 0);
        this.playerRotY = -Math.PI / 2;
        this.camYaw = Math.PI / 2;
      }
      this.playerVelY = 0;
      this.camDist = 12;
      this.camPitch = 0.4;
      this.notify(
        prevMode === 'house_edit'
          ? '✅ Villa düzeni kaydedildi! İçeri girip keşfedebilirsin!'
          : '🏙️ Brookhaven Kasaba Meydanındasın!'
      );
    } else if (newMode === 'house_edit') {
      this.setVehicle('none', true);
      this.playerPos.set(HOME_CENTER.x + 8.5, 0.22, HOME_CENTER.z);
      this.camYaw = Math.PI / 2;
      this.camPitch = 1.05;
      this.camDist = 17.5;
      this.notify('🏠 Lüks Villa Tasarımcısı! Üstten ev stilini seç veya mobilya yerleştir (R: Döndür).');
    } else if (newMode === 'parkour_play') {
      this.setVehicle('none', true);
      this.parkour.startRun();
      this.playerPos.copy(this.parkour.spawnPos);
      this.playerRotY = Math.PI;
      this.playerVelY = 0;
      this.camYaw = 0;
      this.camPitch = 0.48;
      this.camDist = 10.5;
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

  public setVillaStyle(style: VillaStyleId) {
    this.world.houses.mountPlayerVilla(style);
    const meta = VILLA_STYLE_CATALOG.find((x) => x.id === style);
    sound.victory();
    this.spawnBurst(HOME_CENTER.clone().add(new THREE.Vector3(0, 3.5, 0)), '#ffd23f', 26, true);
    this.notify(`${meta?.icon || '🏠'} ${meta?.label || 'Yeni Villa'} arsana kuruldu!`);
    this.emitState();
  }

  public setTimePreset(preset: TimePreset) {
    this.atmosphere.setPreset(preset);
    const labels: Record<TimePreset, string> = {
      day: '☀️ Güneşli Sabah!',
      sunset: '🌅 Altın Gün Batımı! Sokak lambaları yanıyor...',
      night: '🌙 Yıldızlı Gece! Fenerini (F) ve araç farlarını dene!'
    };
    this.notify(labels[preset]);
    this.emitState();
  }

  public toggleAutoTime() {
    this.atmosphere.toggleAutoCycle();
    this.notify(this.atmosphere.autoCycle ? '⏯️ Otomatik Gece/Gündüz döngüsü açık.' : '⏸️ Zaman sabitlendi.');
    this.emitState();
  }

  public equipItem(item: HeldItemId) {
    if (item !== 'none' && (this.mode === 'house_edit' || this.mode === 'parkour_build')) {
      this.setMode('plaza');
    }
    const isFlash = item === 'flashlight';
    this.avatarConfig = {
      ...this.avatarConfig,
      heldItem: item,
      flashlightOn: isFlash ? true : false,
      umbrellaMode: item !== 'none' ? false : this.avatarConfig.umbrellaMode
    };
    if (item === 'skateboard' && this.currentVehicle !== 'none') {
      this.setVehicle('none', true);
    }
    this.playerAvatar.rebuild(this.avatarConfig);
    this.saveProfile();
    this.net.sendAvatar(this.avatarConfig);
    sound.click();
    if (item !== 'none') {
      this.notify(`🎒 Eşya alındı! Kullanmak için [F] tuşuna veya aşağıdaki butona bas!`);
    } else {
      this.notify('✋ Elindeki eşyayı çantaya koydun.');
    }
    this.emitState();
  }

  public useHeldItem() {
    const item = this.avatarConfig.heldItem || 'none';
    if (item === 'none') return;
    if (this.currentVehicle !== 'none') {
      this.notify('🚗 Eşyayı kullanmak için önce araçtan in!');
      return;
    }

    if (item === 'flashlight') {
      const next = !this.avatarConfig.flashlightOn;
      this.avatarConfig.flashlightOn = next;
      this.playerAvatar.setFlashlightState(next);
      this.net.sendAvatar(this.avatarConfig);
      sound.click();
      this.notify(next ? '🔦 El Feneri AÇIK!' : '🔦 El Feneri kapalı.');
      this.emitState();
    } else if (item === 'pizza') {
      sound.munch();
      this.playerAvatar.showChat('🍕 Mmm! Sıcacık nefis pizza!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.5, 0)), '#ff8c42', 14);
    } else if (item === 'skateboard') {
      this.triggerJump();
      this.playerAvatar.triggerKickflip();
      this.playerAvatar.showChat('🛹 360° Kickflip Ollie!');
    } else if (item === 'guitar') {
      sound.guitarChord();
      this.playerAvatar.playEmote('dance', 2.4);
      this.playerAvatar.showChat('🎸 🎵 Rock & Roll zamanı!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.8, 0)), '#9b6bff', 16, true);
      this.world.reactNpcs(this.playerPos, 'guitar');
    } else if (item === 'medkit') {
      sound.healChime();
      this.jumpBoostUntil = performance.now() + 10000;
      this.playerAvatar.showChat('🩺 İlk yardım! Süper zıplama enerjisi!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.5, 0)), '#4cd97b', 18);
      this.world.reactNpcs(this.playerPos, 'medkit');
    } else if (item === 'whistle') {
      sound.whistle();
      this.playerAvatar.showChat('🚨 FİİÜÜT! Herkes dursun!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.0, 0)), '#3b82f6', 14);
      this.world.reactNpcs(this.playerPos, 'whistle');
    } else if (item === 'icecream') {
      sound.munch();
      this.speedBoostUntil = performance.now() + 10000;
      this.playerAvatar.showChat('🍦 Ohh buz gibi! Süper hız!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#ff7aa2', 16, true);
    } else if (item === 'diamond') {
      sound.secretReveal();
      this.playerAvatar.playEmote('cheer', 2.4);
      this.playerAvatar.showChat('💎 Gizli Hazine Elması bende!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.8, 0)), '#38f0ff', 28, true);
    }
  }

  public interactNearestStation() {
    const st = this.nearestStation;
    if (!st) return;

    // --- 2-STORY LUXURY VILLA INTERACTIONS ---
    if (st.kind === 'villa') {
      if (st.id === 'villa_tv') {
        sound.click();
        const ch = this.world.houses.cycleTvChannel();
        this.notify(`📺 Kanal değişti: ${ch}`);
        if (this.world.houses.tvChannel === 3) {
          sound.pianoMelody();
          this.playerAvatar.playEmote('dance', 3.5);
          this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2, 0)), '#ff5d9e', 22, true);
        }
      } else if (st.id === 'villa_fireplace') {
        sound.click();
        const on = this.world.houses.toggleFireplace();
        if (on) {
          this.notify('🔥 Şömine yandı! Sıcacık salon keyfi!');
          this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.2, 0)), '#ff7b00', 14);
        } else {
          sound.secretReveal();
          this.playerAvatar.showChat('🤫 Gizli ipucu: 2. kattaki KIRMIZI KİTAP!');
          this.notify('🕵️ Küllerin arasında gizli not buldun: "Üst kattaki kitaplıkta EĞİK KIRMIZI KİTABI çek!"');
        }
      } else if (st.id === 'villa_fridge') {
        sound.doorSwing();
        this.world.houses.openFridge();
        const roll = Math.floor(Math.random() * 3);
        if (roll === 0) {
          this.equipItem('icecream');
          this.notify('🧊 Buzdolabından dev Dondurma çıktı!');
        } else if (roll === 1) {
          this.equipItem('pizza');
          this.notify('🧊 Buzdolabından nefis Pizza çıktı!');
        } else {
          sound.trampoline();
          this.speedBoostUntil = performance.now() + 8000;
          this.playerAvatar.showChat('🌶️ AYY ACI BİBER! ÇOK HIZLANDIM!');
          this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#ff3b30', 22);
          this.notify('🌶️ Şaka! Acı Biber çıktı — 8 sn süper hızlı koşuyorsun!');
        }
      } else if (st.id === 'villa_piano') {
        sound.pianoMelody();
        this.playerAvatar.playEmote('dance', 2.4);
        this.playerAvatar.showChat('🎹 🎵 Neşeli piyano melodisi!');
        this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.9, 0)), '#ffd23f', 18, true);
      } else if (st.id === 'villa_gamer') {
        sound.arcadeWin();
        this.world.houses.triggerRgbParty();
        this.addStars(10);
        this.playerAvatar.playEmote('cheer', 2.2);
        this.playerAvatar.showChat('🎮 Yüksek Skor! RGB Modu Açık!');
        this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.8, 0)), '#a855f7', 24, true);
        this.notify('🎮 RGB Oyuncu Masasında bölümü geçtin! (+10 ⭐)');
      } else if (st.id === 'villa_jacuzzi') {
        sound.waterSplash();
        this.playerAvatar.playEmote('cheer', 2.5);
        this.playerAvatar.showChat('🛁 Köpüklü Jakuzi harika! 🦆');
        this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.5, 0)), '#7dd3fc', 28);
        this.notify('🛁 Renkli baloncuklar fışkırdı!');
      } else if (st.id === 'villa_bookshelf') {
        const open = this.world.houses.toggleSecretBookshelf();
        if (open) {
          sound.secretReveal();
          this.playerAvatar.showChat('🕵️ GİZLİ ODA AÇILDI!!');
          this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.8, 0)), '#ffd23f', 26, true);
          this.notify('🕵️ VAY BE! Kitaplık kaydı — arkadaki GİZLİ AJAN KASASINA gir!');
        } else {
          sound.jailClang();
          this.notify('📚 Gizli kitaplık kapandı.');
        }
      } else if (st.id === 'villa_safe') {
        sound.victory();
        sound.secretReveal();
        this.addStars(25);
        this.equipItem('diamond');
        this.playerAvatar.playEmote('cheer', 3.5);
        this.playerAvatar.showChat('💎 GİZLİ ELMAS HAZİNESİNİ BULDUM!');
        this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.2, 0)), '#38f0ff', 48, true);
        this.notify(`🕵️ ${this.avatarConfig.name} villanın gizli hazinesini buldu! (+25 ⭐ + 💎 Gizli Elmas)`);
      } else if (st.id === 'villa_telescope') {
        sound.ufoHover();
        this.world.houses.summonUfo();
        this.playerAvatar.showChat('🔭 GÖKYÜZÜNDE UFO VAR!! 🛸');
        this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.0, 0)), '#4cd97b', 20);
        this.notify('🛸 Teleskopla gökyüzünde ışıklı bir UFO keşfettin! Yukarı bak!');
      } else if (st.id === 'villa_slide') {
        this.slideActive = true;
        this.slideT = 0;
        sound.slideWhoosh();
        this.playerAvatar.playEmote('cheer', 2.0);
        this.playerAvatar.showChat('🌊 VİUUUU! HAVUZA KAYIYORUM!');
        this.addStars(5);
      }
      return;
    }

    if (st.id === 'hosp_xray') {
      sound.xrayScan();
      this.world.interiors.triggerXrayFx();
      this.playerAvatar.showChat('🦴 Röntgen tamam! %100 süper sağlıklı!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#22d3ee', 20);
      this.notify('🦴 Röntgen taraması yapıldı — kalp atışları mükemmel!');
    } else if (st.id === 'hosp_bed') {
      sound.healChime();
      this.jumpBoostUntil = performance.now() + 12000;
      this.addStars(5);
      this.playerAvatar.playEmote('cheer', 2.0);
      this.playerAvatar.showChat('💚 Harika hissediyorum!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#4cd97b', 22);
      this.notify('🛏️ Dinlendin ve iyileştin! (+5 ⭐ + Zıplama Enerjisi)');
    } else if (st.id === 'hosp_bell') {
      sound.bellDing();
      this.world.interiors.triggerHospitalAlarm();
      this.playerAvatar.showChat('🚨 Doktor acil servise bekleniyor!');
      this.notify('🚨 Acil durum ışığı yandı!');
    } else if (st.id === 'pol_mugshot') {
      sound.cameraShutter();
      const funnyCrimes = [
        '📸 SUÇ: ÇOK FAZLA PİZZA YEMEK!',
        '📸 SUÇ: HIZLI KAYKAY SÜRMEK!',
        '📸 SUÇ: ÇOK TATLI PET SAHİPLENMEK!',
        '📸 SUÇ: MEYDANDA GECE DANSI!'
      ];
      const msg = funnyCrimes[Math.floor(Math.random() * funnyCrimes.length)];
      this.playerAvatar.showChat(msg);
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.0, 0)), '#ffffff', 22);
      this.notify(`📸 Flaş patladı! ${msg}`);
    } else if (st.id === 'pol_jail') {
      sound.jailClang();
      const open = this.world.interiors.toggleJailGate();
      this.notify(open ? '🔓 Hücre kapısı AÇILDI! İçeride gizli kaçış trambolini var!' : '🔒 Hücre kapısı kilitlendi!');
    } else if (st.id === 'pol_siren') {
      sound.siren();
      this.world.interiors.triggerPoliceSiren();
      this.playerAvatar.showChat('🚓 Kasaba alarmı aktif!');
      this.notify('🚨 Polis Merkezi çatı sirenleri çalışıyor!');
    } else if (st.id === 'piz_oven') {
      sound.ovenSizzle();
      this.addStars(5);
      this.equipItem('pizza');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.4, 0)), '#ff8c42', 20);
      this.notify('🍕 Taş fırından sıcacık pizza eline geldi! (+5 ⭐)');
    } else if (st.id === 'piz_icecream') {
      sound.star();
      this.speedBoostUntil = performance.now() + 10000;
      this.equipItem('icecream');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.4, 0)), '#ff7aa2', 20, true);
      this.notify('🍦 Dondurma & Milkshake alındı! 10 sn hızlandın!');
    } else if (st.id === 'piz_bell') {
      sound.bellDing();
      this.addStars(5);
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.5, 0)), '#ffd23f', 24, true);
      this.playerAvatar.showChat('🔔 Ding! Sipariş hazır!');
      this.notify('🔔 Ding! Müşteri çok memnun! (+5 ⭐)');
    }
  }

  public teleportToPlace(place: 'square' | 'house' | 'hospital' | 'police' | 'school' | 'pizza' | 'bank' | 'petpark' | 'parkour') {
    if (place === 'parkour') {
      this.setMode('parkour_play');
      return;
    }
    if (this.mode !== 'plaza') this.setMode('plaza');
    if (this.currentVehicle !== 'none' && ['house', 'hospital', 'police', 'pizza', 'petpark'].includes(place)) {
      this.setVehicle('none', true);
    }

    const map: Record<string, { pos: THREE.Vector3; rotY: number; camYaw: number; msg: string }> = {
      square: { pos: new THREE.Vector3(TOWN_CENTER.x, 0.16, 11), rotY: Math.PI, camYaw: 0, msg: '⛲ Kasaba Meydanına ışınlandın!' },
      house: { pos: new THREE.Vector3(-23.2, 0.16, 0), rotY: -Math.PI / 2, camYaw: Math.PI / 2, msg: '🏠 2 Katlı Lüks Villanın kapısındasın — içeri yürü ve üst kata çık!' },
      hospital: { pos: new THREE.Vector3(HOSPITAL_POS.x, 0.16, HOSPITAL_POS.z + 8.5), rotY: Math.PI, camYaw: 0, msg: '🏥 Hastane kapısındasın — içeri yürü!' },
      police: { pos: new THREE.Vector3(POLICE_POS.x, 0.16, POLICE_POS.z + 8.5), rotY: Math.PI, camYaw: 0, msg: '🚓 Polis Merkezi kapısındasın — içeri yürü!' },
      school: { pos: new THREE.Vector3(SCHOOL_POS.x, 0.16, SCHOOL_POS.z + 13), rotY: Math.PI, camYaw: 0, msg: '🏫 Piko Okulu önündesin!' },
      pizza: { pos: new THREE.Vector3(PIZZA_POS.x, 0.16, PIZZA_POS.z - 8.5), rotY: 0, camYaw: Math.PI, msg: '🍕 Pizza & Kafe kapısındasın — içeri yürü!' },
      bank: { pos: new THREE.Vector3(BANK_POS.x, 0.16, BANK_POS.z - 10), rotY: 0, camYaw: Math.PI, msg: '🏦 Şehir Bankası önündesin!' },
      petpark: { pos: new THREE.Vector3(PET_PARK_CENTER.x - 2.6, 0.16, PET_PARK_CENTER.z + 3.2), rotY: 2.35, camYaw: -0.7, msg: '🐾 Pati Parkındasın! Evcil hayvanınla oyna!' }
    };
    const target = map[place];
    if (target) {
      this.playerPos.copy(target.pos);
      this.playerRotY = target.rotY;
      this.camYaw = target.camYaw;
      this.camPitch = 0.4;
      this.camDist = 12;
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
    const speciesChanged = partial.species !== undefined && partial.species !== this.petConfig.species;
    this.petConfig = { ...this.petConfig, ...partial };
    this.playerPet.rebuild(this.petConfig);
    if (speciesChanged) {
      this.playerPet.celebrateHop();
      sound.petHappy();
      this.spawnBurst(this.playerPet.root.position.clone().add(new THREE.Vector3(0, 0.75, 0)), this.petConfig.color || '#ffd23f', 18, true);
      const labels: Record<PetConfig['species'], string> = {
        cat: '🐱 Sevimli Kedi yanında!',
        dog: '🐶 Sadık Yavru Köpek yanında!',
        bunny: '🐰 Pamuk Tavşan yanında!',
        dragon: '🐉 Büyülü Yavru Ejderha yanında!'
      };
      this.notify(labels[this.petConfig.species]);
    }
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

  public applyAiChallenge(idx: number) {
    const normIdx = idx % AI_DIRECTOR_CHALLENGES.length;
    const ch = AI_DIRECTOR_CHALLENGES[normIdx];
    this.avatarConfig = {
      ...this.avatarConfig,
      ...ch.outfit,
      umbrellaMode: false
    };
    this.playerAvatar.rebuild(this.avatarConfig);
    this.saveProfile();
    this.net.sendAvatar(this.avatarConfig);
    this.setVehicle(ch.vehicle, true);
    const firstTime = !this.claimedAiChallenges.has(normIdx);
    if (firstTime) {
      this.claimedAiChallenges.add(normIdx);
      this.addStars(ch.reward);
    }
    sound.victory();
    this.playerAvatar.playEmote('backflip', 1.2);
    this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2, 0)), '#c084fc', 34, true);
    this.notify(
      firstTime
        ? `🤖 AI Direktör Kombini Uygulandı! (+${ch.reward} ⭐)`
        : '🤖 AI Direktör Kombini tekrar kuşanıldı!'
    );
    this.emitState();
  }

  public toggleUmbrellaTransform() {
    const next = !this.avatarConfig.umbrellaMode;
    this.avatarConfig = { ...this.avatarConfig, umbrellaMode: next };
    if (next && this.currentVehicle !== 'none') this.setVehicle('none', true);
    this.playerAvatar.rebuild(this.avatarConfig);
    this.net.sendAvatar(this.avatarConfig);
    sound.trampoline();
    this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.4, 0)), '#ff5d9e', 20, true);
    this.notify(next ? '🌂 Şaka Modu: Yürüyen Şemsiyeye dönüştün!' : '✨ Normal haline geri döndün!');
    this.emitState();
  }

  public setPhotoMode(enabled: boolean) {
    this.photoMode = enabled;
    if (enabled) {
      // Automatically swing camera to face the character's FRONT (smiling face + pet)!
      this.camYaw = this.playerRotY;
      this.camDist = 5.4;
      this.camPitch = 0.22;
      this.notify('📸 Fotoğraf Stüdyosu! Poz ver ve fotoğrafını indir!');
    } else {
      this.camDist = 12.5;
      this.camPitch = 0.42;
    }
    this.emitState();
  }

  public flipPhotoCamera() {
    this.camYaw += Math.PI;
    sound.click();
  }

  public capturePhoto() {
    sound.cameraShutter();
    this.renderer.render(this.scene, this.camera);
    try {
      const dataUrl = this.renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `PikoHaven_Foto_${Date.now()}.png`;
      a.click();
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.2, 0)), '#ffffff', 16);
      this.notify('📸 Harika poz! Fotoğraf kaydedildi!');
    } catch {
      this.notify('📸 Flaş patladı!');
    }
  }

  public switchParkourTheme(theme: 'rainbow' | 'lava') {
    if (theme === 'lava') {
      this.parkour.loadLavaPreset();
      this.setMode('parkour_play');
      this.notify('🌋 Galakxy Neon Lav Parkuru başladı! Lava düşmeden bitişe ulaş!');
    } else {
      this.parkour.resetToStarter();
      this.setMode('parkour_play');
      this.notify('🌈 Gökkuşağı Bulut Parkuru yüklendi!');
    }
  }

  public triggerEmote(emote: EmoteType) {
    this.playerAvatar.playEmote(emote, emote === 'backflip' ? 1.2 : 2.6);
    this.net.sendEmote(emote);
    sound.chatPop();
    if (emote === 'heart' || emote === 'cheer' || emote === 'backflip') {
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.0, 0)), '#ff5d9e', 16, emote === 'backflip');
    }
  }

  public sendSafeChat(phraseId: string) {
    const found = SAFE_CHAT_PHRASES.find((p) => p.id === phraseId);
    if (!found) return;
    const text = `${found.emoji} ${found.text}`;
    this.playerAvatar.showChat(text);
    this.pushChatHistory(this.avatarConfig.name || 'Ben', text);
    this.net.sendSafeChat(phraseId);
    sound.chatPop();
  }

  private pushChatHistory(sender: string, text: string) {
    this.chatHistory = [...this.chatHistory.slice(-3), { sender, text }];
    this.emitState();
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
      villaStyle: this.world.houses.currentPlayerStyle,
      heldItem: this.avatarConfig.heldItem || 'none',
      flashlightOn: Boolean(this.avatarConfig.flashlightOn),
      timePreset: this.atmosphere.getCurrentPreset(),
      autoCycle: this.atmosphere.autoCycle,
      activeBuildingName: this.world.interiors.activeBuildingName || this.world.houses.activeFloorLabel,
      nearestStation: this.nearestStation
        ? { id: this.nearestStation.id, icon: this.nearestStation.icon, label: this.nearestStation.label }
        : null,
      online: this.net.connected,
      playerCount: this.net.playerCount,
      parkourTime: this.parkour.elapsedSec,
      parkourFinished: this.parkour.finished,
      parkourTheme: this.parkour.activeTheme,
      photoMode: this.photoMode,
      buildY: this.parkour.buildY,
      unlockedIds: Array.from(this.unlockedIds),
      claimedAiIndices: Array.from(this.claimedAiChallenges),
      chatHistory: this.chatHistory
    });
  }

  private updatePlayerMovement(dt: number) {
    if (this.mode === 'house_edit' || this.mode === 'parkour_build') {
      this.playerAvatar.update(dt, false, false);
      return;
    }

    // Handle 2nd-Floor Balcony -> Backyard Pool Water Slide Ride!
    if (this.slideActive) {
      this.slideT += dt * 1.15;
      const t = Math.min(1, this.slideT);
      const sy = 8.15 + t * 4.45;
      const sz = 3.88 * Math.pow(1 - t, 1.25) + 0.35;
      const wp = this.world.houses.localToWorld(1.85, sy, sz);
      this.playerPos.copy(wp);
      this.playerRotY = -Math.PI / 2;
      this.playerAvatar.root.position.copy(this.playerPos);
      this.playerAvatar.root.rotation.y = this.playerRotY;
      this.playerAvatar.update(dt, false, true, false);
      this.playerPet.update(dt, this.playerPos);
      if (this.slideT >= 1) {
        this.slideActive = false;
        this.playerVelY = 0;
        this.grounded = true;
        sound.waterSplash();
        this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 0.6, 0)), '#38bdf8', 32);
        this.notify('💦 ŞPLAAŞ! Balkondan havuza muhteşem atlayış! (+5 ⭐)');
      }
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
      let speed = this.mode === 'plaza' && vMeta ? vMeta.speed : 8.6;
      if (this.currentVehicle === 'none' && this.avatarConfig.heldItem === 'skateboard') {
        speed = 13.4;
      }
      if (performance.now() < this.speedBoostUntil) {
        speed *= 1.25;
      }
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

      // Resolve Walk-In Building & 2-Story Villa Wall/Door Collisions smoothly!
      const colRadius = this.currentVehicle === 'none' ? 0.45 : 1.35;
      this.world.interiors.resolveWallCollisions(this.playerPos, colRadius);
      this.world.houses.resolveCollisions(this.playerPos, colRadius);

      // Multi-Story Surface Height Solver (Ground Floor + Walkable Stairs + 2F + Balcony + Pool!)
      const villaFloorH = this.world.houses.getSurfaceHeight(this.playerPos.x, this.playerPos.y, this.playerPos.z);
      const floorY = villaFloorH !== null ? villaFloorH : 0.14;

      if (this.playerPos.y <= floorY + 0.08 && this.playerVelY <= 0.5) {
        // Smooth stair climb & step-up interpolation!
        this.playerPos.y += (floorY - this.playerPos.y) * Math.min(1, dt * 26);
        if (Math.abs(this.playerPos.y - floorY) < 0.04) this.playerPos.y = floorY;
        this.playerVelY = 0;
        this.grounded = true;
      } else if (this.playerPos.y < floorY) {
        this.playerPos.y = floorY;
        this.playerVelY = 0;
        this.grounded = true;
      } else {
        this.grounded = false;
      }

      // Check Police Jail Secret Escape Trampoline!
      const jt = this.world.interiors.jailTrampolinePos;
      if (jt && Math.hypot(this.playerPos.x - jt.x, this.playerPos.z - jt.z) < 1.1 && this.playerPos.y < 0.9 && this.playerVelY <= 0) {
        this.playerVelY = 16.5;
        this.grounded = false;
        sound.trampoline();
        this.spawnBurst(jt, '#4cd97b', 16);
        this.notify('🤸 Gizli kaçış tramboliniyle fırladın!');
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
          this.notify(
            this.parkour.activeTheme === 'lava'
              ? '🌋 Lav\'a değdin! Kontrol noktasına ışınlandın!'
              : '☁️ Buluttan düştün, kontrol noktasına ışınlandın!'
          );
        }
      });

      if (res.groundY !== null) {
        this.playerPos.x += res.carryDeltaX;
        this.playerPos.y = res.groundY;
        this.playerVelY = 0;
        this.grounded = true;
      } else {
        this.grounded = false;
      }
    }

    const inCar = this.currentVehicle !== 'none' && this.currentVehicle !== 'scooter';
    this.playerAvatar.root.position.copy(this.playerPos);
    this.playerAvatar.root.position.y += this.playerVehicle.getDriverSeatY();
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
    let targetDist = this.camDist;
    let targetPitch = this.camPitch;

    if (this.mode === 'house_edit') {
      focus = HOME_CENTER.clone().add(new THREE.Vector3(0, 0.8, 0));
    } else if (this.mode === 'parkour_build') {
      focus = new THREE.Vector3(PARKOUR_ORIGIN.x, PARKOUR_ORIGIN.y + this.parkour.buildY, PARKOUR_ORIGIN.z - 16);
    } else if (this.mode === 'plaza' && (this.world.interiors.activeBuildingId || this.world.houses.isInsideVilla)) {
      // Smooth cozy interior camera framing for both Town Buildings & 2-Story Villa!
      targetDist = Math.min(this.camDist, this.world.houses.isInsideVilla ? 9.5 : 8.2);
      targetPitch = Math.max(this.camPitch, 0.64);
    }

    const horiz = Math.cos(targetPitch) * targetDist;
    const camX = focus.x + Math.sin(this.camYaw) * horiz;
    const camY = focus.y + Math.sin(targetPitch) * targetDist;
    const camZ = focus.z + Math.cos(this.camYaw) * horiz;

    this.camera.position.lerp(new THREE.Vector3(camX, camY, camZ), 0.12);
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

    const tex = getTownTextures();
    this.atmosphere.update(
      dt,
      this.playerPos,
      this.world.streetLamps,
      tex.windowMat,
      Boolean(this.world.interiors.activeBuildingId)
    );
    const nf = this.atmosphere.nightFactor;

    this.world.update(dt, this.playerPos, nf, this.mode === 'house_edit');
    this.parkour.update(dt);
    this.updatePlayerMovement(dt);
    this.playerVehicle.setNightFactor(nf);

    // Track nearest interior/villa interactable & floor transitions for reactive HUD prompts
    const townSt = this.mode === 'plaza' ? this.world.interiors.getNearestInteractable(this.playerPos) : null;
    const villaSt = !townSt && this.mode === 'plaza' ? this.world.houses.getNearestStation(this.playerPos) : null;
    this.nearestStation = townSt
      ? { id: townSt.id, icon: townSt.icon, label: townSt.label, kind: 'town' }
      : villaSt
        ? { id: villaSt.id, icon: villaSt.icon, label: villaSt.label, kind: 'villa' }
        : null;
    const stId = this.nearestStation ? this.nearestStation.id : '';
    const bName = this.world.interiors.activeBuildingName || this.world.houses.activeFloorLabel;
    const curPreset = this.atmosphere.getCurrentPreset();
    if (stId !== this.lastStationId || bName !== this.lastBuildingName || curPreset !== this.lastPresetSent) {
      this.lastStationId = stId;
      this.lastBuildingName = bName;
      this.lastPresetSent = curPreset;
      this.emitState();
    }

    // Update remote multiplayer players smoothly
    for (const ent of this.remotePlayers.values()) {
      ent.avatar.root.position.lerp(ent.targetPos, Math.min(1, dt * 10));
      ent.avatar.root.rotation.y = ent.targetRotY;
      const rInCar = ent.vehicleId !== 'none' && ent.vehicleId !== 'scooter';
      ent.avatar.update(dt, ent.isMoving, ent.isJumping, rInCar);
      ent.vehicle.root.position.copy(ent.avatar.root.position);
      ent.avatar.root.position.y += ent.vehicle.getDriverSeatY();
      ent.vehicle.root.rotation.y = ent.targetRotY;
      ent.vehicle.setNightFactor(nf);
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
