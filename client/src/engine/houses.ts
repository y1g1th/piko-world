import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  getTownPlot,
  type PlotSnapshot,
  type TownPlotDef,
  type ValidPlotId,
  type VillaStyleId
} from '../../../shared/types';
import { buildGoldMansionTemplate } from './goldMansion';
import { applyVillaUpgrades, updateVillaUpgrades, type VillaUpgradeAnimHandles } from './villaUpgrades';

export type { VillaStyleId };

export const VILLA_STYLE_CATALOG: { id: VillaStyleId; label: string; icon: string; url: string }[] = [
  { id: 'gold', label: 'Altın Malikâne (2K)', icon: '👑', url: '/models/brookhaven_gold_mansion.glb' },
  { id: 'modern', label: 'Modern Villa (2K)', icon: '🏢', url: '/models/brookhaven_modern_villa.glb' },
  { id: 'galakxy', label: 'Galakxy Kromi (2K)', icon: '💜', url: '/models/brookhaven_galakxy_villa.glb' },
  { id: 'craftsman', label: 'Coquette Banliyö', icon: '🏡', url: '/models/brookhaven_suburban_craftsman.glb' },
  { id: 'mansion', label: 'Kraliyet Malikânesi', icon: '🏛️', url: '/models/brookhaven_luxury_mansion.glb' }
];

export interface VillaStation {
  id: string;
  floor: 1 | 2;
  bx: number;
  by: number;
  bz: number;
  radius: number;
  icon: string;
  label: string;
  ringMesh?: THREE.Mesh;
}

interface LocalWall {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  floor: 0 | 1 | 2;
  doorId?: 'front' | 'secret';
}

interface LoadedInstance {
  root: THREE.Group;
  floor2Nodes: THREE.Object3D[];
  rearWall2FNodes: THREE.Object3D[];
  topRoofNodes: THREE.Object3D[];
  frontWall1FNodes: THREE.Object3D[];
  glowMats: THREE.MeshStandardMaterial[];
  windowGlowMats: THREE.MeshStandardMaterial[];
  frontDoorL: THREE.Object3D | null;
  frontDoorR: THREE.Object3D | null;
  fridgeDoor: THREE.Object3D | null;
  secretShelfNodes: { obj: THREE.Object3D; baseZ: number }[];
  tvScreen: THREE.Mesh | null;
  fireFlame: THREE.Object3D | null;
  rgbStripMat: THREE.MeshStandardMaterial | null;
  diamondObj: THREE.Object3D | null;
  upgradeHandles: VillaUpgradeAnimHandles | null;
}

interface PlotInstanceEntry {
  style: VillaStyleId;
  instance: LoadedInstance;
  locked: boolean;
  ownerName: string;
  ownerSessionId: string;
  isLocal: boolean;
  isDemo: boolean;
}

const DEMO_NEIGHBOR_PLOTS: ReadonlyArray<{ plotId: ValidPlotId; style: VillaStyleId }> = [
  { plotId: 2, style: 'craftsman' },
  { plotId: 3, style: 'mansion' },
  { plotId: 4, style: 'galakxy' }
];

const STYLE_STORAGE_KEY = 'piko_world_villa_style_v1';

export class BlenderHouseManager {
  public readonly group = new THREE.Group();
  public readonly activePlotGroup = new THREE.Group();
  private loader = new GLTFLoader();
  private templates = new Map<VillaStyleId, THREE.Group>();

  public currentPlayerStyle: VillaStyleId;
  private activeStyle: VillaStyleId;
  public localPlotId: ValidPlotId = 1;
  public activePlotId: ValidPlotId = 1;
  public readonly villaOrigin: THREE.Vector3;
  public villaRotY: number;

  private plotInstances = new Map<ValidPlotId, PlotInstanceEntry>();
  private activeInstance: LoadedInstance | null = null;
  private lastSyncPlots: PlotSnapshot[] | null = null;
  private lastLocalSessionId = '';
  private templatesReady = false;
  private lastForceEditCutaway = false;

  // 3-State Cutaway with Hysteresis
  public isInsideVilla = false;
  public isOnRearBalcony = false;
  public viewFloor: 1 | 2 = 1;
  public activeFloorLabel = '';

  // Interactive Door & Secret States
  public frontDoorOpenT = 0;
  public frontDoorLocked = false;
  public doorbellRingingUntil = 0;
  public secretOpen = false;
  public secretOpenT = 0;
  public fridgeOpenUntil = 0;
  public fireplaceOn = true;
  public tvChannel = 0; // 0: Kedi TV, 1: Uzaylı Haber, 2: Gizemli Gölge, 3: Disko Partisi
  public rgbPartyUntil = 0;
  public secretDiscovered = false;

  private lockLedMat: THREE.MeshStandardMaterial;
  private doorbellLedMat: THREE.MeshStandardMaterial;
  private twoStoryDoorHardware = new THREE.Group();

  // Live Animated Smart TV CanvasTexture (throttled to ~15 FPS for 60 FPS game loop)
  private tvCanvas: HTMLCanvasElement;
  private tvCtx: CanvasRenderingContext2D;
  private tvTexture: THREE.CanvasTexture;
  private tvScreenMat: THREE.MeshStandardMaterial;
  private tvLastDraw = 0;

  // Flying 3D UFO summoned by 2nd-floor Telescope!
  private ufoGroup: THREE.Group;
  private ufoActiveUntil = 0;
  private ufoAngle = 0;

  // Interior Warm PointLight (follows player floor inside villa, 0 shadows -> fast!)
  private villaLight = new THREE.PointLight('#fff4e0', 0, 24, 1.4);

  // All 12 Interactive Stations inside the 2-Story Luxury Mansion (Blender local coords)
  public readonly stations: VillaStation[] = [
    { id: 'villa_doorbell', floor: 1, bx: 1.85, by: -6.2, bz: 0.42, radius: 2.2, icon: '🔔', label: 'Kapı Zilini Çal!' },
    { id: 'villa_tv', floor: 1, bx: -5.4, by: 0.0, bz: 0.42, radius: 2.3, icon: '📺', label: 'TV Kanalı Değiştir' },
    { id: 'villa_fireplace', floor: 1, bx: -5.6, by: -1.6, bz: 0.42, radius: 2.0, icon: '🔥', label: 'Şömine & Gizli İpucu' },
    { id: 'villa_fridge', floor: 1, bx: 5.4, by: -4.2, bz: 0.42, radius: 2.2, icon: '🧊', label: 'Sürpriz Buzdolabı!' },
    { id: 'villa_bed', floor: 2, bx: -0.25, by: -3.5, bz: 3.88, radius: 2.3, icon: '🛏️', label: 'Dinlen & Bebek Odası (Enerji %100)' },
    { id: 'villa_piano', floor: 2, bx: -3.6, by: -3.2, bz: 3.88, radius: 2.2, icon: '🎹', label: 'Işıklı Piyano Çal!' },
    { id: 'villa_gamer', floor: 2, bx: -5.1, by: 1.6, bz: 3.88, radius: 2.3, icon: '🎮', label: 'RGB Oyun Oyna! (+10 ⭐)' },
    { id: 'villa_jacuzzi', floor: 2, bx: -4.3, by: 4.1, bz: 3.88, radius: 2.3, icon: '🛁', label: 'Köpüklü Jakuzi Keyfi!' },
    { id: 'villa_bookshelf', floor: 2, bx: 1.1, by: 0.0, bz: 3.88, radius: 2.3, icon: '📚', label: 'Gizli Kırmızı Kitabı Çek!' },
    { id: 'villa_safe', floor: 2, bx: 4.8, by: -0.8, bz: 3.88, radius: 2.6, icon: '💎', label: 'Altın Kasa & Gizli Elmas! (+25 ⭐)' },
    { id: 'villa_telescope', floor: 2, bx: -3.2, by: 6.8, bz: 3.88, radius: 2.3, icon: '🔭', label: 'Teleskopla UFO Ara!' },
    { id: 'villa_slide', floor: 2, bx: 1.85, by: 7.5, bz: 3.88, radius: 2.2, icon: '🌊', label: 'Havuza Kaydıraktan Kay! (+5 ⭐)' }
  ];

