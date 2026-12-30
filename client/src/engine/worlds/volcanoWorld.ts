import * as THREE from 'three';
import type { AdventureWorld, WorldContext, WorldGroundResult, WorldHudInfo } from './types';
import {
  BestRecord,
  CircleColliders,
  addBackdrop,
  clampToRadius,
  fmtSec,
  mat,
  mesh
} from './worldKit';

type PlatformKind = 'normal' | 'moving' | 'sinking' | 'checkpoint';
type SinkState = 'idle' | 'warning' | 'sunk' | 'rising';
type GamePhase = 'countdown' | 'playing' | 'won' | 'failed';

interface PlatformDef {
  kind: PlatformKind;
  baseX: number;
  baseZ: number;
  baseY: number;
  radius: number;
  // Moving platform config
  ampX?: number;
  ampZ?: number;
  speed?: number;
  phase?: number;
  // Checkpoint index (1..3)
  cpIndex?: number;
}

interface PlatformRuntime {
  kind: PlatformKind;
  root: THREE.Group;
  baseX: number;
  baseZ: number;
  baseY: number;
  radius: number;
  x: number;
  z: number;
  y: number;
  prevX: number;
  prevZ: number;
  dx: number;
  dz: number;
  // Moving
  ampX: number;
  ampZ: number;
  speed: number;
  phase: number;
  // Sinking
  sinkState: SinkState;
  sinkTimer: number;
  sinkOffset: number;
  crackMat?: THREE.MeshStandardMaterial;
  // Checkpoint
  cpIndex: number;
  reached: boolean;
  flagMat?: THREE.MeshStandardMaterial;
  flagPivot?: THREE.Group;
  ringMat?: THREE.MeshStandardMaterial;
}

interface AnimatedDino {
  root: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
  baseY: number;
  phase: number;
  hopAmp: number;
}

interface LavaBubbleData {
  x: number;
  z: number;
  phase: number;
  speed: number;
  maxScale: number;
}

interface SmokePuff {
  mesh: THREE.Mesh;
  phase: number;
  speed: number;
  baseX: number;
  baseZ: number;
  mat: THREE.MeshStandardMaterial;
}

const START_CENTER_X = 0;
const START_CENTER_Z = 26.5;
const START_RADIUS = 7.0;
const START_TOP_Y = 0.5;

const SUMMIT_CENTER_X = 0;
const SUMMIT_CENTER_Z = -18.5;
const SUMMIT_RADIUS = 5.2;
const SUMMIT_TOP_Y = 4.4;

const NEST_X = 0;
const NEST_Z = -18.9;
const NEST_Y = SUMMIT_TOP_Y;

const VOLCANO_X = 0;
const VOLCANO_Z = -29.5;
const TIME_LIMIT = 120;
const COUNTDOWN_DURATION = 2.5;
const LAVA_DEATH_Y = 0.35;

export class VolcanoWorld implements AdventureWorld {
  readonly id = 'volcano' as const;
  readonly label = 'Dino Lav Volkanı';
  readonly icon = '🌋';
  readonly tagline = 'Lava değme! Dino taşlarından zıplayıp tepeye çık!';
  readonly accent = '#ff4500';
  readonly group = new THREE.Group();
  readonly spawnLocal = new THREE.Vector3(0, START_TOP_Y, 24.0);
  readonly exitLocal = new THREE.Vector3(-4.4, START_TOP_Y, 27.2);
  readonly gravityMul = 1;
  readonly speedMul = 1;

  private readonly colliders = new CircleColliders();
  private readonly bestRecord = new BestRecord('volcano', true);
  private readonly platforms: PlatformRuntime[] = [];
  private readonly dinos: AnimatedDino[] = [];
  private readonly smokePuffs: SmokePuff[] = [];

  // Lava & atmosphere references
  private lavaMat!: THREE.MeshStandardMaterial;
  private craterLavaMat!: THREE.MeshStandardMaterial;
  private craterLight!: THREE.PointLight;
  private bubbleInst!: THREE.InstancedMesh;
  private readonly bubbles: LavaBubbleData[] = [];
  private emberPoints!: THREE.Points;
  private emberPosAttr!: THREE.BufferAttribute;
  private emberData!: Float32Array; // stride 4: baseX, baseZ, speedY, phase

  // Hero nest egg + baby dino easter egg
  private eggTopGroup!: THREE.Group;
  private babyDino!: AnimatedDino;
  private eggHatched = false;
  private eggHatchAnim = 0;
  private eggBonusClaimed = false;

  // Glowing golden waypoint beacon + arrow above next checkpoint / summit egg
  private waypointGroup!: THREE.Group;
  private waypointArrow!: THREE.Group;
  private waypointBeamMat!: THREE.MeshBasicMaterial;

  // Game state
  private phase: GamePhase = 'countdown';
  private countdown = COUNTDOWN_DURATION;
  private lastCountdownDigit = 3;
  private elapsed = 0;
  private animTime = 0;
  private hudRefreshTimer = 0;
  private lavaSplashCooldown = 0;
  private rewardGiven = false;
  private checkpointsReached = 0;
  private readonly respawnPos = new THREE.Vector3();

  // Reusable scratch objects (zero per-frame allocations)
  private readonly tmpVec = new THREE.Vector3();
  private readonly dummy = new THREE.Object3D();
  private readonly nestPos = new THREE.Vector3(NEST_X, NEST_Y + 0.9, NEST_Z);

  constructor() {
    this.respawnPos.copy(this.spawnLocal);

    // 1. Sky backdrop (smoky volcanic dark top -> fiery lava orange horizon)
    addBackdrop(this.group, '#2B1B17', '#FF4500', 170);

    // 2. Glowing animated lava sea + bubbles + embers
    this.buildLavaSea();
    this.buildEmbers();

    // 3. Start Island & Summit Goal Island
    this.buildStartIsland();
    this.buildSummitIsland();

    // 4. Towering Volcano Cone behind the Summit Island
    this.buildVolcanoCone();

    // 5. Winding Platform Hop course (20 stepping rocks: 11 normal, 3 moving, 3 sinking, 3 checkpoints)
    this.buildPlatforms();
    this.buildWaypointBeacon();

    // 6. Scenic volcanic crags, side islands, cute dinos, eggs, palm ferns, cartoon dino bones
    this.buildScenicDecor();
  }

  // ---------------------------------------------------------------------------
  // Scene Construction
  // ---------------------------------------------------------------------------

  private buildLavaSea() {
    this.lavaMat = mat('#FF4500', {
      rough: 0.35,
      metal: 0.05,
      emissive: '#FF4500',
      ei: 0.95
    });
    const sea = mesh(
      this.group,
      new THREE.CircleGeometry(140, 48),
      this.lavaMat,
      0,
      0,
      0,
      false
    );
    sea.rotation.x = -Math.PI / 2;

    // Subtle glowing golden magma rings beneath the main course
    const glowRingMat = mat('#FFB703', {
      rough: 0.3,
      emissive: '#FFB703',
      ei: 1.1,
      opacity: 0.42
    });
    const ringGeo = new THREE.RingGeometry(10, 12.5, 36);
    const r1 = mesh(this.group, ringGeo, glowRingMat, 0, 0.03, -29.5, false);
    r1.rotation.x = -Math.PI / 2;
    const r2 = mesh(this.group, new THREE.RingGeometry(21, 22.8, 40), glowRingMat, 0, 0.03, 4, false);
    r2.rotation.x = -Math.PI / 2;

    // Animated rising & popping lava bubbles (InstancedMesh, 32 instances)
    const bubbleCount = 32;
    const bubbleGeo = new THREE.SphereGeometry(0.55, 10, 8);
    const bubbleMat = mat('#FFB703', {
      rough: 0.2,
      emissive: '#FF6A00',
      ei: 1.35
    });
    this.bubbleInst = new THREE.InstancedMesh(bubbleGeo, bubbleMat, bubbleCount);
    this.bubbleInst.castShadow = false;
    this.bubbleInst.receiveShadow = false;
    this.bubbleInst.frustumCulled = false;

    for (let i = 0; i < bubbleCount; i++) {
      // Deterministic golden-angle scatter inside playable lava sea
      const angle = i * 2.39996;
      const dist = 5 + ((i * 7.3) % 28);
      const bx = Math.cos(angle) * dist;
      const bz = Math.sin(angle) * dist + 2;
      this.bubbles.push({
        x: bx,
        z: bz,
        phase: (i * 0.37) % 1,
        speed: 0.32 + (i % 5) * 0.07,
        maxScale: 0.55 + (i % 4) * 0.24
      });
      this.dummy.position.set(bx, -0.3, bz);
      this.dummy.scale.setScalar(0.01);
      this.dummy.updateMatrix();
      this.bubbleInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.bubbleInst.instanceMatrix.needsUpdate = true;
    this.group.add(this.bubbleInst);
  }

  private buildEmbers() {
    const count = 130;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    this.emberData = new Float32Array(count * 4);

    const cGold = new THREE.Color('#FFB703');
    const cRed = new THREE.Color('#FF4500');
    const cAsh = new THREE.Color('#8D6E63');
    const tmpC = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const angle = i * 2.39996 + 0.5;
      const rad = 3 + ((i * 11.7) % 34);
      const bx = Math.cos(angle) * rad;
      const bz = Math.sin(angle) * rad - 4;
      const by = (i * 1.93) % 20;

      positions[i * 3] = bx;
      positions[i * 3 + 1] = by;
      positions[i * 3 + 2] = bz;

      this.emberData[i * 4] = bx;
      this.emberData[i * 4 + 1] = bz;
      this.emberData[i * 4 + 2] = 0.8 + (i % 7) * 0.28; // rise speed
      this.emberData[i * 4 + 3] = i * 0.71; // phase

      const pick = i % 5;
      if (pick === 0) tmpC.copy(cAsh);
      else if (pick < 3) tmpC.copy(cGold);
      else tmpC.copy(cRed);

      colors[i * 3] = tmpC.r;
      colors[i * 3 + 1] = tmpC.g;
      colors[i * 3 + 2] = tmpC.b;
    }

    const geo = new THREE.BufferGeometry();
    this.emberPosAttr = new THREE.BufferAttribute(positions, 3);
    geo.setAttribute('position', this.emberPosAttr);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const ptMat = new THREE.PointsMaterial({
      size: 0.34,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      depthWrite: false
    });
    this.emberPoints = new THREE.Points(geo, ptMat);
    this.emberPoints.frustumCulled = false;
    this.group.add(this.emberPoints);
  }

