import * as THREE from 'three';
import type { AdventureWorld, WorldContext, WorldGroundResult, WorldHudInfo } from './types';
import {
  BestRecord,
  CircleColliders,
  addBackdrop,
  addIslandGround,
  clampToRadius,
  createHeartGeo,
  createStarGeo,
  fmtSec,
  mat,
  mesh
} from './worldKit';

type GamePhase = 'countdown' | 'playing' | 'won' | 'lost';

interface CrystalSlot {
  index: number;
  obj: THREE.Group;
  coreMat: THREE.MeshStandardMaterial;
  auraMesh: THREE.Mesh;
  auraMat: THREE.MeshStandardMaterial;
  starRing: THREE.Mesh;
  beamMesh: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
  x: number;
  baseY: number;
  z: number;
  color: string;
  phase: number;
  taken: boolean;
}

interface ArchSegment {
  group: THREE.Group;
  bandMat: THREE.MeshStandardMaterial;
  gemMesh: THREE.Mesh;
  gemMat: THREE.MeshStandardMaterial;
  lit: boolean;
  pop: number;
}

interface LanternOrb {
  obj: THREE.Group;
  ring: THREE.Mesh;
  baseY: number;
  phase: number;
}

interface FlutterFairy {
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  rz: number;
  ry: number;
  speed: number;
  phase: number;
}

interface HeartDrop {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  spinY: number;
  spinZ: number;
  life: number;
  maxLife: number;
}

const ISLAND_RADIUS = 35;
const PLAY_CLAMP_RADIUS = 33.2;
const TIME_LIMIT = 90;
const COUNTDOWN_DURATION = 2.5;
const CRYSTAL_PICK_RADIUS = 2.0;
const CRYSTAL_PROXIMITY_RADIUS = 6.0;
const THRONE_X = 16;
const THRONE_Z = -5;
const THRONE_DAIS_INNER_R = 2.75;
const THRONE_DAIS_OUTER_R = 3.45;
const THRONE_DAIS_TOP_Y = 0.45;
const THRONE_DAIS_STEP_Y = 0.22;
const THRONE_EGG_DURATION = 3.0;

const CRYSTAL_SPECS: readonly { x: number; z: number; color: string }[] = [
  { x: -18.6, z: -8.5, color: '#FF8DC7' },  // Behind unicorn statue
  { x: -25.8, z: -16.8, color: '#FFB88A' }, // Behind NW mushroom house
  { x: -9.2, z: -21.5, color: '#FFF08A' },  // Beside castle west turret
  { x: 9.2, z: -22.5, color: '#8CF5C5' },   // Behind castle east turret
  { x: 24.8, z: -17.6, color: '#8CE0FF' },  // Behind NE mushroom house
  { x: 20.6, z: -7.2, color: '#C8A2FF' },   // Behind golden princess throne
  { x: 25.4, z: 13.8, color: '#F09BFF' },   // Behind SE mushroom house
  { x: -23.2, z: 6.0, color: '#FFD700' }    // Between SW arch cloud & SW mushroom
];

export class UnicornWorld implements AdventureWorld {
  public readonly id = 'unicorn' as const;
  public readonly label = 'Peri Prenses Bahçesi';
  public readonly icon = '🦄';
  public readonly tagline = 'Kayıp peri tozlarını bul, prensesin tacını kurtar!';
  public readonly accent = '#c8a2ff';
  public readonly group = new THREE.Group();
  public readonly spawnLocal = new THREE.Vector3(0, 0, 24);
  public readonly exitLocal = new THREE.Vector3(-7.5, 0, 28);
  public readonly gravityMul = 1;
  public readonly speedMul = 1;

  private readonly colliders = new CircleColliders();
  private readonly best = new BestRecord('unicorn', true);
  private readonly crystals: CrystalSlot[] = [];
  private readonly archSegments: ArchSegment[] = [];
  private readonly lanterns: LanternOrb[] = [];
  private readonly fairies: FlutterFairy[] = [];
  private readonly heartDrops: HeartDrop[] = [];

  private crownGroup!: THREE.Group;
  private crownGoldMat!: THREE.MeshStandardMaterial;
  private throneRingMat!: THREE.MeshStandardMaterial;
  private throneRingMesh!: THREE.Mesh;
  private dustGeo!: THREE.BufferGeometry;
  private dustPositions!: Float32Array;
  private dustSpeeds!: Float32Array;
  private dustPhases!: Float32Array;
  private dustBaseX!: Float32Array;
  private dustBaseZ!: Float32Array;

  private phase: GamePhase = 'countdown';
  private countdown = COUNTDOWN_DURATION;
  private lastCountdownDigit = 3;
  private elapsed = 0;
  private timeLeft = TIME_LIMIT;
  private foundCount = 0;
  private rewarded = false;
  private animTime = 0;
  private hudSyncAccum = 0;
  private nearestCrystalDist = 99;
  private lastTempTier = 3;

  private throneTimer = 0;
  private throneEggTriggered = false;
  private heartRainActive = false;

  // Pre-allocated scratch objects to guarantee zero per-frame heap allocations
  private readonly tmpPos = new THREE.Vector3();
  private readonly groundRes: WorldGroundResult = { groundY: 0 };

  constructor() {
    this.buildSkyAndGround();
    this.buildLighting();
    this.buildPathwaysAndCenterMedallion();
    this.buildRainbowArch();
    this.buildPrincessCastle();
    this.buildUnicornStatue();
    this.buildPrincessThrone();
    this.buildMushroomHouses();
    this.buildHeartHedges();
    this.buildPastelFlowersInstanced();
    this.buildFairyLanterns();
    this.buildFlutteringFairies();
    this.buildFairyDustPoints();
    this.buildCrystals();
    this.buildHeartRainPool();
  }