  // Exact Floor-Filtered Wall & Door Colliders (Blender local coordinates!)
  private readonly walls: LocalWall[] = [
    // --- FLOOR 1 EXTERIOR WALLS (Z < 2.6) ---
    // Left wall (West X=-7.4) & Right wall (East X=+7.4)
    { minX: -7.7, maxX: -7.1, minY: -5.6, maxY: 5.6, floor: 1 },
    { minX: 7.1, maxX: 7.7, minY: -5.6, maxY: 5.6, floor: 1 },
    // Front wall (-Y=-5.4) split around Double Entry Doorway X:[-1.45, +1.45]
    { minX: -7.6, maxX: -1.45, minY: -5.7, maxY: -5.1, floor: 1 },
    { minX: 1.45, maxX: 7.6, minY: -5.7, maxY: -5.1, floor: 1 },
    { minX: -1.45, maxX: 1.45, minY: -5.65, maxY: -5.15, floor: 1, doorId: 'front' },
    // Back wall (+Y=+5.4) split around Backyard Pool Doorway X:[-1.3, +1.3]
    { minX: -7.6, maxX: -1.35, minY: 5.1, maxY: 5.7, floor: 1 },
    { minX: 1.35, maxX: 7.6, minY: 5.1, maxY: 5.7, floor: 1 },

    // --- FLOOR 2 EXTERIOR WALLS, RAILINGS & SECRET VAULT WALL (Z >= 2.6) ---
    { minX: -7.7, maxX: -7.1, minY: -5.6, maxY: 5.6, floor: 2 },
    { minX: 7.1, maxX: 7.7, minY: -5.6, maxY: 5.6, floor: 2 },
    // 2F Front wall (-Y=-5.4)
    { minX: -7.6, maxX: 7.6, minY: -5.7, maxY: -5.1, floor: 2 },
    // 2F Back wall (+Y=+5.4) split around Rear Balcony Walkway X:[-1.85, +0.55] (seals stairwell corner!)
    { minX: -7.6, maxX: -1.85, minY: 5.1, maxY: 5.7, floor: 2 },
    { minX: 0.55, maxX: 7.6, minY: 5.1, maxY: 5.7, floor: 2 },
    // Stairwell Glass Railing guard upstairs — extends all the way to East wall (Y=+3.1, X:+0.55..+7.4)
    { minX: 0.55, maxX: 7.4, minY: 2.95, maxY: 3.32, floor: 2 },
    // East stairwell rim guard (prevents dropping off SlabEastStrip into stair hole!)
    { minX: 5.95, maxX: 6.25, minY: 3.15, maxY: 5.35, floor: 2 },
    // Secret Spy Vault Divider Wall (X=+2.1) split around Secret Sliding Bookshelf Y:[-1.12, +1.12]
    { minX: 1.85, maxX: 2.35, minY: -5.5, maxY: -1.12, floor: 2 },
    { minX: 1.85, maxX: 2.35, minY: 1.12, maxY: 3.15, floor: 2 },
    { minX: 1.85, maxX: 2.35, minY: -1.12, maxY: 1.12, floor: 2, doorId: 'secret' },
    // Rear Balcony Glass Railings + Water Slide Safety Gate (bypassed by [E] slide ride or jump!)
    { minX: -5.6, maxX: -5.3, minY: 5.3, maxY: 8.5, floor: 2 },
    { minX: 3.7, maxX: 4.0, minY: 5.3, maxY: 8.5, floor: 2 },
    { minX: -5.6, maxX: 1.15, minY: 8.15, maxY: 8.55, floor: 2 },
    { minX: 1.15, maxX: 2.55, minY: 8.15, maxY: 8.55, floor: 2 },
    { minX: 2.55, maxX: 4.0, minY: 8.15, maxY: 8.55, floor: 2 }
  ];

  // Craftsman (`craftsman`): Living interior bx[-6.7..+3.1], by[-3.9..+4.9], front door bx[-3.0..-0.6], solid garage bx >= +3.2
  private readonly craftsmanWalls: LocalWall[] = [
    { minX: -7.05, maxX: -6.55, minY: -4.15, maxY: 5.15, floor: 1 },
    // Solid opaque garage block (prevents walking through garage wall from inside or outside)
    { minX: 3.15, maxX: 8.65, minY: -4.2, maxY: 5.15, floor: 1 },
    // Front wall (by = -3.9) split around real front door bx ∈ [-3.0, -0.6]
    { minX: -7.05, maxX: -3.0, minY: -4.15, maxY: -3.65, floor: 1 },
    { minX: -0.6, maxX: 3.25, minY: -4.15, maxY: -3.65, floor: 1 },
    { minX: -3.0, maxX: -0.6, minY: -4.1, maxY: -3.7, floor: 1, doorId: 'front' },
    // Back wall (by = +4.9)
    { minX: -7.05, maxX: 3.25, minY: 4.7, maxY: 5.15, floor: 1 }
  ];

  // Mansion (`mansion`): Front wall at by = -4.25 with front door bx ∈ [-1.5, +1.5]
  private readonly mansionWalls: LocalWall[] = [
    { minX: -7.7, maxX: -7.1, minY: -4.55, maxY: 5.6, floor: 1 },
    { minX: 7.1, maxX: 7.7, minY: -4.55, maxY: 5.6, floor: 1 },
    { minX: -7.6, maxX: -1.5, minY: -4.55, maxY: -3.95, floor: 1 },
    { minX: 1.5, maxX: 7.6, minY: -4.55, maxY: -3.95, floor: 1 },
    { minX: -1.5, maxX: 1.5, minY: -4.5, maxY: -4.0, floor: 1, doorId: 'front' },
    { minX: -7.6, maxX: -1.35, minY: 5.1, maxY: 5.7, floor: 1 },
    { minX: 1.35, maxX: 7.6, minY: 5.1, maxY: 5.7, floor: 1 }
  ];

  private animTime = 0;