  private buildStartIsland() {
    const island = new THREE.Group();
    island.position.set(START_CENTER_X, 0, START_CENTER_Z);
    this.group.add(island);

    const rockDark = mat('#2B1B17', { rough: 0.92 });
    const rockWarm = mat('#8D6E63', { rough: 0.84 });
    const mossGreen = mat('#6A994E', { rough: 0.78 });

    // Basalt base sinking into lava
    mesh(island, new THREE.CylinderGeometry(START_RADIUS * 1.04, START_RADIUS * 0.78, 3.4, 32), rockDark, 0, -1.5, 0, false);
    // Walkable stone plateau top (top surface at y = START_TOP_Y = 0.5)
    mesh(island, new THREE.CylinderGeometry(START_RADIUS, START_RADIUS * 1.02, 0.8, 32), rockWarm, 0, START_TOP_Y - 0.4, 0, false);
    // Decorative lush mossy center patch
    mesh(island, new THREE.CylinderGeometry(START_RADIUS * 0.84, START_RADIUS * 0.86, 0.08, 28), mossGreen, 0, START_TOP_Y - 0.02, 0, false);

    // Subtle stepping-stone rim boulders around the southern/side edges (leaving spawn/exit/north jump path completely clear)
    const rimMat = mat('#2B1B17', { rough: 0.9 });
    const boulderGeo = new THREE.DodecahedronGeometry(0.65, 0);
    const boulderOffsets: [number, number, number][] = [
      [-5.6, 2.2, 0.9],
      [-5.9, -1.4, 1.0],
      [5.7, 2.4, 0.95],
      [6.0, -1.2, 0.85],
      [-4.2, 4.9, 0.8],
      [4.2, 4.9, 0.85]
    ];
    for (const [bx, bz, s] of boulderOffsets) {
      const b = mesh(island, boulderGeo, rimMat, bx, START_TOP_Y + 0.22 * s, bz, false);
      b.scale.set(s * 1.2, s * 0.75, s);
      b.rotation.set(0.3, bx, 0.2);
    }

    // Start Gateway Arch on the north lip facing P1 (wide 4.8m opening so kids run straight through)
    const pillarGeo = new THREE.CylinderGeometry(0.42, 0.58, 3.6, 8);
    const torchMat = mat('#FFB703', { emissive: '#FF4500', ei: 1.5, rough: 0.25 });
    mesh(island, pillarGeo, rockDark, -2.6, START_TOP_Y + 1.8, -5.6, true);
    mesh(island, pillarGeo, rockDark, 2.6, START_TOP_Y + 1.8, -5.6, true);
    mesh(island, new THREE.SphereGeometry(0.42, 10, 8), torchMat, -2.6, START_TOP_Y + 3.85, -5.6, false);
    mesh(island, new THREE.SphereGeometry(0.42, 10, 8), torchMat, 2.6, START_TOP_Y + 3.85, -5.6, false);
    // Bone crossbeam on top of arch
    const boneMat = mat('#F5EFE6', { rough: 0.6 });
    const beam = mesh(island, new THREE.CylinderGeometry(0.24, 0.24, 5.4, 10), boneMat, 0, START_TOP_Y + 3.4, -5.6, false);
    beam.rotation.z = Math.PI / 2;
    this.colliders.add(START_CENTER_X - 2.6, START_CENTER_Z - 5.6, 0.55, START_TOP_Y + 4);
    this.colliders.add(START_CENTER_X + 2.6, START_CENTER_Z - 5.6, 0.55, START_TOP_Y + 4);

    // Tropical palm ferns on start island sides
    this.addPalmFern(START_CENTER_X - 5.2, START_TOP_Y, START_CENTER_Z + 1.0, 1.05, 0.4, true);
    this.addPalmFern(START_CENTER_X + 5.3, START_TOP_Y, START_CENTER_Z + 0.6, 0.95, -0.5, true);

    // Cartoon dino ribcage & bone on right side of start island
    this.addDinoBones(START_CENTER_X + 4.4, START_TOP_Y, START_CENTER_Z + 3.2, -0.6);

    // Spotted decorative eggs clutch on right-side clearing (away from exit pad)
    this.addEggClutch(START_CENTER_X + 4.6, START_TOP_Y, START_CENTER_Z + 1.8);

    // Cute friendly green Dino greeter on the left side
    const greeter = this.buildCuteDino('#6A994E', '#FFB703', '#FF4500', 0.95);
    greeter.root.position.set(START_CENTER_X - 4.5, START_TOP_Y, START_CENTER_Z - 1.6);
    greeter.root.rotation.y = 0.85;
    greeter.baseY = START_TOP_Y;
    this.group.add(greeter.root);
    this.dinos.push(greeter);
    this.colliders.add(START_CENTER_X - 4.5, START_CENTER_Z - 1.6, 0.85, START_TOP_Y + 3);
  }

  private buildSummitIsland() {
    const island = new THREE.Group();
    island.position.set(SUMMIT_CENTER_X, 0, SUMMIT_CENTER_Z);
    this.group.add(island);

    const rockDark = mat('#2B1B17', { rough: 0.92 });
    const rockWarm = mat('#8D6E63', { rough: 0.82 });
    const mossGreen = mat('#6A994E', { rough: 0.78 });
    const goldRim = mat('#FFB703', { emissive: '#FF4500', ei: 0.75, rough: 0.3 });

    // Tall basalt cliff pillar rising from lava to SUMMIT_TOP_Y = 4.4
    mesh(island, new THREE.CylinderGeometry(SUMMIT_RADIUS * 1.02, SUMMIT_RADIUS * 1.24, SUMMIT_TOP_Y + 1.5, 32), rockDark, 0, (SUMMIT_TOP_Y - 1.5) * 0.5, 0, true);
    // Warm stone top cap
    mesh(island, new THREE.CylinderGeometry(SUMMIT_RADIUS, SUMMIT_RADIUS * 1.02, 0.6, 32), rockWarm, 0, SUMMIT_TOP_Y - 0.3, 0, false);
    // Lush top turf
    mesh(island, new THREE.CylinderGeometry(SUMMIT_RADIUS * 0.86, SUMMIT_RADIUS * 0.88, 0.08, 28), mossGreen, 0, SUMMIT_TOP_Y - 0.01, 0, false);
    // Celebratory glowing golden ring framing the summit goal
    const ring = mesh(island, new THREE.TorusGeometry(SUMMIT_RADIUS * 0.92, 0.14, 10, 40), goldRim, 0, SUMMIT_TOP_Y + 0.08, 0, false);
    ring.rotation.x = Math.PI / 2;

    // Palm ferns on summit flanks
    this.addPalmFern(SUMMIT_CENTER_X - 3.9, SUMMIT_TOP_Y, SUMMIT_CENTER_Z - 1.8, 0.9, 0.5, true);
    this.addPalmFern(SUMMIT_CENTER_X + 4.0, SUMMIT_TOP_Y, SUMMIT_CENTER_Z - 1.4, 0.88, -0.4, true);

    // Friendly Mama Dino cheering beside the giant egg nest
    const mama = this.buildCuteDino('#52B788', '#FFB703', '#FF4500', 1.1);
    mama.root.position.set(SUMMIT_CENTER_X - 3.0, SUMMIT_TOP_Y, SUMMIT_CENTER_Z + 1.4);
    mama.root.rotation.y = 1.05;
    mama.baseY = SUMMIT_TOP_Y;
    this.group.add(mama.root);
    this.dinos.push(mama);
    this.colliders.add(SUMMIT_CENTER_X - 3.0, SUMMIT_CENTER_Z + 1.4, 0.9, SUMMIT_TOP_Y + 3.5);

    // Giant Spotted Dino Egg Nest (win goal + hatching easter egg!)
    this.buildGiantEggNest();
  }

