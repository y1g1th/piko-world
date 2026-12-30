import * as THREE from 'three';
import type { AdventureWorld, WorldContext, WorldGroundResult, WorldHudInfo } from './types';
import { addBackdrop, addIslandGround, BestRecord, CircleColliders, clampToRadius, fmtSec, mat, mesh } from './worldKit';

const SURVIVE_DURATION = 45;
const COUNTDOWN_DURATION = 2.5;
const MAX_HEARTS = 3;
const INVULN_DURATION = 1.5;
const SHIELD_DURATION = 3.5;
const ARENA_RADIUS = 22.5;
const CLAM_X = 0;
const CLAM_Z = -15.5;

type GamePhase = 'countdown' | 'playing' | 'won' | 'failed';
type SharkState = 'orbit' | 'telegraph' | 'dash';

interface Jellyfish {
  root: THREE.Group;
  bell: THREE.Mesh;
  tentacles: THREE.Mesh[];
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  freqX: number;
  freqZ: number;
  phase: number;
  baseY: number;
  bobSpeed: number;
  x: number;
  y: number;
  z: number;
}

interface Shark {
  root: THREE.Group;
  tail: THREE.Object3D;
  alertRing: THREE.Mesh;
  telegraphLane: THREE.Mesh;
  telegraphMat: THREE.MeshBasicMaterial;
  state: SharkState;
  stateTimer: number;
  orbitAngle: number;
  orbitDir: number;
  orbitRadius: number;
  initAngle: number;
  initCooldown: number;
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
  startX: number;
  startZ: number;
}

interface BubblePickup {
  root: THREE.Group;
  x: number;
  y: number;
  z: number;
  phase: number;
  respawnTimer: number;
  active: boolean;
}

interface SeaweedData {
  x: number;
  z: number;
  scaleY: number;
  scaleXZ: number;
  rotY: number;
  phase: number;
  speed: number;
}

interface FishData {
  centerX: number;
  centerZ: number;
  baseY: number;
  radius: number;
  speed: number;
  phase: number;
  bobAmp: number;
  scale: number;
}

export class OceanWorld implements AdventureWorld {
  readonly id = 'ocean' as const;
  readonly label = 'Deniz Kızı Resifi';
  readonly icon = '🧜';
  readonly tagline = 'Denizanalarından kaç, 45 saniye dayan!';
  readonly accent = '#00b4d8';
  readonly group = new THREE.Group();
  readonly spawnLocal = new THREE.Vector3(0, 0, 13);
  readonly exitLocal = new THREE.Vector3(0, 0, 19);
  readonly gravityMul = 0.7;
  readonly speedMul = 0.95;

  private readonly colliders = new CircleColliders();
  private readonly best = new BestRecord('ocean', false);

  // Environment animated refs
  private bubblePoints!: THREE.Points;
  private bubblePositions!: Float32Array;
  private bubbleSpeeds!: Float32Array;
  private bubblePhases!: Float32Array;
  private bubbleBaseX!: Float32Array;
  private bubbleBaseZ!: Float32Array;
  private readonly bubbleCount = 150;

