import * as THREE from 'three';
import {
  DEFAULT_AVATAR,
  DEFAULT_PET,
  SAFE_CHAT_PHRASES,
  type AvatarAgeId,
  type AvatarConfig,
  type CctvFeedId,
  type EmoteType,
  type FaceEmotionId,
  type GameMode,
  type HeldItemId,
  type HousePresetId,
  type PetConfig,
  type PetTrickId,
  type RpRoleId,
  type TeleportPlaceId,
  type VehicleId,
  type WeatherId
} from '../../../shared/types';
import { AvatarMesh } from './avatar';
import { PetCompanion } from './pet';
import { VehicleMesh } from './vehicle';
import { AtmosphereSystem, type TimePreset } from './atmosphere';
import { NeedsSystem, type NeedsState } from './needs';
import { WeatherSystem } from './weather';
import { getTownTextures, setTextureAnisotropy } from './textures';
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
import {
  AI_DIRECTOR_CHALLENGES,
  AVATAR_AGE_CATALOG,
  BACK_CATALOG,
  CLOTHING_SWATCHES,
  HAT_CATALOG,
  RP_ROLE_CATALOG,
  RP_STORY_SCENARIOS,
  SKIN_SWATCHES,
  VEHICLE_CATALOG,
  type RpStoryScenario,
  type StoryTrigger
} from '../data/catalog';
import { HouseSystem } from './houseEditor';
import { HOUSE_PRESETS } from '../data/presets';
import { AdventureSystem, ADVENTURE_ORIGIN, PORTAL_SLOTS } from './worlds/adventureSystem';
import type { AdventureWorldId, WorldContext, WorldHudInfo } from './worlds/types';
import { PARKOUR_ORIGIN, ParkourSystem } from './parkour';
import { MultiplayerClient, type ConnectionMode, type RemotePlayerSnapshot } from '../net/multiplayer';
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

export const CCTV_FEEDS: Record<
  CctvFeedId,
  { id: CctvFeedId; label: string; icon: string; pos: THREE.Vector3; lookAt: THREE.Vector3; fov: number; panAmp: number; panSpeed: number }
> = {
  villa_front: {
    id: 'villa_front',
    label: 'CAM 01 • Villa Ön Kapı',
    icon: '🏠',
    pos: new THREE.Vector3(-21.2, 5.4, 5.2),
    lookAt: new THREE.Vector3(-28.1, 1.5, 0.0),
    fov: 54,
    panAmp: 0.16,
    panSpeed: 0.45
  },
  villa_vault: {
    id: 'villa_vault',
    label: 'CAM 02 • Gizli Kasa (2. Kat)',
    icon: '💎',
    pos: new THREE.Vector3(-35.85, 6.27, -2.55),
    lookAt: new THREE.Vector3(-32.5, 4.57, -5.3),
    fov: 64,
    panAmp: 0.12,
    panSpeed: 0.35
  },
  town_square: {
    id: 'town_square',
    label: 'CAM 03 • Kasaba Meydanı',
    icon: '⛲',
    pos: new THREE.Vector3(11.5, 8.6, 11.5),
    lookAt: new THREE.Vector3(0.0, 1.4, 0.0),
    fov: 56,
    panAmp: 0.22,
    panSpeed: 0.38
  },
  school: {
    id: 'school',
    label: 'CAM 04 • Piko Okulu',
    icon: '🏫',
    pos: new THREE.Vector3(-11.2, 8.0, -16.0),
    lookAt: new THREE.Vector3(0.0, 2.2, -29.5),
    fov: 56,
    panAmp: 0.18,
    panSpeed: 0.4
  }
};

export type GraphicsQuality = 'auto' | 'low' | 'high';
export type EditorTouchMode = 'place' | 'camera';

export interface GameStateSnapshot {
  mode: GameMode;
  stars: number;
  avatar: AvatarConfig;
  pet: PetConfig;
  vehicle: VehicleId;
  turboActive: boolean;
  turboReady: boolean;
  villaStyle: VillaStyleId;
  houseItemCount: number;
  houseCanUndo: boolean;
  heldItem: HeldItemId;
  flashlightOn: boolean;
  timePreset: TimePreset;
  autoCycle: boolean;
  weather: WeatherId;
  needs: NeedsState;
  cctvFeed: CctvFeedId | null;
  frontDoorLocked: boolean;
  doorbellRinging: boolean;
  activeStory: {
    scenarioId: RpStoryScenario['id'];
    stepIndex: number;
    completed: boolean;
  } | null;
  completedStoryIds: string[];
  activeBuildingName: string;
  nearestStation: { id: string; icon: string; label: string } | null;
  online: boolean;
  connectionMode: ConnectionMode;
  playerCount: number;
  graphicsQuality: GraphicsQuality;
  resolvedQuality: 'low' | 'high';
  editorTouchMode: EditorTouchMode;
  isTouch: boolean;
  parkourTime: number;
  parkourBestTime: number | null;
  parkourFinished: boolean;
  parkourTheme: 'rainbow' | 'lava';
  parkourBlockCount: number;
  parkourCanUndo: boolean;
  photoMode: boolean;
  buildY: number;
  unlockedIds: string[];
  claimedAiIndices: number[];
  chatHistory: { sender: string; text: string }[];
  adventure: {
    id: AdventureWorldId;
    label: string;
    icon: string;
    accent: string;
    hud: WorldHudInfo;
  } | null;
  clearedWorlds: AdventureWorldId[];
}

const SAVE_KEY = 'piko_world_profile_v1';
const QUALITY_KEY = 'piko_graphics_quality_v1';

export class PikoGame {
  public readonly isTouch =
    Boolean(
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
    ) ||
    new URLSearchParams(window.location.search).get('touch') === '1' ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches;
  public readonly isMobile =
    /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || this.isTouch;

  public graphicsQuality: GraphicsQuality = 'auto';
  public resolvedQuality: 'low' | 'high' = 'high';
  public editorTouchMode: EditorTouchMode = 'place';

  private container: HTMLElement;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;

  public world = new PlazaWorld();
  public house = new HouseSystem();
  public parkour = new ParkourSystem();
  public net = new MultiplayerClient();
  public atmosphere: AtmosphereSystem;
  public weather = new WeatherSystem();
  public needs = new NeedsSystem();
  public adventure = new AdventureSystem();
  private advPrevWeather: WeatherId = 'sunny';
  private advCtx: WorldContext;
  private advTmpLocal = new THREE.Vector3();

  public mode: GameMode = 'plaza';
  public stars = 60;
  public unlockedIds = new Set<string>([
    'none', 'crown', 'cat_ears', 'cap', 'backpack', 'wings',
    'cat', 'dog', 'bunny', 'dragon',
    'sofa', 'table', 'bed', 'chair', 'lamp', 'plant', 'rug', 'trampoline', 'star_lamp',
    'vanity', 'aquarium', 'boba_bar', 'plushie_beanbag', 'disco_floor'
  ]);

  public cctvFeed: CctvFeedId | null = null;
  public activeStory: { scenarioId: RpStoryScenario['id']; stepIndex: number; completed: boolean } | null = null;
  public completedStoryIds = new Set<string>();
  private tornadoShake = 0;
  private lastDoorbellState = false;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  public avatarConfig: AvatarConfig;
  public petConfig: PetConfig;
  public playerAvatar: AvatarMesh;
  public playerPet: PetCompanion;
  public playerVehicle = new VehicleMesh(true);
  public currentVehicle: VehicleId = 'none';
  public turboUntil = 0;
  public turboCooldownUntil = 0;
  private turboFlameTimer = 0;
  private lastTurboPhase: 'ready' | 'active' | 'cooldown' = 'ready';
  private lastPetStarFindAt = 0;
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
  private readonly particleGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  private readonly particleMats = new Map<string, THREE.MeshBasicMaterial>();

  // Pre-allocated camera scratch vectors (zero per-frame GC allocation)
  private readonly tmpCamFocus = new THREE.Vector3();
  private readonly tmpCamDesired = new THREE.Vector3();
  private readonly tmpCamDir = new THREE.Vector3();
  private readonly tmpAxisY = new THREE.Vector3(0, 1, 0);

  // Lifecycle & context loss state
  private rafId = 0;
  private paused = false;
  private contextLost = false;

  // Physics & movement (small random plaza ring offset prevents Z-fighting when 2 tabs join!)
  private playerPos = (() => {
    const a = Math.random() * Math.PI * 2;
    const r = 1.6 + Math.random() * 2.2;
    return new THREE.Vector3(Math.cos(a) * r, 0.14, 11.5 + Math.sin(a) * 1.4);
  })();
  private playerVelY = 0;
  private playerRotY = Math.PI;
  private grounded = true;
  private coyoteTimer = 0;
  private keys = new Set<string>();
  public mobileMove = { x: 0, y: 0 };

  // Camera orbit & multi-touch gestures
  private camYaw = 0;
  private camPitch = 0.42;
  private camDist = 12.5;
  private camPointers = new Map<
    number,
    { x: number; y: number; startX: number; startY: number; startAt: number; moved: boolean }
  >();
  private pinchPrevDist: number | null = null;
  private lastPointerWasMouse = !this.isTouch;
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

    // Load graphics quality preference before creating renderer
    try {
      const savedQ = localStorage.getItem(QUALITY_KEY);
      if (savedQ === 'auto' || savedQ === 'low' || savedQ === 'high') {
        this.graphicsQuality = savedQ;
      }
    } catch {
      // ignore storage errors
    }
    this.resolvedQuality = this.resolveQuality(this.graphicsQuality);