  private buildGiantEggNest() {
    const nest = new THREE.Group();
    nest.position.set(NEST_X, NEST_Y, NEST_Z);
    this.group.add(nest);

    const twigMat = mat('#8D6E63', { rough: 0.9 });
    const darkTwigMat = mat('#4E342E', { rough: 0.92 });
    const leafMat = mat('#6A994E', { rough: 0.72 });

    // Cozy nest bowl rim (torus + inner cushion)
    const nestRing = mesh(nest, new THREE.TorusGeometry(1.55, 0.36, 10, 24), twigMat, 0, 0.28, 0, true);
    nestRing.rotation.x = Math.PI / 2;
    mesh(nest, new THREE.CylinderGeometry(1.42, 1.52, 0.28, 20), darkTwigMat, 0, 0.14, 0, false);

    // Nest fern leaves poking around the nest
    const frondGeo = new THREE.ConeGeometry(0.32, 1.05, 5);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const f = mesh(nest, frondGeo, leafMat, Math.cos(a) * 1.65, 0.24, Math.sin(a) * 1.65, false);
      f.rotation.z = -Math.PI / 2.4;
      f.rotation.y = -a;
      f.scale.set(1, 1, 0.35);
    }

    // Giant spotted dino egg — bottom half (fixed cup)
    const shellMat = mat('#FFF3D6', { rough: 0.38 });
    const spotGreen = mat('#6A994E', { rough: 0.45 });
    const spotGold = mat('#FFB703', { rough: 0.4 });
    const spotOrange = mat('#FF4500', { rough: 0.4 });

    const bottomEgg = mesh(
      nest,
      new THREE.SphereGeometry(1.02, 20, 14, 0, Math.PI * 2, Math.PI * 0.46, Math.PI * 0.54),
      shellMat,
      0,
      1.15,
      0,
      true
    );
    bottomEgg.scale.set(1.0, 1.24, 1.0);

    // Spots on bottom half
    const spotGeo = new THREE.SphereGeometry(0.22, 10, 8);
    const botSpots: [number, number, number, THREE.Material][] = [
      [0.86, 0.92, 0.45, spotGreen],
      [-0.82, 0.85, 0.52, spotGold],
      [0.15, 0.78, 0.96, spotOrange],
      [-0.45, 0.95, -0.84, spotGreen],
      [0.65, 0.88, -0.72, spotGold]
    ];
    for (const [sx, sy, sz, sm] of botSpots) {
      const sp = mesh(nest, spotGeo, sm, sx, sy, sz, false);
      sp.scale.set(0.95, 0.85, 0.95);
    }

    // Upper half of egg (pivots open when cracked!)
    this.eggTopGroup = new THREE.Group();
    this.eggTopGroup.position.set(0, 1.2, -0.85);
    nest.add(this.eggTopGroup);

    const topEgg = mesh(
      this.eggTopGroup,
      new THREE.SphereGeometry(1.03, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
      shellMat,
      0,
      -0.05,
      0.85,
      true
    );
    topEgg.scale.set(1.0, 1.26, 1.0);

    // Spots on upper cap
    const topSpots: [number, number, number, THREE.Material][] = [
      [0.65, 0.48, 0.85 + 0.56, spotGreen],
      [-0.58, 0.62, 0.85 + 0.48, spotOrange],
      [0.1, 0.98, 0.85 + 0.22, spotGold],
      [-0.25, 0.55, 0.85 - 0.68, spotGreen]
    ];
    for (const [sx, sy, sz, sm] of topSpots) {
      mesh(this.eggTopGroup, spotGeo, sm, sx, sy, sz, false).scale.set(0.95, 0.8, 0.95);
    }

    // Glowing golden aura ring around the nest so the finish target is unmistakable from afar
    const beaconMat = mat('#FFB703', { emissive: '#FFB703', ei: 1.35, opacity: 0.72, rough: 0.2 });
    const beacon = mesh(nest, new THREE.TorusGeometry(1.95, 0.09, 8, 32), beaconMat, 0, 0.16, 0, false);
    beacon.rotation.x = Math.PI / 2;

    // Cute Baby Green Dino hidden inside the egg until hatched!
    this.babyDino = this.buildCuteDino('#6A994E', '#FFB703', '#80ED99', 0.62);
    this.babyDino.root.position.set(0, 0.55, 0);
    this.babyDino.root.visible = false;
    this.babyDino.baseY = 0.75;
    this.babyDino.hopAmp = 0.36;
    nest.add(this.babyDino.root);

    // Small collider right at egg core (win trigger is much wider at 3.0m)
    this.colliders.add(NEST_X, NEST_Z, 0.95, NEST_Y + 3);
  }

  private buildVolcanoCone() {
    const volcano = new THREE.Group();
    volcano.position.set(VOLCANO_X, 0, VOLCANO_Z);
    this.group.add(volcano);

    const basaltMat = mat('#2B1B17', { rough: 0.94 });
    const ridgeMat = mat('#8D6E63', { rough: 0.88 });
    this.craterLavaMat = mat('#FFB703', {
      rough: 0.2,
      emissive: '#FF4500',
      ei: 1.65
    });

    // Towering volcano cone (base radius 8.2, top crater radius 2.9, height 20)
    mesh(volcano, new THREE.CylinderGeometry(3.0, 8.2, 20, 20), basaltMat, 0, 9.6, 0, true);
    // Rocky secondary shoulder ridges for rugged volcanic silhouette
    mesh(volcano, new THREE.CylinderGeometry(4.4, 8.6, 7.5, 14), ridgeMat, -1.2, 3.2, 0.8, false);
    mesh(volcano, new THREE.CylinderGeometry(3.8, 7.6, 11.0, 12), basaltMat, 1.5, 5.0, -0.5, false);

    // Rim boulders around the crater
    const rimGeo = new THREE.DodecahedronGeometry(1.05, 0);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const r = 3.05;
      const rock = mesh(volcano, rimGeo, basaltMat, Math.cos(a) * r, 19.4 + (i % 2) * 0.35, Math.sin(a) * r, false);
      rock.scale.set(1.2, 0.85, 1.0);
    }

    // Glowing magma crater lake
    const craterPool = mesh(volcano, new THREE.CylinderGeometry(2.75, 2.5, 0.6, 20), this.craterLavaMat, 0, 19.25, 0, false);
    craterPool.receiveShadow = false;

    // 4 glowing lava streams cascading down the front & sides of the volcano
    const streamMat = mat('#FF4500', { emissive: '#FF4500', ei: 1.45, rough: 0.25 });
    const streamAngles = [0.25, -0.35, 1.15, -1.15];
    for (let i = 0; i < streamAngles.length; i++) {
      const ang = streamAngles[i];
      const stream = new THREE.Mesh(new THREE.BoxGeometry(0.95, 20.6, 0.4), streamMat);
      const midR = 5.45;
      stream.position.set(Math.sin(ang) * midR, 9.6, Math.cos(ang) * midR);
      stream.rotation.y = ang;
      stream.rotation.x = -0.255; // match cone slope
      stream.castShadow = false;
      volcano.add(stream);
    }

    // ONE non-shadow PointLight illuminating the glowing crater & summit
    this.craterLight = new THREE.PointLight('#ff6a1a', 3.5, 58, 1.35);
    this.craterLight.castShadow = false;
    this.craterLight.position.set(0, 21.8, 0);
    volcano.add(this.craterLight);

    // Rising volcanic smoke puffs above crater
    const puffGeo = new THREE.DodecahedronGeometry(1.6, 1);
    for (let i = 0; i < 4; i++) {
      const puffMat = mat('#4a3a35', { rough: 1.0, opacity: 0.45 });
      const puff = mesh(volcano, puffGeo, puffMat, 0, 21 + i * 2.4, 0, false);
      this.smokePuffs.push({
        mesh: puff,
        phase: i * 0.25,
        speed: 0.16 + i * 0.015,
        baseX: (i % 2 === 0 ? -0.4 : 0.4),
        baseZ: (i < 2 ? 0.3 : -0.3),
        mat: puffMat
      });
    }