  private readonly lightRays: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number; baseOpacity: number }[] = [];

  private seaweedInst!: THREE.InstancedMesh;
  private readonly seaweedData: SeaweedData[] = [];

  private fishBodyInst!: THREE.InstancedMesh;
  private fishTailInst!: THREE.InstancedMesh;
  private readonly fishData: FishData[] = [];

  // Giant clam easter egg refs
  private clamLidGroup!: THREE.Group;
  private clamPearl!: THREE.Mesh;
  private clamHalo!: THREE.Mesh;
  private reefPointLight!: THREE.PointLight;
  private clamOpenAmount = 0;
  private pearlFound = false;
  private readonly pearlBurstPos = new THREE.Vector3(CLAM_X, 1.35, CLAM_Z);

  // Gameplay objects
  private readonly jellyfishes: Jellyfish[] = [];
  private readonly sharks: Shark[] = [];
  private readonly bubblePickups: BubblePickup[] = [];
  private shieldAura!: THREE.Group;
  private shieldAuraMat!: THREE.MeshStandardMaterial;
  private invulnRing!: THREE.Mesh;
  private invulnRingMat!: THREE.MeshBasicMaterial;

  // Game state
  private phase: GamePhase = 'countdown';
  private countdownTimer = COUNTDOWN_DURATION;
  private lastCountdownStep = 3;
  private surviveLeft = SURVIVE_DURATION;
  private hearts = MAX_HEARTS;
  private invulnTimer = 0;
  private shieldTimer = 0;
  private shieldBlockCd = 0;
  private rewardGiven = false;
  private animTime = 0;
  private hudThrottle = 0;

  // Scratch objects (zero per-frame allocations)
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3(1, 1, 1);
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpMat = new THREE.Matrix4();

  constructor() {
    this.buildSkyAndSeabed();
    this.buildLightRays();
    this.buildRisingBubbles();
    this.buildPebbles();
    this.buildCoralsAndSeaweed();
    this.buildSunkenRuins();
    this.buildTreasureChest();
    this.buildGiantClam();
    this.buildFishSchools();
    this.buildJellyfishes();
    this.buildSharks();
    this.buildBubblePickups();
    this.buildPlayerAuras();
  }

  private isClearOfSpawnAndExit(x: number, z: number, minDist = 6.8): boolean {
    const dSpawn = Math.hypot(x - this.spawnLocal.x, z - this.spawnLocal.z);
    const dExit = Math.hypot(x - this.exitLocal.x, z - this.exitLocal.z);
    return dSpawn >= minDist && dExit >= minDist;
  }

  private buildSkyAndSeabed(): void {
    // Deep blue-aqua gradient sky backdrop (#0a4f7a -> #00b4d8)
    addBackdrop(this.group, '#0a4f7a', '#00b4d8', 170);

    // Sandy seabed island (radius 25)
    addIslandGround(this.group, 25, '#f2d99b', '#0077b6');

    // Decorative shallow aqua reef ring & sandy contour ripples on the seabed
    const outerRimMat = mat('#00b4d8', { rough: 0.7, opacity: 0.35 });
    const outerRim = mesh(this.group, new THREE.RingGeometry(22.4, 24.6, 48), outerRimMat, 0, 0.03, 0, false);
    outerRim.rotation.x = -Math.PI / 2;

    const rippleMat = mat('#ffe6a7', { rough: 0.9, opacity: 0.45 });
    for (let i = 0; i < 3; i++) {
      const rIn = 5.5 + i * 5.2;
      const ring = mesh(this.group, new THREE.RingGeometry(rIn, rIn + 0.55, 40), rippleMat, 0, 0.02, 0, false);
      ring.rotation.x = -Math.PI / 2;
    }

    // Single non-shadow PointLight illuminating the giant clam & northern reef
    this.reefPointLight = new THREE.PointLight('#90e0ef', 2.0, 34);
    this.reefPointLight.position.set(CLAM_X, 3.6, CLAM_Z + 1.5);
    this.reefPointLight.castShadow = false;
    this.group.add(this.reefPointLight);
  }

  private buildLightRays(): void {
    const rayGeo = new THREE.ConeGeometry(4.2, 28, 12, 1, true);
    const configs = [
      { x: -11, z: -8, rotZ: 0.14, rotX: 0.08, opacity: 0.085, phase: 0.0 },
      { x: 0, z: -13, rotZ: -0.06, rotX: 0.1, opacity: 0.095, phase: 1.1 },
      { x: 12, z: -6, rotZ: -0.15, rotX: 0.06, opacity: 0.08, phase: 2.2 },
      { x: -8, z: 6, rotZ: 0.1, rotX: -0.07, opacity: 0.07, phase: 3.4 },
      { x: 9, z: 7, rotZ: -0.11, rotX: -0.05, opacity: 0.075, phase: 4.5 },
      { x: 0, z: 0, rotZ: 0.04, rotX: 0.05, opacity: 0.09, phase: 5.3 }
    ];
    for (const c of configs) {
      const m = new THREE.MeshBasicMaterial({
        color: '#90e0ef',
        transparent: true,
        opacity: c.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const ray = new THREE.Mesh(rayGeo, m);
      ray.position.set(c.x, 13.5, c.z);
      ray.rotation.set(c.rotX, 0, c.rotZ);
      ray.castShadow = false;
      ray.receiveShadow = false;
      this.group.add(ray);
      this.lightRays.push({ mesh: ray, mat: m, phase: c.phase, baseOpacity: c.opacity });
    }
  }

  private buildRisingBubbles(): void {
    const count = this.bubbleCount;
    this.bubblePositions = new Float32Array(count * 3);
    this.bubbleSpeeds = new Float32Array(count);
    this.bubblePhases = new Float32Array(count);
    this.bubbleBaseX = new Float32Array(count);
    this.bubbleBaseZ = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const r = Math.sqrt((i + 0.5) / count) * 24.5;
      const bx = Math.cos(a) * r;
      const bz = Math.sin(a) * r;
      const by = (i / count) * 24;
      this.bubbleBaseX[i] = bx;
      this.bubbleBaseZ[i] = bz;
      this.bubblePositions[i * 3] = bx;
      this.bubblePositions[i * 3 + 1] = by;
      this.bubblePositions[i * 3 + 2] = bz;
      this.bubbleSpeeds[i] = 1.4 + ((i * 17) % 10) * 0.22;
      this.bubblePhases[i] = (i * 0.73) % (Math.PI * 2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.bubblePositions, 3));
    const pMat = new THREE.PointsMaterial({
      color: '#c8f7ff',
      size: 0.42,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.bubblePoints = new THREE.Points(geo, pMat);
    this.bubblePoints.frustumCulled = false;
    this.group.add(this.bubblePoints);
  }

  private buildPebbles(): void {
    const count = 84;
    const geo = new THREE.DodecahedronGeometry(0.32, 0);
    const pMat = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.05 });
    const inst = new THREE.InstancedMesh(geo, pMat, count);
    inst.castShadow = false;
    inst.receiveShadow = true;

    const palette = [
      new THREE.Color('#90e0ef'),
      new THREE.Color('#ffd166'),
      new THREE.Color('#ff7aa2'),
      new THREE.Color('#e0c38b'),
      new THREE.Color('#00b4d8')
    ];

    let placed = 0;
    for (let i = 0; i < count * 2 && placed < count; i++) {
      const a = i * 2.39996;
      const r = 3.5 + ((i * 7.13) % 19.5);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      // Keep pebbles subtle & low everywhere
      const sx = 0.65 + ((i * 13) % 10) * 0.12;
      const sy = 0.28 + ((i * 7) % 5) * 0.06;
      const sz = 0.65 + ((i * 11) % 10) * 0.12;
      this.tmpPos.set(x, sy * 0.16, z);
      this.tmpEuler.set(0, (i * 1.1) % 6.28, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(sx, sy, sz);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      inst.setMatrixAt(placed, this.tmpMat);
      inst.setColorAt(placed, palette[placed % palette.length]);
      placed++;
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.group.add(inst);
  }

  private buildCoralsAndSeaweed(): void {
    // Vibrant coral clusters around the perimeter (avoiding south spawn/exit corridor)
    const coralColors = ['#ff7aa2', '#ffd166', '#00b4d8', '#ff9f68', '#90e0ef', '#c77dff'];
    const rockMat = mat('#2f6f8f', { rough: 0.9 });
    const branchGeo = new THREE.CylinderGeometry(0.14, 0.28, 1.8, 7);
    const tipGeo = new THREE.SphereGeometry(0.24, 8, 6);
    const brainGeo = new THREE.DodecahedronGeometry(0.95, 1);
    const fanGeo = new THREE.CylinderGeometry(0.85, 0.22, 0.24, 9);

    const clusterCount = 16;
    for (let i = 0; i < clusterCount; i++) {
      const a = (i / clusterCount) * Math.PI * 2;
      const r = 20.6 + (i % 2) * 1.6;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!this.isClearOfSpawnAndExit(x, z, 8.0)) continue;

      const cluster = new THREE.Group();
      cluster.position.set(x, 0, z);
      this.group.add(cluster);

      // Base reef rock (big prop -> castShadow true)
      const rock = mesh(cluster, brainGeo, rockMat, 0, 0.35, 0, true);
      rock.scale.set(1.35, 0.65, 1.25);

      const cHex = coralColors[i % coralColors.length];
      const cHex2 = coralColors[(i + 2) % coralColors.length];
      const cMat1 = mat(cHex, { rough: 0.45, emissive: cHex, ei: 0.22 });
      const cMat2 = mat(cHex2, { rough: 0.5, emissive: cHex2, ei: 0.18 });

      // Branching staghorn coral
      for (let b = 0; b < 4; b++) {
        const ba = (b / 4) * Math.PI * 2 + i;
        const bx = Math.cos(ba) * 0.45;
        const bz = Math.sin(ba) * 0.45;
        const br = mesh(cluster, branchGeo, cMat1, bx, 1.2, bz, false);
        br.rotation.set(Math.sin(ba) * 0.32, ba, -Math.cos(ba) * 0.32);
        const tip = mesh(cluster, tipGeo, cMat1, bx * 1.6, 2.05, bz * 1.6, false);
        tip.scale.setScalar(0.9 + (b % 2) * 0.25);
      }

      // Layered table coral fan
      const fan = mesh(cluster, fanGeo, cMat2, Math.cos(a + 1.2) * 0.9, 0.85, Math.sin(a + 1.2) * 0.9, false);
      fan.rotation.z = 0.18;

      if (r < ARENA_RADIUS + 0.5) {
        this.colliders.add(x, z, 1.35, 2.8);
      }
    }

    // Swaying seaweed (InstancedMesh, 56 copies)
    const bladeGeo = new THREE.ConeGeometry(0.24, 3.2, 5);
    bladeGeo.translate(0, 1.6, 0); // pivot at base y = 0
    const seaweedMat = new THREE.MeshStandardMaterial({
      color: '#16c79a',
      roughness: 0.55,
      emissive: '#066d5b',
      emissiveIntensity: 0.25
    });

    const swCount = 56;
    const swColors = [new THREE.Color('#16c79a'), new THREE.Color('#00b4d8'), new THREE.Color('#48cae4'), new THREE.Color('#2ec4b6')];
    for (let i = 0; i < swCount * 2 && this.seaweedData.length < swCount; i++) {
      const a = (i / swCount) * Math.PI * 2 + (i % 3) * 0.11;
      const r = 18.2 + ((i * 3.7) % 5.6);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!this.isClearOfSpawnAndExit(x, z, 7.2)) continue;
      // Also avoid overlapping giant clam
      if (Math.hypot(x - CLAM_X, z - CLAM_Z) < 3.6) continue;
      this.seaweedData.push({
        x,
        z,
        scaleY: 0.75 + ((i * 17) % 10) * 0.11,
        scaleXZ: 0.8 + ((i * 13) % 6) * 0.1,
        rotY: (i * 1.37) % (Math.PI * 2),
        phase: (i * 0.85) % (Math.PI * 2),
        speed: 1.5 + ((i * 7) % 5) * 0.22
      });
    }

    this.seaweedInst = new THREE.InstancedMesh(bladeGeo, seaweedMat, this.seaweedData.length);
    this.seaweedInst.castShadow = false;
    this.seaweedInst.receiveShadow = true;
    for (let i = 0; i < this.seaweedData.length; i++) {
      this.seaweedInst.setColorAt(i, swColors[i % swColors.length]);
    }
    if (this.seaweedInst.instanceColor) this.seaweedInst.instanceColor.needsUpdate = true;
    this.group.add(this.seaweedInst);
  }

  private buildSunkenRuins(): void {
    const marbleMat = mat('#e8f1f5', { rough: 0.55 });
    const trimMat = mat('#90e0ef', { rough: 0.4, emissive: '#0077b6', ei: 0.18 });

    const pillars = [
      { x: -16.5, z: -1.5, h: 6.2, broken: false },
      { x: -15.5, z: 5.5, h: 3.4, broken: true },
      { x: 16.5, z: -2.5, h: 5.8, broken: false },
      { x: 15.5, z: 5.5, h: 4.1, broken: true },
      { x: 12.5, z: -12.5, h: 5.0, broken: false }
    ];

    const baseGeo = new THREE.BoxGeometry(1.8, 0.5, 1.8);
    const capGeo = new THREE.BoxGeometry(1.75, 0.42, 1.75);

    for (const p of pillars) {
      const g = new THREE.Group();
      g.position.set(p.x, 0, p.z);
      this.group.add(g);

      mesh(g, baseGeo, marbleMat, 0, 0.25, 0, true);
      const shaft = mesh(g, new THREE.CylinderGeometry(0.62, 0.72, p.h, 12), marbleMat, 0, 0.5 + p.h * 0.5, 0, true);
      if (p.broken) {
        shaft.rotation.z = 0.08;
      } else {
        mesh(g, capGeo, marbleMat, 0, 0.5 + p.h + 0.2, 0, true);
        mesh(g, new THREE.TorusGeometry(0.68, 0.08, 8, 16), trimMat, 0, 0.5 + p.h - 0.1, 0, false).rotation.x = Math.PI / 2;
      }

      this.colliders.add(p.x, p.z, 0.95, p.h + 1);
    }

    // Fallen broken marble drum on the seabed near west ruins
    const drum = mesh(this.group, new THREE.CylinderGeometry(0.58, 0.62, 2.2, 12), marbleMat, -13.6, 0.55, 2.2, true);
    drum.rotation.set(Math.PI / 2, 0.4, 0.5);
    this.colliders.add(-13.6, 2.2, 0.95, 1.2);
  }

  private buildTreasureChest(): void {
    const cx = -14.5;
    const cz = -10.0;
    const chest = new THREE.Group();
    chest.position.set(cx, 0, cz);
    chest.rotation.y = Math.PI * 0.28;
    this.group.add(chest);

    const woodMat = mat('#7f4f24', { rough: 0.75 });
    const goldMat = mat('#ffd166', { rough: 0.25, metal: 0.65, emissive: '#ffaa00', ei: 0.35 });
    const gemPinkMat = mat('#ff7aa2', { rough: 0.15, emissive: '#ff4d8d', ei: 0.6 });
    const gemCyanMat = mat('#90e0ef', { rough: 0.15, emissive: '#00b4d8', ei: 0.6 });

    // Chest base box (big prop -> castShadow true)
    mesh(chest, new THREE.BoxGeometry(2.4, 1.35, 1.6), woodMat, 0, 0.68, 0, true);
    // Gold trim bands
    mesh(chest, new THREE.BoxGeometry(2.5, 0.22, 1.68), goldMat, 0, 1.25, 0, false);
    mesh(chest, new THREE.BoxGeometry(2.5, 0.2, 1.68), goldMat, 0, 0.16, 0, false);
    mesh(chest, new THREE.BoxGeometry(0.36, 0.42, 0.16), goldMat, 0, 1.1, 0.85, false);

    // Tilted open lid
    const lid = new THREE.Group();
    lid.position.set(0, 1.35, -0.78);
    lid.rotation.x = -0.95;
    chest.add(lid);
    const lidArch = mesh(lid, new THREE.CylinderGeometry(0.8, 0.8, 2.4, 12, 1, false, 0, Math.PI), woodMat, 0, 0, 0.78, true);
    lidArch.rotation.z = Math.PI / 2;
    mesh(lid, new THREE.BoxGeometry(2.46, 0.18, 1.64), goldMat, 0, 0.08, 0.78, false);

    // Overflowing gold coin mound
    const mound = mesh(chest, new THREE.SphereGeometry(0.95, 12, 10), goldMat, 0, 1.25, 0.05, false);
    mound.scale.set(1.1, 0.55, 0.72);

    // Individual coins & gems spilling onto sand
    const coinGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.06, 10);
    const spillOffsets = [
      [-0.7, 0.04, 1.15],
      [-0.2, 0.04, 1.32],
      [0.35, 0.04, 1.18],
      [0.85, 0.04, 1.05],
      [0.08, 0.08, 1.08],
      [-0.55, 0.08, 0.98],
      [0.55, 1.62, 0.12],
      [-0.45, 1.65, -0.05]
    ];
    for (const [ox, oy, oz] of spillOffsets) {
      mesh(chest, coinGeo, goldMat, ox, oy, oz, false);
    }

    const gemGeo = new THREE.OctahedronGeometry(0.22, 0);
    mesh(chest, gemGeo, gemPinkMat, -0.32, 1.72, 0.18, false);
    mesh(chest, gemGeo, gemCyanMat, 0.42, 1.68, -0.1, false);
    mesh(chest, gemGeo, gemPinkMat, 0.12, 0.2, 1.45, false);

    this.colliders.add(cx, cz, 1.6, 2.5);
  }

  private buildGiantClam(): void {
    const clam = new THREE.Group();
    clam.position.set(CLAM_X, 0, CLAM_Z);
    this.group.add(clam);

    const shellOuterMat = mat('#e78fb3', { rough: 0.42, emissive: '#a84b83', ei: 0.18 });
    const shellInnerMat = mat('#ffd6e8', { rough: 0.3, emissive: '#ff9ec6', ei: 0.25 });
    const pearlMat = mat('#fff7fb', { rough: 0.08, metal: 0.15, emissive: '#ffd1f3', ei: 1.1 });

    // Lower shell bowl (castShadow true)
    const lowerOuter = mesh(clam, new THREE.SphereGeometry(2.35, 18, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), shellOuterMat, 0, 0.85, 0, true);
    lowerOuter.scale.set(1.15, 0.48, 1.0);
    const lowerInner = mesh(clam, new THREE.CylinderGeometry(2.15, 1.5, 0.24, 18), shellInnerMat, 0, 0.42, 0, false);
    lowerInner.scale.set(1.12, 1, 0.96);

    // Scalloped flutes on lower shell front edge
    const ridgeGeo = new THREE.SphereGeometry(0.38, 8, 6);
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.32;
      mesh(clam, ridgeGeo, shellOuterMat, Math.sin(a) * 2.25, 0.52, Math.cos(a) * 1.95, false);
    }

    // Glowing pearl sitting inside
    this.clamPearl = mesh(clam, new THREE.SphereGeometry(0.68, 18, 14), pearlMat, 0, 1.15, 0.15, false);
    const haloMat = new THREE.MeshBasicMaterial({
      color: '#ffd166',
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.clamHalo = mesh(clam, new THREE.TorusGeometry(0.95, 0.07, 8, 24), haloMat, 0, 1.15, 0.15, false);

    // Hinged upper shell group
    this.clamLidGroup = new THREE.Group();
    this.clamLidGroup.position.set(0, 0.65, -1.95);
    this.clamLidGroup.rotation.x = 0.08; // nearly closed initially
    clam.add(this.clamLidGroup);

    const upperShell = mesh(
      this.clamLidGroup,
      new THREE.SphereGeometry(2.35, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      shellOuterMat,
      0,
      0,
      1.95,
      true
    );
    upperShell.scale.set(1.15, 0.58, 1.0);

    const upperInner = mesh(this.clamLidGroup, new THREE.CylinderGeometry(2.1, 2.1, 0.14, 18), shellInnerMat, 0, 0.08, 1.95, false);
    upperInner.scale.set(1.12, 1, 0.96);

    for (let i = -3; i <= 3; i++) {
      const a = i * 0.32;
      mesh(this.clamLidGroup, ridgeGeo, shellOuterMat, Math.sin(a) * 2.25, 0.12, 1.95 + Math.cos(a) * 1.95, false);
    }

    // Small collider only at the back hinge so players can walk right up to or stand ON the clam lip
    this.colliders.add(CLAM_X, CLAM_Z - 1.9, 1.15, 3.0);
  }

  private buildFishSchools(): void {
    const count = 30;
    const bodyGeo = new THREE.SphereGeometry(0.32, 8, 6);
    bodyGeo.scale(0.65, 0.85, 1.5);
    const tailGeo = new THREE.ConeGeometry(0.24, 0.42, 4);
    tailGeo.rotateX(Math.PI / 2);

    const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.35, emissive: '#004b6b', emissiveIntensity: 0.25 });
    const tailMat = new THREE.MeshStandardMaterial({ roughness: 0.4, emissive: '#005f73', emissiveIntensity: 0.2 });

    this.fishBodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
    this.fishTailInst = new THREE.InstancedMesh(tailGeo, tailMat, count);
    this.fishBodyInst.castShadow = false;
    this.fishTailInst.castShadow = false;

    const schoolCenters = [
      { x: -7, z: -5, y: 7.5, r: 8.5, speed: 0.65 },
      { x: 8, z: -3, y: 9.8, r: 9.5, speed: -0.58 },
      { x: 0, z: 4, y: 12.2, r: 12.0, speed: 0.48 }
    ];
    const fishPalette = [
      new THREE.Color('#ffd166'),
      new THREE.Color('#ff7aa2'),
      new THREE.Color('#90e0ef'),
      new THREE.Color('#ff9f68'),
      new THREE.Color('#72efdd')
    ];

    for (let i = 0; i < count; i++) {
      const s = schoolCenters[i % schoolCenters.length];
      const slot = Math.floor(i / schoolCenters.length);
      this.fishData.push({
        centerX: s.x,
        centerZ: s.z,
        baseY: s.y + ((slot % 3) - 1) * 0.75,
        radius: s.r + ((slot % 4) - 1.5) * 0.8,
        speed: s.speed,
        phase: (slot / 10) * Math.PI * 2 + (i % 3) * 0.3,
        bobAmp: 0.35 + (slot % 3) * 0.14,
        scale: 0.8 + (slot % 4) * 0.14
      });
      const col = fishPalette[i % fishPalette.length];
      this.fishBodyInst.setColorAt(i, col);
      this.fishTailInst.setColorAt(i, fishPalette[(i + 1) % fishPalette.length]);
    }
    if (this.fishBodyInst.instanceColor) this.fishBodyInst.instanceColor.needsUpdate = true;
    if (this.fishTailInst.instanceColor) this.fishTailInst.instanceColor.needsUpdate = true;

    this.group.add(this.fishBodyInst);
    this.group.add(this.fishTailInst);
  }

  private buildJellyfishes(): void {
    const configs = [
      { color: '#ff7aa2', cx: -7.5, cz: -3.5, rx: 5.5, rz: 4.5, fx: 0.55, fz: 0.42, phase: 0.2 },
      { color: '#00e5ff', cx: 7.5, cz: -3.5, rx: 5.5, rz: 4.8, fx: 0.48, fz: 0.58, phase: 1.5 },
      { color: '#ff7aa2', cx: 0.0, cz: -5.5, rx: 9.5, rz: 4.2, fx: 0.44, fz: 0.65, phase: 2.8 },
      { color: '#00e5ff', cx: -5.5, cz: 3.5, rx: 6.2, rz: 3.2, fx: 0.52, fz: 0.38, phase: 4.0 },
      { color: '#ff7aa2', cx: 5.5, cz: 3.5, rx: 6.2, rz: 3.2, fx: 0.46, fz: 0.44, phase: 5.1 },
      { color: '#00e5ff', cx: 0.0, cz: -1.0, rx: 12.0, rz: 9.5, fx: 0.36, fz: 0.36, phase: 0.8 },
      { color: '#ff7aa2', cx: 0.0, cz: -1.0, rx: 6.5, rz: 6.5, fx: -0.52, fz: 0.52, phase: 3.7 }
    ];

    const bellGeo = new THREE.SphereGeometry(0.95, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
    const coreGeo = new THREE.SphereGeometry(0.45, 10, 8);
    const rimGeo = new THREE.TorusGeometry(0.9, 0.1, 8, 18);
    const tentacleGeo = new THREE.CylinderGeometry(0.045, 0.02, 1.45, 6);
    tentacleGeo.translate(0, -0.72, 0);

    for (let i = 0; i < configs.length; i++) {
      const c = configs[i];
      const root = new THREE.Group();
      this.group.add(root);

      const bellMat = mat(c.color, { emissive: c.color, ei: 1.0, opacity: 0.68, rough: 0.2, side: THREE.DoubleSide });
      const coreMat = mat('#ffffff', { emissive: c.color, ei: 1.5, rough: 0.1 });
      const tentMat = mat(c.color, { emissive: c.color, ei: 0.85, opacity: 0.78, rough: 0.3 });

      const bell = mesh(root, bellGeo, bellMat, 0, 0.35, 0, false);
      mesh(root, coreGeo, coreMat, 0, 0.5, 0, false);
      const rim = mesh(root, rimGeo, tentMat, 0, 0.28, 0, false);
      rim.rotation.x = Math.PI / 2;

      const tentacles: THREE.Mesh[] = [];
      for (let t = 0; t < 5; t++) {
        const ta = (t / 5) * Math.PI * 2;
        const tr = t === 0 ? 0 : 0.48;
        const tent = mesh(root, tentacleGeo, tentMat, Math.cos(ta) * tr, 0.28, Math.sin(ta) * tr, false);
        tentacles.push(tent);
      }

      this.jellyfishes.push({
        root,
        bell,
        tentacles,
        cx: c.cx,
        cz: c.cz,
        rx: c.rx,
        rz: c.rz,
        freqX: c.fx,
        freqZ: c.fz,
        phase: c.phase,
        baseY: 1.45,
        bobSpeed: 2.2 + (i % 3) * 0.45,
        x: c.cx,
        y: 1.45,
        z: c.cz
      });
    }
  }

  private buildSharks(): void {
    const specs = [
      { bodyColor: '#1f8ac0', initAngle: -0.35, orbitDir: 1, orbitRadius: 17.5, initCooldown: 3.0 },
      { bodyColor: '#00a6be', initAngle: Math.PI + 0.35, orbitDir: -1, orbitRadius: 18.2, initCooldown: 6.2 }
    ];

    const bellyMat = mat('#e8f8ff', { rough: 0.45 });
    const eyeWhiteMat = mat('#ffffff', { rough: 0.2 });
    const pupilMat = mat('#102030', { rough: 0.1 });
    const blushMat = mat('#ff7aa2', { rough: 0.4, emissive: '#ff7aa2', ei: 0.3 });

    for (const sp of specs) {
      const root = new THREE.Group();
      this.group.add(root);

      const bodyMat = mat(sp.bodyColor, { rough: 0.38, emissive: '#005073', ei: 0.2 });

      // Chunky cute body facing +Z
      const body = mesh(root, new THREE.SphereGeometry(0.95, 14, 12), bodyMat, 0, 0, 0, true);
      body.scale.set(0.92, 0.85, 1.75);

      const belly = mesh(root, new THREE.SphereGeometry(0.84, 12, 10), bellyMat, 0, -0.22, 0.14, false);
      belly.scale.set(0.82, 0.62, 1.48);

      // Cute rounded snout
      const snout = mesh(root, new THREE.SphereGeometry(0.62, 12, 10), bodyMat, 0, 0.02, 1.35, false);
      snout.scale.set(0.95, 0.72, 1.0);

      // Dorsal fin
      const dorsal = mesh(root, new THREE.ConeGeometry(0.45, 1.05, 5), bodyMat, 0, 1.05, -0.1, false);
      dorsal.rotation.x = -0.35;
      dorsal.scale.set(0.35, 1, 1);

      // Pectoral side fins
      const finGeo = new THREE.ConeGeometry(0.38, 1.05, 5);
      const leftFin = mesh(root, finGeo, bodyMat, 0.88, -0.15, 0.2, false);
      leftFin.rotation.set(0.25, 0, -1.25);
      leftFin.scale.set(0.35, 1, 0.9);
      const rightFin = mesh(root, finGeo, bodyMat, -0.88, -0.15, 0.2, false);
      rightFin.rotation.set(0.25, 0, 1.25);
      rightFin.scale.set(0.35, 1, 0.9);

      // Big cute googly eyes + rosy cheeks
      for (const side of [-1, 1]) {
        mesh(root, new THREE.SphereGeometry(0.22, 10, 8), eyeWhiteMat, side * 0.52, 0.28, 1.15, false);
        mesh(root, new THREE.SphereGeometry(0.11, 8, 6), pupilMat, side * 0.56, 0.28, 1.31, false);
        mesh(root, new THREE.SphereGeometry(0.14, 8, 6), blushMat, side * 0.62, 0.02, 1.08, false);
      }

      // Animated wagging tail
      const tail = new THREE.Group();
      tail.position.set(0, 0, -1.55);
      root.add(tail);
      const tailStem = mesh(tail, new THREE.ConeGeometry(0.42, 0.9, 8), bodyMat, 0, 0, -0.3, false);
      tailStem.rotation.x = -Math.PI / 2;
      const tailTop = mesh(tail, new THREE.ConeGeometry(0.36, 0.95, 5), bodyMat, 0, 0.36, -0.82, false);
      tailTop.rotation.x = -0.65;
      tailTop.scale.set(0.28, 1, 1);
      const tailBot = mesh(tail, new THREE.ConeGeometry(0.28, 0.72, 5), bodyMat, 0, -0.28, -0.78, false);
      tailBot.rotation.x = -2.45;
      tailBot.scale.set(0.28, 1, 1);

      // Telegraph warning ring above head
      const alertRing = mesh(
        root,
        new THREE.TorusGeometry(0.75, 0.1, 8, 18),
        new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.9 }),
        0,
        1.7,
        0.5,
        false
      );
      alertRing.rotation.x = Math.PI / 2;
      alertRing.visible = false;

      // Ground dash telegraph beam
      const telegraphMat = new THREE.MeshBasicMaterial({
        color: '#ff7aa2',
        transparent: true,
        opacity: 0.38,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const laneGeo = new THREE.PlaneGeometry(2.1, 30);
      laneGeo.rotateX(-Math.PI / 2);
      laneGeo.translate(0, 0, 15);
      const telegraphLane = new THREE.Mesh(laneGeo, telegraphMat);
      telegraphLane.position.y = 0.08;
      telegraphLane.visible = false;
      this.group.add(telegraphLane);

      const x = Math.cos(sp.initAngle) * sp.orbitRadius;
      const z = Math.sin(sp.initAngle) * sp.orbitRadius;
      root.position.set(x, 1.15, z);

      this.sharks.push({
        root,
        tail,
        alertRing,
        telegraphLane,
        telegraphMat,
        state: 'orbit',
        stateTimer: sp.initCooldown,
        orbitAngle: sp.initAngle,
        orbitDir: sp.orbitDir,
        orbitRadius: sp.orbitRadius,
        initAngle: sp.initAngle,
        initCooldown: sp.initCooldown,
        x,
        y: 1.15,
        z,
        dirX: 0,
        dirZ: 1,
        startX: x,
        startZ: z
      });
    }
  }

  private buildBubblePickups(): void {
    const spots = [
      { x: -8.5, z: 3.0 },
      { x: 8.5, z: 3.0 },
      { x: -7.5, z: -8.5 },
      { x: 7.5, z: -8.5 },
      { x: 0.0, z: -1.5 }
    ];

    const outerMat = mat('#90e0ef', { emissive: '#00b4d8', ei: 0.85, opacity: 0.42, rough: 0.1, side: THREE.DoubleSide });
    const sheenMat = mat('#ffffff', { emissive: '#ffffff', ei: 1.2, opacity: 0.85, rough: 0.05 });
    const ringMat = mat('#ffd166', { emissive: '#ffd166', ei: 0.75, opacity: 0.65, rough: 0.2 });

    const sphereGeo = new THREE.SphereGeometry(0.75, 16, 12);
    const sheenGeo = new THREE.SphereGeometry(0.22, 8, 6);
    const ringGeo = new THREE.TorusGeometry(0.88, 0.05, 8, 22);

    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      const root = new THREE.Group();
      root.position.set(s.x, 1.2, s.z);
      this.group.add(root);

      mesh(root, sphereGeo, outerMat, 0, 0, 0, false);
      mesh(root, sheenGeo, sheenMat, 0.26, 0.28, 0.24, false);
      const halo = mesh(root, ringGeo, ringMat, 0, 0, 0, false);
      halo.rotation.x = Math.PI * 0.35;

      this.bubblePickups.push({
        root,
        x: s.x,
        y: 1.2,
        z: s.z,
        phase: i * 1.35,
        respawnTimer: 0,
        active: true
      });
    }
  }

  private buildPlayerAuras(): void {
    // Glowing translucent bubble shield around player
    this.shieldAura = new THREE.Group();
    this.shieldAura.visible = false;
    this.group.add(this.shieldAura);

    this.shieldAuraMat = mat('#90e0ef', {
      emissive: '#00b4d8',
      ei: 0.95,
      opacity: 0.34,
      rough: 0.08,
      side: THREE.DoubleSide
    });
    mesh(this.shieldAura, new THREE.SphereGeometry(1.38, 18, 14), this.shieldAuraMat, 0, 0, 0, false);

    const sheen = mesh(
      this.shieldAura,
      new THREE.TorusGeometry(1.36, 0.055, 8, 28),
      mat('#ffffff', { emissive: '#90e0ef', ei: 1.1, opacity: 0.65 }),
      0,
      0,
      0,
      false
    );
    sheen.rotation.x = Math.PI / 2;

    // Brief invulnerability ring under feet after taking a hit
    this.invulnRingMat = new THREE.MeshBasicMaterial({
      color: '#ff7aa2',
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.invulnRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.08, 24), this.invulnRingMat);
    this.invulnRing.rotation.x = -Math.PI / 2;
    this.invulnRing.visible = false;
    this.group.add(this.invulnRing);
  }

  start(ctx: WorldContext): void {
    this.phase = 'countdown';
    this.countdownTimer = COUNTDOWN_DURATION;
    this.lastCountdownStep = 3;
    this.surviveLeft = SURVIVE_DURATION;
    this.hearts = MAX_HEARTS;
    this.invulnTimer = 0;
    this.shieldTimer = 0;
    this.shieldBlockCd = 0;
    this.rewardGiven = false;
    this.hudThrottle = 0;

    // Reset bubble pickups
    for (const b of this.bubblePickups) {
      b.active = true;
      b.respawnTimer = 0;
      b.root.visible = true;
    }

    // Reset sharks to safe perimeter patrol
    for (const s of this.sharks) {
      s.state = 'orbit';
      s.stateTimer = s.initCooldown;
      s.orbitAngle = s.initAngle;
      s.x = Math.cos(s.orbitAngle) * s.orbitRadius;
      s.z = Math.sin(s.orbitAngle) * s.orbitRadius;
      s.root.position.set(s.x, s.y, s.z);
      s.alertRing.visible = false;
      s.telegraphLane.visible = false;
    }

    this.shieldAura.visible = false;
    this.invulnRing.visible = false;

    ctx.refreshHud();
  }

  update(rawDt: number, playerLocal: THREE.Vector3, ctx: WorldContext): void {
    const dt = Math.min(rawDt, 0.05);
    this.animTime += dt;
    const t = this.animTime;

    this.updateEnvironment(dt, t, playerLocal, ctx);
    this.updateBubblePickups(dt, t, playerLocal, ctx);
    this.updateJellyfishes(t);
    this.updateSharks(dt, t, playerLocal, ctx);
    this.updatePlayerAuras(dt, t, playerLocal);

    // Countdown flow (~2.5s)
    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const step = this.countdownTimer > 1.66 ? 3 : this.countdownTimer > 0.83 ? 2 : 1;
      if (step !== this.lastCountdownStep && this.countdownTimer > 0) {
        this.lastCountdownStep = step;
        ctx.sfx('click');
        ctx.refreshHud();
      }
      if (this.countdownTimer <= 0) {
        this.phase = 'playing';
        ctx.notify('🚦 Hazır... BAŞLA!');
        ctx.sfx('horn');
        ctx.refreshHud();
      }
      return;
    }

    if (this.phase !== 'playing') {
      return;
    }

    // Active survival gameplay
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.shieldTimer > 0) this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    if (this.shieldBlockCd > 0) this.shieldBlockCd = Math.max(0, this.shieldBlockCd - dt);

    this.surviveLeft = Math.max(0, this.surviveLeft - dt);

    // Hazard collisions
    this.checkHazardHits(playerLocal, ctx);

    // Check victory
    if (this.phase === 'playing' && this.surviveLeft <= 0) {
      this.phase = 'won';
      if (!this.rewardGiven) {
        this.rewardGiven = true;
        const bonus = this.hearts === MAX_HEARTS ? 5 : 0;
        const totalStars = 25 + bonus;
        ctx.sfx('victory');
        this.tmpPos.set(playerLocal.x, playerLocal.y + 1.2, playerLocal.z);
        ctx.burst(this.tmpPos, '#ffd166', 40, true);
        ctx.addStars(totalStars);
        const isRecord = this.best.submit(this.hearts);
        const bonusText = bonus > 0 ? ' (+5 kusursuz bonus!)' : '';
        ctx.notify(
          isRecord
            ? `🏆 Yeni Rekor! 45 sn dayandın! +${totalStars} ⭐${bonusText}`
            : `🎉 Tebrikler! 45 sn dayandın! +${totalStars} ⭐${bonusText}`
        );
        ctx.refreshHud();
      }
      return;
    }

    this.hudThrottle += dt;
    if (this.hudThrottle >= 0.15) {
      this.hudThrottle = 0;
      ctx.refreshHud();
    }
  }

  private updateEnvironment(dt: number, t: number, playerLocal: THREE.Vector3, ctx: WorldContext): void {
    // 1. Rising bubble particles (in-place Float32Array update)
    const posArr = this.bubblePositions;
    for (let i = 0; i < this.bubbleCount; i++) {
      let y = posArr[i * 3 + 1] + this.bubbleSpeeds[i] * dt;
      if (y > 24.5) y = 0.2;
      const sway = Math.sin(t * 1.4 + this.bubblePhases[i]) * 0.45;
      posArr[i * 3] = this.bubbleBaseX[i] + sway;
      posArr[i * 3 + 1] = y;
      posArr[i * 3 + 2] = this.bubbleBaseZ[i] + Math.cos(t * 1.1 + this.bubblePhases[i]) * 0.45;
    }
    const posAttr = this.bubblePoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;

    // 2. Shimmering underwater light rays
    for (let i = 0; i < this.lightRays.length; i++) {
      const r = this.lightRays[i];
      r.mat.opacity = r.baseOpacity * (0.72 + Math.sin(t * 1.3 + r.phase) * 0.28);
      r.mesh.rotation.y = Math.sin(t * 0.3 + r.phase) * 0.12;
    }

    // 3. Swaying seaweed InstancedMesh (zero allocations)
    for (let i = 0; i < this.seaweedData.length; i++) {
      const sw = this.seaweedData[i];
      const swayX = Math.sin(t * sw.speed + sw.phase) * 0.22;
      const swayZ = Math.cos(t * sw.speed * 0.8 + sw.phase) * 0.16;
      this.tmpPos.set(sw.x, 0, sw.z);
      this.tmpEuler.set(swayX, sw.rotY, swayZ);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(sw.scaleXZ, sw.scaleY, sw.scaleXZ);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.seaweedInst.setMatrixAt(i, this.tmpMat);
    }
    this.seaweedInst.instanceMatrix.needsUpdate = true;

    // 4. Orbiting colorful fish schools (InstancedMesh, zero allocations)
    for (let i = 0; i < this.fishData.length; i++) {
      const f = this.fishData[i];
      const a = t * f.speed + f.phase;
      const fx = f.centerX + Math.cos(a) * f.radius;
      const fz = f.centerZ + Math.sin(a) * f.radius;
      const fy = f.baseY + Math.sin(t * 2.1 + f.phase) * f.bobAmp;
      // Tangent heading along circular orbit
      const vx = -Math.sin(a) * f.speed;
      const vz = Math.cos(a) * f.speed;
      const yaw = Math.atan2(vx, vz);

      this.tmpPos.set(fx, fy, fz);
      this.tmpEuler.set(0, yaw, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.setScalar(f.scale);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.fishBodyInst.setMatrixAt(i, this.tmpMat);

      // Wagging tail positioned slightly behind body
      const wag = Math.sin(t * 11.5 + f.phase) * 0.42;
      const back = 0.56 * f.scale;
      this.tmpPos.set(fx - Math.sin(yaw) * back, fy, fz - Math.cos(yaw) * back);
      this.tmpEuler.set(0, yaw + wag, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.fishTailInst.setMatrixAt(i, this.tmpMat);
    }
    this.fishBodyInst.instanceMatrix.needsUpdate = true;
    this.fishTailInst.instanceMatrix.needsUpdate = true;

    // 5. Giant clam easter egg animation & pearl discovery
    const clamDist = Math.hypot(playerLocal.x - CLAM_X, playerLocal.z - CLAM_Z);
    const nearClam = clamDist < 4.2;
    const targetOpen = nearClam ? 1 : 0;
    this.clamOpenAmount += (targetOpen - this.clamOpenAmount) * Math.min(1, dt * 4.5);
    this.clamLidGroup.rotation.x = 0.08 - this.clamOpenAmount * 1.18;

    this.clamPearl.position.y = 1.12 + this.clamOpenAmount * 0.35 + Math.sin(t * 3.0) * 0.07;
    this.clamPearl.rotation.y = t * 1.4;
    this.clamHalo.position.y = this.clamPearl.position.y;
    this.clamHalo.rotation.x = Math.PI * 0.4 + Math.sin(t * 2.0) * 0.3;
    this.clamHalo.rotation.y = t * 1.8;
    this.clamHalo.scale.setScalar(0.75 + this.clamOpenAmount * 0.45);
    this.reefPointLight.intensity = 1.8 + this.clamOpenAmount * 1.4;

    if (nearClam && this.clamOpenAmount > 0.65 && !this.pearlFound) {
      this.pearlFound = true;
      ctx.sfx('magic');
      ctx.burst(this.pearlBurstPos, '#ffd166', 32, true);
      ctx.addStars(3);
      ctx.notify('İnci buldun! 🐚');
      ctx.refreshHud();
    }
  }

  private updateBubblePickups(dt: number, t: number, playerLocal: THREE.Vector3, ctx: WorldContext): void {
    for (let i = 0; i < this.bubblePickups.length; i++) {
      const b = this.bubblePickups[i];
      if (!b.active) {
        b.respawnTimer -= dt;
        if (b.respawnTimer <= 0) {
          b.active = true;
          b.root.visible = true;
        }
        continue;
      }

      const by = b.y + Math.sin(t * 2.8 + b.phase) * 0.28;
      b.root.position.y = by;
      b.root.rotation.y = t * 1.5 + b.phase;

      if (this.phase === 'playing') {
        const dx = playerLocal.x - b.x;
        const dz = playerLocal.z - b.z;
        const dy = playerLocal.y + 0.9 - by;
        if (dx * dx + dz * dz < 1.45 * 1.45 && Math.abs(dy) < 1.9) {
          b.active = false;
          b.root.visible = false;
          b.respawnTimer = 8.5;
          this.shieldTimer = SHIELD_DURATION;
          ctx.sfx('splash');
          this.tmpPos.set(b.x, by, b.z);
          ctx.burst(this.tmpPos, '#90e0ef', 18, false);
          ctx.notify('🫧 Baloncuk Kalkanı! (3.5 sn)');
          ctx.refreshHud();
        }
      }
    }
  }

  private updateJellyfishes(t: number): void {
    for (let i = 0; i < this.jellyfishes.length; i++) {
      const j = this.jellyfishes[i];
      const x = j.cx + Math.cos(t * j.freqX + j.phase) * j.rx;
      const z = j.cz + Math.sin(t * j.freqZ + j.phase) * j.rz;
      const y = j.baseY + Math.sin(t * j.bobSpeed + j.phase) * 0.38;
      j.x = x;
      j.y = y;
      j.z = z;
      j.root.position.set(x, y, z);

      // Gentle bell pulse
      const pulse = Math.sin(t * j.bobSpeed * 1.4 + j.phase);
      j.bell.scale.set(1 + pulse * 0.09, 1 - pulse * 0.1, 1 + pulse * 0.09);

      // Trailing tentacles wave
      for (let k = 0; k < j.tentacles.length; k++) {
        const tent = j.tentacles[k];
        tent.rotation.x = Math.sin(t * 3.6 + j.phase + k * 1.1) * 0.28;
        tent.rotation.z = Math.cos(t * 3.1 + j.phase + k * 0.9) * 0.28;
      }
    }
  }

  private updateSharks(dt: number, t: number, playerLocal: THREE.Vector3, ctx: WorldContext): void {
    for (let i = 0; i < this.sharks.length; i++) {
      const s = this.sharks[i];
      const wagSpeed = s.state === 'orbit' ? 6.5 : 17.5;
      s.tail.rotation.y = Math.sin(t * wagSpeed + i * 2) * (s.state === 'orbit' ? 0.32 : 0.55);

      if (this.phase !== 'playing') {
        // Gentle patrol outside the middle during countdown / win / fail
        s.orbitAngle += dt * 0.42 * s.orbitDir;
        s.x = Math.cos(s.orbitAngle) * s.orbitRadius;
        s.z = Math.sin(s.orbitAngle) * s.orbitRadius;
        const yaw = Math.atan2(-Math.sin(s.orbitAngle) * s.orbitDir, Math.cos(s.orbitAngle) * s.orbitDir);
        s.root.position.set(s.x, s.y + Math.sin(t * 2.5 + i) * 0.15, s.z);
        s.root.rotation.set(0, yaw, 0);
        s.alertRing.visible = false;
        s.telegraphLane.visible = false;
        continue;
      }

      if (s.state === 'orbit') {
        s.orbitAngle += dt * 0.52 * s.orbitDir;
        s.x = Math.cos(s.orbitAngle) * s.orbitRadius;
        s.z = Math.sin(s.orbitAngle) * s.orbitRadius;
        const yaw = Math.atan2(-Math.sin(s.orbitAngle) * s.orbitDir, Math.cos(s.orbitAngle) * s.orbitDir);
        s.root.position.set(s.x, s.y + Math.sin(t * 3.0 + i) * 0.15, s.z);
        s.root.rotation.set(0, yaw, 0);

        s.stateTimer -= dt;
        if (s.stateTimer <= 0) {
          // Enter telegraph phase aimed at player's current position
          const dx = playerLocal.x - s.x;
          const dz = playerLocal.z - s.z;
          const len = Math.hypot(dx, dz) || 1;
          s.dirX = dx / len;
          s.dirZ = dz / len;
          s.startX = s.x;
          s.startZ = s.z;
          s.state = 'telegraph';
          s.stateTimer = 1.35;
          s.alertRing.visible = true;
          s.telegraphLane.visible = true;
          s.telegraphLane.position.set(s.x, 0.08, s.z);
          s.telegraphLane.rotation.y = Math.atan2(s.dirX, s.dirZ);
        }
      } else if (s.state === 'telegraph') {
        const yaw = Math.atan2(s.dirX, s.dirZ);
        const shake = Math.sin(t * 28) * 0.08;
        s.root.position.set(s.x, s.y + 0.1, s.z);
        s.root.rotation.set(0, yaw + shake, 0);

        const pulse = 0.5 + 0.5 * Math.sin(t * 16);
        s.alertRing.scale.setScalar(0.85 + pulse * 0.4);
        s.telegraphMat.opacity = 0.22 + pulse * 0.34;

        s.stateTimer -= dt;
        if (s.stateTimer <= 0) {
          s.state = 'dash';
          s.stateTimer = 1.85;
          s.alertRing.visible = false;
          s.telegraphLane.visible = false;
          ctx.sfx('whoosh');
        }
      } else {
        // Dash pass across the reef
        const dashSpeed = 16.5;
        s.x += s.dirX * dashSpeed * dt;
        s.z += s.dirZ * dashSpeed * dt;
        const yaw = Math.atan2(s.dirX, s.dirZ);
        s.root.position.set(s.x, s.y, s.z);
        s.root.rotation.set(0, yaw, Math.sin(t * 16) * 0.08);

        s.stateTimer -= dt;
        const distFromCenter = Math.hypot(s.x, s.z);
        if (s.stateTimer <= 0 || (distFromCenter > s.orbitRadius + 1.5 && s.stateTimer < 1.35)) {
          s.state = 'orbit';
          s.stateTimer = 4.2 + i * 1.4;
          s.orbitAngle = Math.atan2(s.z, s.x);
          s.x = Math.cos(s.orbitAngle) * s.orbitRadius;
          s.z = Math.sin(s.orbitAngle) * s.orbitRadius;
        }
      }
    }
  }

  private updatePlayerAuras(dt: number, t: number, playerLocal: THREE.Vector3): void {
    void dt;
    if (this.shieldTimer > 0) {
      this.shieldAura.visible = true;
      this.shieldAura.position.set(playerLocal.x, playerLocal.y + 0.95, playerLocal.z);
      this.shieldAura.rotation.y = t * 1.8;
      const warnFlicker = this.shieldTimer < 0.8 ? 0.55 + Math.sin(t * 28) * 0.45 : 1;
      this.shieldAuraMat.opacity = 0.34 * warnFlicker;
      const sc = 1 + Math.sin(t * 5) * 0.04;
      this.shieldAura.scale.setScalar(sc);
    } else {
      this.shieldAura.visible = false;
    }

    if (this.invulnTimer > 0 && this.phase === 'playing') {
      this.invulnRing.visible = true;
      this.invulnRing.position.set(playerLocal.x, playerLocal.y + 0.07, playerLocal.z);
      this.invulnRingMat.opacity = 0.35 + Math.abs(Math.sin(t * 18)) * 0.5;
    } else {
      this.invulnRing.visible = false;
    }
  }

  private checkHazardHits(playerLocal: THREE.Vector3, ctx: WorldContext): void {
    let hit = false;

    // Check 7 jellyfish
    for (let i = 0; i < this.jellyfishes.length; i++) {
      const j = this.jellyfishes[i];
      const dx = playerLocal.x - j.x;
      const dz = playerLocal.z - j.z;
      if (dx * dx + dz * dz < 1.32 * 1.32 && playerLocal.y < j.y + 0.95) {
        hit = true;
        break;
      }
    }

    // Check 2 chunky sharks
    if (!hit) {
      for (let i = 0; i < this.sharks.length; i++) {
        const s = this.sharks[i];
        const dx = playerLocal.x - s.x;
        const dz = playerLocal.z - s.z;
        if (dx * dx + dz * dz < 1.45 * 1.45 && playerLocal.y < s.y + 1.15) {
          hit = true;
          break;
        }
      }
    }

    if (!hit) return;

    if (this.shieldTimer > 0) {
      if (this.shieldBlockCd <= 0) {
        this.shieldBlockCd = 0.55;
        ctx.sfx('splash');
        this.tmpPos.set(playerLocal.x, playerLocal.y + 1.0, playerLocal.z);
        ctx.burst(this.tmpPos, '#90e0ef', 14, false);
      }
      return;
    }

    if (this.invulnTimer > 0) return;

    // Take 1 heart damage
    this.hearts = Math.max(0, this.hearts - 1);
    this.invulnTimer = INVULN_DURATION;
    this.tmpPos.set(playerLocal.x, playerLocal.y + 1.0, playerLocal.z);
    ctx.burst(this.tmpPos, '#ff7aa2', 26, false);
    ctx.sfx('fail');

    if (this.hearts <= 0) {
      this.phase = 'failed';
      ctx.notify('Az kaldı! Tekrar Oyna butonuna bas 💪');
    } else {
      ctx.notify(`💔 Dikkat! ${this.hearts} kalbin kaldı!`);
    }
    ctx.refreshHud();
  }

  resolveGround(playerLocal: THREE.Vector3, _velY: number, _ctx: WorldContext): WorldGroundResult {
    // Allow standing right on top of the giant clam's lower shell
    const clamDist = Math.hypot(playerLocal.x - CLAM_X, playerLocal.z - CLAM_Z);
    if (clamDist < 2.2) {
      return { groundY: 0.48 };
    }
    const r = Math.hypot(playerLocal.x, playerLocal.z);
    if (r <= 25.2) {
      return { groundY: 0 };
    }
    return { groundY: null, respawn: playerLocal.y < -6 };
  }

  resolveCollisions(playerLocal: THREE.Vector3, radius: number): void {
    this.colliders.resolve(playerLocal, radius);
    clampToRadius(playerLocal, ARENA_RADIUS);
  }

  getRespawn(): THREE.Vector3 {
    return this.tmpVec.copy(this.spawnLocal).clone();
  }

  getHud(): WorldHudInfo {
    const bestVal = this.best.get();
    const bestStr =
      bestVal !== null
        ? `🏆 En İyi: ${'❤️'.repeat(Math.max(1, Math.round(bestVal)))} (${Math.round(bestVal)}/${MAX_HEARTS} kalp)`
        : undefined;

    if (this.phase === 'countdown') {
      const step = this.countdownTimer > 1.66 ? 3 : this.countdownTimer > 0.83 ? 2 : 1;
      return {
        status: `🚦 Hazır Ol: ${step}.. (${'❤️'.repeat(MAX_HEARTS)})`,
        best: bestStr,
        hint: 'Denizanalarından ve köpekbalıklarından kaç! 🫧 Baloncuklar kalkan verir.'
      };
    }

    const heartsStr = this.hearts > 0 ? '❤️'.repeat(this.hearts) + '🖤'.repeat(MAX_HEARTS - this.hearts) : '🖤🖤🖤';

    if (this.phase === 'won') {
      return {
        status: `🏆 Kazandın! ${heartsStr} • ⏱️ 0.0 sn`,
        best: bestStr,
        hint: 'Harika yüzdün! Tekrar Oyna ile 3/3 kalp rekorunu dene 🧜',
        finished: true
      };
    }

    if (this.phase === 'failed') {
      return {
        status: `💔 ${heartsStr} • Kalan: ${fmtSec(this.surviveLeft)}`,
        best: bestStr,
        hint: 'Az kaldı! Tekrar Oyna butonuna bas 💪',
        finished: true
      };
    }

    const shieldStr = this.shieldTimer > 0 ? ` • 🫧 ${this.shieldTimer.toFixed(1)}s` : '';
    return {
      status: `${heartsStr} • ⏱️ ${fmtSec(this.surviveLeft)}${shieldStr}`,
      best: bestStr,
      hint: this.pearlFound ? '🫧 Baloncuk kalkanlarını kap, 45 sn dayan!' : '🫧 Kalkan topla! İpucu: Dev midyeyi keşfet 🐚'
    };
  }
}