    // Scene & crisp bright Brookhaven daytime sky (fallback behind gradient sky dome)
    this.scene.background = new THREE.Color('#7ec8f8');
    this.scene.fog = new THREE.Fog('#cdeeff', 72, 198);

    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / Math.max(1, window.innerHeight), 0.25, 380);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !(this.isMobile && this.resolvedQuality === 'low'),
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.86;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    // One-time startup HDR Sky + Sun + Studio Softbox PMREM IBL (balanced so gold gleams without washing out matte surfaces!)
    this.envRenderTarget = this.createProceduralSkyEnvMap();
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.52;

    this.atmosphere = new AtmosphereSystem(this.scene);
    this.scene.add(this.weather.group);
    this.applyGraphicsQuality();

    // Add world systems
    this.scene.add(this.world.group);
    this.house.setVillaStyle(this.world.houses.currentPlayerStyle);
    this.scene.add(this.house.group);
    this.scene.add(this.parkour.group);
    this.world.group.add(this.adventure.townGates);
    this.scene.add(this.adventure.worldRoot);

    // Portal world service context (all positions world-local relative to ADVENTURE_ORIGIN)
    this.advCtx = {
      burst: (localPos, color, count = 18, rainbow = false) =>
        this.spawnBurst(localPos.clone().add(ADVENTURE_ORIGIN), color, count, rainbow),
      notify: (msg) => this.notify(msg),
      addStars: (amount) => {
        this.addStars(amount);
      },
      markCleared: () => {
        if (!this.adventure.active) return;
        const res = this.adventure.markCleared(this.adventure.active.id);
        if (res.allClearedNow) {
          this.addStars(100);
          sound.victory();
          this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.0, 0)), '#ffd23f', 56, true);
          this.notify('👑 EFSANE! 8/8 Portal Dünyasını tamamladın! (+100 ⭐)');
        }
        this.emitState();
      },
      triggerTurbo: () => {
        if (this.currentVehicle !== 'none') {
          this.turboUntil = performance.now() + 2600;
          this.turboCooldownUntil = performance.now() + 2800;
          sound.slideWhoosh();
          this.emitState();
        }
      },
      isTouch: this.isTouch,
      sfx: (name) => {
        const map: Record<string, () => void> = {
          star: () => sound.star(),
          victory: () => sound.victory(),
          jump: () => sound.jump(),
          trampoline: () => sound.trampoline(),
          checkpoint: () => sound.checkpoint(),
          click: () => sound.click(),
          splash: () => sound.waterSplash(),
          magic: () => sound.magicSparkle(),
          horn: () => sound.horn(),
          whoosh: () => sound.slideWhoosh(),
          fail: () => sound.jailClang()
        };
        map[name]?.();
      },
      refreshHud: () => this.emitState()
    };

    // Local player, vehicle & pet
    this.playerAvatar = new AvatarMesh(this.avatarConfig, true);
    this.playerAvatar.root.position.copy(this.playerPos);
    this.scene.add(this.playerAvatar.root);

    this.playerVehicle.root.position.copy(this.playerPos);
    this.scene.add(this.playerVehicle.root);

    this.playerPet = new PetCompanion(this.petConfig);
    this.playerPet.root.position.set(this.playerPos.x + 1.45, this.playerPos.y, this.playerPos.z + 1.15);
    this.scene.add(this.playerPet.root);

    this.bindInputs();
    this.connectMultiplayer();
    this.emitState();
    this.animate();
  }

  private createProceduralSkyEnvMap(): THREE.WebGLRenderTarget {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileCubemapShader();

    const envScene = new THREE.Scene();
    const disposables: { dispose: () => void }[] = [];

    const domeGeo = new THREE.SphereGeometry(20, 20, 14);
    const posAttr = domeGeo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const zenith = new THREE.Color('#2577d6');
    const horizon = new THREE.Color('#b6daf5');
    const ground = new THREE.Color('#6f6a5c');
    const tmp = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const ny = THREE.MathUtils.clamp(posAttr.getY(i) / 20, -1, 1);
      if (ny >= 0) tmp.copy(horizon).lerp(zenith, Math.pow(ny, 0.65));
      else tmp.copy(horizon).lerp(ground, Math.pow(-ny, 0.5));
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    domeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const domeMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));
    disposables.push(domeGeo, domeMat);

    const addLightCard = (hex: string, intensity: number, w: number, h: number, pos: [number, number, number]) => {
      const geo = new THREE.PlaneGeometry(w, h);
      const col = new THREE.Color(hex).multiplyScalar(intensity);
      const mat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
      const card = new THREE.Mesh(geo, mat);
      card.position.set(pos[0], pos[1], pos[2]);
      card.lookAt(0, 0, 0);
      envScene.add(card);
      disposables.push(geo, mat);
    };

    addLightCard('#fff1c4', 3.6, 7.0, 7.0, [10, 12, 7]);
    addLightCard('#e8f4ff', 1.45, 14, 5, [0, 16, -2]);
    addLightCard('#7ec0f5', 1.65, 12, 6, [-12, 8, -8]);
    addLightCard('#ffd99e', 1.35, 14, 3.0, [11, 2.5, -10]);
    addLightCard('#ffe0ad', 1.25, 12, 2.8, [-10, 2.2, 11]);

    const envRT = pmrem.fromScene(envScene, 0.04);
    for (const d of disposables) d.dispose();
    pmrem.dispose();
    return envRT;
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
    avatar.setLabelsVisible(!this.photoMode);
    avatar.root.position.set(data.x, data.y, data.z);
    this.scene.add(avatar.root);

    const pet = new PetCompanion(petCfg);
    pet.root.position.set(data.x + 1.4, data.y, data.z + 1.2);
    this.scene.add(pet.root);

    const vehicle = new VehicleMesh();
    const vId = (cfg.vehicle || 'none') as VehicleId;
    vehicle.setVehicle(vId, cfg.vehicleColor || null);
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
          ent.vehicle.setVehicle(vId, parsed.vehicleColor || null);
        } else {
          ent.vehicle.setColor(parsed.vehicleColor || null);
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

  private resolveQuality(q: GraphicsQuality): 'low' | 'high' {
    if (q === 'low' || q === 'high') return q;
    const cores = navigator.hardwareConcurrency || 4;
    const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4;
    return this.isMobile && (cores <= 4 || mem <= 4) ? 'low' : 'high';
  }

  public applyGraphicsQuality() {
    this.resolvedQuality = this.resolveQuality(this.graphicsQuality);
    const resolved = this.resolvedQuality;
    const dpr = window.devicePixelRatio || 1;
    const maxDpr = resolved === 'low' ? (this.isMobile ? 1.0 : 1.25) : this.isMobile ? 1.5 : 2.0;

    this.renderer.setPixelRatio(Math.min(dpr, maxDpr));
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    if (resolved === 'low') {
      this.renderer.shadowMap.type = THREE.BasicShadowMap;
      this.atmosphere.setShadowQuality(512, 32, true);
    } else if (this.isMobile) {
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.atmosphere.setShadowQuality(1024, 42, true);
    } else {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.atmosphere.setShadowQuality(2048, 46, true);
    }
    this.renderer.shadowMap.needsUpdate = true;

    this.camera.far = resolved === 'low' ? 260 : this.isMobile ? 300 : 380;
    this.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.camera.updateProjectionMatrix();

    this.weather.setQualityScale(resolved === 'low' ? 0.4 : 1.0);
    setTextureAnisotropy(resolved === 'low' ? 1 : this.isMobile ? 2 : 4);
  }

  public toggleGraphicsQuality() {
    const order: GraphicsQuality[] = ['auto', 'low', 'high'];
    const next = order[(order.indexOf(this.graphicsQuality) + 1) % order.length];
    this.graphicsQuality = next;
    try {
      localStorage.setItem(QUALITY_KEY, next);
    } catch {
      // ignore
    }
    this.applyGraphicsQuality();
    const msg =
      next === 'auto'
        ? `⚙️ Grafik: Otomatik (${this.resolvedQuality === 'low' ? 'Performans' : 'Yüksek'})`
        : next === 'low'
          ? '🔋 Grafik: Performans Modu (Pil Dostu)'
          : '✨ Grafik: Yüksek Kalite';
    this.notify(msg);
    this.emitState();
  }

  public setEditorTouchMode(mode: EditorTouchMode) {
    if (this.editorTouchMode === mode) return;
    this.editorTouchMode = mode;
    sound.click();
    this.notify(mode === 'place' ? '👆 Dokunarak Yerleştirme Modu' : '🔄 Kamera Döndürme Modu');
    this.emitState();
  }

  private getParticleMat(hex: string): THREE.MeshBasicMaterial {
    let mat = this.particleMats.get(hex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: hex });
      this.particleMats.set(hex, mat);
    }
    return mat;
  }

  private handleEditorActionAtPointer(forceDelete: boolean) {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    if (this.mode === 'house_edit') {
      const res = this.house.handleClick(this.raycaster, forceDelete);
      if (res === 'placed') {
        sound.placeBlock();
        this.emitState();
      } else if (res === 'deleted') {
        sound.deleteBlock();
        this.emitState();
      } else if (res === 'limit') {
        this.notify('🏠 Maksimum 60 eşya limitine ulaştın!');
      }
    } else if (this.mode === 'parkour_build') {
      const res = this.parkour.handleBuildClick(this.raycaster, forceDelete);
      if (res === 'placed') {
        sound.placeBlock();
        this.emitState();
      } else if (res === 'deleted') {
        sound.deleteBlock();
        this.emitState();
      } else if (res === 'limit') {
        this.notify('🧱 Maksimum 120 blok limitine ulaştın!');
      }
    }
  }

  private bindInputs() {
    const handleViewportResize = () => {
      const dpr = window.devicePixelRatio || 1;
      const maxDpr =
        this.resolvedQuality === 'low' ? (this.isMobile ? 1.0 : 1.25) : this.isMobile ? 1.5 : 2.0;
      this.renderer.setPixelRatio(Math.min(dpr, maxDpr));
      this.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    };

    window.addEventListener('resize', handleViewportResize);
    window.addEventListener('orientationchange', () => {
      handleViewportResize();
      window.setTimeout(handleViewportResize, 150);
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.paused = true;
        if (this.rafId) {
          cancelAnimationFrame(this.rafId);
          this.rafId = 0;
        }
        this.clock.stop();
        sound.suspend();
        this.keys.clear();
        this.camPointers.clear();
        this.pinchPrevDist = null;
        this.mobileMove = { x: 0, y: 0 };
      } else {
        this.paused = false;
        this.clock.start();
        this.clock.getDelta();
        sound.resume();
        if (!this.contextLost && !this.rafId) {
          this.animate();
        }
      }
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.camPointers.clear();
      this.pinchPrevDist = null;
      this.mobileMove = { x: 0, y: 0 };
    });

    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      sound.unlock();
      const k = e.code;
      this.keys.add(k);

      if (this.cctvFeed !== null) {
        if (k === 'Escape') this.setCctvFeed(null);
        else if (k === 'Digit1') this.setCctvFeed('villa_front');
        else if (k === 'Digit2') this.setCctvFeed('villa_vault');
        else if (k === 'Digit3') this.setCctvFeed('town_square');
        else if (k === 'Digit4') this.setCctvFeed('school');
        return;
      }

      if ((e.ctrlKey || e.metaKey) && k === 'KeyZ') {
        if (this.mode === 'house_edit') {
          e.preventDefault();
          this.undoHouse();
          return;
        }
        if (this.mode === 'parkour_build') {
          e.preventDefault();
          this.undoParkour();
          return;
        }
      }

      if (k === 'Space' && (this.mode === 'plaza' || this.mode === 'parkour_play' || this.mode === 'adventure')) {
        this.triggerJump();
      } else if (k === 'KeyH' && this.currentVehicle !== 'none') {
        this.honkHorn();
      } else if (k === 'KeyT' && this.currentVehicle !== 'none') {
        this.triggerTurboBoost();
      } else if (k === 'KeyE' && this.mode === 'plaza') {
        this.interactNearestStation();
      } else if (k === 'KeyF' && (this.mode === 'plaza' || this.mode === 'parkour_play' || this.mode === 'adventure')) {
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

    dom.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      this.clock.stop();
      this.notify('⚠️ Grafik bağlantısı duraklatıldı, yeniden bağlanıyor...');
    });

    dom.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.envRenderTarget?.dispose();
      this.envRenderTarget = this.createProceduralSkyEnvMap();
      this.scene.environment = this.envRenderTarget.texture;
      this.applyGraphicsQuality();
      this.clock.start();
      this.clock.getDelta();
      if (!this.paused && !this.rafId) {
        this.animate();
      }
      this.notify('✅ Grafik bağlantısı geri yüklendi!');
    });

    dom.addEventListener('pointerdown', (e) => {
      if (this.cctvFeed !== null) return;
      sound.unlock();
      this.lastPointerWasMouse = e.pointerType === 'mouse';
      this.updatePointer(e);

      const isGameplayMode = this.mode === 'plaza' || this.mode === 'parkour_play' || this.mode === 'adventure';
      if (
        e.pointerType === 'touch' &&
        isGameplayMode &&
        !this.photoMode &&
        this.cctvFeed === null &&
        this.camPointers.size === 0 &&
        e.clientX < window.innerWidth * 0.34 &&
        e.clientY > window.innerHeight * 0.45
      ) {
        return;
      }

      if (e.pointerType === 'mouse' && (this.mode === 'house_edit' || this.mode === 'parkour_build')) {
        if (e.button === 2 && !e.shiftKey) {
          this.camPointers.set(e.pointerId, {
            x: e.clientX,
            y: e.clientY,
            startX: e.clientX,
            startY: e.clientY,
            startAt: performance.now(),
            moved: true
          });
          return;
        }
        if (e.button === 0) {
          this.handleEditorActionAtPointer(e.shiftKey);
          return;
        }
      }

      this.camPointers.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        startAt: performance.now(),
        moved: false
      });

      if (this.camPointers.size === 2) {
        const pts = Array.from(this.camPointers.values());
        this.pinchPrevDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        pts[0].moved = true;
        pts[1].moved = true;
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        this.lastPointerWasMouse = true;
        this.updatePointer(e);
      }

      const rec = this.camPointers.get(e.pointerId);
      if (!rec) return;

      const dx = e.clientX - rec.x;
      const dy = e.clientY - rec.y;
      rec.x = e.clientX;
      rec.y = e.clientY;

      if (!rec.moved && Math.hypot(e.clientX - rec.startX, e.clientY - rec.startY) > 10) {
        rec.moved = true;
      }

      if (this.camPointers.size >= 2) {
        const pts = Array.from(this.camPointers.values());
        const curDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.pinchPrevDist !== null) {
          const deltaDist = curDist - this.pinchPrevDist;
          this.camDist = THREE.MathUtils.clamp(this.camDist - deltaDist * 0.045, 6, 26);
        }
        this.pinchPrevDist = curDist;
        pts[0].moved = true;
        pts[1].moved = true;
        return;
      }

      const inEditor = this.mode === 'house_edit' || this.mode === 'parkour_build';
      const canOrbit =
        !inEditor || e.pointerType === 'mouse' || this.editorTouchMode === 'camera' || rec.moved;
      if (canOrbit) {
        const sensX = e.pointerType === 'touch' ? 0.0075 : 0.0065;
        const sensY = e.pointerType === 'touch' ? 0.0055 : 0.005;
        this.camYaw -= dx * sensX;
        this.camPitch = Math.max(0.15, Math.min(1.25, this.camPitch + dy * sensY));
      }
    });

    window.addEventListener('pointerup', (e) => {
      const rec = this.camPointers.get(e.pointerId);
      if (!rec) return;

      const wasQuickTap = !rec.moved && performance.now() - rec.startAt < 320;
      this.camPointers.delete(e.pointerId);
      if (this.camPointers.size < 2) {
        this.pinchPrevDist = null;
      }

      if (
        e.pointerType !== 'mouse' &&
        wasQuickTap &&
        this.editorTouchMode === 'place' &&
        (this.mode === 'house_edit' || this.mode === 'parkour_build')
      ) {
        this.updatePointer(e);
        this.handleEditorActionAtPointer(false);
      }
    });

    window.addEventListener('pointercancel', (e) => {
      this.camPointers.delete(e.pointerId);
      if (this.camPointers.size < 2) {
        this.pinchPrevDist = null;
      }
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
    if (this.grounded || this.coyoteTimer > 0) {
      const jumpPower = performance.now() < this.jumpBoostUntil ? 13.8 : 10.6;
      this.playerVelY = jumpPower;
      this.grounded = false;
      this.coyoteTimer = 0;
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
    if (prevMode === 'adventure' && newMode !== 'adventure') {
      this.leaveAdventure(newMode === 'plaza');
    }
    this.mode = newMode;
    this.house.setEditMode(newMode === 'house_edit');
    this.parkour.setBuildMode(newMode === 'parkour_build');
    const inHouseEdit = newMode === 'house_edit';
    this.playerAvatar.root.visible = !inHouseEdit;
    this.playerPet.root.visible = !inHouseEdit;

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
      if (prevMode !== 'adventure') {
        this.notify(
          prevMode === 'house_edit'
            ? '✅ Villa düzeni kaydedildi! İçeri girip keşfedebilirsin!'
            : '🏙️ Brookhaven Kasaba Meydanındasın!'
        );
      }
    } else if (newMode === 'house_edit') {
      this.setVehicle('none', true);
      this.editorTouchMode = 'place';
      this.playerPos.set(HOME_CENTER.x + 8.5, 0.22, HOME_CENTER.z);
      this.camYaw = Math.PI / 2;
      this.camPitch = 1.02;
      const aspect = window.innerWidth / Math.max(1, window.innerHeight);
      this.camDist = aspect < 1 ? 23.5 : (this.isMobile || window.innerHeight <= 520 ? 19.5 : 17.5);
      this.notify(
        this.isTouch
          ? '🏠 Lüks Villa Tasarımcısı! Üstten ev stilini seç veya dokunarak mobilya yerleştir!'
          : '🏠 Lüks Villa Tasarımcısı! Üstten ev stilini seç veya mobilya yerleştir (R: Döndür).'
      );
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
      this.editorTouchMode = 'place';
      this.camYaw = 0.45;
      this.camPitch = 0.78;
      this.camDist = 22;
      this.notify(
        this.isTouch
          ? '🧱 Parkur İnşa Modu! Dokunarak blok koy, alttan yüksekliği ayarla, OYNA ile hemen test et!'
          : '🧱 Parkur İnşa Modu! Tıkla blok koy, Q/E ile yükseklik değiştir, OYNA ile hemen test et!'
      );
    }

    this.emitState();
  }

  // ===================== PORTAL ADVENTURE WORLDS =====================

  private snapCamera() {
    const focus = this.playerPos.clone().add(new THREE.Vector3(0, 1.6, 0));
    const horiz = Math.cos(this.camPitch) * this.camDist;
    this.camera.position.set(
      focus.x + Math.sin(this.camYaw) * horiz,
      focus.y + Math.sin(this.camPitch) * this.camDist,
      focus.z + Math.cos(this.camYaw) * horiz
    );
    this.camera.lookAt(focus);
  }

  public enterAdventure(id: AdventureWorldId) {
    if (this.cctvFeed) this.setCctvFeed(null);
    if (this.photoMode) this.setPhotoMode(false);
    if (this.mode !== 'plaza') this.setMode('plaza');
    this.setVehicle('none', true);
    if (this.avatarConfig.umbrellaMode) this.toggleUmbrellaTransform();

    const w = this.adventure.activate(id);
    this.mode = 'adventure';
    this.house.setEditMode(false);
    this.parkour.setBuildMode(false);
    this.world.group.visible = false;
    this.house.group.visible = false;
    this.parkour.group.visible = false;

    this.advPrevWeather = this.weather.currentWeather;
    if (this.weather.currentWeather !== 'sunny') this.weather.setWeather('sunny');

    if (w.autoVehicle) this.setVehicle(w.autoVehicle, true);

    this.playerPos.copy(w.spawnLocal).add(ADVENTURE_ORIGIN);
    this.playerPos.y += 0.2;
    this.playerVelY = 0;
    this.grounded = true;
    this.playerRotY = Math.PI; // face -Z
    this.camYaw = 0;
    this.camPitch = w.autoVehicle ? 0.38 : 0.45;
    this.camDist = w.autoVehicle ? 10.5 : 11;
    this.playerAvatar.root.position.copy(this.playerPos);
    this.playerAvatar.root.rotation.y = this.playerRotY;
    this.playerVehicle.root.position.copy(this.playerPos);
    this.playerVehicle.root.rotation.y = this.playerRotY;
    this.playerPet.root.position.set(this.playerPos.x + 1.4, this.playerPos.y, this.playerPos.z + 1.1);
    this.snapCamera();

    sound.slideWhoosh();
    sound.magicSparkle();
    this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.4, 0)), w.accent, 30, true);
    this.notify(`${w.icon} ${w.label} dünyasına ışınlandın! ${w.tagline}`);
    w.start(this.advCtx);
    this.emitState();
  }

  public restartAdventure() {
    const w = this.adventure.active;
    if (!w || this.mode !== 'adventure') return;
    this.playerPos.copy(w.spawnLocal).add(ADVENTURE_ORIGIN);
    this.playerPos.y += 0.2;
    this.playerVelY = 0;
    this.playerRotY = Math.PI;
    this.camYaw = 0;
    this.playerAvatar.root.position.copy(this.playerPos);
    this.playerAvatar.root.rotation.y = this.playerRotY;
    this.playerVehicle.root.position.copy(this.playerPos);
    this.playerVehicle.root.rotation.y = this.playerRotY;
    this.snapCamera();
    sound.click();
    w.start(this.advCtx);
    this.emitState();
  }

  /** Leave the current world and walk back out of its town gate. */
  public exitAdventure() {
    if (this.mode !== 'adventure') return;
    this.setMode('plaza');
  }

  private leaveAdventure(returnToTown: boolean) {
    const slot = this.adventure.activeSlot;
    this.adventure.deactivate();
    this.world.group.visible = true;
    this.house.group.visible = true;
    this.parkour.group.visible = true;
    if (this.currentVehicle !== 'none') this.setVehicle('none', true);
    if (this.weather.currentWeather !== this.advPrevWeather) this.weather.setWeather(this.advPrevWeather);

    if (returnToTown && slot) {
      this.adventure.disarm(slot.id);
      this.playerPos.copy(slot.returnPos);
      this.playerRotY = slot.returnRotY;
      // Angle camera ~40 deg to the side so the glowing portal gate sits heroically beside the player without occluding them
      this.camYaw = slot.returnRotY + Math.PI + 0.72;
      this.camPitch = 0.4;
      this.camDist = 11.5;
      this.playerVelY = 0;
      this.grounded = true;
      this.playerAvatar.root.position.copy(this.playerPos);
      this.playerAvatar.root.rotation.y = this.playerRotY;
      this.playerPet.root.position.set(this.playerPos.x + 1.3, this.playerPos.y, this.playerPos.z);
      this.snapCamera();
      sound.slideWhoosh();
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.4, 0)), slot.accent, 24, true);
      this.notify(`🏙️ ${slot.icon} ${slot.label} dünyasından kasabaya döndün!`);
    } else if (!returnToTown && this.playerPos.z > 1000) {
      this.playerPos.set(22, 0.16, 0);
    }
  }

  /** Teleports in front of a portal gate in town (from the Map). */
  public teleportToPortal(id: AdventureWorldId) {
    const slot = PORTAL_SLOTS.find((s) => s.id === id);
    if (!slot) return;
    if (this.mode !== 'plaza') this.setMode('plaza');
    if (this.currentVehicle !== 'none') this.setVehicle('none', true);
    this.adventure.disarm(id);
    // Stand ~7m in front of the gate, facing it
    const dir = new THREE.Vector3(slot.returnPos.x - slot.gatePos.x, 0, slot.returnPos.z - slot.gatePos.z).normalize();
    this.playerPos.set(slot.gatePos.x + dir.x * 7.5, 0.16, slot.gatePos.z + dir.z * 7.5);
    this.playerRotY = slot.returnRotY + Math.PI;
    this.camYaw = slot.returnRotY;
    this.camPitch = 0.32;
    this.camDist = 12;
    this.playerVelY = 0;
    this.playerAvatar.root.position.copy(this.playerPos);
    this.playerPet.root.position.set(this.playerPos.x + 1.3, this.playerPos.y, this.playerPos.z);
    this.snapCamera();
    this.notify(`🌀 ${slot.icon} ${slot.label} portalının önündesin — kapıdan içeri yürü!`);
    this.emitState();
  }

  public getAdventureHud(): WorldHudInfo | null {
    return this.mode === 'adventure' && this.adventure.active ? this.adventure.active.getHud() : null;
  }

  public setVehicle(v: VehicleId, silent = false) {
    const advVehicleOk = this.mode === 'adventure' && this.adventure.active?.autoVehicle === v;
    if (this.mode !== 'plaza' && v !== 'none' && !advVehicleOk) {
      this.setMode('plaza');
    }
    this.currentVehicle = v;
    this.playerVehicle.setVehicle(v, this.avatarConfig.vehicleColor || null);
    this.avatarConfig = { ...this.avatarConfig, vehicle: v };
    this.net.sendAvatar(this.avatarConfig);
    if (!silent) {
      if (v === 'none') {
        this.notify('🚶 Araçtan indin.');
      } else {
        const meta = VEHICLE_CATALOG.find((x) => x.id === v);
        sound.horn();
        this.notify(
          this.isTouch
            ? `${meta?.icon || '🚗'} ${meta?.label || 'Araç'} çağırıldı! Sağdaki Turbo ve Korna butonlarını dene!`
            : `${meta?.icon || '🚗'} ${meta?.label || 'Araç'} çağırıldı! Turbo için [T], korna için [H] bas!`
        );
      }
    }
    this.emitState();
  }

  public setVehicleColor(hex: string | null) {
    const clean = hex || undefined;
    this.avatarConfig = { ...this.avatarConfig, vehicleColor: clean };
    this.playerVehicle.setColor(hex || null);
    this.saveProfile();
    this.net.sendAvatar(this.avatarConfig);
    sound.click();
    if (this.currentVehicle !== 'none') {
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.4, 0)), hex || '#ffd23f', 12);
    }
    this.notify(hex ? '🎨 Araç boyası canlı olarak güncellendi!' : '🎨 Araç orijinal rengine döndü!');
    this.emitState();
  }

  public triggerTurboBoost() {
    if ((this.mode !== 'plaza' && this.mode !== 'adventure') || this.currentVehicle === 'none') return;
    const now = performance.now();
    if (now < this.turboCooldownUntil) {
      const rem = Math.ceil((this.turboCooldownUntil - now) / 1000);
      this.notify(`🔥 Turbo doluyor (${rem} sn)...`);
      return;
    }
    this.turboUntil = now + 3500;
    this.turboCooldownUntil = now + 7000;
    sound.turboBoost();
    const exhaust = this.playerVehicle
      .getExhaustLocalOffset()
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), this.playerRotY)
      .add(this.playerPos);
    const burstCol = this.currentVehicle === 'cyber_car' ? '#38bdf8' : '#ff6b00';
    this.spawnBurst(exhaust, burstCol, 16, this.currentVehicle === 'gold_limo');
    this.notify('🚀 TURBO BOOST! Tam gaz!');
    this.emitState();
  }

  public honkHorn() {
    sound.horn();
    this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.2, 0)), '#ffd23f', 8);
  }

  public undoHouse() {
    if (this.house.undo()) {
      sound.deleteBlock();
      this.notify('↩️ Son villa değişikliği geri alındı!');
      this.emitState();
    }
  }

  public loadHousePreset(presetId: HousePresetId) {
    this.house.loadPreset(presetId);
    const meta = HOUSE_PRESETS[presetId];
    sound.victory();
    this.spawnBurst(HOME_CENTER.clone().add(new THREE.Vector3(0, 2.4, 0)), meta.accent, 28, true);
    this.notify(`${meta.toast} (↩️ Geri Al ile dönebilirsin)`);
    this.emitState();
  }

  public loadHousePartyPreset() {
    this.loadHousePreset('party');
  }

  public resetHouse() {
    this.house.resetToStarter();
    sound.placeBlock();
    this.notify('🏠 Başlangıç evi geri yüklendi!');
    this.emitState();
  }

  public undoParkour() {
    if (this.parkour.undo()) {
      sound.deleteBlock();
      this.notify('↩️ Son parkur bloğu geri alındı!');
      this.emitState();
    }
  }

  public resetParkour() {
    this.parkour.resetToStarter();
    sound.placeBlock();
    this.notify('🌈 Hazır Gökkuşağı Parkuru yüklendi!');
    this.emitState();
  }

  public setVillaStyle(style: VillaStyleId) {
    this.world.houses.mountPlayerVilla(style);
    this.world.updateVillaSignStyle(style);
    this.house.setVillaStyle(this.world.houses.currentPlayerStyle);
    const meta = VILLA_STYLE_CATALOG.find((x) => x.id === style);
    sound.victory();
    this.spawnBurst(HOME_CENTER.clone().add(new THREE.Vector3(0, 3.5, 0)), '#ffd23f', 26, true);
    this.notify(`${meta?.icon || '🏠'} ${meta?.label || 'Yeni Villa'} arsana kuruldu!`);
    this.checkStoryTrigger({ type: 'set_villa', style });
    this.emitState();
  }

  public setTimePreset(preset: TimePreset) {
    this.atmosphere.setPreset(preset);
    const labels: Record<TimePreset, string> = {
      day: '☀️ Güneşli Sabah!',
      sunset: '🌅 Altın Gün Batımı! Sokak lambaları yanıyor...',
      night: this.isTouch
        ? '🌙 Yıldızlı Gece! El fenerini ve araç farlarını dene!'
        : '🌙 Yıldızlı Gece! Fenerini (F) ve araç farlarını dene!'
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
      this.notify(
        this.isTouch
          ? '🎒 Eşya alındı! Sağdaki Kullan butonuna basarak dene!'
          : '🎒 Eşya alındı! Kullanmak için [F] tuşuna veya aşağıdaki butona bas!'
      );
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
      this.needs.apply({ hunger: 35, happiness: 10 });
      this.playerAvatar.showChat('🍕 Mmm! Sıcacık nefis pizza!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.5, 0)), '#ff8c42', 14);
    } else if (item === 'skateboard') {
      this.triggerJump();
      this.playerAvatar.triggerKickflip();
      this.needs.apply({ happiness: 10, energy: -2 });
      this.playerAvatar.showChat('🛹 360° Kickflip Ollie!');
    } else if (item === 'guitar') {
      sound.guitarChord();
      this.needs.apply({ happiness: 22 });
      this.playerAvatar.playEmote('dance', 2.4);
      this.playerAvatar.showChat('🎸 🎵 Rock & Roll zamanı!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.8, 0)), '#9b6bff', 16, true);
      this.world.reactNpcs(this.playerPos, 'guitar');
    } else if (item === 'medkit') {
      sound.healChime();
      this.needs.apply({ energy: 35, hygiene: 15 });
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
      this.needs.apply({ hunger: 22, happiness: 18, energy: 10 });
      this.speedBoostUntil = performance.now() + 10000;
      this.playerAvatar.showChat('🍦 Ohh buz gibi! Süper hız!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#ff7aa2', 16, true);
    } else if (item === 'diamond') {
      sound.secretReveal();
      this.needs.apply({ happiness: 18 });
      this.playerAvatar.playEmote('cheer', 2.4);
      this.playerAvatar.showChat('💎 Gizli Hazine Elması bende!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.8, 0)), '#38f0ff', 28, true);
    } else if (item === 'stroller') {
      sound.petHappy();
      this.needs.apply({ happiness: 16 });
      this.playerAvatar.showChat('🛒 Bebek arabasıyla kasaba turu! 🍼');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.2, 0)), '#ff7eb6', 14);
    } else if (item === 'baby') {
      sound.healChime();
      this.needs.apply({ happiness: 22 });
      this.playerAvatar.playEmote('heart', 2.0);
      this.playerAvatar.showChat('👶 Ninni minik bebeğim, şşşt... 🍼');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#fbcfe8', 16);
    } else if (item === 'food_tray') {
      sound.munch();
      this.needs.apply({ hunger: 40, happiness: 16, energy: 12 });
      this.playerAvatar.showChat('🍔 Sıcacık Burger & Patates servisi!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#fb923c', 18);
      this.world.reactNpcs(this.playerPos, 'guitar');
    } else if (item === 'wand') {
      sound.magicSparkle();
      this.needs.apply({ happiness: 24 });
      this.jumpBoostUntil = performance.now() + 9000;
      this.playerAvatar.playEmote('cheer', 2.2);
      this.playerAvatar.showChat('🪄 Abra Kadabra! Sihir zamanı! ✨');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.8, 0)), '#ffd23f', 26, true);
    } else if (item === 'syringe') {
      sound.healChime();
      this.needs.apply({ energy: 45, hygiene: 25 });
      this.speedBoostUntil = performance.now() + 8000;
      this.playerAvatar.showChat('💉 Aşı bitti! Hiç acımadı, süper enerji!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#38f0c8', 20);
      this.world.reactNpcs(this.playerPos, 'medkit');
    } else if (item === 'money_bag') {
      sound.star();
      this.needs.apply({ happiness: 20 });
      this.playerAvatar.playEmote('cheer', 2.0);
      this.playerAvatar.showChat('💰 Altın yağmuru başlıyor!!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.9, 0)), '#facc15', 30);
    } else if (item === 'cctv_tablet') {
      this.setCctvFeed('villa_front');
    }

    this.checkStoryTrigger({ type: 'use_item', itemId: item });
    this.emitState();
  }

  public interactNearestStation() {
    const st = this.nearestStation;
    if (!st) return;

    // --- 2-STORY LUXURY VILLA INTERACTIONS ---
    if (st.kind === 'villa') {
      if (st.id === 'villa_doorbell') {
        this.ringVillaDoorbell();
      } else if (st.id === 'villa_bed') {
        sound.healChime();
        this.needs.apply({ energy: 100, happiness: 18 });
        this.playerAvatar.playEmote('heart', 2.0);
        this.playerAvatar.showChat('🛏️ Ohh mis gibi dinlendim! Enerji %100!');
        this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.5, 0)), '#f472b6', 18);
        this.notify('🛏️ Yatakta & Bebek Odasında dinlendin — Enerji %100!');
      } else if (st.id === 'villa_tv') {
        sound.click();
        this.needs.apply({ happiness: 18, energy: 12 });
        const ch = this.world.houses.cycleTvChannel();
        this.notify(`📺 Kanal değişti: ${ch}`);
        if (this.world.houses.tvChannel === 3) {
          sound.pianoMelody();
          this.playerAvatar.playEmote('dance', 3.5);
          this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2, 0)), '#ff5d9e', 22, true);
        }
      } else if (st.id === 'villa_fireplace') {
        sound.click();
        this.needs.apply({ energy: 15, happiness: 12 });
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
        this.needs.apply({ hunger: 25 });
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
        this.needs.apply({ happiness: 25 });
        this.playerAvatar.playEmote('dance', 2.4);
        this.playerAvatar.showChat('🎹 🎵 Neşeli piyano melodisi!');
        this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.9, 0)), '#ffd23f', 18, true);
      } else if (st.id === 'villa_gamer') {
        sound.arcadeWin();
        this.needs.apply({ happiness: 30, energy: -4 });
        this.world.houses.triggerRgbParty();
        this.addStars(10);
        this.playerAvatar.playEmote('cheer', 2.2);
        this.playerAvatar.showChat('🎮 Yüksek Skor! RGB Modu Açık!');
        this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.8, 0)), '#a855f7', 24, true);
        this.notify('🎮 RGB Oyuncu Masasında bölümü geçtin! (+10 ⭐)');
      } else if (st.id === 'villa_jacuzzi') {
        sound.waterSplash();
        this.needs.apply({ hygiene: 100, happiness: 20, energy: 15 });
        this.playerAvatar.playEmote('cheer', 2.5);
        this.playerAvatar.showChat('🛁 Köpüklü Jakuzi harika! Temizlik %100!');
        this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.5, 0)), '#7dd3fc', 28);
        this.notify('🛁 Renkli baloncuklar fışkırdı — Temizlik %100!');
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
        this.needs.apply({ happiness: 35 });
        this.addStars(25);
        this.equipItem('diamond');
        this.playerAvatar.playEmote('cheer', 3.5);
        this.playerAvatar.showChat('💎 GİZLİ ELMAS HAZİNESİNİ BULDUM!');
        this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.2, 0)), '#38f0ff', 48, true);
        this.notify(`🕵️ ${this.avatarConfig.name} villanın gizli hazinesini buldu! (+25 ⭐ + 💎 Gizli Elmas)`);
      } else if (st.id === 'villa_telescope') {
        sound.ufoHover();
        this.needs.apply({ happiness: 20 });
        this.world.houses.summonUfo();
        this.playerAvatar.showChat('🔭 GÖKYÜZÜNDE UFO VAR!! 🛸');
        this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.0, 0)), '#4cd97b', 20);
        this.notify('🛸 Teleskopla gökyüzünde ışıklı bir UFO keşfettin! Yukarı bak!');
      } else if (st.id === 'villa_slide') {
        this.slideActive = true;
        this.slideT = 0;
        this.needs.apply({ hygiene: 45, happiness: 25 });
        sound.slideWhoosh();
        this.playerAvatar.playEmote('cheer', 2.0);
        this.playerAvatar.showChat('🌊 VİUUUU! HAVUZA KAYIYORUM!');
        this.addStars(5);
      }
      this.checkStoryTrigger({ type: 'interact_station', stationId: st.id });
      this.emitState();
      return;
    }

    if (st.id === 'hosp_xray') {
      sound.xrayScan();
      this.needs.apply({ hygiene: 20, happiness: 10 });
      this.world.interiors.triggerXrayFx();
      this.playerAvatar.showChat('🦴 Röntgen tamam! %100 süper sağlıklı!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#22d3ee', 20);
      this.notify('🦴 Röntgen taraması yapıldı — kalp atışları mükemmel!');
    } else if (st.id === 'hosp_bed') {
      sound.healChime();
      this.needs.apply({ energy: 65, hygiene: 25 });
      this.jumpBoostUntil = performance.now() + 12000;
      this.addStars(5);
      this.playerAvatar.playEmote('cheer', 2.0);
      this.playerAvatar.showChat('💚 Harika hissediyorum!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#4cd97b', 22);
      this.notify('🛏️ Dinlendin ve iyileştin! (+5 ⭐ + Enerji!)');
    } else if (st.id === 'hosp_bell') {
      sound.bellDing();
      this.world.interiors.triggerHospitalAlarm();
      this.playerAvatar.showChat('🚨 Doktor acil servise bekleniyor!');
      this.notify('🚨 Acil durum ışığı yandı!');
    } else if (st.id === 'pol_mugshot') {
      sound.cameraShutter();
      this.needs.apply({ happiness: 15 });
      const funnyCrimes = [
        '📸 SUÇ: ÇOK FAZLA PİZZA YEMEK!',
        '📸 SUÇ: HIZLI KAYKAY SÜRMEK!',
        '📸 SUÇ: ÇOK TATLI PET SAHİPLENMEK!',
        '📸 SUÇ: OKULDA YARAMAZLIK YAPMAK!'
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
      this.needs.apply({ hunger: 30, happiness: 10 });
      this.addStars(5);
      this.equipItem('pizza');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.4, 0)), '#ff8c42', 20);
      this.notify('🍕 Taş fırından sıcacık pizza eline geldi! (+5 ⭐)');
    } else if (st.id === 'piz_icecream') {
      sound.star();
      this.needs.apply({ hunger: 20, happiness: 15 });
      this.speedBoostUntil = performance.now() + 10000;
      this.equipItem('icecream');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.4, 0)), '#ff7aa2', 20, true);
      this.notify('🍦 Dondurma & Milkshake alındı! 10 sn hızlandın!');
    } else if (st.id === 'piz_bell') {
      sound.bellDing();
      this.needs.apply({ happiness: 12 });
      this.addStars(5);
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.5, 0)), '#ffd23f', 24, true);
      this.playerAvatar.showChat('🔔 Ding! Sipariş hazır!');
      this.notify('🔔 Ding! Müşteri çok memnun! (+5 ⭐)');
    } else if (st.id === 'sch_board') {
      sound.star();
      this.needs.apply({ happiness: 16 });
      const lesson = this.world.interiors.triggerSchoolLesson();
      this.addStars(5);
      this.playerAvatar.showChat(`📚 Yeni Ders: ${lesson}!`);
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.8, 0)), '#4cd97b', 18);
      this.notify(`👩‍🏫 Akıllı Tahta güncellendi: ${lesson} (+5 ⭐)`);
    } else if (st.id === 'sch_bell') {
      sound.schoolBell();
      this.needs.apply({ happiness: 18 });
      this.world.interiors.triggerSchoolBell();
      this.playerAvatar.playEmote('cheer', 2.2);
      this.playerAvatar.showChat('🔔 ZİİİL ÇALDI! TENEFFÜS ZAMANI!!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.0, 0)), '#fbbf24', 24, true);
      this.notify('🔔 Okul zili çaldı — Teneffüs başladı!');
    } else if (st.id === 'sch_prank') {
      sound.trampoline();
      this.needs.apply({ happiness: 26 });
      this.world.interiors.triggerSchoolPrank();
      this.playerAvatar.playEmote('backflip', 1.2);
      this.playerAvatar.showChat('🤡 Hahaha! Öğretmen şaşkına döndü! 😜');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.0, 0)), '#ff2a6d', 30, true);
      this.notify('🤡 Yaramazlık Şakası patladı! Her yer konfeti!');
    } else if (st.id === 'mkt_cashier') {
      sound.cashRegister();
      this.needs.apply({ happiness: 15 });
      this.world.interiors.triggerMarketRegister();
      this.addStars(5);
      this.playerAvatar.showChat('💳 Kasa: Biiip! Teşekkürler, yine bekleriz!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#10b981', 18);
      this.notify('💳 Süpermarket Kasası: Müşteri ödemesi alındı! (+5 ⭐)');
    } else if (st.id === 'mkt_bakery') {
      sound.ovenSizzle();
      this.needs.apply({ hunger: 32, happiness: 16 });
      this.world.interiors.triggerDonutOven();
      this.addStars(5);
      this.playerAvatar.showChat('🍩 Sıcacık pembe donutlar fırından çıktı!');
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#ff5d9e', 24, true);
      this.notify('🍩 Çılgın Fırıncı Donut Fırını: Taze donutlar hazır! (+5 ⭐)');
    } else if (st.id === 'mkt_shelf') {
      sound.munch();
      this.needs.apply({ hunger: 28, happiness: 14 });
      this.equipItem('food_tray');
      this.notify('🍔 Fast-Food Tepsisi (Burger + Patates + İçecek) eline geldi!');
    }

    this.checkStoryTrigger({ type: 'interact_station', stationId: st.id });
    this.emitState();
  }

  public teleportToPlace(place: 'square' | 'house' | 'hospital' | 'police' | 'school' | 'pizza' | 'bank' | 'petpark' | 'parkour') {
    if (place === 'parkour') {
      this.setMode('parkour_play');
      return;
    }
    if (this.mode !== 'plaza') this.setMode('plaza');
    if (this.currentVehicle !== 'none' && ['house', 'hospital', 'police', 'pizza', 'petpark', 'school', 'bank'].includes(place)) {
      this.setVehicle('none', true);
    }

    const map: Record<string, { pos: THREE.Vector3; rotY: number; camYaw: number; msg: string }> = {
      square: { pos: new THREE.Vector3(TOWN_CENTER.x, 0.16, 11), rotY: Math.PI, camYaw: 0, msg: '⛲ Kasaba Meydanına ışınlandın!' },
      house: { pos: new THREE.Vector3(-23.2, 0.16, 0), rotY: -Math.PI / 2, camYaw: Math.PI / 2, msg: '👑 2 Katlı Villanın kapısındasın — içeri yürü ve üst kata çık!' },
      hospital: { pos: new THREE.Vector3(HOSPITAL_POS.x, 0.16, HOSPITAL_POS.z + 8.5), rotY: Math.PI, camYaw: 0, msg: '🏥 Hastane kapısındasın — içeri yürü!' },
      police: { pos: new THREE.Vector3(POLICE_POS.x, 0.16, POLICE_POS.z + 8.5), rotY: Math.PI, camYaw: 0, msg: '🚓 Polis Merkezi kapısındasın — içeri yürü!' },
      school: { pos: new THREE.Vector3(SCHOOL_POS.x, 0.16, SCHOOL_POS.z + 8.5), rotY: Math.PI, camYaw: 0, msg: '🏫 Piko Okulu kapısındasın — içeri gir ve dersi başlat!' },
      pizza: { pos: new THREE.Vector3(PIZZA_POS.x, 0.16, PIZZA_POS.z - 8.5), rotY: 0, camYaw: Math.PI, msg: '🍕 Pizza & Kafe kapısındasın — içeri yürü!' },
      bank: { pos: new THREE.Vector3(BANK_POS.x, 0.16, BANK_POS.z - 9.0), rotY: 0, camYaw: Math.PI, msg: '🛒 Mini Market & Fırın kapısındasın — içeri gir!' },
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
      this.grounded = true;
      this.playerAvatar.root.position.copy(this.playerPos);
      this.playerAvatar.root.rotation.y = this.playerRotY;
      this.playerPet.root.position.set(this.playerPos.x + 1.3, this.playerPos.y, this.playerPos.z);

      // Snap camera immediately behind player so cross-town teleports face the doorway on frame 1!
      const focus = this.playerPos.clone().add(new THREE.Vector3(0, 1.6, 0));
      const horiz = Math.cos(this.camPitch) * this.camDist;
      this.camera.position.set(
        focus.x + Math.sin(this.camYaw) * horiz,
        focus.y + Math.sin(this.camPitch) * this.camDist,
        focus.z + Math.cos(this.camYaw) * horiz
      );
      this.camera.lookAt(focus);

      this.notify(target.msg);
      this.emitState();
    }
  }

  public teleportToPetPark() {
    this.teleportToPlace('petpark');
  }

  public getMapPlaceMetrics(): Record<TeleportPlaceId | 'parkour', { distMeters: number; isHere: boolean }> {
    const coords: Record<TeleportPlaceId | 'parkour', THREE.Vector3> = {
      square: TOWN_CENTER,
      house: HOME_CENTER,
      school: SCHOOL_POS,
      bank: BANK_POS,
      hospital: HOSPITAL_POS,
      police: POLICE_POS,
      pizza: PIZZA_POS,
      petpark: PET_PARK_CENTER,
      parkour: PORTAL_CENTER
    };

    const inParkour = this.mode === 'parkour_play' || this.mode === 'parkour_build' || this.mode === 'adventure';
    let activeKey: TeleportPlaceId | 'parkour' | null = null;
    if (this.mode === 'adventure') {
      activeKey = null;
    } else if (inParkour) {
      activeKey = 'parkour';
    } else if (this.mode === 'house_edit' || this.world.houses.isInsideVilla) {
      activeKey = 'house';
    } else if (this.world.interiors.activeBuildingId) {
      const bid = this.world.interiors.activeBuildingId;
      activeKey = bid === 'market' ? 'bank' : (bid as TeleportPlaceId);
    }

    const out = {} as Record<TeleportPlaceId | 'parkour', { distMeters: number; isHere: boolean }>;
    let nearestKey: TeleportPlaceId | 'parkour' | null = null;
    let nearestDist = Infinity;

    for (const key of Object.keys(coords) as (TeleportPlaceId | 'parkour')[]) {
      const pos = coords[key];
      const d = inParkour ? (key === 'parkour' ? 0 : -1) : Math.round(Math.hypot(this.playerPos.x - pos.x, this.playerPos.z - pos.z));
      out[key] = { distMeters: d, isHere: false };
      if (!inParkour && d < nearestDist) {
        nearestDist = d;
        nearestKey = key;
      }
    }

    if (!activeKey && nearestKey && nearestDist <= 16) {
      activeKey = nearestKey;
    }
    if (activeKey && out[activeKey]) {
      out[activeKey].isHere = true;
    }
    return out;
  }

  public randomizeAvatar() {
    const pick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const hairPalette = ['#C8A2FF', '#F472B6', '#5C3D2E', '#1E1E24', '#FFD23F', '#38BDF8', '#FFFFFF'];
    const unlockedHats = HAT_CATALOG.filter((h) => h.cost === 0 || this.unlockedIds.has(h.id));
    const unlockedBacks = BACK_CATALOG.filter((b) => b.cost === 0 || this.unlockedIds.has(b.id));
    const shirt = pick(CLOTHING_SWATCHES);
    const pantsPool = CLOTHING_SWATCHES.filter((c) => c !== shirt);
    const pants = pick(pantsPool.length > 0 ? pantsPool : CLOTHING_SWATCHES);
    const faces: FaceEmotionId[] = ['normal', 'happy', 'star', 'heart'];

    this.updateAvatar({
      skinColor: pick(SKIN_SWATCHES),
      shirtColor: shirt,
      pantsColor: pants,
      hairColor: pick(hairPalette),
      hairStyle: Math.random() < 0.55 ? 'space_buns' : 'short',
      glasses: Math.random() < 0.35,
      bubblegum: Math.random() < 0.3,
      hat: pick(unlockedHats).id,
      back: pick(unlockedBacks).id,
      faceEmotion: pick(faces),
      umbrellaMode: false
    });
    sound.magicSparkle();
    this.playerAvatar.playEmote('cheer', 1.6);
    this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.8, 0)), '#ffd23f', 24, true);
    this.notify('🎲 Sürpriz kombin hazır!');
  }

  public commandPetTrick(trick: PetTrickId) {
    this.playerPet.performTrick(trick);
    this.needs.apply({ happiness: 6 });
    const name = this.petConfig.name || 'Petin';
    const petTop = this.playerPet.root.position.clone().add(new THREE.Vector3(0, 0.9, 0));

    if (trick === 'jump') {
      sound.jump();
      this.spawnBurst(petTop, '#4cd97b', 14);
      this.notify(`🦘 ${name} süper bir zıplayış yaptı!`);
    } else if (trick === 'spin') {
      sound.trampoline();
      this.spawnBurst(petTop, '#ff5d9e', 18, true);
      this.notify(`🌀 ${name} harika bir takla attı!`);
    } else if (trick === 'find_star') {
      const now = performance.now();
      const cooldownMs = 15000;
      if (now - this.lastPetStarFindAt >= cooldownMs) {
        this.lastPetStarFindAt = now;
        this.addStars(5);
        sound.star();
        this.spawnBurst(petTop, '#ffd23f', 22, true);
        this.notify(`⭐ ${name} gizli bir yıldız buldu! (+5 ⭐)`);
      } else {
        const rem = Math.ceil((cooldownMs - (now - this.lastPetStarFindAt)) / 1000);
        sound.petHappy();
        this.spawnBurst(petTop, '#fde047', 10);
        this.notify(`⭐ ${name} etrafı kokladı! (${rem} sn sonra yeni yıldız)`);
      }
    }
    this.emitState();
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
    this.needs.apply({ happiness: 22 });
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
    this.playerAvatar.setLabelsVisible(!enabled);
    for (const ent of this.remotePlayers.values()) {
      ent.avatar.setLabelsVisible(!enabled);
    }
    for (const npc of this.world.npcs) {
      npc.avatar.setLabelsVisible(!enabled);
    }
    if (enabled) {
      // Automatically swing camera to face the character's FRONT (smiling face + pet)!
      this.camYaw = this.playerRotY;
      this.camDist = 4.6;
      this.camPitch = 0.16;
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
    const filename = `PikoHaven_Foto_${Date.now()}.png`;
    const triggerDownload = () => {
      try {
        const dataUrl = this.renderer.domElement.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = filename;
        a.click();
        this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.2, 0)), '#ffffff', 16);
        this.notify('📸 Harika poz! Fotoğraf kaydedildi!');
      } catch {
        this.notify('📸 Flaş patladı!');
      }
    };

    if (
      this.isMobile &&
      typeof navigator.share === 'function' &&
      typeof this.renderer.domElement.toBlob === 'function'
    ) {
      this.renderer.domElement.toBlob(async (blob) => {
        if (!blob) {
          triggerDownload();
          return;
        }
        try {
          const file = new File([blob], filename, { type: 'image/png' });
          const shareData: ShareData = { files: [file], title: 'PikoHaven RP' };
          if (!navigator.canShare || navigator.canShare(shareData)) {
            await navigator.share(shareData);
            this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.2, 0)), '#ffffff', 16);
            this.notify('📸 Harika poz! Fotoğraf paylaşıldı!');
            return;
          }
        } catch (err) {
          if ((err as DOMException)?.name === 'AbortError') return;
        }
        triggerDownload();
      }, 'image/png');
      return;
    }

    triggerDownload();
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

  public setWeather(w: WeatherId) {
    this.weather.setWeather(w);
    const msgs: Record<WeatherId, string> = {
      sunny: '☀️ Hava açtı — Güneşli Brookhaven günü!',
      snow: '❄️ Kar Yağışı başladı! Kış havası harika!',
      rain: '🌧️ Yağmur yağıyor! Eve veya kafeye sığınabilirsin!',
      tornado: '🌪️ DİKKAT! Kasaba Tornadosu çıktı! Rüzgârda uçabilir veya villaya saklanabilirsin!'
    };
    this.notify(msgs[w]);
    this.emitState();
  }

  public setCctvFeed(feed: CctvFeedId | null) {
    if (feed && this.photoMode) this.setPhotoMode(false);
    if (feed && this.mode !== 'plaza') this.setMode('plaza');
    this.cctvFeed = feed;
    this.camera.fov = feed ? CCTV_FEEDS[feed].fov : 56;
    this.camera.updateProjectionMatrix();
    sound.click();
    if (feed) {
      this.checkStoryTrigger({ type: 'open_cctv' });
      this.notify(`📹 Canlı Güvenlik Kamerası: ${CCTV_FEEDS[feed].label}`);
    }
    this.emitState();
  }

  public toggleFrontDoorLock() {
    this.world.houses.frontDoorLocked = !this.world.houses.frontDoorLocked;
    const locked = this.world.houses.frontDoorLocked;
    sound.lockToggle(locked);
    this.notify(locked ? '🔒 Villa Ön Kapısı KİLİTLENDİ! Dışarıdan kimse giremez!' : '🔓 Villa Ön Kapısı AÇILDI!');
    this.emitState();
  }

  public ringVillaDoorbell() {
    this.world.houses.doorbellRingingUntil = performance.now() + 4800;
    sound.doorbell();
    const doorPos = this.world.houses.localToWorld(1.72, -5.8, 1.5);
    this.spawnBurst(doorPos, '#ffd23f', 16);
    this.notify('🔔 DİNG-DONG! Villa kapısında biri zili çaldı!');
    this.emitState();
  }

  public setAvatarAge(age: AvatarAgeId) {
    this.updateAvatar({ age });
    const spec = AVATAR_AGE_CATALOG.find((a) => a.id === age);
    sound.click();
    this.notify(`${spec?.icon || '🧑'} Boyut değişti: ${spec?.label || age}!`);
  }

  public setFaceEmotion(emotion: FaceEmotionId) {
    this.updateAvatar({ faceEmotion: emotion });
    sound.chatPop();
    this.checkStoryTrigger({ type: 'set_face', emotion });
  }

  public applyRolePreset(roleId: Exclude<RpRoleId, 'none'>, teleport = false) {
    const preset = RP_ROLE_CATALOG.find((r) => r.id === roleId);
    if (!preset) return;
    this.avatarConfig = {
      ...this.avatarConfig,
      ...preset.outfit,
      age: preset.defaultAge,
      faceEmotion: preset.defaultFace,
      heldItem: preset.heldItem,
      roleId: preset.id,
      roleTitle: `${preset.icon} ${preset.label}`,
      umbrellaMode: false
    };
    this.playerAvatar.rebuild(this.avatarConfig);
    this.saveProfile();
    this.net.sendAvatar(this.avatarConfig);
    sound.victory();
    this.playerAvatar.playEmote('cheer', 1.8);
    this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.8, 0)), preset.badgeColor, 26, true);
    if (teleport) {
      this.teleportToPlace(preset.recommendedPlace);
    }
    this.notify(`${preset.icon} Rol seçildi: ${preset.label}! ${preset.tagline}`);
    this.checkStoryTrigger({ type: 'equip_role', roleId });
    this.emitState();
  }

  public clearRole() {
    this.updateAvatar({ roleId: 'none', roleTitle: '' });
    sound.click();
    this.notify('🎭 Rol temizlendi — serbest moddasın!');
  }

  public speakRoleLine(index: number) {
    const role = RP_ROLE_CATALOG.find((r) => r.id === this.avatarConfig.roleId);
    if (!role) return;
    const line = role.quickLines[index];
    if (!line) return;
    this.playerAvatar.showChat(line);
    this.pushChatHistory(this.avatarConfig.name || 'Ben', line);
    this.needs.apply({ happiness: 5 });
    sound.chatPop();
    this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.9, 0)), role.badgeColor, 10);
  }

  public startStory(scenarioId: RpStoryScenario['id']) {
    const sc = RP_STORY_SCENARIOS.find((s) => s.id === scenarioId);
    if (!sc) return;
    this.activeStory = { scenarioId: sc.id, stepIndex: 0, completed: false };
    this.applyRolePreset(sc.starterRole, false);
    this.teleportToPlace(sc.starterPlace);
    this.notify(`${sc.icon} Hikaye Başladı: ${sc.title}! İlk görevi tamamla!`);
    this.emitState();
  }

  public stopStory() {
    this.activeStory = null;
    this.emitState();
  }

  private checkStoryTrigger(ev: StoryTrigger) {
    if (!this.activeStory || this.activeStory.completed) return;
    const sc = RP_STORY_SCENARIOS.find((s) => s.id === this.activeStory!.scenarioId);
    if (!sc) return;
    const step = sc.steps[this.activeStory.stepIndex];
    if (!step) return;
    const t = step.trigger;
    let matched = false;
    if (t.type === ev.type) {
      if (t.type === 'open_cctv') matched = true;
      else if (t.type === 'equip_role' && ev.type === 'equip_role') matched = t.roleId === ev.roleId;
      else if (t.type === 'set_face' && ev.type === 'set_face') matched = t.emotion === ev.emotion;
      else if (t.type === 'use_item' && ev.type === 'use_item') matched = t.itemId === ev.itemId;
      else if (t.type === 'interact_station' && ev.type === 'interact_station') matched = t.stationId === ev.stationId;
      else if (t.type === 'set_villa' && ev.type === 'set_villa') matched = t.style === ev.style;
      else if (t.type === 'emote' && ev.type === 'emote') matched = t.emote === ev.emote;
    }
    if (!matched) return;

    this.activeStory.stepIndex += 1;
    if (this.activeStory.stepIndex >= sc.steps.length) {
      this.activeStory.completed = true;
      const firstWin = !this.completedStoryIds.has(sc.id);
      this.completedStoryIds.add(sc.id);
      if (firstWin) this.addStars(sc.rewardStars);
      sound.victory();
      this.playerAvatar.playEmote('cheer', 3.0);
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.2, 0)), '#ffd23f', 42, true);
      this.notify(
        firstWin
          ? `🏆 HİKAYE TAMAMLANDI: ${sc.title}! (+${sc.rewardStars} ⭐)`
          : `🏆 ${sc.title} hikayesini tekrar tamamladın!`
      );
    } else {
      sound.star();
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.0, 0)), '#4cd97b', 18);
      const nextStep = sc.steps[this.activeStory.stepIndex];
      this.notify(`✅ Görev tamam! Sırada: ${nextStep.label}`);
    }
    this.emitState();
  }

  public triggerEmote(emote: EmoteType) {
    this.playerAvatar.playEmote(emote, emote === 'backflip' ? 1.2 : 2.6);
    this.needs.apply({ happiness: 8 });
    this.net.sendEmote(emote);
    sound.chatPop();
    if (emote === 'heart' || emote === 'cheer' || emote === 'backflip') {
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.0, 0)), '#ff5d9e', 16, emote === 'backflip');
    }
    this.checkStoryTrigger({ type: 'emote', emote });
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
      const mesh = new THREE.Mesh(this.particleGeo, this.getParticleMat(col));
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
    const now = performance.now();
    this.onStateChange?.({
      mode: this.mode,
      stars: this.stars,
      avatar: { ...this.avatarConfig },
      pet: { ...this.petConfig },
      vehicle: this.currentVehicle,
      turboActive: this.currentVehicle !== 'none' && now < this.turboUntil,
      turboReady: now >= this.turboCooldownUntil,
      villaStyle: this.world.houses.currentPlayerStyle,
      houseItemCount: this.house.itemCount,
      houseCanUndo: this.house.canUndo,
      heldItem: this.avatarConfig.heldItem || 'none',
      flashlightOn: Boolean(this.avatarConfig.flashlightOn),
      timePreset: this.atmosphere.getCurrentPreset(),
      autoCycle: this.atmosphere.autoCycle,
      weather: this.weather.currentWeather,
      needs: this.needs.getSnapshot(),
      cctvFeed: this.cctvFeed,
      frontDoorLocked: this.world.houses.frontDoorLocked,
      doorbellRinging: now < this.world.houses.doorbellRingingUntil,
      activeStory: this.activeStory ? { ...this.activeStory } : null,
      completedStoryIds: Array.from(this.completedStoryIds),
      activeBuildingName: this.world.interiors.activeBuildingName || this.world.houses.activeFloorLabel,
      nearestStation: this.nearestStation
        ? { id: this.nearestStation.id, icon: this.nearestStation.icon, label: this.nearestStation.label }
        : null,
      online: this.net.connected,
      connectionMode: this.net.connectionMode,
      playerCount: this.net.playerCount,
      graphicsQuality: this.graphicsQuality,
      resolvedQuality: this.resolvedQuality,
      editorTouchMode: this.editorTouchMode,
      isTouch: this.isTouch,
      parkourTime: this.parkour.elapsedSec,
      parkourBestTime: this.parkour.currentBestSec,
      parkourFinished: this.parkour.finished,
      parkourTheme: this.parkour.activeTheme,
      parkourBlockCount: this.parkour.blockCount,
      parkourCanUndo: this.parkour.canUndo,
      photoMode: this.photoMode,
      buildY: this.parkour.buildY,
      unlockedIds: Array.from(this.unlockedIds),
      claimedAiIndices: Array.from(this.claimedAiChallenges),
      chatHistory: this.chatHistory,
      adventure:
        this.mode === 'adventure' && this.adventure.active
          ? {
              id: this.adventure.active.id,
              label: this.adventure.active.label,
              icon: this.adventure.active.icon,
              accent: this.adventure.active.accent,
              hud: this.adventure.active.getHud()
            }
          : null,
      clearedWorlds: this.adventure.clearedIds
    });
  }

  private updatePlayerMovement(dt: number) {
    if (this.mode === 'house_edit' || this.mode === 'parkour_build' || this.cctvFeed !== null) {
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

    const rawLen = Math.hypot(moveX, moveZ);
    const isMoving = rawLen > 0.08;

    if (isMoving) {
      moveX /= rawLen;
      moveZ /= rawLen;
      const sin = Math.sin(this.camYaw);
      const cos = Math.cos(this.camYaw);
      const worldX = moveX * cos + moveZ * sin;
      const worldZ = -moveX * sin + moveZ * cos;

      const vMeta = VEHICLE_CATALOG.find((x) => x.id === this.currentVehicle);
      const inAdv = this.mode === 'adventure' && this.adventure.active;
      let speed = (this.mode === 'plaza' || inAdv) && vMeta ? vMeta.speed : 8.6;
      if (this.currentVehicle === 'none' && this.avatarConfig.heldItem === 'skateboard' && !inAdv) {
        speed = 13.4;
      }
      if (inAdv && this.currentVehicle === 'none') {
        speed *= this.adventure.active!.speedMul;
      }
      if (this.currentVehicle !== 'none' && performance.now() < this.turboUntil) {
        speed *= 1.55;
      }
      if (performance.now() < this.speedBoostUntil) {
        speed *= 1.25;
      }
      if (this.needs.state.wellbeingBoost) {
        speed *= 1.1;
      }

      const analogScale = Math.min(1, rawLen);
      const sprintBonus = rawLen >= 0.92 && this.currentVehicle === 'none' ? 1.06 : 1.0;
      const effectiveSpeed = speed * (0.35 + 0.65 * analogScale) * sprintBonus;

      this.playerPos.x += worldX * effectiveSpeed * dt;
      this.playerPos.z += worldZ * effectiveSpeed * dt;
      this.playerRotY = Math.atan2(worldX, worldZ);
    }

    // Gravity (portal worlds may use low gravity, e.g. the Moon Base!)
    const gMul = this.mode === 'adventure' && this.adventure.active ? this.adventure.active.gravityMul : 1;
    this.playerVelY -= 24.5 * gMul * dt;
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

      // Walk into one of the 8 Road-End Portal Gates -> Enter a magical mini-world!
      const gateHit = this.adventure.checkTownGates(this.playerPos);
      if (gateHit) {
        this.enterAdventure(gateHit.id);
        return;
      }
    } else if (this.mode === 'adventure' && this.adventure.active) {
      const w = this.adventure.active;
      const local = this.advTmpLocal.copy(this.playerPos).sub(ADVENTURE_ORIGIN);
      w.resolveCollisions(local, this.currentVehicle === 'none' ? 0.45 : 1.35);
      const res = w.resolveGround(local, this.playerVelY, this.advCtx);

      if (res.carryX) local.x += res.carryX;
      if (res.carryZ) local.z += res.carryZ;

      if (res.respawn || local.y < -12) {
        local.copy(w.getRespawn());
        local.y += 0.3;
        this.playerVelY = 0;
        this.grounded = false;
        this.coyoteTimer = 0;
        sound.waterSplash();
      } else if (res.launchVelY) {
        this.playerVelY = res.launchVelY;
        this.grounded = false;
        this.coyoteTimer = 0;
      } else if (res.groundY !== null && this.playerVelY <= 0.5 && local.y <= res.groundY + 0.08 && local.y >= res.groundY - 0.9) {
        local.y += (res.groundY - local.y) * Math.min(1, dt * 26);
        if (Math.abs(local.y - res.groundY) < 0.04) local.y = res.groundY;
        this.playerVelY = 0;
        this.grounded = true;
      } else {
        this.grounded = false;
      }

      this.playerPos.copy(local).add(ADVENTURE_ORIGIN);
      w.update(dt, local, this.advCtx);

      if (this.adventure.isAtExit(local)) {
        this.exitAdventure();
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
          const rec = this.parkour.recordFinishTime(timeSec);
          sound.victory();
          this.addStars(25);
          this.playerAvatar.playEmote('cheer', 3.5);
          this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 2.2, 0)), '#ff5d9e', rec.isNewRecord ? 56 : 42, true);
          this.notify(
            rec.isNewRecord
              ? `🏆 YENİ REKOR! ${timeSec.toFixed(1)} sn! (+25 ⭐)`
              : `🏆 Bitti: ${timeSec.toFixed(1)} sn (En İyi: ${rec.bestSec.toFixed(1)} sn) (+25 ⭐)`
          );
          this.emitState();
        },
        onFall: () => {
          this.playerPos.copy(this.parkour.checkpointPos);
          this.playerVelY = 0;
          this.grounded = false;
          this.coyoteTimer = 0;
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

    if (this.grounded) {
      this.coyoteTimer = 0.12;
    } else if (this.playerVelY > 0.5) {
      this.coyoteTimer = 0;
    } else if (this.coyoteTimer > 0) {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    const inCar = this.currentVehicle !== 'none' && this.currentVehicle !== 'scooter';
    const isTurbo = this.currentVehicle !== 'none' && performance.now() < this.turboUntil;
    this.playerAvatar.root.position.copy(this.playerPos);
    this.playerAvatar.root.position.y += this.playerVehicle.getDriverSeatY();
    this.playerAvatar.root.rotation.y = this.playerRotY;
    this.playerAvatar.update(dt, isMoving, !this.grounded, inCar);

    this.playerVehicle.root.position.copy(this.playerPos);
    this.playerVehicle.root.rotation.y = this.playerRotY;
    this.playerVehicle.update(dt, isMoving, isTurbo);

    if (isTurbo) {
      this.turboFlameTimer += dt;
      if (this.turboFlameTimer >= 0.045) {
        this.turboFlameTimer = 0;
        const exhaust = this.playerVehicle
          .getExhaustLocalOffset()
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), this.playerRotY)
          .add(this.playerPos);
        const flameColors =
          this.currentVehicle === 'cyber_car'
            ? ['#38bdf8', '#e879f9']
            : this.currentVehicle === 'gold_limo'
              ? ['#ffd23f', '#ff5d9e']
              : ['#ff5500', '#ffd23f'];
        for (let i = 0; i < 2; i++) {
          const mesh = new THREE.Mesh(
            this.particleGeo,
            this.getParticleMat(flameColors[i % flameColors.length])
          );
          mesh.position.copy(exhaust);
          mesh.position.x += (Math.random() - 0.5) * 0.35;
          this.scene.add(mesh);
          this.particles.push({
            mesh,
            vel: new THREE.Vector3(
              -Math.sin(this.playerRotY) * (4.5 + Math.random() * 2),
              1.2 + Math.random() * 1.4,
              -Math.cos(this.playerRotY) * (4.5 + Math.random() * 2)
            ),
            life: 0.36
          });
        }
      }
    }

    this.playerPet.update(dt, this.playerPos);

    const isOutdoors = !this.world.interiors.activeBuildingId && !this.world.houses.isInsideVilla;
    const tornadoRes = this.weather.applyTornadoForces(dt, this.playerPos, this.mode === 'plaza' && isOutdoors, () => {
      this.playerVelY = Math.max(this.playerVelY, 13.2);
      this.grounded = false;
      sound.trampoline();
      this.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.5, 0)), '#38bdf8', 22, true);
      this.playerAvatar.showChat('🌪️ VİUUU! Tornado beni havaya uçurdu!!');
    });
    this.tornadoShake = tornadoRes.shake;

    const needsChanged = this.needs.update(dt, {
      mode: this.mode,
      paused: this.photoMode || this.cctvFeed !== null,
      isMoving,
      isOutdoors,
      inPool: this.world.houses.isPlayerInPool(this.playerPos),
      weather: this.weather.currentWeather,
      onLowNeed: (_need, msg) => {
        this.playerAvatar.showChat(msg);
        this.notify(msg);
      }
    });
    if (needsChanged) this.emitState();

    this.net.sendMove(this.playerPos.x, this.playerPos.y, this.playerPos.z, this.playerRotY, isMoving, !this.grounded, this.mode);
  }

  private updateCamera(dt: number) {
    // Live CCTV Security Camera Feed Mode (zero double-render overhead!)
    if (this.cctvFeed !== null) {
      const def = CCTV_FEEDS[this.cctvFeed];
      this.camera.position.copy(def.pos);
      this.tmpCamDir.copy(def.lookAt).sub(def.pos);
      const sweep = Math.sin(performance.now() * 0.001 * def.panSpeed) * def.panAmp;
      this.tmpCamDir.applyAxisAngle(this.tmpAxisY, sweep);
      this.tmpCamFocus.copy(def.pos).add(this.tmpCamDir);
      this.camera.lookAt(this.tmpCamFocus);
      return;
    }

    this.tmpCamFocus.set(this.playerPos.x, this.playerPos.y + 1.6, this.playerPos.z);
    let targetDist = this.camDist;
    let targetPitch = this.camPitch;

    if (this.mode === 'house_edit') {
      this.tmpCamFocus.set(HOME_CENTER.x - 1.5, HOME_CENTER.y + 0.48, HOME_CENTER.z + 1.2);
    } else if (this.mode === 'parkour_build') {
      this.tmpCamFocus.set(PARKOUR_ORIGIN.x, PARKOUR_ORIGIN.y + this.parkour.buildY, PARKOUR_ORIGIN.z - 16);
    } else if (this.mode === 'plaza' && this.world.houses.isOnRearBalcony) {
      // Unobstructed panoramic framing for 2F Rear Balcony (Telescope + Water Slide + Pool!)
      targetDist = Math.min(this.camDist, 10.5);
      targetPitch = Math.max(this.camPitch, 0.72);
    } else if (this.mode === 'plaza' && (this.world.interiors.activeBuildingId || this.world.houses.isInsideVilla)) {
      // Smooth cozy interior camera framing for both Town Buildings & 2-Story Villa!
      targetDist = Math.min(this.camDist, this.world.houses.isInsideVilla ? 9.5 : 8.2);
      targetPitch = Math.max(this.camPitch, 0.64);
    }

    if (this.mode === 'adventure' && this.currentVehicle !== 'none' && this.camPointers.size === 0) {
      const desiredYaw = this.playerRotY + Math.PI;
      const delta = Math.atan2(Math.sin(desiredYaw - this.camYaw), Math.cos(desiredYaw - this.camYaw));
      this.camYaw += delta * (1 - Math.exp(-3.5 * dt));
    }

    const horiz = Math.cos(targetPitch) * targetDist;
    this.tmpCamDesired.set(
      this.tmpCamFocus.x + Math.sin(this.camYaw) * horiz,
      this.tmpCamFocus.y + Math.sin(targetPitch) * targetDist,
      this.tmpCamFocus.z + Math.cos(this.camYaw) * horiz
    );

    const smooth = 1 - Math.exp(-7.5 * dt);
    this.camera.position.lerp(this.tmpCamDesired, smooth);
    if (this.tornadoShake > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * this.tornadoShake;
      this.camera.position.y += (Math.random() - 0.5) * this.tornadoShake;
    }
    this.camera.lookAt(this.tmpCamFocus);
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
    if (this.paused || this.contextLost) {
      this.rafId = 0;
      return;
    }
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());

    const tex = getTownTextures();
    const inAdventure = this.mode === 'adventure';
    const isIndoors = inAdventure || Boolean(this.world.interiors.activeBuildingId || this.world.houses.isInsideVilla);
    const cctvOutdoor = this.cctvFeed === 'villa_front' || this.cctvFeed === 'town_square' || this.cctvFeed === 'school';
    this.weather.update(dt, this.playerPos, !isIndoors || cctvOutdoor, (w) => {
      if (this.mode !== 'adventure') this.setWeather(w);
    });
    this.atmosphere.update(
      dt,
      this.playerPos,
      this.world.streetLamps,
      tex.windowMat,
      isIndoors,
      this.weather.mod
    );
    const nf = this.atmosphere.nightFactor;

    if (!inAdventure) {
      this.world.update(dt, this.playerPos, nf, this.mode === 'house_edit', this.cctvFeed === 'villa_vault');
      this.house.update(dt);
      this.parkour.update(dt);
    }
    this.adventure.update(dt, nf, this.playerPos, inAdventure);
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
    const nowMs = performance.now();
    const bellActive = nowMs < this.world.houses.doorbellRingingUntil;
    const turboPhase: 'ready' | 'active' | 'cooldown' =
      this.currentVehicle !== 'none' && nowMs < this.turboUntil
        ? 'active'
        : nowMs < this.turboCooldownUntil
          ? 'cooldown'
          : 'ready';
    if (
      stId !== this.lastStationId ||
      bName !== this.lastBuildingName ||
      curPreset !== this.lastPresetSent ||
      bellActive !== this.lastDoorbellState ||
      turboPhase !== this.lastTurboPhase
    ) {
      this.lastStationId = stId;
      this.lastBuildingName = bName;
      this.lastPresetSent = curPreset;
      this.lastDoorbellState = bellActive;
      this.lastTurboPhase = turboPhase;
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

    // Update editor placement ghosts (mouse hover only so touchscreens don't show stale floating ghosts)
    if (this.mode === 'house_edit' || this.mode === 'parkour_build') {
      if (this.lastPointerWasMouse) {
        this.raycaster.setFromCamera(this.pointer, this.camera);
        this.house.updateGhostFromRay(this.raycaster, this.mode === 'house_edit');
        this.parkour.updateGhostFromRay(this.raycaster, this.mode === 'parkour_build');
      } else {
        this.house.updateGhostFromRay(this.raycaster, false);
        this.parkour.updateGhostFromRay(this.raycaster, false);
      }
    }

    this.updateParticles(dt);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  };
}