    // Solid collider around the volcano base so player cannot clip into it
    this.colliders.add(VOLCANO_X, VOLCANO_Z, 8.2, 24);
  }

  private buildPlatforms() {
    const defs: PlatformDef[] = [
      // Leg 1: Start (0, 26.5) -> East arc -> Checkpoint 1
      { kind: 'normal', baseX: 0.0, baseZ: 16.0, baseY: 0.7, radius: 1.8 },
      { kind: 'normal', baseX: 5.2, baseZ: 14.5, baseY: 0.9, radius: 1.7 },
      { kind: 'normal', baseX: 10.4, baseZ: 13.0, baseY: 1.1, radius: 1.7 },
      { kind: 'sinking', baseX: 15.0, baseZ: 10.6, baseY: 1.3, radius: 1.7 },
      { kind: 'checkpoint', baseX: 17.2, baseZ: 4.8, baseY: 1.5, radius: 2.5, cpIndex: 1 },

      // Leg 2: Checkpoint 1 -> West sweep across center -> Checkpoint 2
      { kind: 'normal', baseX: 11.6, baseZ: 2.2, baseY: 1.7, radius: 1.7 },
      { kind: 'moving', baseX: 5.2, baseZ: 2.2, baseY: 1.9, radius: 1.8, ampX: 1.9, ampZ: 0, speed: 1.05, phase: 0 },
      { kind: 'normal', baseX: -1.2, baseZ: 2.2, baseY: 2.05, radius: 1.7 },
      { kind: 'sinking', baseX: -6.6, baseZ: 2.0, baseY: 2.2, radius: 1.7 },
      { kind: 'normal', baseX: -12.0, baseZ: 1.4, baseY: 2.35, radius: 1.7 },
      { kind: 'checkpoint', baseX: -17.4, baseZ: -1.6, baseY: 2.55, radius: 2.5, cpIndex: 2 },

      // Leg 3: Checkpoint 2 -> North-East climb -> Checkpoint 3
      { kind: 'normal', baseX: -14.2, baseZ: -7.0, baseY: 2.75, radius: 1.7 },
      { kind: 'normal', baseX: -8.8, baseZ: -6.5, baseY: 2.9, radius: 1.7 },
      { kind: 'moving', baseX: -2.4, baseZ: -6.2, baseY: 3.05, radius: 1.8, ampX: 1.9, ampZ: 0, speed: 1.1, phase: 1.6 },
      { kind: 'normal', baseX: 4.0, baseZ: -6.2, baseY: 3.2, radius: 1.7 },
      { kind: 'sinking', baseX: 9.4, baseZ: -6.8, baseY: 3.4, radius: 1.7 },
      { kind: 'checkpoint', baseX: 15.0, baseZ: -9.2, baseY: 3.55, radius: 2.5, cpIndex: 3 },

      // Leg 4: Final ascent -> Summit Goal Island (0, 4.4, -18.5)
      { kind: 'normal', baseX: 16.6, baseZ: -14.8, baseY: 3.75, radius: 1.7 },
      { kind: 'normal', baseX: 15.8, baseZ: -20.2, baseY: 3.95, radius: 1.7 },
      { kind: 'moving', baseX: 9.8, baseZ: -19.2, baseY: 4.15, radius: 1.75, ampX: 1.5, ampZ: 0, speed: 1.15, phase: 0.8 }
    ];

    const basaltMat = mat('#2B1B17', { rough: 0.92 });
    const stoneTopMat = mat('#8D6E63', { rough: 0.8 });
    const mossMat = mat('#6A994E', { rough: 0.78 });
    const movingTrimMat = mat('#FFB703', { emissive: '#FFB703', ei: 1.05, rough: 0.25 });
    const movingBodyMat = mat('#5D4037', { rough: 0.72 });
    const poleMat = mat('#8D6E63', { rough: 0.85 });

    for (const d of defs) {
      const initSin = d.kind === 'moving' ? Math.sin(d.phase ?? 0) : 0;
      const startX = d.baseX + initSin * (d.ampX ?? 0);
      const startZ = d.baseZ + initSin * (d.ampZ ?? 0);

      const root = new THREE.Group();
      root.position.set(startX, d.baseY, startZ);
      this.group.add(root);

      const rt: PlatformRuntime = {
        kind: d.kind,
        root,
        baseX: d.baseX,
        baseZ: d.baseZ,
        baseY: d.baseY,
        radius: d.radius,
        x: startX,
        z: startZ,
        y: d.baseY,
        prevX: startX,
        prevZ: startZ,
        dx: 0,
        dz: 0,
        ampX: d.ampX ?? 0,
        ampZ: d.ampZ ?? 0,
        speed: d.speed ?? 1,
        phase: d.phase ?? 0,
        sinkState: 'idle',
        sinkTimer: 0,
        sinkOffset: 0,
        cpIndex: d.cpIndex ?? 0,
        reached: false
      };

      if (d.kind === 'normal') {
        const pillarH = d.baseY + 1.2;
        mesh(root, new THREE.CylinderGeometry(d.radius * 0.92, d.radius * 1.08, pillarH, 14), basaltMat, 0, -pillarH * 0.5 - 0.15, 0, false);
        mesh(root, new THREE.CylinderGeometry(d.radius, d.radius * 0.96, 0.34, 14), stoneTopMat, 0, -0.17, 0, false);
        // Little mossy patch on top so rocks pop against the lava
        mesh(root, new THREE.CylinderGeometry(d.radius * 0.65, d.radius * 0.7, 0.05, 12), mossMat, 0, 0.01, 0, false);
      } else if (d.kind === 'moving') {
        // Floating magma-stone hover raft with glowing golden rim
        mesh(root, new THREE.CylinderGeometry(d.radius, d.radius * 0.82, 0.65, 16), movingBodyMat, 0, -0.325, 0, false);
        mesh(root, new THREE.CylinderGeometry(d.radius * 0.84, d.radius * 0.86, 0.06, 16), stoneTopMat, 0, 0.01, 0, false);
        const rim = mesh(root, new THREE.TorusGeometry(d.radius * 0.96, 0.12, 8, 24), movingTrimMat, 0, -0.08, 0, false);
        rim.rotation.x = Math.PI / 2;
        // Glowing thruster core underneath
        mesh(root, new THREE.ConeGeometry(d.radius * 0.55, 0.7, 10), movingTrimMat, 0, -0.95, 0, false).rotation.x = Math.PI;
      } else if (d.kind === 'sinking') {
        // Magma-cracked dark obsidian stepping rock with per-rock pulsing crack material
        const crackMat = mat('#FF4500', { emissive: '#FF4500', ei: 0.75, rough: 0.3 });
        rt.crackMat = crackMat;

        mesh(root, new THREE.CylinderGeometry(d.radius, d.radius * 0.86, 1.35, 14), basaltMat, 0, -0.675, 0, false);
        // Crisscrossing glowing magma cracks on top surface
        const crackGeo = new THREE.BoxGeometry(d.radius * 1.65, 0.06, 0.18);
        const c1 = mesh(root, crackGeo, crackMat, 0, 0.01, 0, false);
        c1.rotation.y = 0.4;
        const c2 = mesh(root, crackGeo, crackMat, 0, 0.01, 0, false);
        c2.rotation.y = -1.15;
        const warnRim = mesh(root, new THREE.TorusGeometry(d.radius * 0.95, 0.09, 8, 22), crackMat, 0, -0.04, 0, false);
        warnRim.rotation.x = Math.PI / 2;
      } else if (d.kind === 'checkpoint') {
        // Larger sturdy checkpoint island with glowing ring & flipping flag
        const pillarH = d.baseY + 1.4;
        mesh(root, new THREE.CylinderGeometry(d.radius * 0.94, d.radius * 1.12, pillarH, 18), basaltMat, 0, -pillarH * 0.5 - 0.18, 0, false);
        mesh(root, new THREE.CylinderGeometry(d.radius, d.radius * 0.96, 0.4, 18), stoneTopMat, 0, -0.2, 0, false);
        mesh(root, new THREE.CylinderGeometry(d.radius * 0.8, d.radius * 0.82, 0.06, 18), mossMat, 0, 0.01, 0, false);

        const ringMat = mat('#FF4500', { emissive: '#FF4500', ei: 0.9, rough: 0.3 });
        const cpRing = mesh(root, new THREE.TorusGeometry(d.radius * 0.95, 0.1, 8, 28), ringMat, 0, 0.04, 0, false);
        cpRing.rotation.x = Math.PI / 2;
        rt.ringMat = ringMat;

        // Flag pole placed near outer edge so center stays wide open for landing & respawning
        const flagX = d.baseX >= 0 ? d.radius * 0.62 : -d.radius * 0.62;
        const flagZ = -d.radius * 0.25;
        mesh(root, new THREE.CylinderGeometry(0.08, 0.11, 2.9, 8), poleMat, flagX, 1.45, flagZ, true);
        mesh(root, new THREE.SphereGeometry(0.16, 8, 8), movingTrimMat, flagX, 2.95, flagZ, false);

        const flagMat = mat('#FF4500', { emissive: '#FF4500', ei: 0.7, rough: 0.35, side: THREE.DoubleSide });
        const flagPivot = new THREE.Group();
        flagPivot.position.set(flagX, 2.45, flagZ);
        root.add(flagPivot);
        mesh(flagPivot, new THREE.BoxGeometry(1.15, 0.65, 0.08), flagMat, 0.6, 0, 0, false);

        rt.flagMat = flagMat;
        rt.flagPivot = flagPivot;
      }

      this.platforms.push(rt);
    }
  }

  private buildWaypointBeacon() {
    this.waypointGroup = new THREE.Group();
    this.group.add(this.waypointGroup);

    this.waypointBeamMat = new THREE.MeshBasicMaterial({
      color: '#FFD166',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.55, 9.5, 12, 1, true), this.waypointBeamMat);
    beam.position.y = 4.75;
    beam.castShadow = false;
    this.waypointGroup.add(beam);

    this.waypointArrow = new THREE.Group();
    this.waypointArrow.position.y = 5.4;
    this.waypointGroup.add(this.waypointArrow);

    const arrowMat = mat('#FFB703', { emissive: '#FFD166', ei: 1.5, rough: 0.2 });
    const cone = mesh(this.waypointArrow, new THREE.ConeGeometry(0.75, 1.35, 12), arrowMat, 0, 0, 0, false);
    cone.rotation.x = Math.PI;
    const halo = mesh(this.waypointArrow, new THREE.TorusGeometry(0.88, 0.1, 8, 22), arrowMat, 0, 0.85, 0, false);
    halo.rotation.x = Math.PI / 2;
  }

  private buildScenicDecor() {
    // 1. Ring of volcanic basalt crags around the perimeter (InstancedMesh, 32 rocks)
    const cragCount = 32;
    const cragGeo = new THREE.ConeGeometry(2.2, 7.5, 6);
    const cragMat = mat('#2B1B17', { rough: 0.94 });
    const cragInst = new THREE.InstancedMesh(cragGeo, cragMat, cragCount);
    cragInst.castShadow = false;
    cragInst.receiveShadow = true;

    for (let i = 0; i < cragCount; i++) {
      const a = (i / cragCount) * Math.PI * 2;
      const dist = 31.5 + (i % 3) * 2.4;
      const cx = Math.cos(a) * dist;
      const cz = Math.sin(a) * dist;
      const hScale = 0.65 + (i % 5) * 0.3;
      const wScale = 0.75 + (i % 4) * 0.28;
      this.dummy.position.set(cx, hScale * 2.6 - 1.2, cz);
      this.dummy.rotation.set((i % 3 - 1) * 0.08, a, ((i + 1) % 3 - 1) * 0.08);
      this.dummy.scale.set(wScale, hScale, wScale);
      this.dummy.updateMatrix();
      cragInst.setMatrixAt(i, this.dummy.matrix);
    }
    cragInst.instanceMatrix.needsUpdate = true;
    this.group.add(cragInst);

    // 2. Scenic decorative side rock islets with cute colorful Dino statues, ferns, bones, and eggs
    // Islet A: East side near CP1 (golden Stego-style dino + palm + eggs)
    this.buildSideIslet(23.5, 1.8, 7.5, 3.2);
    const dinoEast = this.buildCuteDino('#FFB703', '#FFF3D6', '#FF4500', 1.05);
    dinoEast.root.position.set(23.2, 1.8, 7.2);
    dinoEast.root.rotation.y = -1.6;
    dinoEast.baseY = 1.8;
    this.group.add(dinoEast.root);
    this.dinos.push(dinoEast);
    this.addPalmFern(24.8, 1.8, 9.2, 1.0, 0.3, false);
    this.addEggClutch(22.0, 1.8, 8.8);

    // Islet B: West side near CP2 (coral-orange Dino + palm + dino bones)
    this.buildSideIslet(-23.5, 2.4, -3.5, 3.4);
    const dinoWest = this.buildCuteDino('#FF6B35', '#FFB703', '#6A994E', 1.0);
    dinoWest.root.position.set(-23.2, 2.4, -3.2);
    dinoWest.root.rotation.y = 1.45;
    dinoWest.baseY = 2.4;
    this.group.add(dinoWest.root);
    this.dinos.push(dinoWest);
    this.addPalmFern(-24.8, 2.4, -5.2, 1.1, -0.4, false);
    this.addDinoBones(-22.2, 2.4, -1.6, 0.9);

    // Islet C: Center-South scenic rock with fern & bones (well clear of course)
    this.buildSideIslet(-14.0, 1.1, 15.0, 2.8);
    this.addPalmFern(-14.4, 1.1, 15.3, 1.05, 0.2, false);
    this.addEggClutch(-12.8, 1.1, 14.3);

    // Islet D: North-East scenic rock near CP3
    this.buildSideIslet(22.5, 3.2, -10.5, 2.6);
    this.addPalmFern(22.8, 3.2, -10.8, 0.95, -0.6, false);
    this.addDinoBones(21.4, 3.2, -9.6, -0.4);
  }

  private buildSideIslet(x: number, topY: number, z: number, radius: number) {
    const dark = mat('#2B1B17', { rough: 0.92 });
    const warm = mat('#8D6E63', { rough: 0.85 });
    const moss = mat('#6A994E', { rough: 0.8 });
    const h = topY + 1.5;
    mesh(this.group, new THREE.CylinderGeometry(radius * 0.95, radius * 1.18, h, 14), dark, x, topY - h * 0.5 - 0.15, z, false);
    mesh(this.group, new THREE.CylinderGeometry(radius, radius * 0.98, 0.35, 14), warm, x, topY - 0.175, z, false);
    mesh(this.group, new THREE.CylinderGeometry(radius * 0.78, radius * 0.8, 0.06, 12), moss, x, topY + 0.01, z, false);
  }

  private buildCuteDino(
    bodyColor: string,
    bellyColor: string,
    crestColor: string,
    scale: number
  ): AnimatedDino {
    const root = new THREE.Group();
    root.scale.setScalar(scale);

    const bodyMat = mat(bodyColor, { rough: 0.52 });
    const bellyMat = mat(bellyColor, { rough: 0.6 });
    const crestMat = mat(crestColor, { rough: 0.45 });
    const eyeWhiteMat = mat('#ffffff', { rough: 0.2 });
    const eyePupilMat = mat('#1a1412', { rough: 0.15 });

    // Chunky legs
    const legGeo = new THREE.CylinderGeometry(0.22, 0.26, 0.62, 10);
    mesh(root, legGeo, bodyMat, -0.34, 0.31, 0.12, true);
    mesh(root, legGeo, bodyMat, 0.34, 0.31, 0.12, true);

    // Plump rounded torso
    const torso = mesh(root, new THREE.SphereGeometry(0.68, 14, 12), bodyMat, 0, 0.95, 0, true);
    torso.scale.set(0.95, 1.05, 1.15);

    // Soft belly patch
    const belly = mesh(root, new THREE.SphereGeometry(0.52, 12, 10), bellyMat, 0, 0.88, 0.34, false);
    belly.scale.set(0.85, 0.95, 0.65);

    // Cute tiny arms
    const armGeo = new THREE.SphereGeometry(0.18, 8, 8);
    const armL = mesh(root, armGeo, bodyMat, -0.56, 1.08, 0.42, false);
    armL.scale.set(0.75, 0.75, 1.35);
    const armR = mesh(root, armGeo, bodyMat, 0.56, 1.08, 0.42, false);
    armR.scale.set(0.75, 0.75, 1.35);

    // Dorsal back spikes
    const spikeGeo = new THREE.ConeGeometry(0.14, 0.3, 6);
    mesh(root, spikeGeo, crestMat, 0, 1.62, -0.25, false).rotation.x = -0.35;
    mesh(root, spikeGeo, crestMat, 0, 1.36, -0.62, false).rotation.x = -0.7;

    // Animated bobbing head group
    const head = new THREE.Group();
    head.position.set(0, 1.56, 0.42);
    root.add(head);

    const skull = mesh(head, new THREE.SphereGeometry(0.46, 14, 12), bodyMat, 0, 0.22, 0.08, true);
    skull.scale.set(1.0, 0.94, 1.12);
    const snout = mesh(head, new THREE.SphereGeometry(0.32, 12, 10), bodyMat, 0, 0.14, 0.46, false);
    snout.scale.set(1.05, 0.78, 1.05);

    // Head crest spikes
    mesh(head, spikeGeo, crestMat, 0, 0.66, -0.04, false);
    mesh(head, spikeGeo, crestMat, 0, 0.56, -0.3, false).rotation.x = -0.45;

    // Cute glossy eyes
    const eyeGeo = new THREE.SphereGeometry(0.115, 10, 8);
    const pupilGeo = new THREE.SphereGeometry(0.068, 8, 8);
    mesh(head, eyeGeo, eyeWhiteMat, -0.25, 0.32, 0.4, false);
    mesh(head, eyeGeo, eyeWhiteMat, 0.25, 0.32, 0.4, false);
    mesh(head, pupilGeo, eyePupilMat, -0.26, 0.33, 0.49, false);
    mesh(head, pupilGeo, eyePupilMat, 0.26, 0.33, 0.49, false);

    // Cute rosy nostrils
    const nosGeo = new THREE.SphereGeometry(0.045, 6, 6);
    mesh(head, nosGeo, crestMat, -0.11, 0.22, 0.76, false);
    mesh(head, nosGeo, crestMat, 0.11, 0.22, 0.76, false);

    // Animated wagging tail group
    const tail = new THREE.Group();
    tail.position.set(0, 0.78, -0.64);
    root.add(tail);

    const tailCone = mesh(tail, new THREE.ConeGeometry(0.32, 1.15, 10), bodyMat, 0, -0.05, -0.5, false);
    tailCone.rotation.x = -Math.PI / 2 + 0.18;
    mesh(tail, spikeGeo, crestMat, 0, 0.18, -0.35, false).rotation.x = -0.9;

    return {
      root,
      head,
      tail,
      baseY: 0,
      phase: this.dinos.length * 1.35,
      hopAmp: 0
    };
  }

  private addPalmFern(x: number, y: number, z: number, scale: number, lean: number, addCollider: boolean) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(scale);
    this.group.add(g);

    const trunkMat = mat('#8D6E63', { rough: 0.9 });
    const leafMat = mat('#6A994E', { rough: 0.72 });
    const darkLeafMat = mat('#52793d', { rough: 0.75 });

    // Segmented slightly curved trunk
    const seg1 = mesh(g, new THREE.CylinderGeometry(0.18, 0.26, 1.5, 8), trunkMat, 0, 0.72, 0, true);
    seg1.rotation.z = lean * 0.25;
    const seg2 = mesh(g, new THREE.CylinderGeometry(0.13, 0.19, 1.5, 8), trunkMat, -lean * 0.3, 2.1, 0, false);
    seg2.rotation.z = lean * 0.45;

    // Crown of lush radiating fern fronds
    const crown = new THREE.Group();
    crown.position.set(-lean * 0.58, 2.75, 0);
    g.add(crown);

    const frondGeo = new THREE.ConeGeometry(0.34, 1.75, 5);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const frond = new THREE.Mesh(frondGeo, i % 2 === 0 ? leafMat : darkLeafMat);
      frond.position.set(Math.cos(a) * 0.75, 0.05, Math.sin(a) * 0.75);
      frond.rotation.order = 'YXZ';
      frond.rotation.y = -a + Math.PI / 2;
      frond.rotation.x = 1.18;
      frond.scale.set(1.0, 1.0, 0.25);
      frond.castShadow = false;
      crown.add(frond);
    }

    if (addCollider) {
      this.colliders.add(x, z, 0.36 * scale, y + 3.2 * scale);
    }
  }

  private addDinoBones(x: number, y: number, z: number, rotY: number) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    this.group.add(g);

    const boneMat = mat('#F5EFE6', { rough: 0.62 });
    const ribGeo = new THREE.TorusGeometry(0.75, 0.1, 8, 16, Math.PI);
    for (let i = 0; i < 3; i++) {
      const rib = mesh(g, ribGeo, boneMat, 0, 0.05, (i - 1) * 0.55, false);
      rib.scale.set(1.0, 1.15 - i * 0.12, 1.0);
    }
    // Cartoon bone resting beside the ribs
    const shaft = mesh(g, new THREE.CylinderGeometry(0.09, 0.09, 0.95, 8), boneMat, 0.95, 0.14, 0.25, false);
    shaft.rotation.z = Math.PI / 2;
    shaft.rotation.y = 0.4;
    const knobGeo = new THREE.SphereGeometry(0.14, 8, 8);
    mesh(g, knobGeo, boneMat, 0.52, 0.15, 0.42, false);
    mesh(g, knobGeo, boneMat, 1.38, 0.15, 0.08, false);
  }

  private addEggClutch(x: number, y: number, z: number) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    this.group.add(g);

    const nestMat = mat('#8D6E63', { rough: 0.92 });
    const ring = mesh(g, new THREE.TorusGeometry(0.75, 0.18, 8, 16), nestMat, 0, 0.14, 0, false);
    ring.rotation.x = Math.PI / 2;

    const shellMat = mat('#FFF3D6', { rough: 0.4 });
    const spot1 = mat('#6A994E', { rough: 0.5 });
    const spot2 = mat('#FFB703', { rough: 0.45 });
    const eggGeo = new THREE.SphereGeometry(0.32, 12, 10);
    const dotGeo = new THREE.SphereGeometry(0.09, 6, 6);

    const coords: [number, number, number, number][] = [
      [-0.24, 0.36, 0.12, 0.15],
      [0.24, 0.34, 0.16, -0.18],
      [0.0, 0.4, -0.22, 0.05]
    ];
    for (let i = 0; i < coords.length; i++) {
      const [ex, ey, ez, tilt] = coords[i];
      const egg = mesh(g, eggGeo, shellMat, ex, ey, ez, false);
      egg.scale.set(0.95, 1.28, 0.95);
      egg.rotation.z = tilt;
      mesh(g, dotGeo, i % 2 === 0 ? spot1 : spot2, ex + 0.18, ey + 0.08, ez + 0.2, false);
    }
  }

  // ---------------------------------------------------------------------------
  // AdventureWorld Lifecycle
  // ---------------------------------------------------------------------------

  start(ctx: WorldContext): void {
    this.phase = 'countdown';
    this.countdown = COUNTDOWN_DURATION;
    this.lastCountdownDigit = 3;
    this.elapsed = 0;
    this.hudRefreshTimer = 0;
    this.lavaSplashCooldown = 0;
    this.rewardGiven = false;
    this.checkpointsReached = 0;
    this.respawnPos.copy(this.spawnLocal);

    // Reset giant egg & baby dino
    this.eggHatched = false;
    this.eggHatchAnim = 0;
    this.eggTopGroup.rotation.set(0, 0, 0);
    this.eggTopGroup.position.set(0, 1.2, -0.85);
    this.babyDino.root.visible = false;
    this.babyDino.root.position.set(0, 0.55, 0);

    // Reset all platforms (checkpoints & sinking rocks)
    for (const p of this.platforms) {
      p.sinkState = 'idle';
      p.sinkTimer = 0;
      p.sinkOffset = 0;
      p.reached = false;
      p.y = p.baseY;
      p.dx = 0;
      p.dz = 0;

      if (p.kind === 'sinking') {
        p.root.position.set(p.baseX, p.baseY, p.baseZ);
        if (p.crackMat) {
          p.crackMat.color.set('#FF4500');
          p.crackMat.emissive.set('#FF4500');
          p.crackMat.emissiveIntensity = 0.75;
        }
      } else if (p.kind === 'checkpoint') {
        if (p.flagMat) {
          p.flagMat.color.set('#FF4500');
          p.flagMat.emissive.set('#FF4500');
          p.flagMat.emissiveIntensity = 0.7;
        }
        if (p.ringMat) {
          p.ringMat.color.set('#FF4500');
          p.ringMat.emissive.set('#FF4500');
          p.ringMat.emissiveIntensity = 0.9;
        }
      }
    }

    ctx.refreshHud();
  }

  update(dt: number, playerLocal: THREE.Vector3, ctx: WorldContext): void {
    const safeDt = Math.min(dt, 0.05);
    this.animTime += safeDt;
    if (this.lavaSplashCooldown > 0) this.lavaSplashCooldown -= safeDt;

    // 1. Animate lava sea glow, crater light, bubbles, embers, smoke puffs
    const pulse = Math.sin(this.animTime * 2.6);
    this.lavaMat.emissiveIntensity = 0.92 + pulse * 0.22;
    this.craterLavaMat.emissiveIntensity = 1.65 + Math.sin(this.animTime * 4.2) * 0.35;
    this.craterLight.intensity = 3.4 + Math.sin(this.animTime * 3.8) * 0.75;

    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i];
      const u = (this.animTime * b.speed + b.phase) % 1;
      // Rise & inflate smoothly, then pop quickly at end
      const s = u < 0.85 ? Math.sin((u / 0.85) * Math.PI * 0.65) * b.maxScale : (1 - (u - 0.85) / 0.15) * b.maxScale * 1.15;
      const y = -0.25 + u * 0.55;
      this.dummy.position.set(b.x, y, b.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(s, s * 0.75, s);
      this.dummy.updateMatrix();
      this.bubbleInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.bubbleInst.instanceMatrix.needsUpdate = true;

    // Floating embers
    const arr = this.emberPosAttr.array as Float32Array;
    const emberCount = arr.length / 3;
    for (let i = 0; i < emberCount; i++) {
      const baseX = this.emberData[i * 4];
      const baseZ = this.emberData[i * 4 + 1];
      const speedY = this.emberData[i * 4 + 2];
      const phase = this.emberData[i * 4 + 3];
      let ey = arr[i * 3 + 1] + speedY * safeDt;
      if (ey > 21) ey -= 20.5;
      arr[i * 3] = baseX + Math.sin(this.animTime * 1.2 + phase) * 0.9;
      arr[i * 3 + 1] = ey;
      arr[i * 3 + 2] = baseZ + Math.cos(this.animTime * 1.0 + phase) * 0.9;
    }
    this.emberPosAttr.needsUpdate = true;

    // Volcano smoke puffs
    for (let i = 0; i < this.smokePuffs.length; i++) {
      const sp = this.smokePuffs[i];
      const u = (this.animTime * sp.speed + sp.phase) % 1;
      sp.mesh.position.set(
        sp.baseX + Math.sin(this.animTime * 0.9 + i) * 0.9,
        20.2 + u * 9.5,
        sp.baseZ + Math.cos(this.animTime * 0.8 + i) * 0.8
      );
      const s = 0.75 + u * 1.45;
      sp.mesh.scale.setScalar(s);
      sp.mat.opacity = Math.sin(u * Math.PI) * 0.42;
    }

    // 2. Animate cute dino statues (bobbing heads + wagging tails)
    for (let i = 0; i < this.dinos.length; i++) {
      const d = this.dinos[i];
      d.head.rotation.x = Math.sin(this.animTime * 2.8 + d.phase) * 0.14;
      d.head.rotation.y = Math.sin(this.animTime * 1.4 + d.phase) * 0.22;
      d.tail.rotation.y = Math.sin(this.animTime * 4.5 + d.phase) * 0.34;
    }

    // 3. Animate hatched baby dino & cracked eggshell cap
    if (this.eggHatched) {
      this.eggHatchAnim = Math.min(1, this.eggHatchAnim + safeDt * 2.8);
      const ease = 1 - Math.pow(1 - this.eggHatchAnim, 3);
      this.eggTopGroup.rotation.x = -ease * 1.85;
      this.eggTopGroup.position.set(0, 1.2 - ease * 0.45, -0.85 - ease * 0.35);

      const hop = Math.abs(Math.sin(this.animTime * 6.2)) * this.babyDino.hopAmp;
      this.babyDino.root.position.y = 0.4 + ease * 0.48 + hop;
      this.babyDino.root.rotation.y = Math.sin(this.animTime * 2.1) * 0.55;
      this.babyDino.head.rotation.x = Math.sin(this.animTime * 6.2) * 0.2;
      this.babyDino.tail.rotation.y = Math.sin(this.animTime * 10.0) * 0.45;
    }

    // 4. Update moving, sinking, and checkpoint platforms
    for (let i = 0; i < this.platforms.length; i++) {
      const p = this.platforms[i];
      if (p.kind === 'moving') {
        const s = Math.sin(this.animTime * p.speed + p.phase);
        const nx = p.baseX + s * p.ampX;
        const nz = p.baseZ + s * p.ampZ;
        p.dx = nx - p.prevX;
        p.dz = nz - p.prevZ;
        p.prevX = nx;
        p.prevZ = nz;
        p.x = nx;
        p.z = nz;
        p.root.position.set(nx, p.baseY, nz);
      } else if (p.kind === 'sinking') {
        this.updateSinkingPlatform(p, safeDt, playerLocal, ctx);
      } else if (p.kind === 'checkpoint') {
        // Gentle flag wave
        if (p.flagPivot) {
          p.flagPivot.rotation.y = Math.sin(this.animTime * 4.2 + p.cpIndex) * 0.24;
        }
        if (!p.reached && this.phase === 'playing') {
          const dx = playerLocal.x - p.x;
          const dz = playerLocal.z - p.z;
          const reachR = p.radius + 0.3;
          if (dx * dx + dz * dz <= reachR * reachR && Math.abs(playerLocal.y - p.baseY) < 0.8) {
            p.reached = true;
            this.checkpointsReached++;
            this.respawnPos.set(p.x, p.baseY + 0.05, p.z);
            if (p.flagMat) {
              p.flagMat.color.set('#4ade80');
              p.flagMat.emissive.set('#22c55e');
              p.flagMat.emissiveIntensity = 0.95;
            }
            if (p.ringMat) {
              p.ringMat.color.set('#4ade80');
              p.ringMat.emissive.set('#22c55e');
              p.ringMat.emissiveIntensity = 1.05;
            }
            this.tmpVec.set(p.x, p.baseY + 1.3, p.z);
            ctx.burst(this.tmpVec, '#4ade80', 24, false);
            ctx.sfx('checkpoint');
            ctx.notify(`🚩 Kontrol Noktası ${p.cpIndex}/3 açıldı!`);
            ctx.refreshHud();
          }
        }
      }
    }

    // 4.5. Update glowing bobbing golden waypoint beacon above next unreached checkpoint (or Giant Summit Egg!)
    if (this.phase === 'countdown' || this.phase === 'playing') {
      let tx = NEST_X;
      let ty = NEST_Y;
      let tz = NEST_Z;
      for (let i = 0; i < this.platforms.length; i++) {
        const p = this.platforms[i];
        if (p.kind === 'checkpoint' && !p.reached) {
          tx = p.x;
          ty = p.baseY;
          tz = p.z;
          break;
        }
      }
      this.waypointGroup.visible = true;
      this.waypointGroup.position.set(tx, ty, tz);
      this.waypointArrow.position.y = 5.4 + Math.sin(this.animTime * 4.2) * 0.45;
      this.waypointArrow.rotation.y = this.animTime * 2.4;
      this.waypointBeamMat.opacity = 0.2 + Math.sin(this.animTime * 3.6) * 0.08;
    } else {
      this.waypointGroup.visible = false;
    }

    // 5. Game flow: countdown -> playing -> win / timeout
    if (this.phase === 'countdown') {
      this.countdown -= safeDt;
      const digit = Math.min(3, Math.max(1, Math.ceil(this.countdown * (3 / COUNTDOWN_DURATION))));
      if (digit !== this.lastCountdownDigit && this.countdown > 0) {
        this.lastCountdownDigit = digit;
        ctx.sfx('click');
        ctx.refreshHud();
      }
      if (this.countdown <= 0) {
        this.phase = 'playing';
        this.elapsed = 0;
        ctx.notify('🚦 Hazır... BAŞLA!');
        ctx.sfx('horn');
        ctx.refreshHud();
      }
    } else if (this.phase === 'playing') {
      this.elapsed += safeDt;
      this.hudRefreshTimer += safeDt;
      if (this.hudRefreshTimer >= 0.2) {
        this.hudRefreshTimer = 0;
        ctx.refreshHud();
      }

      // Check summit goal win at the giant dino egg nest
      const ndx = playerLocal.x - NEST_X;
      const ndz = playerLocal.z - NEST_Z;
      if (ndx * ndx + ndz * ndz <= 3.0 * 3.0 && playerLocal.y >= SUMMIT_TOP_Y - 0.8) {
        this.handleWin(ctx);
      } else if (this.elapsed >= TIME_LIMIT) {
        this.phase = 'failed';
        ctx.sfx('fail');
        ctx.notify('Az kaldı! Tekrar Oyna butonuna bas 💪');
        ctx.refreshHud();
      }
    }

    // Easter egg trigger if player touches giant nest egg directly in any phase
    if (!this.eggHatched) {
      const edx = playerLocal.x - NEST_X;
      const edz = playerLocal.z - NEST_Z;
      if (edx * edx + edz * edz <= 2.4 * 2.4 && playerLocal.y >= SUMMIT_TOP_Y - 0.8) {
        this.triggerEggEasterEgg(ctx);
      }
    }
  }

  private updateSinkingPlatform(
    p: PlatformRuntime,
    dt: number,
    playerLocal: THREE.Vector3,
    ctx: WorldContext
  ) {
    if (p.sinkState === 'idle') {
      // Check if player stepped on this magma-cracked rock
      const dx = playerLocal.x - p.x;
      const dz = playerLocal.z - p.z;
      const r = p.radius + 0.28;
      if (
        this.phase === 'playing' &&
        dx * dx + dz * dz <= r * r &&
        playerLocal.y >= p.baseY - 0.35 &&
        playerLocal.y <= p.baseY + 0.35
      ) {
        p.sinkState = 'warning';
        p.sinkTimer = 0;
        ctx.sfx('click');
      }
    } else if (p.sinkState === 'warning') {
      p.sinkTimer += dt;
      // Pulse bright red and shake for 1.1s
      const shakeX = Math.sin(p.sinkTimer * 50) * 0.07;
      const shakeZ = Math.cos(p.sinkTimer * 44) * 0.07;
      p.root.position.set(p.baseX + shakeX, p.baseY, p.baseZ + shakeZ);
      if (p.crackMat) {
        p.crackMat.color.setHex(0xff1100);
        p.crackMat.emissive.setHex(0xff0000);
        p.crackMat.emissiveIntensity = 1.4 + Math.sin(p.sinkTimer * 28) * 1.1;
      }
      if (p.sinkTimer >= 1.5) {
        p.sinkState = 'sunk';
        p.sinkTimer = 0;
        this.tmpVec.set(p.baseX, p.baseY + 0.2, p.baseZ);
        ctx.burst(this.tmpVec, '#ff4500', 10, false);
        ctx.sfx('splash');
      }
    } else if (p.sinkState === 'sunk') {
      p.sinkTimer += dt;
      // Drop into lava quickly over first 0.35s, remain sunk for 2.0s total
      const dropT = Math.min(1, p.sinkTimer / 0.35);
      p.sinkOffset = -dropT * (p.baseY + 1.6);
      p.y = p.baseY + p.sinkOffset;
      p.root.position.set(p.baseX, p.y, p.baseZ);
      if (p.sinkTimer >= 2.0) {
        p.sinkState = 'rising';
        p.sinkTimer = 0;
      }
    } else if (p.sinkState === 'rising') {
      p.sinkTimer += dt;
      const riseT = Math.min(1, p.sinkTimer / 0.6);
      const ease = 1 - Math.pow(1 - riseT, 2);
      p.sinkOffset = -(1 - ease) * (p.baseY + 1.6);
      p.y = p.baseY + p.sinkOffset;
      p.root.position.set(p.baseX, p.y, p.baseZ);
      if (p.crackMat) {
        p.crackMat.color.setHex(0xff4500);
        p.crackMat.emissive.setHex(0xff4500);
        p.crackMat.emissiveIntensity = 0.75;
      }
      if (p.sinkTimer >= 0.6) {
        p.sinkState = 'idle';
        p.sinkTimer = 0;
        p.sinkOffset = 0;
        p.y = p.baseY;
        p.root.position.set(p.baseX, p.baseY, p.baseZ);
      }
    }
  }

  private handleWin(ctx: WorldContext) {
    if (this.rewardGiven) return;
    this.phase = 'won';
    this.rewardGiven = true;

    const isNewBest = this.bestRecord.submit(this.elapsed);
    ctx.sfx('victory');
    ctx.burst(this.nestPos, '#FFB703', 40, true);
    ctx.addStars(40);

    // Hatch the giant spotted dino egg on win (merged into ONE celebratory toast!)
    this.triggerEggEasterEgg(ctx, true);
    ctx.markCleared();

    if (isNewBest) {
      ctx.notify(`🏆 YENİ REKOR! ${fmtSec(this.elapsed)} • Bebek dino çıktı! 🦕 (+40 ⭐)`);
    } else {
      ctx.notify(`🌋 Zirve! ${fmtSec(this.elapsed)} • Bebek dino çıktı! 🦕 (+40 ⭐)`);
    }

    ctx.refreshHud();
  }

  private triggerEggEasterEgg(ctx: WorldContext, silent = false) {
    if (this.eggHatched) return;
    this.eggHatched = true;
    this.eggHatchAnim = 0;
    this.babyDino.root.visible = true;

    ctx.burst(this.nestPos, '#6A994E', 24, true);
    ctx.sfx('magic');
    if (!silent) {
      ctx.notify('Bebek dino yumurtadan çıktı! 🦕');
    }

    if (!this.eggBonusClaimed) {
      this.eggBonusClaimed = true;
      ctx.addStars(3);
    }
  }

  resolveGround(playerLocal: THREE.Vector3, _velY: number, ctx: WorldContext): WorldGroundResult {
    let bestY: number | null = null;
    let carryX = 0;
    let carryZ = 0;

    // 1. Check Start Island (covers both spawnLocal and exitLocal)
    {
      const dx = playerLocal.x - START_CENTER_X;
      const dz = playerLocal.z - START_CENTER_Z;
      const r = START_RADIUS + 0.25;
      if (dx * dx + dz * dz <= r * r && playerLocal.y >= START_TOP_Y - 0.65) {
        bestY = START_TOP_Y;
      }
    }

    // 2. Check Summit Goal Island
    {
      const dx = playerLocal.x - SUMMIT_CENTER_X;
      const dz = playerLocal.z - SUMMIT_CENTER_Z;
      const r = SUMMIT_RADIUS + 0.25;
      if (dx * dx + dz * dz <= r * r && playerLocal.y >= SUMMIT_TOP_Y - 0.65) {
        if (bestY === null || SUMMIT_TOP_Y > bestY) {
          bestY = SUMMIT_TOP_Y;
          carryX = 0;
          carryZ = 0;
        }
      }
    }

    // 3. Check all stepping rocks, moving platforms, checkpoints, and non-sunk sinking rocks
    for (let i = 0; i < this.platforms.length; i++) {
      const p = this.platforms[i];
      if (p.kind === 'sinking' && (p.sinkState === 'sunk' || (p.sinkState === 'rising' && p.sinkOffset < -0.45))) {
        continue;
      }

      const dx = playerLocal.x - p.x;
      const dz = playerLocal.z - p.z;
      const r = p.radius + 0.42;
      const topY = p.kind === 'sinking' ? p.y : p.baseY;

      if (dx * dx + dz * dz <= r * r && playerLocal.y >= topY - 0.65) {
        if (bestY === null || topY > bestY) {
          bestY = topY;
          if (p.kind === 'moving' && playerLocal.y <= topY + 0.35) {
            carryX = p.dx;
            carryZ = p.dz;
          } else {
            carryX = 0;
            carryZ = 0;
          }
        }
      }
    }

    if (bestY !== null) {
      return carryX !== 0 || carryZ !== 0
        ? { groundY: bestY, carryX, carryZ }
        : { groundY: bestY };
    }

    // 4. Not standing on any rock/island: check deadly lava sea floor
    if (playerLocal.y < LAVA_DEATH_Y) {
      if (this.lavaSplashCooldown <= 0) {
        this.lavaSplashCooldown = 0.6;
        this.tmpVec.set(playerLocal.x, 0.3, playerLocal.z);
        ctx.burst(this.tmpVec, '#FF4500', 18, false);
        ctx.sfx('splash');
        ctx.notify('🔥 Lava değdin! Kontrol noktasından devam et!');
      }
      return { groundY: null, respawn: true };
    }

    return { groundY: null };
  }

  resolveCollisions(playerLocal: THREE.Vector3, radius: number): void {
    this.colliders.resolve(playerLocal, radius);
    clampToRadius(playerLocal, 37.5);
  }

  getRespawn(): THREE.Vector3 {
    return this.respawnPos;
  }

  getHud(): WorldHudInfo {
    const bestVal = this.bestRecord.get();
    const best = bestVal !== null ? `🏆 En İyi: ${fmtSec(bestVal)}` : undefined;

    if (this.phase === 'countdown') {
      const n = Math.min(3, Math.max(1, Math.ceil(this.countdown * (3 / COUNTDOWN_DURATION))));
      return {
        status: `🚦 ${n}... Hazır Ol!`,
        best,
        hint: 'Lava değmeden dino taşlarından zıplayıp zirveye çık!',
        finished: false
      };
    }

    if (this.phase === 'won') {
      return {
        status: `🏆 ZİRVE! ${fmtSec(this.elapsed)} • +40 ⭐`,
        best,
        hint: 'Bebek dino yumurtadan çıktı! 🦕 Yeni rekor için tekrar oyna!',
        finished: true
      };
    }

    if (this.phase === 'failed') {
      return {
        status: '⏱️ Süre Doldu! • Az kaldı! 💪',
        best,
        hint: 'Az kaldı! Tekrar Oyna butonuna bas 💪',
        finished: true
      };
    }

    const remaining = Math.max(0, TIME_LIMIT - this.elapsed);
    return {
      status: `🌋 ${this.checkpointsReached}/3 Bayrak • ⏱️ ${fmtSec(remaining)}`,
      best,
      hint:
        this.checkpointsReached < 3
          ? 'Kırmızı çatlak taşlar çöker! Hareketli taşları yakala!'
          : 'Son etap! Zirvedeki dev dino yumurtasına zıpla! 🥚',
      finished: false
    };
  }
}