  constructor(_playerLotPos?: THREE.Vector3) {
    const initialPlot = getTownPlot(1);
    this.villaOrigin = new THREE.Vector3(initialPlot.origin[0], initialPlot.origin[1], initialPlot.origin[2]);
    this.villaRotY = initialPlot.rotY;
    this.currentPlayerStyle = this.loadSavedStyle();
    this.activeStyle = this.currentPlayerStyle;

    // Setup Live Smart TV CanvasTexture
    this.tvCanvas = document.createElement('canvas');
    this.tvCanvas.width = 512;
    this.tvCanvas.height = 256;
    this.tvCtx = this.tvCanvas.getContext('2d')!;
    this.tvTexture = new THREE.CanvasTexture(this.tvCanvas);
    this.tvTexture.colorSpace = THREE.SRGBColorSpace;
    this.tvTexture.generateMipmaps = false;
    this.tvTexture.minFilter = THREE.LinearFilter;
    this.tvScreenMat = new THREE.MeshStandardMaterial({
      map: this.tvTexture,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: this.tvTexture,
      emissiveIntensity: 0.92,
      roughness: 0.18
    });
    this.drawTvFrame(0); // Never blank white from frame 1!

    this.group.add(this.villaLight);

    // Active plot hardware & station beacons live in glTF local coordinates inside activePlotGroup
    this.activePlotGroup.position.copy(this.villaOrigin);
    this.activePlotGroup.rotation.y = this.villaRotY;
    this.group.add(this.activePlotGroup);

    // Front Door Smart Lock LED Bar + Interactive Doorbell Button (glTF local coords, shown cleanly on 2-story villas!)
    this.lockLedMat = new THREE.MeshStandardMaterial({ color: '#22c55e', emissive: '#22c55e', emissiveIntensity: 1.4 });
    const lockBar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 0.14), this.lockLedMat);
    lockBar.position.set(0, 3.05, 5.62);
    this.twoStoryDoorHardware.add(lockBar);

    this.doorbellLedMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 1.2 });
    const bellPlate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, 0.12), new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.7 }));
    bellPlate.position.set(1.72, 1.48, 5.62);
    const bellBtn = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), this.doorbellLedMat);
    bellBtn.position.set(1.72, 1.48, 5.69);
    this.twoStoryDoorHardware.add(bellPlate, bellBtn);
    this.activePlotGroup.add(this.twoStoryDoorHardware);

    // Build Flying 3D UFO (hidden until Telescope is used!)
    this.ufoGroup = this.buildUfoMesh();
    this.ufoGroup.visible = false;
    this.group.add(this.ufoGroup);

    // Place glowing beacon rings at each Villa Station in glTF local coords (bx, bz + 0.04, -by)
    for (const st of this.stations) {
      const col = st.id === 'villa_safe' || st.id === 'villa_bookshelf' ? '#ffd23f' : st.floor === 2 ? '#a855f7' : '#38bdf8';
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.48, 0.72, 20),
        new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(st.bx, st.bz + 0.04, -st.by);
      st.ringMesh = ring;
      this.activePlotGroup.add(ring);
    }

    this.syncStationsForStyle(this.activeStyle);
    this.preloadAll();
  }

  public getLocalPlotDef(): TownPlotDef {
    return getTownPlot(this.localPlotId);
  }

  public getActivePlotDef(): TownPlotDef {
    return getTownPlot(this.activePlotId);
  }

  private getFloor1Y(): number {
    return this.activeStyle === 'craftsman' ? this.villaOrigin.y + 0.58 : this.villaOrigin.y + 0.415;
  }

  private getFrontDoorCenter(): { bx: number; by: number } {
    if (this.activeStyle === 'craftsman') return { bx: -1.8, by: -3.9 };
    if (this.activeStyle === 'mansion') return { bx: 0, by: -4.25 };
    return { bx: 0, by: -5.4 };
  }

  private getActiveWalls(): LocalWall[] {
    if (this.activeStyle === 'craftsman') return this.craftsmanWalls;
    if (this.activeStyle === 'mansion') return this.mansionWalls;
    return this.walls;
  }

  private syncStationsForStyle(style: VillaStyleId) {
    const floor1Bz = style === 'craftsman' ? 0.58 : 0.42;
    for (const st of this.stations) {
      if (st.id === 'villa_bed') {
        if (style === 'modern' || style === 'galakxy') {
          st.bx = -4.4;
          st.by = -2.1;
        } else {
          st.bx = -0.25;
          st.by = -3.5;
        }
        st.bz = 3.88;
      } else if (st.id === 'villa_doorbell') {
        if (style === 'craftsman') {
          st.bx = -0.3;
          st.by = -4.6;
        } else if (style === 'mansion') {
          st.bx = 1.85;
          st.by = -4.95;
        } else {
          st.bx = 1.85;
          st.by = -6.2;
        }
        st.bz = floor1Bz;
      } else if (st.id === 'villa_tv') {
        st.bx = style === 'craftsman' ? -5.1 : -5.4;
        st.by = style === 'craftsman' ? 0.35 : 0.0;
        st.bz = floor1Bz;
      } else if (st.id === 'villa_fireplace') {
        st.bx = style === 'craftsman' ? -5.0 : -5.6;
        st.by = style === 'craftsman' ? -1.75 : -1.6;
        st.bz = floor1Bz;
      } else if (st.id === 'villa_fridge') {
        if (style === 'craftsman') {
          st.bx = 1.45;
          st.by = -2.75;
        } else if (style === 'mansion') {
          st.bx = 5.35;
          st.by = -3.2;
        } else {
          st.bx = 5.4;
          st.by = -4.2;
        }
        st.bz = floor1Bz;
      }
      if (st.ringMesh) {
        st.ringMesh.position.set(st.bx, st.bz + 0.04, -st.by);
      }
    }
  }

  // Exact orthonormal 2D rotation between Blender local (bx, by, bz) and Three.js world (wx, wy, wz) for any plot rotY
  public worldToLocal(wx: number, wy: number, wz: number): { bx: number; by: number; bz: number } {
    const dx = wx - this.villaOrigin.x;
    const dz = wz - this.villaOrigin.z;
    const c = Math.cos(this.villaRotY);
    const s = Math.sin(this.villaRotY);
    return { bx: dx * c - dz * s, by: -(dx * s + dz * c), bz: wy - this.villaOrigin.y };
  }

  public localToWorld(bx: number, by: number, bz: number): THREE.Vector3 {
    const c = Math.cos(this.villaRotY);
    const s = Math.sin(this.villaRotY);
    return new THREE.Vector3(
      this.villaOrigin.x + bx * c - by * s,
      this.villaOrigin.y + bz,
      this.villaOrigin.z - bx * s - by * c
    );
  }

  private buildUfoMesh(): THREE.Group {
    const g = new THREE.Group();
    const saucer = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 3.2, 0.75, 20),
      new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.7, roughness: 0.25 })
    );
    g.add(saucer);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1.4, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0ea5e9', emissiveIntensity: 0.9, transparent: true, opacity: 0.8 })
    );
    dome.position.y = 0.3;
    g.add(dome);
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(3.2, 11, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#4cd97b',
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    beam.position.y = -5.8;
    g.add(beam);
    return g;
  }

  public summonUfo() {
    this.ufoActiveUntil = performance.now() + 14000;
    this.ufoGroup.visible = true;
  }

  public cycleTvChannel(): string {
    this.tvChannel = (this.tvChannel + 1) % 4;
    this.drawTvFrame(this.animTime);
    const names = ['🐱 Kedi TV', '🛸 Uzaylı Son Dakika!', '👻 Gizemli Gölge', '🪩 Disko Partisi!'];
    return names[this.tvChannel];
  }

  public toggleFireplace(): boolean {
    this.fireplaceOn = !this.fireplaceOn;
    if (this.activeInstance?.fireFlame) {
      this.activeInstance.fireFlame.visible = this.fireplaceOn;
    }
    return this.fireplaceOn;
  }

  public openFridge() {
    this.fridgeOpenUntil = performance.now() + 3500;
  }

  public toggleSecretBookshelf(): boolean {
    this.secretOpen = !this.secretOpen;
    return this.secretOpen;
  }

  public triggerRgbParty() {
    this.rgbPartyUntil = performance.now() + 8000;
  }

  private loadSavedStyle(): VillaStyleId {
    try {
      const saved = localStorage.getItem(STYLE_STORAGE_KEY);
      if (saved === 'modern' || saved === 'galakxy' || saved === 'gold' || saved === 'craftsman' || saved === 'mansion') return saved;
    } catch {
      // ignore
    }
    return 'gold';
  }

  private async preloadAll() {
    // Instant procedural 2-Story Gold Luxury Mansion template (zero network delay!)
    const goldTpl = buildGoldMansionTemplate();
    this.prepareTemplate(goldTpl);
    this.templates.set('gold', goldTpl);

    // Immediately show Gold villa on local plot if selected so frame 1 is never empty
    if (this.currentPlayerStyle === 'gold') {
      this.mountPlayerVilla('gold');
    }

    await Promise.all(
      VILLA_STYLE_CATALOG.filter((entry) => entry.id !== 'gold').map(async (entry) => {
        try {
          const gltf = await this.loader.loadAsync(entry.url);
          this.prepareTemplate(gltf.scene);
          this.templates.set(entry.id, gltf.scene);
        } catch (err) {
          console.error(`[BlenderHouseManager] Failed loading ${entry.url}:`, err);
        }
      })
    );

    this.templatesReady = true;
    if (this.lastSyncPlots) {
      this.syncPlots(this.lastSyncPlots, this.lastLocalSessionId);
    } else {
      this.mountPlayerVilla(this.currentPlayerStyle);
      this.ensureDemoNeighborsForOffline();
    }
  }

  private prepareTemplate(root: THREE.Group) {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat && mat.name && !mat.name.includes('WindowGlass') && !mat.name.includes('WinGlass') && (mat.name.includes('Glass') || mat.name.includes('Pool'))) {
          mat.transparent = true;
          if (mat.name.includes('GlassRail') || mat.name.includes('ClearGlass')) mat.opacity = 0.38;
          else if (mat.name.includes('Glass')) mat.opacity = 0.48;
          mat.depthWrite = false;
        }
      }
    });
  }

  private prepareSingleStoryGlb(clone: THREE.Group) {
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();

    clone.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const name = obj.name || '';
      box.setFromObject(obj);
      box.getCenter(center);
      box.getSize(size);

      // Hide static front door slabs so our animated French double doors open cleanly!
      const isStaticDoorName = /door/i.test(name) && !/frame|trim|arch|header|molding|garage|side|transom/i.test(name);
      const isInFrontDoorway =
        !/wall|floor|porch|rail|pillar|col|garage/i.test(name) &&
        center.x > -3.1 &&
        center.x < 1.55 &&
        center.z > 3.5 &&
        center.z < 6.15 &&
        center.y > 0.35 &&
        center.y < 3.1 &&
        size.x < 3.4 &&
        size.z < 0.85;
      if (isStaticDoorName || isInFrontDoorway) {
        obj.visible = false;
        return;
      }

      // Auto-prefix roof, atrium columns & garage upper trim for clean cutaway when walking inside!
      const isGarageUpperTrim =
        /garage/i.test(name) && (/trim|roof|gable|fascia|eave|cornice|upper/i.test(name) || box.min.y >= 2.4);
      const isRoofish =
        /roof|gable|chimney|attic|ceiling|dome|pediment|dormer|upper|floor2|f2_|^AtriumCol/i.test(name) ||
        isGarageUpperTrim ||
        box.min.y >= 2.85;
      if (isRoofish && !name.startsWith('TopRoofCutaway_') && !name.startsWith('RoofCutaway_')) {
        obj.name = `TopRoofCutaway_${name}`;
      }
    });
  }

  private instantiate(style: VillaStyleId, isPlayerVilla: boolean): LoadedInstance | null {
    const tpl = this.templates.get(style);
    if (!tpl) return null;

    const clone = tpl.clone(true);
    if (style === 'craftsman' || style === 'mansion') {
      this.prepareSingleStoryGlb(clone);
    }
    const upgradeHandles = applyVillaUpgrades(style, clone, isPlayerVilla);

    const floor2Nodes: THREE.Object3D[] = [];
    const rearWall2FNodes: THREE.Object3D[] = [];
    const topRoofNodes: THREE.Object3D[] = [];
    const frontWall1FNodes: THREE.Object3D[] = [];
    const glowMats: THREE.MeshStandardMaterial[] = [];
    const windowGlowMats: THREE.MeshStandardMaterial[] = [];
    const clonedGlowMap = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    const clonedWinMap = new Map<THREE.Material, THREE.MeshStandardMaterial>();

    let frontDoorL: THREE.Object3D | null = null;
    let frontDoorR: THREE.Object3D | null = null;
    let fridgeDoor: THREE.Object3D | null = null;
    const secretShelfNodes: { obj: THREE.Object3D; baseZ: number }[] = [];
    let tvScreen: THREE.Mesh | null = null;
    let fireFlame: THREE.Object3D | null = null;
    let rgbStripMat: THREE.MeshStandardMaterial | null = null;
    let diamondObj: THREE.Object3D | null = null;

    clone.traverse((obj) => {
      const isFloor2Node = obj.name.startsWith('Floor2Cutaway_') || /^Slide_/i.test(obj.name);
      const isTopRoofNode =
        obj.name.startsWith('TopRoofCutaway_') ||
        obj.name.startsWith('RoofCutaway_') ||
        /^EntryCrown_|^AtriumCol/i.test(obj.name);

      if (isFloor2Node) {
        floor2Nodes.push(obj);
        if (
          obj.name.includes('WallBL') ||
          obj.name.includes('WallBR') ||
          obj.name.includes('WallB_') ||
          obj.name.includes('WallBack') ||
          obj.name.includes('BackWall')
        ) {
          rearWall2FNodes.push(obj);
        }
      }
      if (isTopRoofNode) {
        topRoofNodes.push(obj);
      }

      if (
        !isFloor2Node &&
        !isTopRoofNode &&
        obj.visible &&
        /WallFL|WallFR|WallF_|Wall_?Front|Front_?Wall|Living_WallF|DoorHeader|GF_Front|FrontDoor|Portal(Top|L|R)_|F1_Win_|F1_Curt|F1_KromiPorchNeon|F1_KromiScallop_|ModOak[LR]_/i.test(
          obj.name
        )
      ) {
        frontWall1FNodes.push(obj);
      }

      if (obj.name === 'Interactive_TVScreen' && (obj as THREE.Mesh).isMesh) {
        tvScreen = obj as THREE.Mesh;
        tvScreen.material = this.tvScreenMat;
      }

      if (isPlayerVilla) {
        if (obj.name === 'Interactive_FrontDoorL' || obj.name === 'Interactive_FrontDoor') frontDoorL = obj;
        else if (obj.name === 'Interactive_FrontDoorR') frontDoorR = obj;
        else if (obj.name === 'Interactive_FridgeDoor') fridgeDoor = obj;
        else if (obj.name.includes('Interactive_SecretBookshelf') || obj.name.includes('SecretBook_')) {
          secretShelfNodes.push({ obj, baseZ: obj.position.z });
        } else if (obj.name === 'Interactive_FireFlame') {
          fireFlame = obj;
        } else if (obj.name.includes('Interactive_RGBStrip') && (obj as THREE.Mesh).isMesh) {
          const m = ((obj as THREE.Mesh).material as THREE.MeshStandardMaterial).clone();
          (obj as THREE.Mesh).material = m;
          rgbStripMat = m;
        } else if (obj.name.includes('Interactive_Diamond')) {
          diamondObj = obj;
        }
      }

      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const orig = mesh.material as THREE.MeshStandardMaterial;
        if (orig && orig.name) {
          if (orig.name.includes('Glow') || orig.name.includes('LED') || orig.name.includes('Lantern')) {
            let clonedMat = clonedGlowMap.get(orig);
            if (!clonedMat) {
              clonedMat = orig.clone();
              clonedGlowMap.set(orig, clonedMat);
              glowMats.push(clonedMat);
            }
            mesh.material = clonedMat;
          } else if (
            orig.name.includes('Glass') &&
            !orig.name.includes('GlassRail') &&
            !orig.name.includes('ClearGlass')
          ) {
            let winMat = clonedWinMap.get(orig);
            if (!winMat) {
              winMat = orig.clone();
              winMat.emissive = new THREE.Color(style === 'galakxy' ? '#d896ff' : '#ffcf7a');
              winMat.emissiveIntensity = orig.name.includes('Sky') ? 0.28 : 0;
              clonedWinMap.set(orig, winMat);
              windowGlowMats.push(winMat);
            }
            mesh.material = winMat;
          }
        }
      }
    });

    return {
      root: clone,
      floor2Nodes,
      rearWall2FNodes,
      topRoofNodes,
      frontWall1FNodes,
      glowMats,
      windowGlowMats,
      frontDoorL,
      frontDoorR,
      fridgeDoor,
      secretShelfNodes,
      tvScreen,
      fireFlame,
      rgbStripMat,
      diamondObj,
      upgradeHandles
    };
  }

  private restoreExteriorVisibility(inst: LoadedInstance) {
    for (const n of inst.floor2Nodes) n.visible = true;
    for (const n of inst.rearWall2FNodes) n.visible = true;
    for (const n of inst.topRoofNodes) n.visible = true;
    for (const n of inst.frontWall1FNodes) n.visible = true;
    if (inst.frontDoorL) inst.frontDoorL.rotation.y = 0;
    if (inst.frontDoorR) inst.frontDoorR.rotation.y = 0;
    if (inst.fridgeDoor) inst.fridgeDoor.rotation.y = 0;
    for (const s of inst.secretShelfNodes) s.obj.position.z = s.baseZ;
  }

  private removePlotInstance(plotId: ValidPlotId) {
    const existing = this.plotInstances.get(plotId);
    if (!existing) return;
    this.group.remove(existing.instance.root);
    this.plotInstances.delete(plotId);
    if (this.activePlotId === plotId) {
      this.activeInstance = null;
      this.isInsideVilla = false;
      this.isOnRearBalcony = false;
      this.viewFloor = 1;
      this.activeFloorLabel = '';
      this.twoStoryDoorHardware.visible = false;
      for (const st of this.stations) {
        if (st.ringMesh) st.ringMesh.visible = false;
      }
    }
  }

  private mountPlotInstance(
    plotId: ValidPlotId,
    style: VillaStyleId,
    meta: { locked: boolean; ownerName: string; ownerSessionId: string; isLocal: boolean; isDemo: boolean }
  ): boolean {
    const existing = this.plotInstances.get(plotId);
    if (existing && existing.style === style) {
      existing.locked = meta.locked;
      existing.ownerName = meta.ownerName;
      existing.ownerSessionId = meta.ownerSessionId;
      existing.isLocal = meta.isLocal;
      existing.isDemo = meta.isDemo;
      return true;
    }

    const inst = this.instantiate(style, true);
    if (!inst) return false;

    if (existing) {
      this.group.remove(existing.instance.root);
    }

    const def = getTownPlot(plotId);
    inst.root.position.set(def.origin[0], def.origin[1], def.origin[2]);
    inst.root.rotation.y = def.rotY;
    this.group.add(inst.root);

    this.plotInstances.set(plotId, {
      style,
      instance: inst,
      locked: meta.locked,
      ownerName: meta.ownerName,
      ownerSessionId: meta.ownerSessionId,
      isLocal: meta.isLocal,
      isDemo: meta.isDemo
    });

    if (this.activePlotId === plotId) {
      this.bindActivePlot(plotId, true);
    }
    return true;
  }

  private bindActivePlot(plotId: ValidPlotId, forceResync = false) {
    const changed = this.activePlotId !== plotId;
    if (changed && this.activeInstance) {
      this.restoreExteriorVisibility(this.activeInstance);
    }

    const def = getTownPlot(plotId);
    const rec = this.plotInstances.get(plotId) || null;
    this.activePlotId = plotId;
    this.villaOrigin.set(def.origin[0], def.origin[1], def.origin[2]);
    this.villaRotY = def.rotY;
    this.activePlotGroup.position.copy(this.villaOrigin);
    this.activePlotGroup.rotation.y = this.villaRotY;
    this.activeInstance = rec ? rec.instance : null;
    this.activeStyle = rec ? rec.style : this.currentPlayerStyle;

    if (changed || forceResync) {
      this.syncStationsForStyle(this.activeStyle);
    }

    if (changed) {
      this.isInsideVilla = false;
      this.isOnRearBalcony = false;
      this.viewFloor = 1;
      this.activeFloorLabel = '';
      this.frontDoorOpenT = 0;
      this.secretOpen = false;
      this.secretOpenT = 0;
    }

    this.twoStoryDoorHardware.visible = Boolean(this.activeInstance) && this.isTwoStoryInteractive();
    if (!this.isTwoStoryInteractive()) {
      this.viewFloor = 1;
      this.isOnRearBalcony = false;
    }
  }

  private ensureDemoNeighborsForOffline() {
    if (this.lastLocalSessionId !== '') return;
    for (const demo of DEMO_NEIGHBOR_PLOTS) {
      if (demo.plotId === this.localPlotId) continue;
      const existing = this.plotInstances.get(demo.plotId);
      if (existing && !existing.isDemo) continue;
      this.mountPlotInstance(demo.plotId, demo.style, {
        locked: false,
        ownerName: '',
        ownerSessionId: '',
        isLocal: false,
        isDemo: true
      });
    }
  }

  public setLocalPlot(plotId: ValidPlotId, style?: VillaStyleId): void {
    const targetStyle = style ?? this.currentPlayerStyle;
    this.currentPlayerStyle = targetStyle;
    try {
      localStorage.setItem(STYLE_STORAGE_KEY, targetStyle);
    } catch {
      // ignore
    }

    const prevPlotId = this.localPlotId;
    if (prevPlotId !== plotId) {
      const prevRec = this.plotInstances.get(prevPlotId);
      if (prevRec?.isLocal) {
        this.removePlotInstance(prevPlotId);
      }
    }

    this.localPlotId = plotId;
    const prevMeta = this.plotInstances.get(plotId);
    this.mountPlotInstance(plotId, targetStyle, {
      locked: this.frontDoorLocked,
      ownerName: prevMeta?.isLocal ? prevMeta.ownerName : '',
      ownerSessionId: this.lastLocalSessionId,
      isLocal: true,
      isDemo: false
    });
    this.bindActivePlot(plotId, true);
    this.applyCutawayVisibility(false);

    if (this.lastLocalSessionId === '' && this.templatesReady) {
      this.ensureDemoNeighborsForOffline();
    }
  }

  public syncPlots(plots: Iterable<PlotSnapshot>, localSessionId: string): void {
    const list = Array.from(plots);
    this.lastSyncPlots = list;
    this.lastLocalSessionId = localSessionId;

    const isOnline = localSessionId !== '';
    const seenIds = new Set<ValidPlotId>();

    // Determine if local player already owns a plot in this snapshot
    const localSnap = isOnline ? list.find((p) => p.ownerSessionId === localSessionId) : undefined;
    if (localSnap && localSnap.plotId !== this.localPlotId) {
      const prevRec = this.plotInstances.get(this.localPlotId);
      if (prevRec?.isLocal) {
        this.removePlotInstance(this.localPlotId);
      }
      this.localPlotId = localSnap.plotId;
    }

    for (const p of list) {
      seenIds.add(p.plotId);
      const isClaimed = p.ownerSessionId !== '';
      const isLocal = isClaimed && p.ownerSessionId === localSessionId;

      if (isLocal) {
        this.localPlotId = p.plotId;
        if (this.currentPlayerStyle !== p.style) {
          this.currentPlayerStyle = p.style;
          try {
            localStorage.setItem(STYLE_STORAGE_KEY, p.style);
          } catch {
            // ignore
          }
        }
        this.frontDoorLocked = p.locked;
        this.mountPlotInstance(p.plotId, p.style, {
          locked: p.locked,
          ownerName: p.ownerName,
          ownerSessionId: p.ownerSessionId,
          isLocal: true,
          isDemo: false
        });
      } else if (isClaimed) {
        this.mountPlotInstance(p.plotId, p.style, {
          locked: p.locked,
          ownerName: p.ownerName,
          ownerSessionId: p.ownerSessionId,
          isLocal: false,
          isDemo: false
        });
      } else if (isOnline) {
        // Online unclaimed plots stay open green lots ready to claim
        this.removePlotInstance(p.plotId);
      } else {
        // Offline / solo mode: keep local plot + 3 cozy demo neighbors on unclaimed #02, #03, #04
        if (p.plotId === this.localPlotId) {
          this.mountPlotInstance(p.plotId, this.currentPlayerStyle, {
            locked: this.frontDoorLocked,
            ownerName: '',
            ownerSessionId: '',
            isLocal: true,
            isDemo: false
          });
        } else {
          const demo = DEMO_NEIGHBOR_PLOTS.find((d) => d.plotId === p.plotId);
          if (demo) {
            this.mountPlotInstance(p.plotId, demo.style, {
              locked: false,
              ownerName: '',
              ownerSessionId: '',
              isLocal: false,
              isDemo: true
            });
          } else {
            this.removePlotInstance(p.plotId);
          }
        }
      }
    }

    if (isOnline) {
      for (const existingId of Array.from(this.plotInstances.keys())) {
        if (!seenIds.has(existingId)) {
          this.removePlotInstance(existingId);
        }
      }
    }

    if (!this.plotInstances.has(this.activePlotId)) {
      if (this.plotInstances.has(this.localPlotId)) {
        this.bindActivePlot(this.localPlotId, true);
      } else {
        this.activeInstance = null;
      }
    } else {
      this.bindActivePlot(this.activePlotId, true);
    }
    this.applyCutawayVisibility(this.lastForceEditCutaway);
  }

  public mountPlayerVilla(style: VillaStyleId) {
    this.currentPlayerStyle = style;
    try {
      localStorage.setItem(STYLE_STORAGE_KEY, style);
    } catch {
      // ignore
    }

    const existing = this.plotInstances.get(this.localPlotId);
    this.mountPlotInstance(this.localPlotId, style, {
      locked: this.frontDoorLocked,
      ownerName: existing?.isLocal ? existing.ownerName : '',
      ownerSessionId: existing?.isLocal ? existing.ownerSessionId : this.lastLocalSessionId,
      isLocal: true,
      isDemo: false
    });

    if (this.activePlotId === this.localPlotId) {
      this.bindActivePlot(this.localPlotId, true);
      this.applyCutawayVisibility(false);
    }
  }

  private isTwoStoryInteractive(): boolean {
    return this.activeStyle === 'modern' || this.activeStyle === 'galakxy' || this.activeStyle === 'gold';
  }

  private isSingleStoryInteractive(): boolean {
    return this.activeStyle === 'craftsman' || this.activeStyle === 'mansion';
  }

  private hasWalkInInterior(): boolean {
    return Boolean(this.activeInstance) && (this.isTwoStoryInteractive() || this.isSingleStoryInteractive());
  }

  public isPlayerInPool(playerPos: THREE.Vector3): boolean {
    if (!this.activeInstance || !this.isTwoStoryInteractive()) return false;
    const loc = this.worldToLocal(playerPos.x, playerPos.y, playerPos.z);
    return loc.bz < 1.2 && loc.bx >= -3.5 && loc.bx <= 4.3 && loc.by >= 9.5 && loc.by <= 13.3;
  }

  // --- MULTI-STORY SURFACE HEIGHT SOLVER (Ground Floor + Walkable Staircase + 2F + Balcony + Pool!) ---
  public getSurfaceHeight(wx: number, wy: number, wz: number): number | null {
    if (!this.activeInstance) return null;
    const { bx, by, bz } = this.worldToLocal(wx, wy, wz);
    const floor1Y = this.getFloor1Y();

    if (this.activeStyle === 'craftsman') {
      // Craftsman Living_Floor sits at y = 0.60 across bx ∈ [-6.7, +3.1], by ∈ [-3.9, +4.9]
      if (bx >= -6.85 && bx <= 3.15 && by >= -4.05 && by <= 5.05) return floor1Y;
      // Front porch & steps leading to actual front door at bx ∈ [-3.0, -0.6], by = -3.9
      if (bx >= -6.85 && bx <= 3.15 && by >= -7.65 && by < -4.05) {
        if (by >= -5.65) return floor1Y;
        const t = THREE.MathUtils.smoothstep(by, -7.65, -5.65);
        return 0.14 + t * (floor1Y - 0.14);
      }
      if (bx >= -6.85 && bx <= 3.15 && by > 5.05 && by <= 10.5) {
        if (by < 6.4) {
          const t = THREE.MathUtils.smoothstep(by, 5.05, 6.4);
          return THREE.MathUtils.lerp(floor1Y, 0.24, t);
        }
        return 0.24;
      }
      return null;
    }

    if (this.activeStyle === 'mansion') {
      // Mansion interior front wall is at by = -4.25
      if (Math.abs(bx) <= 7.55 && by >= -4.4 && by <= 5.55) return floor1Y;
      if (Math.abs(bx) <= 2.85 && by >= -7.55 && by < -4.4) {
        const t = THREE.MathUtils.smoothstep(by, -7.55, -4.55);
        return 0.14 + t * (floor1Y - 0.14);
      }
      if (Math.abs(bx) <= 7.55 && by > 5.55 && by <= 10.5) {
        if (by < 6.8) {
          const t = THREE.MathUtils.smoothstep(by, 5.55, 6.8);
          return THREE.MathUtils.lerp(floor1Y, 0.24, t);
        }
        return 0.24;
      }
      return null;
    }

    const floor2Y = this.villaOrigin.y + 3.87; // 3.89m (flush above 2F slab 3.88m)

    // 1. Walkable Staircase Continuous Ramp: bx 5.85 (bottom) -> bx 0.65 (top), by 3.15..5.30
    if (bx >= 0.25 && bx <= 6.2 && by >= 3.15 && by <= 5.3) {
      const t = THREE.MathUtils.clamp((5.85 - bx) / 5.2, 0, 1);
      const yRamp = floor1Y + t * (floor2Y - floor1Y);
      // Under-stair protection: only step onto ramp if within ~1.15m vertically!
      if (Math.abs(wy - yRamp) <= 1.15) {
        return yRamp;
      }
    }

    // 2. Second Floor Slabs, Secret Vault & Balconies when elevated (bz >= 2.55 matches 2F wall/view threshold!)
    if (bz >= 2.55) {
      const inStairHole = bx > 0.58 && bx < 6.0 && by > 3.25 && by < 5.2;
      const inSecretVault = bx >= 1.75 && bx <= 7.55 && by >= -5.55 && by <= 3.15;
      const onMain2F = Math.abs(bx) <= 7.5 && Math.abs(by) <= 5.55 && !inStairHole;
      const onRearBalc = bx >= -5.55 && bx <= 3.95 && by >= 5.25 && by <= 8.45;
      const onFrontBalc = Math.abs(bx) <= 7.6 && by >= -7.45 && by <= -5.25;
      if (inSecretVault || onMain2F || onRearBalc || onFrontBalc) {
        const onVaultRug = bx >= 2.5 && bx <= 5.9 && by >= -1.6 && by <= 0.6;
        return onVaultRug ? this.villaOrigin.y + 3.885 : floor2Y;
      }
    }

    // 3. Ground Floor Hardwood Inside Villa
    if (Math.abs(bx) <= 7.55 && Math.abs(by) <= 5.55) {
      return floor1Y;
    }

    // 4. Widened Buttery-Smooth Front Entry Ramp (-Y = -7.55 .. -5.35)
    if (Math.abs(bx) <= 2.65 && by >= -7.55 && by <= -5.35) {
      const t = THREE.MathUtils.smoothstep(by, -7.55, -5.5);
      return 0.14 + t * (floor1Y - 0.14);
    }

    // 5. Smooth Walkable Backyard Step Transition (+Y = 5.4 .. 7.8) onto Pool Deck
    if (Math.abs(bx) <= 7.55 && by > 5.4 && by < 7.8) {
      const t = THREE.MathUtils.smoothstep(by, 5.55, 7.8);
      return THREE.MathUtils.lerp(floor1Y, 0.36, t);
    }

    // 6. Backyard Infinity Pool & Wooden Sun Deck (+Y = 7.8 .. 14.7)
    if (Math.abs(bx) <= 7.55 && by >= 7.8 && by <= 14.7) {
      const inPool = bx >= -3.5 && bx <= 4.3 && by >= 9.5 && by <= 13.3;
      return inPool ? 0.16 : 0.36;
    }

    return null;
  }

  // --- FLOOR-FILTERED AXIS-SEPARATED AABB WALL & OPENABLE DOOR COLLISION ---
  public resolveCollisions(pos: THREE.Vector3, radius: number) {
    if (!this.hasWalkInInterior()) return;

    const loc = this.worldToLocal(pos.x, pos.y, pos.z);
    // Quick bounding cull if player is far from villa
    if (Math.abs(loc.bx) > 9.5 || loc.by < -8.5 || loc.by > 10.5) return;

    const activeFloor: 1 | 2 = this.isTwoStoryInteractive() && loc.bz >= 2.6 ? 2 : 1;

    // Diagonal stair-flight lateral handrail guard (2-story villas only!)
    if (
      this.isTwoStoryInteractive() &&
      loc.bz >= 1.15 &&
      loc.bz < 2.65 &&
      loc.bx >= 0.55 &&
      loc.bx <= 5.85 &&
      loc.by >= 3.15 &&
      loc.by <= 5.3
    ) {
      loc.by = THREE.MathUtils.clamp(loc.by, 3.32 + radius, 5.1 - radius);
    }

    for (const w of this.getActiveWalls()) {
      if (w.floor !== 0 && w.floor !== activeFloor) continue;
      if (w.doorId === 'front' && this.frontDoorOpenT > 0.18) continue;
      if (w.doorId === 'secret' && this.secretOpenT > 0.45) continue;
      // Allow jumping over 2F rear balcony railing/slide gate if high enough
      if (activeFloor === 2 && loc.bz > 4.85 && w.minY > 7.5) continue;

      const closestX = Math.max(w.minX, Math.min(loc.bx, w.maxX));
      const closestY = Math.max(w.minY, Math.min(loc.by, w.maxY));
      const dx = loc.bx - closestX;
      const dy = loc.by - closestY;
      const distSq = dx * dx + dy * dy;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          loc.bx += (dx / dist) * push;
          loc.by += (dy / dist) * push;
        } else {
          // Push out along minimum penetration axis (safe for thin X-walls like Secret Bookshelf!)
          const penL = Math.abs(loc.bx - w.minX);
          const penR = Math.abs(w.maxX - loc.bx);
          const penD = Math.abs(loc.by - w.minY);
          const penU = Math.abs(w.maxY - loc.by);
          const minPen = Math.min(penL, penR, penD, penU);
          if (minPen === penL) loc.bx = w.minX - radius;
          else if (minPen === penR) loc.bx = w.maxX + radius;
          else if (minPen === penD) loc.by = w.minY - radius;
          else loc.by = w.maxY + radius;
        }
      }
    }

    const updated = this.localToWorld(loc.bx, loc.by, loc.bz);
    pos.x = updated.x;
    pos.z = updated.z;
  }

  public getNearestStation(playerPos: THREE.Vector3): VillaStation | null {
    if (!this.hasWalkInInterior()) return null;
    const loc = this.worldToLocal(playerPos.x, playerPos.y, playerPos.z);
    const curFloor: 1 | 2 = this.isTwoStoryInteractive() && loc.bz >= 2.5 ? 2 : 1;

    let best: VillaStation | null = null;
    let bestD = Infinity;
    for (const st of this.stations) {
      if (st.floor !== curFloor) continue;
      // Don't prompt Golden Safe through closed bookshelf wall!
      if (st.id === 'villa_safe' && !this.secretOpen && loc.bx < 2.2) continue;
      const d = Math.hypot(loc.bx - st.bx, loc.by - st.by);
      if (d <= st.radius && d < bestD) {
        best = st;
        bestD = d;
      }
    }
    return best;
  }

  private applyCutawayVisibility(forceEditCutaway: boolean) {
    if (!this.activeInstance) {
      this.twoStoryDoorHardware.visible = false;
      for (const st of this.stations) {
        if (st.ringMesh) st.ringMesh.visible = false;
      }
      return;
    }

    const showFloor2 = !forceEditCutaway && (!this.isInsideVilla || this.viewFloor === 2);
    const showTopRoof = !forceEditCutaway && !this.isInsideVilla;

    for (const n of this.activeInstance.floor2Nodes) n.visible = showFloor2;
    if (showFloor2 && this.isOnRearBalcony) {
      for (const n of this.activeInstance.rearWall2FNodes) n.visible = false;
    }
    for (const n of this.activeInstance.topRoofNodes) n.visible = showTopRoof;
    for (const n of this.activeInstance.frontWall1FNodes) n.visible = !forceEditCutaway;
    this.twoStoryDoorHardware.visible = this.isTwoStoryInteractive() && !forceEditCutaway;

    // Show interactive beacons only on the currently viewed floor (hidden when outside!)
    const showStations = this.hasWalkInInterior() && !forceEditCutaway;
    for (const st of this.stations) {
      if (!st.ringMesh) continue;
      if (!showStations || (this.isSingleStoryInteractive() && st.floor === 2)) {
        st.ringMesh.visible = false;
      } else if (st.id === 'villa_doorbell') {
        st.ringMesh.visible = !this.isInsideVilla;
      } else if (st.id === 'villa_slide' || st.id === 'villa_telescope') {
        st.ringMesh.visible = this.viewFloor === 2 || !this.isInsideVilla;
      } else {
        st.ringMesh.visible = this.isInsideVilla && st.floor === this.viewFloor;
      }
    }
  }

  private drawTvFrame(t: number) {
    const ctx = this.tvCtx;
    const w = 512;
    const h = 256;

    if (this.tvChannel === 0) {
      // Kedi TV!
      ctx.fillStyle = '#ffe5f1';
      ctx.fillRect(0, 0, w, h);
      const bounce = Math.sin(t * 6) * 14;
      ctx.fillStyle = '#ffb84c';
      ctx.beginPath();
      ctx.arc(256, 136 + bounce, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(236, 126 + bounce, 7, 0, Math.PI * 2);
      ctx.arc(276, 126 + bounce, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff5d9e';
      ctx.font = '700 32px Fredoka, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🐱 PİKO KEDİ TV — MİYAV!', 256, 46);
    } else if (this.tvChannel === 1) {
      // Uzaylı Son Dakika!
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);
      const ux = 256 + Math.sin(t * 3) * 110;
      ctx.fillStyle = '#4cd97b';
      ctx.beginPath();
      ctx.ellipse(ux, 118, 52, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(0, 202, w, 54);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 26px Fredoka, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🛸 SON DAKİKA: BALKONDAN UFO GÖRÜLDÜ!', 256, 236);
    } else if (this.tvChannel === 2) {
      // Gizemli Gölge / Ajan İpucu!
      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fde047';
      ctx.font = '700 30px Fredoka, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🕵️ GİZLİ AJAN KANALI', 256, 82);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 24px Fredoka, sans-serif';
      ctx.fillText('Üst Kat Kitaplığındaki KIRMIZI KİTABI ÇEK!', 256, 152);
    } else {
      // Disko Partisi!
      const hue = (t * 90) % 360;
      ctx.fillStyle = `hsl(${hue}, 82%, 52%)`;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 42px Fredoka, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🪩 DİSKO PARTİSİ! 💃', 256, 136 + Math.sin(t * 10) * 10);
    }
    this.tvTexture.needsUpdate = true;
  }

  public update(dt: number, playerPos: THREE.Vector3, nightFactor: number, forceEditCutaway: boolean, cctvVaultActive = false) {
    this.animTime += dt;
    this.lastForceEditCutaway = forceEditCutaway;
    const now = performance.now();

    // 0. Multi-Plot Active Solver Binding (local plot during edit/CCTV, otherwise nearest occupied plot within 21m!)
    if (forceEditCutaway || cctvVaultActive) {
      if (this.activePlotId !== this.localPlotId || !this.activeInstance) {
        this.bindActivePlot(this.localPlotId);
      }
    } else {
      let nearestId: ValidPlotId | null = null;
      let nearestDist = 21;
      for (const [plotId] of this.plotInstances) {
        const def = getTownPlot(plotId);
        const d = Math.hypot(playerPos.x - def.origin[0], playerPos.z - def.origin[2]);
        if (d <= nearestDist) {
          nearestDist = d;
          nearestId = plotId;
        }
      }
      if (nearestId !== null) {
        if (this.activePlotId !== nearestId || !this.activeInstance) {
          this.bindActivePlot(nearestId);
        }
      } else if (this.activePlotId !== this.localPlotId && this.plotInstances.has(this.localPlotId)) {
        this.bindActivePlot(this.localPlotId);
      }
    }

    const activeRec = this.plotInstances.get(this.activePlotId) || null;
    if (activeRec?.isLocal) {
      activeRec.locked = this.frontDoorLocked;
    }
    const effectiveLocked = activeRec ? (activeRec.isLocal ? this.frontDoorLocked : activeRec.locked) : this.frontDoorLocked;

    const loc = this.worldToLocal(playerPos.x, playerPos.y, playerPos.z);

    // 1. Inside/Outside Hysteresis (per-style footprint prevents doorway/porch flicker!)
    if (this.activeInstance) {
      const margin = this.isInsideVilla ? 0.35 : -0.15;
      let insideMain = false;
      if (this.activeStyle === 'craftsman') {
        insideMain =
          loc.bx > -6.75 - margin &&
          loc.bx < 3.15 + margin &&
          loc.by > -3.9 - margin &&
          loc.by < 4.95 + margin;
      } else if (this.activeStyle === 'mansion') {
        insideMain =
          Math.abs(loc.bx) < 7.45 + margin &&
          loc.by > -4.25 - margin &&
          loc.by < 5.45 + margin;
      } else {
        insideMain = Math.abs(loc.bx) < 7.45 + margin && Math.abs(loc.by) < 5.45 + margin;
      }
      const onRearBalc = loc.bz >= 2.55 && loc.bx > -5.6 && loc.bx < 4.0 && loc.by > 5.2 && loc.by < 8.55;
      this.isInsideVilla = insideMain || onRearBalc;
    } else {
      this.isInsideVilla = false;
    }

    // 2. Floor Hysteresis: 1->2 at bz >= 2.65, 2->1 at bz <= 2.35 (locked to 1 on single-story villas!)
    if (!this.isTwoStoryInteractive()) {
      this.viewFloor = 1;
    } else if (this.viewFloor === 1 && loc.bz >= 2.65) {
      this.viewFloor = 2;
    } else if (this.viewFloor === 2 && loc.bz <= 2.35) {
      this.viewFloor = 1;
    }

    // 2b. Rear Balcony Cutaway Hysteresis (hides 2F rear wall when stepping onto balcony!)
    const balcEnterY = this.isOnRearBalcony ? 4.45 : 4.85;
    this.isOnRearBalcony =
      this.isTwoStoryInteractive() &&
      this.viewFloor === 2 &&
      loc.bz >= 2.55 &&
      loc.bx > -5.7 &&
      loc.bx < 4.1 &&
      loc.by > balcEnterY &&
      loc.by < 8.6;

    if (this.isInsideVilla && this.hasWalkInInterior()) {
      const ownerTag = activeRec && !activeRec.isLocal && activeRec.ownerName ? ` (${activeRec.ownerName})` : '';
      if (this.isSingleStoryInteractive()) {
        const base =
          this.activeStyle === 'craftsman' ? '🏡 Coquette Banliyö Evi' : '🏛️ Kraliyet Malikânesi';
        this.activeFloorLabel = `${base}${ownerTag}`;
      } else {
        const prefix =
          this.activeStyle === 'gold'
            ? '👑 Altın Malikâne'
            : this.activeStyle === 'galakxy'
              ? '💜 Galakxy Kromi'
              : '🏢 Modern Villa';
        if (this.viewFloor === 2) {
          this.activeFloorLabel =
            loc.bx > 2.2 && loc.by < 3.0
              ? `🕵️ Gizli Ajan Kasa Odası${ownerTag} (2. Kat)`
              : `${prefix}${ownerTag} — 2. Kat & Balkon`;
        } else {
          this.activeFloorLabel = `${prefix}${ownerTag} — 1. Kat`;
        }
      }
    } else {
      this.activeFloorLabel = '';
    }

    this.applyCutawayVisibility(forceEditCutaway);

    // 3. Villa Interior Warm Lighting (per-style cozy color + bright edit lighting at night!)
    if (cctvVaultActive) {
      this.villaLight.position.copy(this.localToWorld(4.2, -0.4, 6.2));
      this.villaLight.intensity = 3.2;
      this.villaLight.color.set('#fff4e0');
    } else if ((this.isInsideVilla || forceEditCutaway) && this.activeInstance) {
      const targetBx =
        this.activeStyle === 'craftsman'
          ? -1.8
          : forceEditCutaway
            ? -0.8
            : this.isSingleStoryInteractive()
              ? 0
              : -1.5;
      const targetBy = this.activeStyle === 'craftsman' ? 0.5 : 0;
      const targetBz = !forceEditCutaway && this.viewFloor === 2 ? 6.4 : forceEditCutaway ? 4.4 : 3.1;
      const targetPos = this.localToWorld(targetBx, targetBy, targetBz);
      this.villaLight.position.lerp(targetPos, Math.min(1, dt * 8));
      const baseInt = forceEditCutaway ? 3.8 : this.activeStyle === 'mansion' ? 3.1 : 2.8;
      const targetInt = baseInt + nightFactor * (forceEditCutaway ? 1.4 : 0.4);
      this.villaLight.intensity += (targetInt - this.villaLight.intensity) * Math.min(1, dt * 8);
      if (forceEditCutaway) {
        this.villaLight.color.set('#fff7eb');
      } else if (this.tvChannel === 3 && this.viewFloor === 1) {
        this.villaLight.color.setHSL((this.animTime * 0.4) % 1, 0.75, 0.72);
      } else if (now < this.rgbPartyUntil && this.viewFloor === 2) {
        this.villaLight.color.setHSL((this.animTime * 0.35) % 1, 0.85, 0.68);
      } else {
        const cozyTint =
          this.activeStyle === 'galakxy'
            ? '#fce7ff'
            : this.activeStyle === 'craftsman'
              ? '#fff0e6'
              : this.activeStyle === 'mansion'
                ? '#ffefc2'
                : '#fff4e0';
        this.villaLight.color.set(cozyTint);
      }
    } else {
      this.villaLight.intensity += (0 - this.villaLight.intensity) * Math.min(1, dt * 8);
    }

    // Smart Lock LED & Doorbell Flash
    this.lockLedMat.color.set(effectiveLocked ? '#ef4444' : '#22c55e');
    this.lockLedMat.emissive.set(effectiveLocked ? '#ef4444' : '#22c55e');
    const bellRinging = now < this.doorbellRingingUntil;
    this.doorbellLedMat.color.set(bellRinging && Math.floor(this.animTime * 12) % 2 === 0 ? '#ffd23f' : '#38bdf8');
    this.doorbellLedMat.emissive.set(bellRinging ? '#ffd23f' : '#38bdf8');

    // 4. Faster, Earlier Auto-Swing Front Double Doors (per-style door coordinates & lock support!)
    const doorCenter = this.getFrontDoorCenter();
    const frontDoorDist = Math.hypot(loc.bx - doorCenter.bx, loc.by - doorCenter.by);
    const approachingFromOutside = loc.by < doorCenter.by + 0.1;
    const canAutoOpen = !effectiveLocked || !approachingFromOutside;
    const wantOpen = this.activeInstance && frontDoorDist < 5.6 && loc.bz < 2.2 && canAutoOpen ? 1 : 0;
    this.frontDoorOpenT += (wantOpen - this.frontDoorOpenT) * Math.min(1, dt * 14);

    if (this.activeInstance) {
      const inst = this.activeInstance;
      if (inst.frontDoorL) inst.frontDoorL.rotation.y = this.frontDoorOpenT * 1.45;
      if (inst.frontDoorR) inst.frontDoorR.rotation.y = -this.frontDoorOpenT * 1.45;

      // Fridge Door Swing
      const fridgeTarget = now < this.fridgeOpenUntil ? -1.45 : 0;
      if (inst.fridgeDoor) {
        inst.fridgeDoor.rotation.y += (fridgeTarget - inst.fridgeDoor.rotation.y) * Math.min(1, dt * 8);
      }

      // Secret Sliding Bookshelf Smooth Rail Animation! (Blender -Y -> glTF +Z!)
      const secretTarget = this.secretOpen ? 1 : 0;
      this.secretOpenT += (secretTarget - this.secretOpenT) * Math.min(1, dt * 5);
      for (const s of inst.secretShelfNodes) {
        s.obj.position.z = s.baseZ + this.secretOpenT * 2.15;
      }

      // Rainbow RGB Gaming Desk LED Strip Animation!
      if (inst.rgbStripMat) {
        const speed = now < this.rgbPartyUntil ? 0.65 : 0.16;
        inst.rgbStripMat.emissive.setHSL((this.animTime * speed) % 1, 1.0, 0.55);
      }

      // Spinning Floating Secret Diamond inside Vault!
      if (inst.diamondObj) {
        inst.diamondObj.rotation.y += dt * 2.2;
      }

      // Flickering Fireplace Flame
      if (inst.fireFlame && this.fireplaceOn) {
        inst.fireFlame.scale.set(1, 0.9 + Math.sin(this.animTime * 14) * 0.18, 1);
      }
    }

    // 5. Throttled 15 FPS Live Animated TV Screen
    if (now - this.tvLastDraw > 66 && this.isInsideVilla && this.viewFloor === 1) {
      this.tvLastDraw = now;
      this.drawTvFrame(this.animTime);
    }

    // 6. Animate Station Ground Rings
    for (const st of this.stations) {
      if (st.ringMesh && st.ringMesh.visible) {
        st.ringMesh.scale.setScalar(1 + Math.sin(this.animTime * 4.5 + st.bx) * 0.1);
      }
    }

    // 7. Animate Flying UFO across the sky when summoned by Telescope!
    if (now < this.ufoActiveUntil) {
      this.ufoGroup.visible = true;
      this.ufoAngle += dt * 0.65;
      this.ufoGroup.position.set(
        this.villaOrigin.x + Math.cos(this.ufoAngle) * 26,
        19 + Math.sin(this.animTime * 3) * 1.4,
        this.villaOrigin.z + Math.sin(this.ufoAngle) * 26
      );
      this.ufoGroup.rotation.y += dt * 2.0;
    } else {
      this.ufoGroup.visible = false;
    }

    // 8. Sunset & Night Architectural Glow Modulation + Animated Villa Upgrades across ALL mounted plots!
    const duskFactor = THREE.MathUtils.smoothstep(nightFactor, 0.14, 0.82);
    const twinkle = Math.sin(this.animTime * 3.4) * 0.11;
    for (const rec of this.plotInstances.values()) {
      const inst = rec.instance;
      updateVillaUpgrades(inst.upgradeHandles, dt, this.animTime, nightFactor);

      for (const mat of inst.glowMats) {
        if (mat.name.includes('Fire') || mat.name.includes('CCTVRed') || mat.name.includes('Diamond')) {
          mat.emissiveIntensity = 1.45 + duskFactor * 0.55;
        } else if (mat.name.includes('Fairy')) {
          mat.emissiveIntensity = 0.25 + duskFactor * 1.55 + duskFactor * twinkle;
        } else if (mat.name.includes('Neon')) {
          mat.emissiveIntensity = 0.45 + duskFactor * 1.3;
        } else {
          mat.emissiveIntensity = 0.28 + duskFactor * 1.32;
        }
      }

      const isActiveIndoors = inst === this.activeInstance && this.isInsideVilla;
      for (const wmat of inst.windowGlowMats) {
        const baseSky = wmat.name.includes('Sky') ? 0.28 : 0;
        wmat.emissiveIntensity = Math.max(baseSky, isActiveIndoors ? duskFactor * 0.28 : duskFactor * 0.92);
      }
    }
  }
}