  private buildSkyAndGround(): void {
    // Dreamy lilac-to-peach fairy sky
    addBackdrop(this.group, '#E9D8FF', '#ffe4d6', 170);

    // Mint-pastel fairy grass island (radius 35, top at y = 0)
    addIslandGround(this.group, ISLAND_RADIUS, '#A8F0D1', '#C8A2FF');

    // Luxury golden scalloped trim around the island edge
    const rimRing = mesh(
      this.group,
      new THREE.TorusGeometry(ISLAND_RADIUS - 0.25, 0.35, 10, 64),
      mat('#FFD700', { rough: 0.25, metal: 0.72, emissive: '#FFD700', ei: 0.12 }),
      0,
      0.04,
      0,
      false
    );
    rimRing.rotation.x = Math.PI / 2;

    // Decorative soft pastel cloud puffs floating far around the island rim
    const cloudMat = mat('#FFF7FC', { rough: 0.85, emissive: '#FFE8F6', ei: 0.15 });
    const puffGeo = new THREE.SphereGeometry(1, 10, 8);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.25;
      const dist = ISLAND_RADIUS + 8 + (i % 3) * 3.5;
      const cy = 10 + (i % 4) * 3.2;
      const cx = Math.cos(a) * dist;
      const cz = Math.sin(a) * dist;
      const cg = new THREE.Group();
      cg.position.set(cx, cy, cz);
      const s1 = mesh(cg, puffGeo, cloudMat, 0, 0, 0, false);
      s1.scale.set(3.2, 1.7, 2.2);
      const s2 = mesh(cg, puffGeo, cloudMat, 2.2, -0.25, 0.4, false);
      s2.scale.set(2.3, 1.3, 1.8);
      const s3 = mesh(cg, puffGeo, cloudMat, -2.1, -0.3, -0.3, false);
      s3.scale.set(2.4, 1.4, 1.9);
      this.group.add(cg);
    }
  }

  private buildLighting(): void {
    // At most ONE non-shadow PointLight for soft royal fairy ambience
    const fairyGlow = new THREE.PointLight('#ffe6ff', 1.4, 52, 1.4);
    fairyGlow.castShadow = false;
    fairyGlow.position.set(0, 9.5, -5);
    this.group.add(fairyGlow);
  }

  private buildPathwaysAndCenterMedallion(): void {
    const stoneMat = mat('#FFF3F9', { rough: 0.65 });
    const goldInlayMat = mat('#FFD700', { rough: 0.28, metal: 0.72 });
    const lilacInlayMat = mat('#C8A2FF', { rough: 0.5 });

    // Central star medallion directly under the giant rainbow arch at (0, 0, 2)
    mesh(this.group, new THREE.CylinderGeometry(5.2, 5.4, 0.06, 36), stoneMat, 0, 0.02, 2, false);
    const ring = mesh(this.group, new THREE.TorusGeometry(5.1, 0.14, 8, 48), goldInlayMat, 0, 0.05, 2, false);
    ring.rotation.x = Math.PI / 2;
    const innerRing = mesh(this.group, new THREE.TorusGeometry(3.2, 0.1, 8, 36), lilacInlayMat, 0, 0.05, 2, false);
    innerRing.rotation.x = Math.PI / 2;

    const starEmblem = mesh(this.group, createStarGeo(2.2, 1.0, 0.05), goldInlayMat, 0, 0.04, 2, false);
    starEmblem.rotation.x = Math.PI / 2;

    // Stepping stones from spawn (0,24) -> arch (0,2) -> castle (0,-14)
    const stepGeo = new THREE.CylinderGeometry(0.95, 1.05, 0.06, 12);
    const stepMatA = mat('#FFE8F5', { rough: 0.6 });
    const stepMatB = mat('#FFF3B0', { rough: 0.55 });
    for (let z = 20; z >= -13; z -= 2.6) {
      if (z >= -2.5 && z <= 6.5) continue; // skip over center medallion
      const m = Math.round(z) % 2 === 0 ? stepMatA : stepMatB;
      mesh(this.group, stepGeo, m, (Math.sin(z * 0.6) * 0.35), 0.02, z, false);
    }

    // Branch stepping stones toward Unicorn (-15, -6) and Throne (16, -5)
    for (let i = 1; i <= 4; i++) {
      const t = i / 5;
      mesh(this.group, stepGeo, stepMatA, THREE.MathUtils.lerp(-4, -12.5, t), 0.02, THREE.MathUtils.lerp(0.5, -4.5, t), false);
      mesh(this.group, stepGeo, stepMatB, THREE.MathUtils.lerp(4, 12.8, t), 0.02, THREE.MathUtils.lerp(0.5, -4.0, t), false);
    }
  }

  private buildRainbowArch(): void {
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, 2);
    this.group.add(archGroup);

    const archRadius = 18.8;
    const archCenterY = 0.8;

    // Cloud pedestals at both ends of the arch (-19, 0, 2) and (19, 0, 2)
    const cloudMat = mat('#FFF9FE', { rough: 0.72, emissive: '#F6E8FF', ei: 0.14 });
    const goldStarMat = mat('#FFD700', { rough: 0.22, metal: 0.75, emissive: '#FFD700', ei: 0.25 });
    const cloudSphereGeo = new THREE.SphereGeometry(1, 12, 10);
    const starGeo = createStarGeo(0.55, 0.25, 0.16);

    for (const side of [-1, 1]) {
      const bx = side * 19;
      const base = new THREE.Group();
      base.position.set(bx, 0, 0);
      const puffs: [number, number, number, number][] = [
        [0, 1.1, 0, 2.2],
        [-1.3, 0.75, 0.7, 1.5],
        [1.3, 0.75, -0.6, 1.5],
        [0.4, 0.8, 1.3, 1.35],
        [-0.5, 0.8, -1.2, 1.35],
        [0, 2.2, 0, 1.45]
      ];
      for (const [px, py, pz, pr] of puffs) {
        const p = mesh(base, cloudSphereGeo, cloudMat, px, py, pz, pr > 1.8);
        p.scale.set(pr, pr * 0.78, pr);
      }
      const emblem = mesh(base, starGeo, goldStarMat, -side * 1.4, 1.6, 1.4, false);
      emblem.rotation.y = side * 0.4;
      archGroup.add(base);

      this.colliders.add(bx, 2, 2.6);
    }

    // 8 light-up color/gem segments spanning PI radians from left (-X) to right (+X)
    const segSpan = Math.PI / 8;
    const gemGeo = new THREE.OctahedronGeometry(0.68, 0);
    const rimGoldMat = mat('#FFD700', { rough: 0.25, metal: 0.78 });

    for (let i = 0; i < 8; i++) {
      const color = CRYSTAL_SPECS[i].color;
      // Start from left (PI) down to right (0)
      const aStart = Math.PI - i * segSpan;
      const aMid = aStart - segSpan * 0.5;

      const segGroup = new THREE.Group();
      archGroup.add(segGroup);

      const bandMat = mat(color, {
        rough: 0.25,
        metal: 0.15,
        emissive: color,
        ei: 0.16,
        opacity: 0.48
      });

      // Build each segment from 3 overlapping curved blocks for a thick, luminous rainbow band
      const subCount = 3;
      const subSpan = segSpan / subCount;
      const linkLength = archRadius * subSpan * 1.12;
      const linkGeo = new THREE.BoxGeometry(linkLength, 1.35, 1.65);

      for (let s = 0; s < subCount; s++) {
        const a = aStart - (s + 0.5) * subSpan;
        const lx = Math.cos(a) * archRadius;
        const ly = archCenterY + Math.sin(a) * archRadius;
        const link = mesh(segGroup, linkGeo, bandMat, lx, ly, 0, false);
        link.rotation.z = a - Math.PI / 2;
      }

      // Gold divider ring between segments
      const gx = Math.cos(aMid) * (archRadius + 1.15);
      const gy = archCenterY + Math.sin(aMid) * (archRadius + 1.15);

      const gemMat = mat(color, {
        rough: 0.15,
        metal: 0.25,
        emissive: color,
        ei: 0.25
      });

      const gemHolder = mesh(segGroup, new THREE.TorusGeometry(0.58, 0.1, 8, 16), rimGoldMat, gx, gy, 0, false);
      gemHolder.rotation.z = aMid - Math.PI / 2;

      const gemMesh = mesh(segGroup, gemGeo, gemMat, gx, gy, 0, false);
      gemMesh.scale.set(0.85, 1.25, 0.85);

      this.archSegments.push({
        group: segGroup,
        bandMat,
        gemMesh,
        gemMat,
        lit: false,
        pop: 0
      });
    }
  }

  private buildPrincessCastle(): void {
    const castle = new THREE.Group();
    castle.position.set(0, 0, -21);
    this.group.add(castle);

    const pinkWallMat = mat('#FFB7E1', { rough: 0.35, metal: 0.08, emissive: '#FFB7E1', ei: 0.08 });
    const crystalWallMat = mat('#FFD4EE', { rough: 0.2, metal: 0.12, emissive: '#FFB7E1', ei: 0.16 });
    const lilacTrimMat = mat('#C8A2FF', { rough: 0.32, metal: 0.1 });
    const goldMat = mat('#FFD700', { rough: 0.2, metal: 0.82, emissive: '#FFD700', ei: 0.18 });
    const windowGlowMat = mat('#FFF3B0', { rough: 0.2, emissive: '#FFF3B0', ei: 0.95 });
    const doorMat = mat('#9B5DE5', { rough: 0.4, metal: 0.1 });

    // Raised marble-pink castle plinth
    mesh(castle, new THREE.CylinderGeometry(7.0, 7.5, 0.7, 24), mat('#FFF5FB', { rough: 0.55 }), 0, 0.35, 0, true);

    // Main central keep
    mesh(castle, new THREE.CylinderGeometry(4.6, 5.1, 7.4, 16), pinkWallMat, 0, 4.3, 0, true);
    mesh(castle, new THREE.TorusGeometry(4.75, 0.28, 8, 24), lilacTrimMat, 0, 7.9, 0, false).rotation.x = Math.PI / 2;
    mesh(castle, new THREE.TorusGeometry(5.0, 0.22, 8, 24), goldMat, 0, 1.0, 0, false).rotation.x = Math.PI / 2;

    // Upper central crystal spire
    mesh(castle, new THREE.CylinderGeometry(2.6, 3.0, 5.0, 12), crystalWallMat, 0, 10.2, 0, true);
    mesh(castle, new THREE.ConeGeometry(3.35, 5.2, 16), goldMat, 0, 15.1, 0, true);

    // Arched royal golden doorway facing +Z (toward garden center)
    mesh(castle, new THREE.BoxGeometry(2.8, 3.4, 1.2), lilacTrimMat, 0, 2.3, 4.65, false);
    mesh(castle, new THREE.BoxGeometry(2.1, 2.8, 1.3), doorMat, 0, 2.0, 4.72, false);
    const doorArch = mesh(castle, new THREE.TorusGeometry(1.15, 0.18, 8, 16, Math.PI), goldMat, 0, 3.3, 5.35, false);
    doorArch.rotation.z = 0;

    // Glowing heart crystal window above castle gate
    mesh(castle, createHeartGeo(1.05, 0.24), windowGlowMat, 0, 5.8, 4.82, false);
    mesh(castle, new THREE.TorusGeometry(1.15, 0.12, 8, 20), goldMat, 0, 5.8, 4.82, false);

    // 4 surrounding princess turrets with gold cone roofs
    const turretPositions: [number, number, number, number][] = [
      [-5.4, 1.8, 2.0, 7.2],
      [5.4, 1.8, 2.0, 7.2],
      [-4.6, -3.5, 1.75, 8.4],
      [4.6, -3.5, 1.75, 8.4]
    ];
    for (const [tx, tz, tr, th] of turretPositions) {
      mesh(castle, new THREE.CylinderGeometry(tr * 0.92, tr, th, 14), pinkWallMat, tx, th * 0.5 + 0.5, tz, true);
      mesh(castle, new THREE.TorusGeometry(tr * 0.98, 0.18, 8, 18), lilacTrimMat, tx, th + 0.45, tz, false).rotation.x = Math.PI / 2;
      mesh(castle, new THREE.ConeGeometry(tr * 1.28, 3.8, 14), goldMat, tx, th + 2.35, tz, true);
      // Glowing little window on front of turret
      mesh(castle, new THREE.BoxGeometry(0.6, 1.1, 0.2), windowGlowMat, tx, th * 0.65, tz + tr * 0.92, false);
      // Top pearl finial
      mesh(castle, new THREE.SphereGeometry(0.28, 8, 8), mat('#FFB7E1', { emissive: '#FFB7E1', ei: 0.7 }), tx, th + 4.35, tz, false);
    }

    // Spinning royal golden crown floating on top of the central spire!
    this.crownGroup = new THREE.Group();
    this.crownGroup.position.set(0, 18.7, 0);
    castle.add(this.crownGroup);

    this.crownGoldMat = mat('#FFD700', { rough: 0.15, metal: 0.88, emissive: '#FFD700', ei: 0.45 });
    const crownBand = mesh(this.crownGroup, new THREE.TorusGeometry(1.15, 0.22, 10, 24), this.crownGoldMat, 0, 0, 0, false);
    crownBand.rotation.x = Math.PI / 2;

    const pointGeo = new THREE.ConeGeometry(0.26, 1.05, 6);
    const jewelGeo = new THREE.OctahedronGeometry(0.22, 0);
    const jewelPink = mat('#FF77C8', { emissive: '#FF77C8', ei: 1.0 });
    const jewelMint = mat('#8CF5C5', { emissive: '#8CF5C5', ei: 1.0 });

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = Math.cos(a) * 1.12;
      const pz = Math.sin(a) * 1.12;
      mesh(this.crownGroup, pointGeo, this.crownGoldMat, px, 0.55, pz, false);
      mesh(this.crownGroup, jewelGeo, i % 2 === 0 ? jewelPink : jewelMint, px, 1.18, pz, false);
    }

    // Colliders for main keep and front turrets
    this.colliders.add(0, -21, 6.2);
    this.colliders.add(-5.4, -19.2, 2.2);
    this.colliders.add(5.4, -19.2, 2.2);
  }

  private buildUnicornStatue(): void {
    const uGroup = new THREE.Group();
    uGroup.position.set(-15, 0, -6);
    uGroup.rotation.y = 0.72; // Facing gently toward the garden center
    this.group.add(uGroup);

    const marbleMat = mat('#FFF8FD', { rough: 0.35, metal: 0.08 });
    const goldMat = mat('#FFD700', { rough: 0.2, metal: 0.85, emissive: '#FFD700', ei: 0.22 });
    const whiteCoatMat = mat('#FFFFFF', { rough: 0.28, metal: 0.05, emissive: '#F5ECFF', ei: 0.1 });
    const blushMat = mat('#FFB7E1', { rough: 0.5, emissive: '#FFB7E1', ei: 0.25 });
    const eyeMat = mat('#2a1c3b', { rough: 0.15, metal: 0.2 });

    // Round marble & gold pedestal
    mesh(uGroup, new THREE.CylinderGeometry(2.3, 2.55, 0.5, 24), marbleMat, 0, 0.25, 0, true);
    mesh(uGroup, new THREE.CylinderGeometry(1.9, 2.1, 0.7, 24), marbleMat, 0, 0.8, 0, true);
    mesh(uGroup, new THREE.TorusGeometry(2.05, 0.1, 8, 28), goldMat, 0, 1.12, 0, false).rotation.x = Math.PI / 2;
    mesh(uGroup, createHeartGeo(0.45, 0.12), goldMat, 0, 0.78, 2.02, false);

    const bodyY = 2.65;

    // Sculpted unicorn body (chest, barrel, hindquarters)
    const barrel = mesh(uGroup, new THREE.CylinderGeometry(0.72, 0.76, 2.0, 14), whiteCoatMat, 0, bodyY, -0.1, true);
    barrel.rotation.x = Math.PI / 2;
    mesh(uGroup, new THREE.SphereGeometry(0.76, 14, 12), whiteCoatMat, 0, bodyY + 0.04, 0.85, true);
    mesh(uGroup, new THREE.SphereGeometry(0.78, 14, 12), whiteCoatMat, 0, bodyY - 0.02, -1.0, true);

    // 4 slender legs + golden hooves
    const legGeo = new THREE.CylinderGeometry(0.18, 0.15, 1.45, 10);
    const hoofGeo = new THREE.CylinderGeometry(0.17, 0.2, 0.26, 10);
    const legCoords: [number, number][] = [
      [-0.42, 0.85],
      [0.42, 0.85],
      [-0.44, -0.95],
      [0.44, -0.95]
    ];
    for (const [lx, lz] of legCoords) {
      mesh(uGroup, legGeo, whiteCoatMat, lx, 1.85, lz, true);
      mesh(uGroup, hoofGeo, goldMat, lx, 1.24, lz, false);
    }

    // Graceful arched neck & cute head
    const neck = mesh(uGroup, new THREE.CylinderGeometry(0.36, 0.56, 1.45, 12), whiteCoatMat, 0, bodyY + 0.92, 1.15, true);
    neck.rotation.x = 0.34;

    const headGroup = new THREE.Group();
    headGroup.position.set(0, bodyY + 1.65, 1.52);
    headGroup.rotation.x = 0.16;
    uGroup.add(headGroup);

    mesh(headGroup, new THREE.SphereGeometry(0.5, 14, 12), whiteCoatMat, 0, 0, 0, true);
    const snout = mesh(headGroup, new THREE.CylinderGeometry(0.28, 0.36, 0.65, 12), whiteCoatMat, 0, -0.1, 0.45, false);
    snout.rotation.x = Math.PI / 2;
    mesh(headGroup, new THREE.SphereGeometry(0.27, 10, 10), blushMat, 0, -0.1, 0.74, false);

    // Big glossy cute eyes + white sparkle + rosy cheeks
    const eyeGeo = new THREE.SphereGeometry(0.11, 10, 10);
    const sparkleGeo = new THREE.SphereGeometry(0.038, 6, 6);
    const sparkleMat = mat('#FFFFFF', { emissive: '#FFFFFF', ei: 1.0 });
    const cheekGeo = new THREE.SphereGeometry(0.1, 8, 8);
    for (const side of [-1, 1]) {
      mesh(headGroup, eyeGeo, eyeMat, side * 0.37, 0.08, 0.25, false);
      mesh(headGroup, sparkleGeo, sparkleMat, side * 0.42, 0.13, 0.32, false);
      const ck = mesh(headGroup, cheekGeo, blushMat, side * 0.39, -0.1, 0.28, false);
      ck.scale.set(0.6, 0.7, 1.0);

      // Cute pointy ears
      const ear = mesh(headGroup, new THREE.ConeGeometry(0.14, 0.44, 8), whiteCoatMat, side * 0.26, 0.52, -0.08, false);
      ear.rotation.z = -side * 0.22;
    }

    // Golden spiral horn! (Stacked tapering tilted golden rings + glowing tip)
    const hornGroup = new THREE.Group();
    hornGroup.position.set(0, 0.4, 0.24);
    hornGroup.rotation.x = 0.42;
    headGroup.add(hornGroup);

    const hornCore = mesh(hornGroup, new THREE.ConeGeometry(0.14, 1.25, 10), goldMat, 0, 0.62, 0, false);
    hornCore.castShadow = false;
    for (let i = 0; i < 6; i++) {
      const t = i / 6;
      const ringR = THREE.MathUtils.lerp(0.15, 0.04, t);
      const spiralRing = mesh(hornGroup, new THREE.TorusGeometry(ringR, 0.032, 6, 12), goldMat, 0, 0.12 + t * 0.96, 0, false);
      spiralRing.rotation.x = Math.PI / 2 + 0.35;
      spiralRing.rotation.y = i * 0.55;
    }
    mesh(hornGroup, createStarGeo(0.16, 0.07, 0.06), mat('#FFF3B0', { emissive: '#FFD700', ei: 1.1 }), 0, 1.3, 0, false);

    // Rainbow mane cascading down the neck
    const rainbowPalette = ['#FFB7E1', '#FFF3B0', '#A8F0D1', '#8CE0FF', '#C8A2FF'];
    const tuftGeo = new THREE.SphereGeometry(0.28, 10, 8);
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const c = rainbowPalette[i % rainbowPalette.length];
      const tuftMat = mat(c, { rough: 0.35, emissive: c, ei: 0.2 });
      const tuft = mesh(
        uGroup,
        tuftGeo,
        tuftMat,
        (i % 2 === 0 ? 0.14 : -0.14),
        bodyY + 1.85 - t * 1.15,
        1.25 - t * 0.85,
        false
      );
      tuft.scale.set(0.85, 1.15, 1.25);
    }

    // Lush flowing rainbow tail
    for (let i = 0; i < 5; i++) {
      const c = rainbowPalette[i];
      const tailMat = mat(c, { rough: 0.35, emissive: c, ei: 0.22 });
      const strand = mesh(
        uGroup,
        tuftGeo,
        tailMat,
        (i - 2) * 0.13,
        bodyY - 0.15 - i * 0.22,
        -1.78 - i * 0.16,
        false
      );
      strand.scale.set(0.7, 1.35, 0.9);
      strand.rotation.x = 0.45;
    }

    // Dainty pastel fairy wings on the unicorn's flanks
    const wingMat = mat('#FFF2FB', { rough: 0.2, emissive: '#FFD4F5', ei: 0.35, opacity: 0.85 });
    const wingGeo = createHeartGeo(0.72, 0.1);
    for (const side of [-1, 1]) {
      const wing = mesh(uGroup, wingGeo, wingMat, side * 0.88, bodyY + 0.45, -0.05, false);
      wing.rotation.y = side * 1.05;
      wing.rotation.z = -side * 0.45;
    }

    this.colliders.add(-15, -6, 2.6);
  }

  private buildPrincessThrone(): void {
    const daisGroup = new THREE.Group();
    daisGroup.position.set(THRONE_X, 0, THRONE_Z);
    this.group.add(daisGroup);

    const marbleMat = mat('#FFF7FC', { rough: 0.45 });
    const velvetMat = mat('#E068B8', { rough: 0.78, emissive: '#C23A98', ei: 0.12 });
    const goldMat = mat('#FFD700', { rough: 0.18, metal: 0.86, emissive: '#FFD700', ei: 0.2 });

    // Low 2-tier velvet dais (walkable via resolveGround!)
    mesh(daisGroup, new THREE.CylinderGeometry(THRONE_DAIS_OUTER_R, THRONE_DAIS_OUTER_R + 0.2, THRONE_DAIS_STEP_Y, 32), marbleMat, 0, THRONE_DAIS_STEP_Y * 0.5, 0, false);
    mesh(daisGroup, new THREE.CylinderGeometry(THRONE_DAIS_INNER_R, THRONE_DAIS_INNER_R + 0.1, THRONE_DAIS_TOP_Y - THRONE_DAIS_STEP_Y, 32), velvetMat, 0, THRONE_DAIS_STEP_Y + (THRONE_DAIS_TOP_Y - THRONE_DAIS_STEP_Y) * 0.5, 0, false);

    // Luxury golden trim rings around the velvet dais
    const outerTrim = mesh(daisGroup, new THREE.TorusGeometry(THRONE_DAIS_OUTER_R, 0.08, 8, 36), goldMat, 0, THRONE_DAIS_STEP_Y, 0, false);
    outerTrim.rotation.x = Math.PI / 2;
    const innerTrim = mesh(daisGroup, new THREE.TorusGeometry(THRONE_DAIS_INNER_R, 0.1, 8, 36), goldMat, 0, THRONE_DAIS_TOP_Y + 0.02, 0, false);
    innerTrim.rotation.x = Math.PI / 2;

    // Interactive golden magic aura ring on the dais floor (charges while player stands 3s)
    this.throneRingMat = mat('#FFF3B0', { rough: 0.2, emissive: '#FFD700', ei: 0.35, opacity: 0.45 });
    this.throneRingMesh = mesh(daisGroup, new THREE.TorusGeometry(1.7, 0.09, 8, 32), this.throneRingMat, -0.3, THRONE_DAIS_TOP_Y + 0.05, 0.2, false);
    this.throneRingMesh.rotation.x = Math.PI / 2;

    // Luxury Golden Princess Throne positioned toward the back of the dais facing the garden center
    const throne = new THREE.Group();
    throne.position.set(1.55, THRONE_DAIS_TOP_Y, -0.65);
    throne.rotation.y = -1.18;
    daisGroup.add(throne);

    // Throne base & plush velvet seat cushion
    mesh(throne, new THREE.BoxGeometry(1.9, 0.58, 1.5), goldMat, 0, 0.29, 0, true);
    mesh(throne, new THREE.BoxGeometry(1.58, 0.32, 1.28), velvetMat, 0, 0.68, 0.04, false);

    // Golden armrests with pearl finials
    for (const side of [-1, 1]) {
      mesh(throne, new THREE.BoxGeometry(0.24, 0.72, 1.38), goldMat, side * 0.9, 0.86, 0, false);
      mesh(throne, new THREE.SphereGeometry(0.18, 10, 10), mat('#FFF5FA', { rough: 0.2, metal: 0.15 }), side * 0.9, 1.3, 0.62, false);
    }

    // Ornate soaring golden backrest with velvet inset
    mesh(throne, new THREE.BoxGeometry(1.9, 2.8, 0.26), goldMat, 0, 1.95, -0.65, true);
    mesh(throne, new THREE.BoxGeometry(1.42, 2.2, 0.3), velvetMat, 0, 1.95, -0.62, false);

    // Twin golden spire posts flanking backrest
    for (const side of [-1, 1]) {
      mesh(throne, new THREE.CylinderGeometry(0.13, 0.16, 3.6, 10), goldMat, side * 0.98, 1.85, -0.65, false);
      mesh(throne, new THREE.ConeGeometry(0.2, 0.55, 8), goldMat, side * 0.98, 3.9, -0.65, false);
    }

    // Royal golden arch + glowing pink heart crystal crest at top of throne
    const crestArch = mesh(throne, new THREE.TorusGeometry(0.98, 0.14, 8, 20, Math.PI), goldMat, 0, 3.35, -0.65, false);
    crestArch.rotation.z = 0;
    mesh(
      throne,
      createHeartGeo(0.62, 0.18),
      mat('#FFB7E1', { rough: 0.2, emissive: '#FF85CE', ei: 0.75 }),
      0,
      3.92,
      -0.62,
      false
    );

    // Only collide the rear backrest so the player can step right onto the dais & throne freely
    this.colliders.add(THRONE_X + 1.8, THRONE_Z - 0.8, 1.05);
  }

  private buildMushroomHouses(): void {
    const specs: { x: number; z: number; rotY: number; scale: number; cap: string; spot: string }[] = [
      { x: -22, z: -14, rotY: 0.6, scale: 1.12, cap: '#C8A2FF', spot: '#FFF3B0' },
      { x: 21, z: -15, rotY: -0.7, scale: 1.12, cap: '#FFB7E1', spot: '#FFF7FA' },
      { x: -22, z: 12, rotY: 2.1, scale: 1.0, cap: '#FFF3B0', spot: '#C8A2FF' },
      { x: 22, z: 11, rotY: -2.2, scale: 1.0, cap: '#8CE8D8', spot: '#FFB7E1' }
    ];

    const stalkMat = mat('#FFF7EE', { rough: 0.68 });
    const doorMat = mat('#9B6CE0', { rough: 0.45 });
    const goldMat = mat('#FFD700', { rough: 0.22, metal: 0.78 });
    const winMat = mat('#FFF3B0', { rough: 0.2, emissive: '#FFE88A', ei: 0.9 });
    const spotGeo = new THREE.SphereGeometry(0.42, 8, 8);

    for (const s of specs) {
      const mGroup = new THREE.Group();
      mGroup.position.set(s.x, 0, s.z);
      mGroup.rotation.y = s.rotY;
      mGroup.scale.setScalar(s.scale);
      this.group.add(mGroup);

      // Plump cottage stalk
      mesh(mGroup, new THREE.CylinderGeometry(1.75, 2.15, 2.8, 16), stalkMat, 0, 1.4, 0, true);

      // Wide domed pastel mushroom cap
      const capMat = mat(s.cap, { rough: 0.4, emissive: s.cap, ei: 0.1 });
      const cap = mesh(mGroup, new THREE.SphereGeometry(3.25, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), capMat, 0, 2.55, 0, true);
      cap.scale.set(1, 0.78, 1);

      // Cap underside gills disc
      mesh(mGroup, new THREE.CylinderGeometry(3.12, 2.0, 0.24, 18), mat('#FFEBF6', { rough: 0.75 }), 0, 2.58, 0, false);

      // Polka-dot pastel spots around the cap
      const spotMat = mat(s.spot, { rough: 0.45, emissive: s.spot, ei: 0.15 });
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.3;
        const elev = i % 2 === 0 ? 0.55 : 0.95;
        const r = Math.cos(elev) * 3.15;
        const sy = 2.55 + Math.sin(elev) * 3.25 * 0.78;
        const dot = mesh(mGroup, spotGeo, spotMat, Math.cos(a) * r, sy, Math.sin(a) * r, false);
        dot.scale.set(1, 0.55, 1);
      }

      // Cozy arched doorway + golden doorknob
      mesh(mGroup, new THREE.BoxGeometry(1.15, 1.7, 0.35), doorMat, 0, 0.88, 1.92, false);
      mesh(mGroup, new THREE.TorusGeometry(0.62, 0.1, 8, 14, Math.PI), goldMat, 0, 1.72, 2.08, false);
      mesh(mGroup, new THREE.SphereGeometry(0.09, 6, 6), goldMat, 0.32, 0.85, 2.14, false);

      // Two warm glowing cottage windows
      for (const side of [-1, 1]) {
        const wa = side * 1.05;
        const wx = Math.sin(wa) * 1.95;
        const wz = Math.cos(wa) * 1.95;
        const win = mesh(mGroup, new THREE.CylinderGeometry(0.36, 0.36, 0.22, 12), winMat, wx, 1.55, wz, false);
        win.rotation.x = Math.PI / 2;
        win.rotation.z = -wa;
      }

      // Cute miniature chimney
      mesh(mGroup, new THREE.CylinderGeometry(0.28, 0.34, 1.1, 8), stalkMat, 1.2, 4.75, -0.6, false);

      this.colliders.add(s.x, s.z, 2.5 * s.scale);
    }
  }

  private buildHeartHedges(): void {
    const hedgePositions: [number, number, number][] = [
      [-9.5, 11.5, 0.3],
      [9.5, 11.5, -0.3],
      [-11.5, -14.5, 0.5],
      [11.5, -14.5, -0.5],
      [-26.5, -1.5, Math.PI / 2],
      [26.5, -1.5, -Math.PI / 2],
      [-13.0, 19.5, 0.25],
      [13.0, 19.5, -0.25]
    ];

    const hedgeGeo = createHeartGeo(1.55, 0.82);
    const blossomGeo = createHeartGeo(0.26, 0.14);
    const hedgeMat = mat('#64D6A3', { rough: 0.72 });
    const baseMat = mat('#FFF5FB', { rough: 0.55 });
    const pinkBlossomMat = mat('#FFB7E1', { rough: 0.4, emissive: '#FFB7E1', ei: 0.25 });
    const goldBlossomMat = mat('#FFD700', { rough: 0.25, metal: 0.72 });

    for (let i = 0; i < hedgePositions.length; i++) {
      const [hx, hz, rotY] = hedgePositions[i];
      const hg = new THREE.Group();
      hg.position.set(hx, 0, hz);
      hg.rotation.y = rotY;
      this.group.add(hg);

      mesh(hg, new THREE.CylinderGeometry(1.15, 1.3, 0.36, 12), baseMat, 0, 0.18, 0, false);
      mesh(hg, hedgeGeo, hedgeMat, 0, 1.55, 0, false);

      // Cute heart-shaped floral accents on both faces of the topiary
      mesh(hg, blossomGeo, pinkBlossomMat, -0.55, 1.85, 0.46, false);
      mesh(hg, blossomGeo, goldBlossomMat, 0.52, 1.75, 0.46, false);
      mesh(hg, blossomGeo, pinkBlossomMat, 0.0, 1.25, -0.46, false);

      this.colliders.add(hx, hz, 1.45);
    }
  }

  private buildPastelFlowersInstanced(): void {
    // 144 scattered pastel flowers built with InstancedMesh (3 draw calls total)
    const count = 144;
    const stemGeo = new THREE.CylinderGeometry(0.03, 0.04, 0.36, 5);
    const petalGeo = createStarGeo(0.24, 0.12, 0.05);
    petalGeo.rotateX(Math.PI / 2);
    const centerGeo = new THREE.SphereGeometry(0.085, 6, 6);

    const stemInst = new THREE.InstancedMesh(stemGeo, mat('#59C993', { rough: 0.8 }), count);
    const petalInst = new THREE.InstancedMesh(petalGeo, mat('#FFFFFF', { rough: 0.45 }), count);
    const centerInst = new THREE.InstancedMesh(centerGeo, mat('#FFD700', { rough: 0.3, emissive: '#FFD700', ei: 0.25 }), count);
    stemInst.castShadow = false;
    petalInst.castShadow = false;
    centerInst.castShadow = false;

    const palette = [
      new THREE.Color('#FFB7E1'),
      new THREE.Color('#C8A2FF'),
      new THREE.Color('#FFF3B0'),
      new THREE.Color('#9FE8FF'),
      new THREE.Color('#FFD1DC')
    ];

    const dummy = new THREE.Object3D();
    let placed = 0;
    let seed = 1337;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    let guard = 0;
    while (placed < count && guard < 2000) {
      guard++;
      const angle = nextRand() * Math.PI * 2;
      const dist = 5.8 + Math.sqrt(nextRand()) * (ISLAND_RADIUS - 7.5);
      const fx = Math.cos(angle) * dist;
      const fz = Math.sin(angle) * dist;

      // Keep spawn, exit, castle, throne dais, unicorn, arch clouds, and main path clear
      if (Math.hypot(fx - this.spawnLocal.x, fz - this.spawnLocal.z) < 6.0) continue;
      if (Math.hypot(fx - this.exitLocal.x, fz - this.exitLocal.z) < 6.0) continue;
      if (Math.hypot(fx, fz - 2) < 5.6) continue;
      if (Math.hypot(fx, fz + 21) < 8.5) continue;
      if (Math.hypot(fx - THRONE_X, fz - THRONE_Z) < 4.2) continue;
      if (Math.hypot(fx + 15, fz + 6) < 3.4) continue;
      if (Math.hypot(fx + 19, fz - 2) < 3.5 || Math.hypot(fx - 19, fz - 2) < 3.5) continue;
      if (Math.abs(fx) < 1.8 && fz > -14 && fz < 22) continue;

      const scale = 0.78 + nextRand() * 0.55;
      const rotY = nextRand() * Math.PI * 2;

      dummy.position.set(fx, 0.18 * scale, fz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      stemInst.setMatrixAt(placed, dummy.matrix);

      dummy.position.set(fx, 0.37 * scale, fz);
      dummy.updateMatrix();
      petalInst.setMatrixAt(placed, dummy.matrix);
      petalInst.setColorAt(placed, palette[placed % palette.length]);

      dummy.position.set(fx, 0.41 * scale, fz);
      dummy.updateMatrix();
      centerInst.setMatrixAt(placed, dummy.matrix);

      placed++;
    }

    stemInst.count = placed;
    petalInst.count = placed;
    centerInst.count = placed;
    stemInst.instanceMatrix.needsUpdate = true;
    petalInst.instanceMatrix.needsUpdate = true;
    centerInst.instanceMatrix.needsUpdate = true;
    if (petalInst.instanceColor) petalInst.instanceColor.needsUpdate = true;

    this.group.add(stemInst, petalInst, centerInst);
  }

  private buildFairyLanterns(): void {
    const coords: [number, number, number][] = [
      [-5.5, 2.8, 16],
      [5.5, 2.8, 16],
      [-7.5, 3.0, 6],
      [7.5, 3.0, 6],
      [-8.5, 3.1, -6],
      [8.5, 3.1, -6],
      [-15, 3.3, 4],
      [15, 3.3, 4],
      [-6.5, 3.2, -13],
      [6.5, 3.2, -13],
      [-17, 3.0, -14],
      [17, 3.0, -14]
    ];

    const orbGeo = new THREE.SphereGeometry(0.32, 10, 10);
    const ringGeo = new THREE.TorusGeometry(0.46, 0.045, 6, 16);
    const goldMat = mat('#FFD700', { rough: 0.2, metal: 0.85, emissive: '#FFD700', ei: 0.35 });
    const orbColors = ['#FFF3B0', '#FFB7E1', '#C8A2FF', '#A8F0D1'];

    for (let i = 0; i < coords.length; i++) {
      const [lx, ly, lz] = coords[i];
      const c = orbColors[i % orbColors.length];
      const lg = new THREE.Group();
      lg.position.set(lx, ly, lz);
      this.group.add(lg);

      mesh(lg, orbGeo, mat(c, { rough: 0.15, emissive: c, ei: 1.05 }), 0, 0, 0, false);
      const ring = mesh(lg, ringGeo, goldMat, 0, 0, 0, false);
      ring.rotation.x = 0.7;

      this.lanterns.push({
        obj: lg,
        ring,
        baseY: ly,
        phase: i * 0.75
      });
    }
  }

  private buildFlutteringFairies(): void {
    // 5 little fluttering fairies orbiting hero landmarks
    const specs: { cx: number; cy: number; cz: number; rx: number; rz: number; ry: number; speed: number; color: string }[] = [
      { cx: -15, cy: 3.8, cz: -6, rx: 3.4, rz: 3.4, ry: 0.55, speed: 1.15, color: '#FFB7E1' }, // Unicorn
      { cx: 0, cy: 13.5, cz: -21, rx: 5.5, rz: 5.5, ry: 0.9, speed: 0.85, color: '#FFD700' },  // Castle spire
      { cx: THRONE_X, cy: 3.5, cz: THRONE_Z, rx: 3.2, rz: 3.2, ry: 0.5, speed: 1.05, color: '#C8A2FF' }, // Throne
      { cx: -22, cy: 4.8, cz: -14, rx: 3.8, rz: 3.8, ry: 0.5, speed: 1.25, color: '#A8F0D1' }, // NW Mushroom
      { cx: 0, cy: 8.5, cz: 2, rx: 6.2, rz: 3.5, ry: 1.1, speed: 0.95, color: '#FFF3B0' }      // Rainbow Arch
    ];

    const bodyGeo = new THREE.SphereGeometry(0.18, 8, 8);
    const wingGeo = new THREE.CircleGeometry(0.32, 6);

    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const fg = new THREE.Group();
      fg.position.set(s.cx, s.cy, s.cz);
      this.group.add(fg);

      const coreMat = mat(s.color, { rough: 0.15, emissive: s.color, ei: 1.3 });
      const wingMat = mat('#FFFFFF', {
        rough: 0.15,
        emissive: s.color,
        ei: 0.75,
        opacity: 0.78,
        side: THREE.DoubleSide
      });

      mesh(fg, bodyGeo, coreMat, 0, 0, 0, false);

      const wingL = mesh(fg, wingGeo, wingMat, -0.22, 0.06, 0, false);
      wingL.scale.set(1.2, 0.7, 1);
      const wingR = mesh(fg, wingGeo, wingMat, 0.22, 0.06, 0, false);
      wingR.scale.set(1.2, 0.7, 1);

      this.fairies.push({
        group: fg,
        wingL,
        wingR,
        cx: s.cx,
        cy: s.cy,
        cz: s.cz,
        rx: s.rx,
        rz: s.rz,
        ry: s.ry,
        speed: s.speed,
        phase: i * 1.35
      });
    }
  }

  private buildFairyDustPoints(): void {
    const count = 210;
    this.dustPositions = new Float32Array(count * 3);
    this.dustSpeeds = new Float32Array(count);
    this.dustPhases = new Float32Array(count);
    this.dustBaseX = new Float32Array(count);
    this.dustBaseZ = new Float32Array(count);
    const colors = new Float32Array(count * 3);

    const palette = [
      new THREE.Color('#FFD700'),
      new THREE.Color('#FFF3B0'),
      new THREE.Color('#FFB7E1'),
      new THREE.Color('#E2C8FF')
    ];

    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * (ISLAND_RADIUS - 1.5);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = 0.6 + Math.random() * 14.5;

      this.dustBaseX[i] = x;
      this.dustBaseZ[i] = z;
      this.dustPositions[i * 3] = x;
      this.dustPositions[i * 3 + 1] = y;
      this.dustPositions[i * 3 + 2] = z;
      this.dustSpeeds[i] = 0.35 + Math.random() * 0.55;
      this.dustPhases[i] = Math.random() * Math.PI * 2;

      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    this.dustGeo = new THREE.BufferGeometry();
    this.dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    this.dustGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const ptsMat = new THREE.PointsMaterial({
      size: 0.36,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    const pts = new THREE.Points(this.dustGeo, ptsMat);
    pts.frustumCulled = false;
    this.group.add(pts);
  }

  private buildCrystals(): void {
    const coreGeo = new THREE.OctahedronGeometry(0.46, 0);
    coreGeo.scale(0.85, 1.48, 0.85);
    const auraGeo = new THREE.OctahedronGeometry(0.68, 0);
    auraGeo.scale(0.95, 1.45, 0.95);
    const starRingGeo = createStarGeo(0.24, 0.11, 0.06);
    const goldStarMat = mat('#FFD700', { rough: 0.2, metal: 0.82, emissive: '#FFD700', ei: 0.6 });
    const beamGeo = new THREE.CylinderGeometry(0.16, 0.44, 1.0, 10, 1, true);
    beamGeo.translate(0, 0.5, 0);

    for (let i = 0; i < CRYSTAL_SPECS.length; i++) {
      const spec = CRYSTAL_SPECS[i];
      const cg = new THREE.Group();
      const baseY = 1.2;
      cg.position.set(spec.x, baseY, spec.z);
      this.group.add(cg);

      const coreMat = mat(spec.color, {
        rough: 0.12,
        metal: 0.18,
        emissive: spec.color,
        ei: 0.85
      });
      mesh(cg, coreGeo, coreMat, 0, 0, 0, false);

      const auraMat = mat(spec.color, {
        rough: 0.1,
        emissive: '#FFF3B0',
        ei: 0.65,
        opacity: 0.26
      });
      const auraMesh = mesh(cg, auraGeo, auraMat, 0, 0, 0, false);

      const starRing = mesh(cg, starRingGeo, goldStarMat, 0, 0.85, 0, false);

      const beamMat = new THREE.MeshBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
      });
      const beamMesh = new THREE.Mesh(beamGeo, beamMat);
      beamMesh.position.set(spec.x, 0.35, spec.z);
      beamMesh.scale.set(0.85, 7.5, 0.85);
      this.group.add(beamMesh);

      this.crystals.push({
        index: i,
        obj: cg,
        coreMat,
        auraMesh,
        auraMat,
        starRing,
        beamMesh,
        beamMat,
        x: spec.x,
        baseY,
        z: spec.z,
        color: spec.color,
        phase: i * 0.9,
        taken: false
      });
    }
  }

  private buildHeartRainPool(): void {
    const heartGeo = createHeartGeo(0.32, 0.12);
    const colors = ['#FFB7E1', '#FFD700', '#C8A2FF', '#A8F0D1', '#FFF3B0'];
    const mats = colors.map((c) => mat(c, { rough: 0.2, emissive: c, ei: 0.75 }));

    for (let i = 0; i < 28; i++) {
      const hm = mesh(this.group, heartGeo, mats[i % mats.length], THRONE_X, -10, THRONE_Z, false);
      hm.visible = false;
      this.heartDrops.push({
        mesh: hm,
        vx: 0,
        vy: 0,
        vz: 0,
        spinY: 0,
        spinZ: 0,
        life: 0,
        maxLife: 1
      });
    }
  }

  private launchHeartRain(): void {
    this.heartRainActive = true;
    for (let i = 0; i < this.heartDrops.length; i++) {
      const h = this.heartDrops[i];
      const a = (i / this.heartDrops.length) * Math.PI * 2 + Math.random() * 0.4;
      const r = 0.4 + Math.random() * 3.0;
      h.mesh.position.set(
        THRONE_X + Math.cos(a) * r,
        4.2 + Math.random() * 3.4,
        THRONE_Z + Math.sin(a) * r
      );
      h.mesh.scale.setScalar(0.75 + Math.random() * 0.65);
      h.mesh.rotation.set(0, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.5);
      h.vx = (Math.random() - 0.5) * 0.9;
      h.vy = -(1.1 + Math.random() * 1.1);
      h.vz = (Math.random() - 0.5) * 0.9;
      h.spinY = (Math.random() > 0.5 ? 1 : -1) * (2.0 + Math.random() * 2.5);
      h.spinZ = (Math.random() - 0.5) * 2.0;
      h.maxLife = 3.2 + Math.random() * 1.5;
      h.life = h.maxLife;
      h.mesh.visible = true;
    }
  }

  private resetArchSegment(seg: ArchSegment): void {
    seg.lit = false;
    seg.pop = 0;
    seg.bandMat.emissiveIntensity = 0.16;
    seg.bandMat.opacity = 0.48;
    seg.gemMat.emissiveIntensity = 0.25;
    seg.gemMesh.scale.set(0.85, 1.25, 0.85);
  }

  private lightArchSegment(index: number): void {
    const seg = this.archSegments[index];
    if (!seg) return;
    seg.lit = true;
    seg.pop = 1.0;
    seg.bandMat.emissiveIntensity = 1.25;
    seg.bandMat.opacity = 0.96;
    seg.gemMat.emissiveIntensity = 1.55;
  }

  public start(ctx: WorldContext): void {
    this.phase = 'countdown';
    this.countdown = COUNTDOWN_DURATION;
    this.lastCountdownDigit = 3;
    this.elapsed = 0;
    this.timeLeft = TIME_LIMIT;
    this.foundCount = 0;
    this.rewarded = false;
    this.hudSyncAccum = 0;
    this.nearestCrystalDist = 99;
    this.lastTempTier = 3;

    // Reset throne Easter egg state
    this.throneTimer = 0;
    this.throneEggTriggered = false;
    this.heartRainActive = false;
    this.throneRingMat.emissiveIntensity = 0.35;
    this.throneRingMat.opacity = 0.45;
    this.throneRingMesh.scale.setScalar(1);

    for (let i = 0; i < this.heartDrops.length; i++) {
      this.heartDrops[i].life = 0;
      this.heartDrops[i].mesh.visible = false;
    }

    // Reset all 8 crystals
    for (let i = 0; i < this.crystals.length; i++) {
      const c = this.crystals[i];
      c.taken = false;
      c.obj.visible = true;
      c.obj.position.y = c.baseY;
      c.obj.scale.setScalar(1);
      c.coreMat.emissiveIntensity = 0.85;
      c.auraMat.opacity = 0.26;
      c.auraMesh.scale.setScalar(1);
      c.beamMesh.visible = true;
      c.beamMesh.scale.set(0.85, 7.5, 0.85);
      c.beamMat.opacity = 0.16;
    }

    // Reset all 8 rainbow arch segments
    for (let i = 0; i < this.archSegments.length; i++) {
      this.resetArchSegment(this.archSegments[i]);
    }

    // Reset castle crown celebration glow
    this.crownGoldMat.emissiveIntensity = 0.45;
    this.crownGroup.position.y = 18.7;

    ctx.refreshHud();
  }

  public update(dt: number, playerLocal: THREE.Vector3, ctx: WorldContext): void {
    const safeDt = Math.min(dt, 0.1);
    this.animTime += safeDt;
    const t = this.animTime;

    // 1. Animate spinning princess crown on top of castle
    this.crownGroup.rotation.y += safeDt * (this.phase === 'won' ? 2.8 : 1.15);
    this.crownGroup.position.y = (this.phase === 'won' ? 19.35 : 18.7) + Math.sin(t * 2.4) * 0.22;
    if (this.phase === 'won') {
      this.crownGoldMat.emissiveIntensity = 0.95 + Math.sin(t * 6) * 0.3;
    }

    // 2. Animate bobbing fairy lantern orbs
    for (let i = 0; i < this.lanterns.length; i++) {
      const l = this.lanterns[i];
      l.obj.position.y = l.baseY + Math.sin(t * 2.1 + l.phase) * 0.28;
      l.ring.rotation.y += safeDt * 1.4;
      l.ring.rotation.z = Math.sin(t * 1.5 + l.phase) * 0.35;
    }

    // 3. Animate 5 fluttering fairies orbiting props
    for (let i = 0; i < this.fairies.length; i++) {
      const f = this.fairies[i];
      const a = t * f.speed + f.phase;
      const nx = f.cx + Math.cos(a) * f.rx;
      const nz = f.cz + Math.sin(a) * f.rz;
      const ny = f.cy + Math.sin(a * 2.1) * f.ry;
      f.group.position.set(nx, ny, nz);
      f.group.rotation.y = -a;
      const flap = Math.sin(t * 26 + f.phase) * 0.65;
      f.wingL.rotation.y = 0.45 + flap;
      f.wingR.rotation.y = -0.45 - flap;
    }

    // 4. Animate floating golden fairy-dust sparkles
    const posAttr = this.dustGeo.attributes.position as THREE.BufferAttribute;
    const count = this.dustSpeeds.length;
    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      let y = this.dustPositions[idx + 1] + this.dustSpeeds[i] * safeDt;
      if (y > 15.2) y = 0.6;
      const ph = this.dustPhases[i];
      this.dustPositions[idx] = this.dustBaseX[i] + Math.sin(t * 0.7 + ph) * 0.55;
      this.dustPositions[idx + 1] = y;
      this.dustPositions[idx + 2] = this.dustBaseZ[i] + Math.cos(t * 0.6 + ph) * 0.55;
    }
    posAttr.needsUpdate = true;

    // 5. Animate rainbow arch segments (pop + celebration shimmer)
    for (let i = 0; i < this.archSegments.length; i++) {
      const seg = this.archSegments[i];
      seg.gemMesh.rotation.y += safeDt * (seg.lit ? 2.6 : 0.7);
      if (seg.lit) {
        if (seg.pop > 0) {
          seg.pop = Math.max(0, seg.pop - safeDt * 2.2);
          const s = 1 + Math.sin(seg.pop * Math.PI) * 0.55;
          seg.gemMesh.scale.set(0.95 * s, 1.45 * s, 0.95 * s);
        } else {
          const wave = this.phase === 'won' ? 0.38 * Math.sin(t * 6 - i * 0.7) : 0.14 * Math.sin(t * 3 + i);
          seg.bandMat.emissiveIntensity = 1.2 + wave;
          seg.gemMesh.scale.set(0.95, 1.45, 0.95);
        }
      }
    }

    // 6. Animate golden princess throne Easter egg (stand on dais for 3s)
    const dThrone = Math.hypot(playerLocal.x - THRONE_X, playerLocal.z - THRONE_Z);
    const onDais = dThrone <= THRONE_DAIS_INNER_R + 0.35 && playerLocal.y >= 0.15;
    if (!this.throneEggTriggered) {
      if (onDais) {
        this.throneTimer += safeDt;
        const p = Math.min(1, this.throneTimer / THRONE_EGG_DURATION);
        this.throneRingMat.emissiveIntensity = 0.45 + p * 1.65;
        this.throneRingMat.opacity = 0.5 + p * 0.45;
        const pulse = 1 + p * 0.16 + Math.sin(t * 10) * 0.04 * p;
        this.throneRingMesh.scale.setScalar(pulse);

        if (this.throneTimer >= THRONE_EGG_DURATION) {
          this.throneEggTriggered = true;
          this.launchHeartRain();
          this.tmpPos.set(THRONE_X, 2.2, THRONE_Z);
          ctx.burst(this.tmpPos, '#FFB7E1', 36, true);
          ctx.sfx('magic');
          ctx.addStars(3);
          ctx.notify('👑 Peri Kraliçesi Tahtı! +3 ⭐');
          ctx.refreshHud();
        }
      } else if (this.throneTimer > 0) {
        this.throneTimer = Math.max(0, this.throneTimer - safeDt * 1.5);
        const p = this.throneTimer / THRONE_EGG_DURATION;
        this.throneRingMat.emissiveIntensity = 0.35 + p * 1.5;
        this.throneRingMat.opacity = 0.45 + p * 0.45;
        this.throneRingMesh.scale.setScalar(1 + p * 0.16);
      }
    } else {
      this.throneRingMat.emissiveIntensity = 0.9 + Math.sin(t * 4) * 0.3;
    }

    // 7. Update active heart rain particles
    if (this.heartRainActive) {
      let anyAlive = false;
      for (let i = 0; i < this.heartDrops.length; i++) {
        const h = this.heartDrops[i];
        if (h.life <= 0) continue;
        h.life -= safeDt;
        if (h.life <= 0 || h.mesh.position.y < 0.25) {
          h.life = 0;
          h.mesh.visible = false;
          continue;
        }
        anyAlive = true;
        h.mesh.position.x += (h.vx + Math.sin(t * 3.5 + i) * 0.35) * safeDt;
        h.mesh.position.y += h.vy * safeDt;
        h.mesh.position.z += (h.vz + Math.cos(t * 3.2 + i) * 0.35) * safeDt;
        h.mesh.rotation.y += h.spinY * safeDt;
        h.mesh.rotation.z += h.spinZ * safeDt;
        if (h.life < 0.6) {
          h.mesh.scale.setScalar(Math.max(0.05, (h.life / 0.6) * 0.9));
        }
      }
      this.heartRainActive = anyAlive;
    }

    // 8. Countdown phase
    if (this.phase === 'countdown') {
      // Gently animate uncollected crystals during countdown
      for (let i = 0; i < this.crystals.length; i++) {
        const c = this.crystals[i];
        c.obj.rotation.y += safeDt * 1.8;
        c.obj.position.y = c.baseY + Math.sin(t * 2.8 + c.phase) * 0.2;
        c.beamMat.opacity = 0.14 + Math.sin(t * 3.2 + c.phase) * 0.04;
      }

      this.countdown -= safeDt;
      const digit = this.getCountdownDigit();
      if (digit !== this.lastCountdownDigit) {
        this.lastCountdownDigit = digit;
        ctx.refreshHud();
      }
      if (this.countdown <= 0) {
        this.phase = 'playing';
        ctx.sfx('checkpoint');
        ctx.notify('🚦 Hazır... BAŞLA!');
        ctx.refreshHud();
      }
      return;
    }

    // 9. Playing phase: timer, crystals, proximity shimmer, win/lose
    if (this.phase !== 'playing') return;

    this.elapsed += safeDt;
    this.timeLeft = Math.max(0, TIME_LIMIT - this.elapsed);

    let minDist = 999;
    let pickedAny = false;
    const remainingBefore = this.crystals.length - this.foundCount;
    const boostBeams = remainingBefore > 0 && remainingBefore <= 3;

    for (let i = 0; i < this.crystals.length; i++) {
      const c = this.crystals[i];
      if (c.taken) continue;

      const dx = playerLocal.x - c.x;
      const dz = playerLocal.z - c.z;
      const distSq = dx * dx + dz * dz;
      const dist = Math.sqrt(distSq);
      if (dist < minDist) minDist = dist;

      // Magical vertical pastel fairy-light beams (brighter & taller when <= 3 remain!)
      const beamH = boostBeams ? 16.0 : 7.5;
      const beamW = (boostBeams ? 1.25 : 0.85) + Math.sin(t * 4.0 + c.phase) * 0.12;
      c.beamMesh.scale.set(beamW, beamH, beamW);
      c.beamMat.opacity = (boostBeams ? 0.34 : 0.16) + Math.sin(t * 4.6 + c.phase) * (boostBeams ? 0.11 : 0.05);
      c.beamMesh.rotation.y += safeDt * 1.2;

      // Within 6m: pulse brighter, bigger, and faster shimmer!
      const isNear = dist < CRYSTAL_PROXIMITY_RADIUS;
      if (isNear) {
        const closeness = 1 - dist / CRYSTAL_PROXIMITY_RADIUS;
        const pulse = 1.18 + closeness * 0.26 + Math.sin(t * 9.5 + c.phase) * 0.14;
        c.obj.scale.setScalar(pulse);
        c.obj.rotation.y += safeDt * (3.6 + closeness * 2.4);
        c.obj.position.y = c.baseY + Math.sin(t * 4.5 + c.phase) * 0.26;
        c.coreMat.emissiveIntensity = 1.45 + Math.sin(t * 11 + c.phase) * 0.45;
        c.auraMat.opacity = 0.44 + Math.sin(t * 10 + c.phase) * 0.18;
        c.auraMesh.scale.setScalar(1.18 + Math.sin(t * 9) * 0.12);
        c.starRing.rotation.y -= safeDt * 4.5;
      } else {
        c.obj.scale.setScalar(1);
        c.obj.rotation.y += safeDt * 1.9;
        c.obj.position.y = c.baseY + Math.sin(t * 2.8 + c.phase) * 0.2;
        c.coreMat.emissiveIntensity = 0.85;
        c.auraMat.opacity = 0.24;
        c.auraMesh.scale.setScalar(1);
        c.starRing.rotation.y -= safeDt * 1.5;
      }

      // Collect check (pickRadius = 2.0)
      const dy = playerLocal.y + 0.9 - c.baseY;
      if (distSq < CRYSTAL_PICK_RADIUS * CRYSTAL_PICK_RADIUS && Math.abs(dy) < 1.9) {
        c.taken = true;
        c.obj.visible = false;
        c.beamMesh.visible = false;
        this.foundCount++;
        pickedAny = true;

        this.lightArchSegment(c.index);
        this.tmpPos.set(c.x, c.baseY, c.z);
        ctx.burst(this.tmpPos, c.color, 22, false);
        ctx.sfx('star');
      }
    }

    this.nearestCrystalDist = minDist;

    // Check win condition
    if (this.foundCount >= this.crystals.length) {
      this.phase = 'won';
      if (!this.rewarded) {
        this.rewarded = true;
        ctx.sfx('victory');
        this.tmpPos.set(playerLocal.x, playerLocal.y + 1.5, playerLocal.z);
        ctx.burst(this.tmpPos, '#FFD700', 45, true);
        ctx.addStars(25);
        const isRecord = this.best.submit(this.elapsed);
        ctx.markCleared();
        ctx.notify(
          isRecord
            ? `👑 Prensesin tacı kurtarıldı! 🏆 YENİ REKOR (${fmtSec(this.elapsed)}) • +25 ⭐`
            : `👑 Prensesin tacı kurtarıldı! ${fmtSec(this.elapsed)} • +25 ⭐`
        );
      }
      ctx.refreshHud();
      return;
    }

    // Check timeout lose condition
    if (this.timeLeft <= 0) {
      this.phase = 'lost';
      ctx.sfx('fail');
      ctx.notify('Az kaldı! Tekrar Oyna butonuna bas 💪');
      ctx.refreshHud();
      return;
    }

    // Keep HUD timer and hot/cold hint smoothly refreshed
    const tier = this.getTempTier(minDist);
    this.hudSyncAccum += safeDt;
    if (pickedAny || tier !== this.lastTempTier || this.hudSyncAccum >= 0.15) {
      this.lastTempTier = tier;
      this.hudSyncAccum = 0;
      ctx.refreshHud();
    }
  }

  public resolveGround(playerLocal: THREE.Vector3, _velY: number, _ctx: WorldContext): WorldGroundResult {
    const dThrone = Math.hypot(playerLocal.x - THRONE_X, playerLocal.z - THRONE_Z);
    if (dThrone <= THRONE_DAIS_INNER_R) {
      this.groundRes.groundY = THRONE_DAIS_TOP_Y;
    } else if (dThrone <= THRONE_DAIS_OUTER_R) {
      this.groundRes.groundY = THRONE_DAIS_STEP_Y;
    } else {
      this.groundRes.groundY = 0;
    }
    return this.groundRes;
  }

  public resolveCollisions(playerLocal: THREE.Vector3, radius: number): void {
    this.colliders.resolve(playerLocal, radius);
    clampToRadius(playerLocal, PLAY_CLAMP_RADIUS);
  }

  public getRespawn(): THREE.Vector3 {
    return this.spawnLocal.clone();
  }

  private getCountdownDigit(): number {
    const norm = (this.countdown / COUNTDOWN_DURATION) * 3;
    return Math.min(3, Math.max(1, Math.ceil(norm)));
  }

  private getTempTier(dist: number): number {
    if (dist < 6) return 0;
    if (dist < 13) return 1;
    if (dist < 22) return 2;
    return 3;
  }

  private getTempHint(dist: number): string {
    if (dist < 6) return 'Çok Sıcak! 🔥';
    if (dist < 13) return 'Sıcak! 🌡️';
    if (dist < 22) return 'Ilık 🙂';
    return 'Soğuk ❄️';
  }

  public getHud(): WorldHudInfo {
    const bestVal = this.best.get();
    const bestLine = bestVal !== null ? `🏆 En İyi: ${fmtSec(bestVal)}` : undefined;

    if (this.phase === 'countdown') {
      const digit = this.getCountdownDigit();
      return {
        status: `🚦 3..2..1 — ${digit}`,
        best: bestLine,
        hint: '8 gizli peri tozu kristalini bul!'
      };
    }

    if (this.phase === 'won') {
      return {
        status: `👑 8/8 Kristal • ${fmtSec(this.elapsed)}`,
        best: bestLine,
        hint: 'Prensesin tacı kurtarıldı! ✨',
        finished: true
      };
    }

    if (this.phase === 'lost') {
      return {
        status: `⏱️ Süre Doldu • ${this.foundCount}/8 Kristal`,
        best: bestLine,
        hint: 'Az kaldı! Tekrar Oyna butonuna bas 💪',
        finished: true
      };
    }

    return {
      status: `🦄 ${this.foundCount}/8 Kristal • ⏱️ ${fmtSec(this.timeLeft)}`,
      best: bestLine,
      hint: `Kristal Mesafesi: ${this.getTempHint(this.nearestCrystalDist)}`
    };
  }
}
