import * as THREE from 'three';
import type { AdventureWorld, WorldContext, WorldGroundResult, WorldHudInfo } from './types';
import {
  BestRecord,
  CircleColliders,
  CollectibleField,
  addBackdrop,
  addIslandGround,
  clampToRadius,
  createStarGeo,
  fmtSec,
  mat,
  mesh
} from './worldKit';

type GamePhase = 'countdown' | 'playing' | 'won' | 'lost';

interface JellyTrampoline {
  x: number;
  z: number;
  radius: number;
  topY: number;
  color: string;
  jellyMesh: THREE.Object3D;
  squish: number;
  cooldown: number;
}

interface GumdropHill {
  x: number;
  z: number;
  radius: number;
  height: number;
}

interface MarshmallowBox {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  topY: number;
}

interface WaferBridge {
  x: number;
  z: number;
  halfW: number;
  halfL: number;
  archH: number;
}

interface FloatingSwirl {
  obj: THREE.Object3D;
  x: number;
  zOffset: number;
  speed: number;
  spin: number;
}

interface SwayProp {
  obj: THREE.Object3D;
  phase: number;
  amp: number;
}

interface CloudProp {
  obj: THREE.Object3D;
  baseY: number;
  phase: number;
  angle: number;
  radius: number;
  speed: number;
}

const TOTAL_CANDIES = 20;
const ROUND_DURATION = 60;
const COUNTDOWN_DURATION = 2.5;
const CUPCAKE_X = 0;
const CUPCAKE_Z = -2;
const CUPCAKE_FROSTING_Y = 3.3;
const CUPCAKE_FROSTING_R = 4.15;
const CUPCAKE_CHERRY_Y = 4.45;
const CUPCAKE_CHERRY_R = 1.45;
const ISLAND_RADIUS = 38;
const PLAY_CLAMP_RADIUS = 36.5;

/**
 * Şeker Krallığı (Candy World)
 * Collect 20 wrapped candies (including 3 golden +5s bonus candies) in 60 seconds,
 * bounce on squishy jelly trampolines, cross wafer bridges over the chocolate river,
 * and discover the hidden giant cupcake cherry easter egg!
 */
export class CandyWorld implements AdventureWorld {
  public readonly id = 'candy' as const;
  public readonly label = 'Şeker Krallığı';
  public readonly icon = '🍭';
  public readonly tagline = 'Her yer şeker! 60 saniyede 20 şekeri topla!';
  public readonly accent = '#ff8fc8';
  public readonly group = new THREE.Group();
  public readonly spawnLocal = new THREE.Vector3(0, 0, 24);
  public readonly exitLocal = new THREE.Vector3(-7.5, 0, 28);
  public readonly gravityMul = 1;
  public readonly speedMul = 1;

  private readonly colliders = new CircleColliders();
  private readonly best = new BestRecord('candy', true);
  private readonly candies: CollectibleField;
  private readonly goldenIndices = new Set<number>();
  private readonly candyColors: string[] = [];
  private readonly itemTakenFlags: boolean[] = [];
  private readonly candyBeams: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; isGolden: boolean }[] = [];

  private readonly trampolines: JellyTrampoline[] = [];
  private readonly hills: GumdropHill[] = [];
  private readonly marshmallows: MarshmallowBox[] = [];
  private readonly bridges: WaferBridge[] = [];
  private readonly riverSwirls: FloatingSwirl[] = [];
  private readonly swayProps: SwayProp[] = [];
  private readonly clouds: CloudProp[] = [];
  private cherryMesh: THREE.Object3D | null = null;

  private phase: GamePhase = 'countdown';
  private countdownLeft = COUNTDOWN_DURATION;
  private lastCountdownDigit = 3;
  private timeLeft = ROUND_DURATION;
  private elapsed = 0;
  private animTime = 0;
  private rewarded = false;
  private cherryClaimed = false;
  private splashCooldown = 0;
  private wasInRiver = false;

  // Reusable scratch vectors (zero per-frame allocations)
  private readonly tmpPos = new THREE.Vector3();
  private readonly respawnPos = new THREE.Vector3(0, 0, 24);

  constructor() {
    this.group.name = 'world_candy';
    this.candies = new CollectibleField(this.group);

    this.buildSkyAndGround();
    this.buildChocolateRiverAndBridges();
    this.buildGiantCenterpieceCupcake();
    this.buildDonutArches();
    this.buildCupcakeHouses();
    this.buildGumdropHills();
    this.buildMarshmallowClusters();
    this.buildJellyTrampolines();
    this.buildLollipopTrees();
    this.buildCandyCanePosts();
    this.buildWrappedCandies();
    this.buildCloudsAndLight();
  }

  private riverCenterZ(x: number): number {
    return 12 + Math.sin(x * 0.08) * 1.4;
  }

  private buildSkyAndGround(): void {
    // Pastel candy gradient sky
    addBackdrop(this.group, '#FFD6EC', '#fff5fb', 170);

    // Pink frosting island top with rich chocolate cake underside
    addIslandGround(this.group, ISLAND_RADIUS, '#FFD1E8', '#8B4A2B');

    // Soft glowing pink pathway frosting strip from exit/spawn to the giant cupcake
    const pathMat = mat('#FFE6F3', { rough: 0.72 });
    const pathGeo = new THREE.BoxGeometry(5.2, 0.04, 15.5);
    mesh(this.group, pathGeo, pathMat, 0, 0.02, 23.2, false);

    // Instanced white icing puffs & drips around the entire circular island rim (48 copies each)
    const rimCount = 48;
    const puffGeo = new THREE.SphereGeometry(1.45, 10, 8);
    const dripGeo = new THREE.CapsuleGeometry(0.48, 1.35, 6, 8);
    const icingMat = mat('#FFFFFF', { rough: 0.32, emissive: '#FFF0F7', ei: 0.08 });

    const puffs = new THREE.InstancedMesh(puffGeo, icingMat, rimCount);
    const drips = new THREE.InstancedMesh(dripGeo, icingMat, rimCount);
    puffs.receiveShadow = true;
    drips.receiveShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < rimCount; i++) {
      const a = (i / rimCount) * Math.PI * 2;
      const rx = Math.cos(a) * (ISLAND_RADIUS - 0.35);
      const rz = Math.sin(a) * (ISLAND_RADIUS - 0.35);

      dummy.position.set(rx, -0.15, rz);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(1.05, 0.65, 1.05);
      dummy.updateMatrix();
      puffs.setMatrixAt(i, dummy.matrix);

      const dripLen = 0.75 + ((i * 37) % 10) * 0.09;
      dummy.position.set(
        Math.cos(a) * (ISLAND_RADIUS + 0.05),
        -0.55 - dripLen * 0.45,
        Math.sin(a) * (ISLAND_RADIUS + 0.05)
      );
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.95, dripLen, 0.95);
      dummy.updateMatrix();
      drips.setMatrixAt(i, dummy.matrix);
    }
    puffs.instanceMatrix.needsUpdate = true;
    drips.instanceMatrix.needsUpdate = true;
    this.group.add(puffs);
    this.group.add(drips);

    // Instanced rainbow sprinkles scattered on the pink frosting ground (96 copies)
    const sprinkleColors = ['#FF8FC8', '#8EE3F5', '#FFE066', '#FFFFFF', '#FF5C8A', '#8B4A2B'];
    const sprinkleGeo = new THREE.CapsuleGeometry(0.11, 0.42, 4, 6);
    const sprinkleMat = mat('#FFFFFF', { rough: 0.35 });
    const sprinkleCount = 96;
    const sprinkles = new THREE.InstancedMesh(sprinkleGeo, sprinkleMat, sprinkleCount);
    sprinkles.receiveShadow = true;

    const color = new THREE.Color();
    let placed = 0;
    let seed = 13;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    while (placed < sprinkleCount) {
      const ang = rand() * Math.PI * 2;
      const dist = 5.2 + Math.sqrt(rand()) * (ISLAND_RADIUS - 7.5);
      const sx = Math.cos(ang) * dist;
      const sz = Math.sin(ang) * dist;
      // Keep out of chocolate river strip
      if (Math.abs(sz - this.riverCenterZ(sx)) < 3.2) continue;

      dummy.position.set(sx, 0.04, sz);
      dummy.rotation.set(Math.PI / 2, rand() * Math.PI, rand() * 0.2);
      const sc = 0.85 + rand() * 0.55;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      sprinkles.setMatrixAt(placed, dummy.matrix);

      color.set(sprinkleColors[placed % sprinkleColors.length]);
      sprinkles.setColorAt(placed, color);
      placed++;
    }
    sprinkles.instanceMatrix.needsUpdate = true;
    if (sprinkles.instanceColor) sprinkles.instanceColor.needsUpdate = true;
    this.group.add(sprinkles);
  }

  private buildChocolateRiverAndBridges(): void {
    // Segmented curved chocolate river ribbon across the arena
    const segments = 32;
    const spanX = 72;
    const halfWidth = 2.45;
    const riverMat = mat('#7B3E21', { rough: 0.16, metal: 0.06, emissive: '#3D1A09', ei: 0.22 });
    const bankMat = mat('#FFF7FB', { rough: 0.4 });

    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const x = -spanX / 2 + u * spanX;
      const cz = this.riverCenterZ(x);
      positions.push(x, 0.03, cz - halfWidth);
      normals.push(0, 1, 0);
      positions.push(x, 0.03, cz + halfWidth);
      normals.push(0, 1, 0);
      if (i < segments) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const riverGeo = new THREE.BufferGeometry();
    riverGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    riverGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    riverGeo.setIndex(indices);
    mesh(this.group, riverGeo, riverMat, 0, 0, 0, false);

    // Creamy white icing riverbanks along both edges
    const bankPuffGeo = new THREE.SphereGeometry(0.45, 8, 6);
    const bankCount = 56;
    const banks = new THREE.InstancedMesh(bankPuffGeo, bankMat, bankCount * 2);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let i = 0; i < bankCount; i++) {
      const x = -34 + (i / (bankCount - 1)) * 68;
      if (Math.hypot(x, this.riverCenterZ(x)) > ISLAND_RADIUS - 0.8) continue;
      const cz = this.riverCenterZ(x);
      for (const side of [-1, 1]) {
        dummy.position.set(x, 0.05, cz + side * (halfWidth + 0.12));
        dummy.scale.set(1.25, 0.45, 0.85);
        dummy.updateMatrix();
        banks.setMatrixAt(idx++, dummy.matrix);
      }
    }
    banks.count = idx;
    banks.instanceMatrix.needsUpdate = true;
    this.group.add(banks);

    // Animated drifting chocolate/cream swirls floating along the river
    const swirlGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.08, 12);
    const swirlMatA = mat('#9B5836', { rough: 0.25 });
    const swirlMatB = mat('#FFE8D6', { rough: 0.35 });
    for (let i = 0; i < 16; i++) {
      const sx = -32 + i * 4.2;
      const zOff = ((i % 3) - 1) * 1.1;
      const sMesh = mesh(
        this.group,
        swirlGeo,
        i % 3 === 0 ? swirlMatB : swirlMatA,
        sx,
        0.06,
        this.riverCenterZ(sx) + zOff,
        false
      );
      sMesh.scale.set(1.3, 1, 0.75);
      this.riverSwirls.push({
        obj: sMesh,
        x: sx,
        zOffset: zOff,
        speed: 1.6 + (i % 4) * 0.35,
        spin: 0.8 + (i % 3) * 0.4
      });
    }

    // 3 Wafer Bridges crossing the chocolate river (center + west + east)
    const bridgeXs = [0, -16.5, 16.5];
    const waferMat = mat('#E8B872', { rough: 0.6 });
    const waferDarkMat = mat('#C48A45', { rough: 0.65 });
    const railPinkMat = mat('#FF8FC8', { rough: 0.35 });
    const railWhiteMat = mat('#FFFFFF', { rough: 0.35 });
    const plankGeo = new THREE.BoxGeometry(1, 0.22, 0.72);
    const postGeo = new THREE.CylinderGeometry(0.14, 0.14, 1.1, 8);
    const knobGeo = new THREE.SphereGeometry(0.22, 8, 8);

    for (let bIdx = 0; bIdx < bridgeXs.length; bIdx++) {
      const bx = bridgeXs[bIdx];
      const bz = this.riverCenterZ(bx);
      const halfW = bIdx === 0 ? 2.5 : 1.95;
      const halfL = 3.2;
      const archH = 0.52;
      this.bridges.push({ x: bx, z: bz, halfW, halfL, archH });

      const bridgeGroup = new THREE.Group();
      bridgeGroup.position.set(bx, 0, bz);
      this.group.add(bridgeGroup);

      const plankCount = 9;
      for (let p = 0; p < plankCount; p++) {
        const t = (p / (plankCount - 1)) * 2 - 1; // -1..1
        const pz = t * (halfL - 0.3);
        const py = 0.06 + archH * Math.cos(t * (Math.PI / 2));
        const plank = mesh(
          bridgeGroup,
          plankGeo,
          p % 2 === 0 ? waferMat : waferDarkMat,
          0,
          py - 0.11,
          pz,
          true
        );
        plank.scale.x = halfW * 2;
      }

      // Cute candy-colored bridge posts at the 4 corners & midpoints
      for (const sx of [-halfW + 0.18, halfW - 0.18]) {
        for (const t of [-0.9, 0, 0.9]) {
          const pz = t * (halfL - 0.3);
          const py = 0.06 + archH * Math.cos(t * (Math.PI / 2));
          mesh(bridgeGroup, postGeo, railWhiteMat, sx, py + 0.5, pz, false);
          mesh(bridgeGroup, knobGeo, railPinkMat, sx, py + 1.1, pz, false);
        }
        // Horizontal rail bar
        const rail = mesh(
          bridgeGroup,
          new THREE.BoxGeometry(0.16, 0.14, halfL * 1.9),
          railPinkMat,
          sx,
          archH + 0.65,
          0,
          false
        );
        rail.castShadow = false;
      }
    }
  }

  private buildGiantCenterpieceCupcake(): void {
    const g = new THREE.Group();
    g.position.set(CUPCAKE_X, 0, CUPCAKE_Z);
    this.group.add(g);

    // Fluted wrapper base (chocolate-berry pastel wrapper)
    const wrapperMat = mat('#F7A8D0', { rough: 0.55 });
    const wrapperStripeMat = mat('#FF8FC8', { rough: 0.45 });
    mesh(g, new THREE.CylinderGeometry(3.85, 3.05, 2.35, 24), wrapperMat, 0, 1.17, 0, true);

    const fluteGeo = new THREE.CylinderGeometry(0.28, 0.22, 2.38, 8);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = 3.45;
      const flute = mesh(g, fluteGeo, wrapperStripeMat, Math.cos(a) * r, 1.18, Math.sin(a) * r, false);
      flute.rotation.z = -Math.cos(a) * 0.28;
      flute.rotation.x = Math.sin(a) * 0.28;
    }

    // Thick pink frosting crown plateau (walkable top at y = 3.3)
    const frostingMat = mat('#FF8FC8', { rough: 0.34, emissive: '#FF5AA8', ei: 0.12 });
    const creamMat = mat('#FFF7FB', { rough: 0.3 });
    mesh(g, new THREE.CylinderGeometry(4.05, 4.18, 0.95, 28), frostingMat, 0, 2.82, 0, true);

    // Scalloped frosting rim puffs
    const rimPuffGeo = new THREE.SphereGeometry(0.78, 10, 8);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const p = mesh(g, rimPuffGeo, i % 2 === 0 ? frostingMat : creamMat, Math.cos(a) * 3.85, 2.65, Math.sin(a) * 3.85, false);
      p.scale.set(1.1, 0.85, 1.1);
    }

    // Decorative giant sprinkles on the cupcake frosting plateau
    const spColors = ['#8EE3F5', '#FFE066', '#FFFFFF', '#8B4A2B'];
    const spGeo = new THREE.CapsuleGeometry(0.14, 0.52, 4, 6);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.25;
      const sp = mesh(
        g,
        spGeo,
        mat(spColors[i % spColors.length], { rough: 0.3 }),
        Math.cos(a) * 2.85,
        3.33,
        Math.sin(a) * 2.85,
        false
      );
      sp.rotation.set(Math.PI / 2, a + 0.6, 0);
    }

    // Whipped cream cushion under the giant cherry
    mesh(g, new THREE.CylinderGeometry(1.55, 1.95, 0.55, 18), creamMat, 0, 3.55, 0, true);

    // Giant glossy red cherry (Easter egg target — walkable top at y = 4.45)
    const cherryGroup = new THREE.Group();
    cherryGroup.position.set(0, 4.02, 0);
    g.add(cherryGroup);

    const cherryMat = mat('#FF2457', { rough: 0.14, metal: 0.08, emissive: '#990A2E', ei: 0.28 });
    const cherryBall = mesh(cherryGroup, new THREE.SphereGeometry(1.18, 18, 14), cherryMat, 0, 0, 0, true);
    cherryBall.scale.set(1.15, 0.88, 1.15);

    // Glossy shine dot on the cherry
    mesh(cherryGroup, new THREE.SphereGeometry(0.24, 8, 8), mat('#FFFFFF', { rough: 0.1, emissive: '#FFFFFF', ei: 0.5 }), 0.55, 0.42, 0.55, false);

    // Curved cute green cherry stem
    const stemMat = mat('#4CD964', { rough: 0.4 });
    const stem = mesh(cherryGroup, new THREE.TorusGeometry(0.75, 0.09, 8, 16, Math.PI * 0.65), stemMat, 0.55, 0.85, 0, false);
    stem.rotation.z = Math.PI * 0.32;

    this.cherryMesh = cherryGroup;

    // Solid collider ONLY up to y = 2.95 so players jumping from the trampoline fly smoothly onto the frosting!
    this.colliders.add(CUPCAKE_X, CUPCAKE_Z, 3.9, 2.95);
  }

  private buildDonutArches(): void {
    const archSpecs: { x: number; z: number; rotY: number; glaze: string }[] = [
      { x: 0, z: 17.5, rotY: 0, glaze: '#FF8FC8' },
      { x: -13, z: -1, rotY: Math.PI / 2, glaze: '#8EE3F5' },
      { x: 13, z: -1, rotY: Math.PI / 2, glaze: '#FFE066' },
      { x: 0, z: -20, rotY: 0, glaze: '#8B4A2B' }
    ];

    const doughMat = mat('#F3C183', { rough: 0.62 });
    const sprinkleColors = ['#FFFFFF', '#FFE066', '#8EE3F5', '#FF8FC8'];
    const donutGeo = new THREE.TorusGeometry(3.2, 0.92, 14, 28, Math.PI * 1.15);
    const glazeGeo = new THREE.TorusGeometry(3.26, 0.82, 12, 26, Math.PI * 1.05);
    const spGeo = new THREE.CapsuleGeometry(0.09, 0.32, 4, 6);

    for (const spec of archSpecs) {
      const arch = new THREE.Group();
      arch.position.set(spec.x, 1.35, spec.z);
      arch.rotation.y = spec.rotY;
      this.group.add(arch);

      const dough = mesh(arch, donutGeo, doughMat, 0, 0, 0, true);
      dough.rotation.z = -Math.PI * 0.075;

      const glazeMat = mat(spec.glaze, { rough: 0.25, emissive: spec.glaze, ei: 0.14 });
      const glaze = mesh(arch, glazeGeo, glazeMat, 0, 0.1, 0, false);
      glaze.rotation.z = -Math.PI * 0.025;

      // Sprinkles on both front and back faces of the arch
      for (let i = 0; i < 14; i++) {
        const a = 0.2 + (i / 13) * (Math.PI - 0.4);
        const sideZ = i % 2 === 0 ? 0.72 : -0.72;
        const sp = mesh(
          arch,
          spGeo,
          mat(sprinkleColors[i % sprinkleColors.length], { rough: 0.3 }),
          Math.cos(a) * 3.3,
          Math.sin(a) * 3.3 + 0.08,
          sideZ,
          false
        );
        sp.rotation.set(0.2, 0, a + 0.5);
      }

      // Base cushions on left and right legs
      mesh(arch, new THREE.CylinderGeometry(1.05, 1.18, 1.45, 14), doughMat, -3.15, -0.65, 0, true);
      mesh(arch, new THREE.CylinderGeometry(1.05, 1.18, 1.45, 14), doughMat, 3.15, -0.65, 0, true);

      // Walk-through colliders on ONLY the two legs (wide ~4.2m center gap!)
      const cos = Math.cos(spec.rotY);
      const sin = Math.sin(spec.rotY);
      this.colliders.add(spec.x - cos * 3.15, spec.z + sin * 3.15, 0.95, 4.5);
      this.colliders.add(spec.x + cos * 3.15, spec.z - sin * 3.15, 0.95, 4.5);
    }
  }

  private buildCupcakeHouses(): void {
    const houses: { x: number; z: number; rotY: number; roof: string; base: string }[] = [
      { x: -23, z: -15, rotY: 0.65, roof: '#FF8FC8', base: '#FFE6F3' },
      { x: 23, z: -14, rotY: -0.7, roof: '#8EE3F5', base: '#FFF3C4' },
      { x: -24, z: 4, rotY: 1.35, roof: '#FFE066', base: '#FFD1E8' },
      { x: 24, z: 4, rotY: -1.35, roof: '#FF8FC8', base: '#D8F6FC' }
    ];

    const doorMat = mat('#8B4A2B', { rough: 0.5 });
    const winMat = mat('#FFE066', { rough: 0.2, emissive: '#FFE066', ei: 0.85 });
    const cherryMat = mat('#FF2457', { rough: 0.16, emissive: '#880828', ei: 0.2 });
    const stemMat = mat('#4CD964', { rough: 0.4 });
    const creamMat = mat('#FFFFFF', { rough: 0.32 });

    for (const h of houses) {
      const g = new THREE.Group();
      g.position.set(h.x, 0, h.z);
      g.rotation.y = h.rotY;
      this.group.add(g);

      // House base
      mesh(g, new THREE.CylinderGeometry(3.0, 2.5, 3.1, 18), mat(h.base, { rough: 0.6 }), 0, 1.55, 0, true);

      // Swirled frosting roof
      const roofMat = mat(h.roof, { rough: 0.35 });
      const roofDome = mesh(g, new THREE.SphereGeometry(3.35, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), roofMat, 0, 2.9, 0, true);
      roofDome.scale.y = 0.82;
      mesh(g, new THREE.TorusGeometry(3.15, 0.48, 10, 20), creamMat, 0, 3.05, 0, false).rotation.x = Math.PI / 2;

      // Top cherry
      mesh(g, new THREE.SphereGeometry(0.68, 12, 10), cherryMat, 0, 5.75, 0, false);
      const stem = mesh(g, new THREE.CylinderGeometry(0.06, 0.06, 0.65, 6), stemMat, 0.12, 6.45, 0, false);
      stem.rotation.z = -0.35;

      // Cute arched chocolate door
      mesh(g, new THREE.BoxGeometry(1.15, 1.7, 0.35), doorMat, 0, 0.85, 2.68, false);
      mesh(g, new THREE.SphereGeometry(0.57, 10, 8), doorMat, 0, 1.7, 2.68, false);
      mesh(g, new THREE.SphereGeometry(0.11, 8, 8), winMat, 0.35, 1.0, 2.92, false);

      // Glowing round candy windows
      for (const side of [-1, 1]) {
        const ang = side * 0.72;
        const wx = Math.sin(ang) * 2.75;
        const wz = Math.cos(ang) * 2.75;
        mesh(g, new THREE.SphereGeometry(0.46, 10, 8), creamMat, wx, 1.85, wz, false);
        mesh(g, new THREE.SphereGeometry(0.36, 10, 8), winMat, wx * 1.04, 1.85, wz * 1.04, false);
      }

      this.colliders.add(h.x, h.z, 3.15, 10);
    }
  }

  private buildGumdropHills(): void {
    const hillSpecs: { x: number; z: number; r: number; h: number; color: string }[] = [
      { x: -13, z: -18, r: 4.2, h: 2.35, color: '#8EE3F5' },
      { x: 13, z: -18, r: 4.2, h: 2.35, color: '#FF8FC8' },
      { x: -26, z: -5, r: 3.8, h: 2.05, color: '#FFE066' },
      { x: 26, z: -5, r: 3.8, h: 2.05, color: '#8EE3F5' },
      { x: -11, z: 5, r: 3.1, h: 1.55, color: '#FF8FC8' },
      { x: 11, z: 5, r: 3.1, h: 1.55, color: '#FFE066' }
    ];

    const domeGeo = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const baseRingGeo = new THREE.TorusGeometry(1, 0.08, 8, 22);
    const sugarMat = mat('#FFFFFF', { rough: 0.4 });

    for (const s of hillSpecs) {
      const m = mesh(
        this.group,
        domeGeo,
        mat(s.color, { rough: 0.28, emissive: s.color, ei: 0.12 }),
        s.x,
        0,
        s.z,
        true
      );
      m.scale.set(s.r, s.h, s.r);

      const ring = mesh(this.group, baseRingGeo, sugarMat, s.x, 0.06, s.z, false);
      ring.rotation.x = Math.PI / 2;
      ring.scale.setScalar(s.r);

      this.hills.push({ x: s.x, z: s.z, radius: s.r, height: s.h });
    }
  }

  private buildMarshmallowClusters(): void {
    const cubes: { x: number; z: number; w: number; d: number; h: number; color: string }[] = [
      // SW meadow stepping cubes (clear of spawn by >9m)
      { x: -8.5, z: 20, w: 2.2, d: 2.2, h: 1.25, color: '#FFFFFF' },
      { x: -11.0, z: 21.4, w: 1.8, d: 1.8, h: 0.78, color: '#FFD1E8' },
      // SE meadow stepping cubes
      { x: 8.5, z: 20, w: 2.2, d: 2.2, h: 1.25, color: '#FFFFFF' },
      { x: 11.0, z: 21.4, w: 1.8, d: 1.8, h: 0.78, color: '#FFF2B2' },
      // Mid-north stepping pairs
      { x: -8.5, z: -12.5, w: 2.1, d: 2.1, h: 1.0, color: '#FFFFFF' },
      { x: 8.5, z: -12.5, w: 2.1, d: 2.1, h: 1.0, color: '#FFD1E8' },
      // Far-north royal marshmallow lounge
      { x: 0, z: -28, w: 3.0, d: 2.6, h: 1.3, color: '#FFFFFF' },
      { x: -3.2, z: -27.2, w: 1.9, d: 1.9, h: 0.75, color: '#FFD1E8' },
      { x: 3.2, z: -27.2, w: 1.9, d: 1.9, h: 0.75, color: '#D8F6FC' }
    ];

    for (const c of cubes) {
      const mMat = mat(c.color, { rough: 0.72, emissive: c.color, ei: 0.05 });
      // Soft pillowy marshmallow look: main box + rounded cap cylinder
      mesh(this.group, new THREE.BoxGeometry(c.w, c.h * 0.86, c.d), mMat, c.x, c.h * 0.43, c.z, true);
      const top = mesh(this.group, new THREE.BoxGeometry(c.w * 0.94, c.h * 0.22, c.d * 0.94), mMat, c.x, c.h * 0.89, c.z, false);
      top.receiveShadow = true;

      this.marshmallows.push({
        x: c.x,
        z: c.z,
        halfW: c.w * 0.5,
        halfD: c.d * 0.5,
        topY: c.h
      });
    }
  }

  private buildJellyTrampolines(): void {
    const specs: { x: number; z: number; color: string }[] = [
      { x: 5.8, z: 1.5, color: '#FF5AA8' }, // Right beside Giant Centerpiece Cupcake
      { x: -5.8, z: -5.5, color: '#45D9F7' }, // Far side of Giant Centerpiece Cupcake
      { x: -16.5, z: -10.5, color: '#FFE066' }, // Launches up to NW Golden Candy
      { x: 16.5, z: -10.5, color: '#FF5AA8' }, // Launches up to NE Golden Candy
      { x: 0, z: -14.5, color: '#45D9F7' } // Launches toward North Donut Arch
    ];

    const rimMat = mat('#FFFFFF', { rough: 0.3 });
    const baseGeo = new THREE.CylinderGeometry(1.82, 1.95, 0.2, 20);
    const jellyGeo = new THREE.CylinderGeometry(1.52, 1.68, 0.46, 20);
    const glowRingGeo = new THREE.TorusGeometry(1.56, 0.1, 8, 24);

    for (const s of specs) {
      const base = new THREE.Group();
      base.position.set(s.x, 0, s.z);
      this.group.add(base);

      mesh(base, baseGeo, rimMat, 0, 0.1, 0, false);

      const jellyGroup = new THREE.Group();
      jellyGroup.position.set(0, 0.18, 0);
      base.add(jellyGroup);

      const jMat = mat(s.color, {
        rough: 0.16,
        emissive: s.color,
        ei: 0.42,
        opacity: 0.9
      });
      mesh(jellyGroup, jellyGeo, jMat, 0, 0.23, 0, true);

      const ring = mesh(
        jellyGroup,
        glowRingGeo,
        mat('#FFFFFF', { rough: 0.2, emissive: s.color, ei: 0.9 }),
        0,
        0.44,
        0,
        false
      );
      ring.rotation.x = Math.PI / 2;

      this.trampolines.push({
        x: s.x,
        z: s.z,
        radius: 1.68,
        topY: 0.58,
        color: s.color,
        jellyMesh: jellyGroup,
        squish: 0,
        cooldown: 0
      });
    }
  }

  private buildLollipopTrees(): void {
    const spots: { x: number; z: number; h: number; color: string; accent: string }[] = [
      { x: -16, z: 22, h: 4.4, color: '#FF8FC8', accent: '#FFFFFF' },
      { x: 16, z: 22, h: 4.6, color: '#8EE3F5', accent: '#FFFFFF' },
      { x: -24, z: 18, h: 5.0, color: '#FFE066', accent: '#FF8FC8' },
      { x: 24, z: 18, h: 4.8, color: '#FF8FC8', accent: '#FFE066' },
      { x: -30, z: 10, h: 4.5, color: '#8EE3F5', accent: '#FFFFFF' },
      { x: 30, z: 10, h: 4.7, color: '#FFE066', accent: '#FFFFFF' },
      { x: -30, z: -14, h: 5.2, color: '#FF8FC8', accent: '#FFFFFF' },
      { x: 30, z: -14, h: 5.0, color: '#8EE3F5', accent: '#FFE066' },
      { x: -20, z: -26, h: 4.9, color: '#FFE066', accent: '#FF8FC8' },
      { x: 20, z: -26, h: 5.1, color: '#FF8FC8', accent: '#8EE3F5' },
      { x: -9, z: -29, h: 4.6, color: '#8EE3F5', accent: '#FFFFFF' },
      { x: 9, z: -29, h: 4.6, color: '#FFE066', accent: '#FFFFFF' },
      { x: -19, z: -4, h: 4.3, color: '#FF8FC8', accent: '#FFFFFF' },
      { x: 19, z: -4, h: 4.3, color: '#8EE3F5', accent: '#FFFFFF' }
    ];

    const stickMat = mat('#FFFFFF', { rough: 0.45 });
    const discGeo = new THREE.CylinderGeometry(1.55, 1.55, 0.56, 20);
    const outerRingGeo = new THREE.TorusGeometry(1.55, 0.28, 10, 22);
    const swirlRingGeo = new THREE.TorusGeometry(0.95, 0.14, 8, 18);
    const centerDotGeo = new THREE.SphereGeometry(0.35, 10, 8);

    spots.forEach((s, idx) => {
      const tree = new THREE.Group();
      tree.position.set(s.x, 0, s.z);
      tree.rotation.y = idx * 0.85;
      this.group.add(tree);

      // White lollipop stick
      mesh(tree, new THREE.CylinderGeometry(0.18, 0.22, s.h, 8), stickMat, 0, s.h * 0.5, 0, true);

      // Swirly candy head
      const head = new THREE.Group();
      head.position.set(0, s.h + 1.15, 0);
      tree.add(head);

      const cMat = mat(s.color, { rough: 0.22, emissive: s.color, ei: 0.15 });
      const aMat = mat(s.accent, { rough: 0.22 });

      const disc = mesh(head, discGeo, cMat, 0, 0, 0, true);
      disc.rotation.x = Math.PI / 2;

      mesh(head, outerRingGeo, aMat, 0, 0, 0, false);
      mesh(head, swirlRingGeo, aMat, 0, 0, 0.26, false);
      mesh(head, swirlRingGeo, aMat, 0, 0, -0.26, false);
      mesh(head, centerDotGeo, aMat, 0, 0, 0.26, false);
      mesh(head, centerDotGeo, aMat, 0, 0, -0.26, false);

      this.swayProps.push({ obj: head, phase: idx * 0.9, amp: 0.065 });
      this.colliders.add(s.x, s.z, 0.42, s.h + 2.5);
    });
  }

  private buildCandyCanePosts(): void {
    // All >6m away from spawn (0,24) and exit (0,30)
    const posts: { x: number; z: number; rotY: number }[] = [
      { x: -4.8, z: 19.2, rotY: 0.4 },
      { x: 4.8, z: 19.2, rotY: -0.4 },
      { x: -4.2, z: 15.6, rotY: 0.2 },
      { x: 4.2, z: 15.6, rotY: -0.2 },
      { x: -4.2, z: 8.2, rotY: -0.3 },
      { x: 4.2, z: 8.2, rotY: 0.3 },
      { x: -6.2, z: -22.5, rotY: 0.5 },
      { x: 6.2, z: -22.5, rotY: -0.5 },
      { x: -16.5, z: -22.5, rotY: 0.7 },
      { x: 16.5, z: -22.5, rotY: -0.7 },
      { x: -18.5, z: 15.5, rotY: 0.3 },
      { x: 18.5, z: 17.5, rotY: -0.3 }
    ];

    const whiteMat = mat('#FFFFFF', { rough: 0.3 });
    const redMat = mat('#FF4477', { rough: 0.28, emissive: '#FF2255', ei: 0.14 });
    const segGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.46, 10);
    const hookGeo = new THREE.TorusGeometry(0.62, 0.22, 10, 14, Math.PI);
    const tipGeo = new THREE.SphereGeometry(0.22, 8, 8);

    for (const p of posts) {
      const cane = new THREE.Group();
      cane.position.set(p.x, 0, p.z);
      cane.rotation.y = p.rotY;
      this.group.add(cane);

      for (let i = 0; i < 6; i++) {
        mesh(cane, segGeo, i % 2 === 0 ? whiteMat : redMat, 0, 0.23 + i * 0.46, 0, i === 0);
      }
      mesh(cane, hookGeo, redMat, 0.62, 2.76, 0, false);
      mesh(cane, tipGeo, whiteMat, 1.24, 2.76, 0, false);

      this.colliders.add(p.x, p.z, 0.32, 3.6);
    }
  }

  private createWrappedCandyMesh(color: string, isGolden: boolean): THREE.Group {
    const g = new THREE.Group();
    const scale = isGolden ? 1.22 : 1.0;

    const coreMat = mat(color, {
      rough: isGolden ? 0.16 : 0.24,
      metal: isGolden ? 0.35 : 0.05,
      emissive: isGolden ? '#FFAA00' : color,
      ei: isGolden ? 0.85 : 0.35
    });
    const bandMat = mat(isGolden ? '#FFF7B8' : '#FFFFFF', {
      rough: 0.25,
      emissive: isGolden ? '#FFE066' : '#FFFFFF',
      ei: isGolden ? 0.6 : 0.15
    });

    // Chunky oval candy body
    const core = mesh(g, new THREE.SphereGeometry(0.52 * scale, 12, 10), coreMat, 0, 0, 0, false);
    core.scale.set(1.22, 0.92, 0.92);

    // Center stripe ring
    const stripe = mesh(g, new THREE.TorusGeometry(0.49 * scale, 0.1 * scale, 8, 16), bandMat, 0, 0, 0, false);
    stripe.rotation.y = Math.PI / 2;

    // Pinched bow-tie wrapper ends on left and right
    const wrapGeo = new THREE.ConeGeometry(0.36 * scale, 0.48 * scale, 8);
    const leftWrap = mesh(g, wrapGeo, bandMat, -0.78 * scale, 0, 0, false);
    leftWrap.rotation.z = -Math.PI / 2;
    const rightWrap = mesh(g, wrapGeo, bandMat, 0.78 * scale, 0, 0, false);
    rightWrap.rotation.z = Math.PI / 2;

    if (isGolden) {
      // Shimmering mini star floating above golden candies!
      const starGeo = createStarGeo(0.34, 0.15, 0.1);
      const starMat = mat('#FFE066', { rough: 0.15, metal: 0.3, emissive: '#FFD000', ei: 1.1 });
      mesh(g, starGeo, starMat, 0, 0.92, 0, false);
    }

    g.rotation.z = 0.25;
    return g;
  }

  private buildWrappedCandies(): void {
    const regularPalette = ['#FF8FC8', '#8EE3F5', '#FFE066', '#FF5C8A', '#8DF0B8'];

    const candySpecs: { x: number; y: number; z: number; golden?: boolean }[] = [
      // 17 Regular wrapped candies across landmarks, bridges, arches, gumdrops & marshmallows
      { x: 0, y: 1.45, z: 17.5 }, // Welcome Donut Arch
      { x: 0, y: 1.75, z: this.riverCenterZ(0) }, // Central Wafer Bridge
      { x: -16.5, y: 1.75, z: this.riverCenterZ(-16.5) }, // West Wafer Bridge
      { x: 16.5, y: 1.75, z: this.riverCenterZ(16.5) }, // East Wafer Bridge
      { x: -11, y: 2.65, z: 5 }, // SW Gumdrop Hill
      { x: 11, y: 2.65, z: 5 }, // SE Gumdrop Hill
      { x: -13, y: 1.45, z: -1 }, // West Donut Arch
      { x: 13, y: 1.45, z: -1 }, // East Donut Arch
      { x: 0, y: 1.45, z: -20 }, // North Donut Arch
      { x: -26, y: 3.15, z: -5 }, // Far-West Gumdrop Hill
      { x: 26, y: 3.15, z: -5 }, // Far-East Gumdrop Hill
      { x: -13, y: 3.45, z: -18 }, // NW Gumdrop Hill
      { x: 13, y: 3.45, z: -18 }, // NE Gumdrop Hill
      { x: -8.5, y: 2.35, z: 20 }, // SW Marshmallow stack
      { x: 8.5, y: 2.35, z: 20 }, // SE Marshmallow stack
      { x: -18, y: 1.35, z: -20 }, // NW Cupcake House garden
      { x: 0, y: 2.35, z: -28 }, // Far-North Marshmallow Lounge

      // 3 Special Golden Candies (+5s time bonus!)
      { x: 2.55, y: 4.45, z: -2.0, golden: true }, // On top of Giant Centerpiece Cupcake frosting!
      { x: -16.5, y: 4.35, z: -10.5, golden: true }, // High above NW Jelly Trampoline
      { x: 16.5, y: 4.35, z: -10.5, golden: true } // High above NE Jelly Trampoline
    ];

    const beamGeo = new THREE.CylinderGeometry(0.18, 0.5, 13.0, 10, 1, true);
    candySpecs.forEach((spec, idx) => {
      const isGolden = spec.golden === true;
      const color = isGolden ? '#FFD700' : regularPalette[idx % regularPalette.length];
      const candyObj = this.createWrappedCandyMesh(color, isGolden);
      this.candies.add(candyObj, spec.x, spec.y, spec.z);
      this.candyColors.push(color);
      this.itemTakenFlags.push(false);
      if (isGolden) {
        this.goldenIndices.add(idx);
      }

      const beamMat = new THREE.MeshBasicMaterial({
        color: isGolden ? '#FFD700' : color,
        transparent: true,
        opacity: isGolden ? 0.34 : 0.26,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
      });
      const beamMesh = new THREE.Mesh(beamGeo, beamMat);
      beamMesh.position.set(spec.x, spec.y + 6.2, spec.z);
      beamMesh.visible = false;
      this.group.add(beamMesh);
      this.candyBeams.push({ mesh: beamMesh, mat: beamMat, isGolden });
    });
  }

  private buildCloudsAndLight(): void {
    // Soft cotton-candy clouds drifting high in the pastel sky
    const cloudMatPink = mat('#FFE0F0', { rough: 0.9, emissive: '#FFD6EC', ei: 0.25 });
    const cloudMatWhite = mat('#FFFFFF', { rough: 0.9, emissive: '#FFF5FB', ei: 0.22 });
    const puffGeo = new THREE.SphereGeometry(2.4, 10, 8);

    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const radius = 42 + (i % 3) * 10;
      const baseY = 17 + (i % 3) * 3.5;

      const cloud = new THREE.Group();
      const cMat = i % 2 === 0 ? cloudMatWhite : cloudMatPink;
      mesh(cloud, puffGeo, cMat, 0, 0, 0, false).scale.set(1.4, 0.85, 1.0);
      mesh(cloud, puffGeo, cMat, -2.1, -0.35, 0.3, false).scale.set(0.95, 0.72, 0.85);
      mesh(cloud, puffGeo, cMat, 2.1, -0.3, -0.2, false).scale.set(1.05, 0.75, 0.85);

      cloud.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
      this.group.add(cloud);
      this.clouds.push({
        obj: cloud,
        baseY,
        phase: i * 1.1,
        angle,
        radius,
        speed: 0.025 + (i % 3) * 0.008
      });
    }

    // Single non-shadow PointLight giving the giant centerpiece cupcake a warm magical glow
    const glow = new THREE.PointLight('#ffd1e8', 1.35, 26);
    glow.castShadow = false;
    glow.position.set(CUPCAKE_X, 6.2, CUPCAKE_Z);
    this.group.add(glow);
  }

  public start(ctx: WorldContext): void {
    this.phase = 'countdown';
    this.countdownLeft = COUNTDOWN_DURATION;
    this.lastCountdownDigit = 3;
    this.timeLeft = ROUND_DURATION;
    this.elapsed = 0;
    this.rewarded = false;
    this.splashCooldown = 0;
    this.wasInRiver = false;

    this.candies.reset();
    for (let i = 0; i < this.itemTakenFlags.length; i++) {
      this.itemTakenFlags[i] = false;
      this.candyBeams[i].mesh.visible = false;
    }
    for (const tr of this.trampolines) {
      tr.squish = 0;
      tr.cooldown = 0;
      tr.jellyMesh.scale.set(1, 1, 1);
    }

    ctx.refreshHud();
  }

  public update(dt: number, playerLocal: THREE.Vector3, ctx: WorldContext): void {
    const safeDt = Math.min(dt, 0.05);
    this.animTime += safeDt;

    if (this.splashCooldown > 0) {
      this.splashCooldown = Math.max(0, this.splashCooldown - safeDt);
    }

    // 1. Animate lollipop tree heads swaying gently
    for (const sp of this.swayProps) {
      sp.obj.rotation.z = Math.sin(this.animTime * 2.1 + sp.phase) * sp.amp;
    }

    // 2. Animate giant cupcake cherry gentle hover/pulse
    if (this.cherryMesh) {
      const s = 1 + Math.sin(this.animTime * 3.4) * 0.03;
      this.cherryMesh.scale.set(s, s, s);
      this.cherryMesh.rotation.y += safeDt * 0.6;
    }

    // 3. Animate chocolate river floating swirls
    for (const sw of this.riverSwirls) {
      sw.x += sw.speed * safeDt;
      if (sw.x > 34) sw.x = -34;
      sw.obj.position.set(sw.x, 0.06, this.riverCenterZ(sw.x) + sw.zOffset);
      sw.obj.rotation.y += sw.spin * safeDt;
    }

    // 4. Animate jelly trampoline squish rebound
    for (const tr of this.trampolines) {
      if (tr.cooldown > 0) tr.cooldown = Math.max(0, tr.cooldown - safeDt);
      if (tr.squish > 0.001) {
        tr.squish = Math.max(0, tr.squish - safeDt * 2.4);
        const wobble = Math.sin(tr.squish * Math.PI * 3.5) * tr.squish * 0.34;
        const sy = Math.max(0.55, 1 - wobble);
        const sxz = 1 + wobble * 0.55;
        tr.jellyMesh.scale.set(sxz, sy, sxz);
      } else if (tr.jellyMesh.scale.y !== 1) {
        tr.jellyMesh.scale.set(1, 1, 1);
      }
    }

    // 5. Animate floating cotton-candy clouds
    for (const cl of this.clouds) {
      cl.angle += cl.speed * safeDt;
      cl.obj.position.set(
        Math.cos(cl.angle) * cl.radius,
        cl.baseY + Math.sin(this.animTime * 0.8 + cl.phase) * 0.7,
        Math.sin(cl.angle) * cl.radius
      );
    }

    // 6. Countdown & gameplay state machine
    if (this.phase === 'countdown') {
      // Spin and bob candies visually without picking them up yet
      for (const it of this.candies.items) {
        if (it.taken) continue;
        it.obj.rotation.y += safeDt * 2.4;
        it.obj.position.y = it.base.y + Math.sin(this.animTime * 3 + it.phase) * 0.22;
      }

      this.countdownLeft -= safeDt;
      const digit = this.countdownLeft > 1.66 ? 3 : this.countdownLeft > 0.83 ? 2 : 1;
      if (digit !== this.lastCountdownDigit && this.countdownLeft > 0) {
        this.lastCountdownDigit = digit;
        ctx.sfx('click');
        ctx.refreshHud();
      }
      if (this.countdownLeft <= 0) {
        this.phase = 'playing';
        ctx.sfx('checkpoint');
        ctx.notify('🚦 Hazır... BAŞLA!');
        ctx.refreshHud();
      }
      return;
    }

    if (this.phase !== 'playing') {
      // Keep remaining candies gently spinning after round ends; hide helper beams
      for (let i = 0; i < this.candies.items.length; i++) {
        this.candyBeams[i].mesh.visible = false;
        const it = this.candies.items[i];
        if (it.taken) continue;
        it.obj.rotation.y += safeDt * 2.0;
        it.obj.position.y = it.base.y + Math.sin(this.animTime * 2.6 + it.phase) * 0.18;
      }
      return;
    }

    // Playing phase: advance timers
    this.elapsed += safeDt;
    this.timeLeft -= safeDt;

    // Collect wrapped candies
    const collectedPositions = this.candies.update(safeDt, this.animTime, playerLocal, 1.45);
    if (collectedPositions.length > 0) {
      for (let i = 0; i < this.candies.items.length; i++) {
        if (this.candies.items[i].taken && !this.itemTakenFlags[i]) {
          this.itemTakenFlags[i] = true;
          this.candyBeams[i].mesh.visible = false;
          const pos = this.candies.items[i].base;
          if (this.goldenIndices.has(i)) {
            this.timeLeft += 5;
            ctx.sfx('magic');
            ctx.burst(pos, '#FFE066', 24, true);
            ctx.notify('✨ Altın Şeker! +5 sn zaman bonusu!');
          } else {
            ctx.sfx('star');
            ctx.burst(pos, this.candyColors[i], 14, false);
          }
        }
      }

      if (this.candies.takenCount >= TOTAL_CANDIES) {
        this.handleWin(playerLocal, ctx);
        return;
      }

      ctx.refreshHud();
    }

    // Tall glowing pastel/gold sparkle light beams when <= 5 candies remain
    const remaining = TOTAL_CANDIES - this.candies.takenCount;
    const showBeams = remaining > 0 && remaining <= 5;
    for (let i = 0; i < this.candyBeams.length; i++) {
      const b = this.candyBeams[i];
      const vis = showBeams && !this.candies.items[i].taken;
      b.mesh.visible = vis;
      if (vis) {
        b.mat.opacity = (b.isGolden ? 0.36 : 0.28) + Math.sin(this.animTime * 5.2 + i) * 0.1;
        const s = 0.88 + Math.sin(this.animTime * 4.2 + i) * 0.15;
        b.mesh.scale.set(s, 1, s);
        b.mesh.rotation.y += safeDt * 1.4;
      }
    }

    // Check timeout fail
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.phase = 'lost';
      ctx.sfx('fail');
      ctx.notify('Az kaldı! Tekrar Oyna butonuna bas 💪');
      ctx.refreshHud();
    }
  }

  private handleWin(playerLocal: THREE.Vector3, ctx: WorldContext): void {
    this.phase = 'won';
    for (let i = 0; i < this.candyBeams.length; i++) {
      this.candyBeams[i].mesh.visible = false;
    }
    if (!this.rewarded) {
      this.rewarded = true;
      const fastBonus = this.elapsed < 40 ? 5 : 0;
      const reward = 15 + fastBonus;

      ctx.sfx('victory');
      ctx.burst(playerLocal, '#FF8FC8', 40, true);
      ctx.addStars(reward);

      const isRecord = this.best.submit(this.elapsed);
      ctx.markCleared();
      if (isRecord) {
        ctx.notify(`🏆 YENİ REKOR! ${fmtSec(this.elapsed)} • +${reward} ⭐`);
      } else if (fastBonus > 0) {
        ctx.notify(`🍭 Süper Hız! ${fmtSec(this.elapsed)} • +15 ⭐ (+5 Hız Bonusu!)`);
      } else {
        ctx.notify(`🍭 Tüm şekerleri topladın! +${reward} ⭐`);
      }
    }
    ctx.refreshHud();
  }

  public resolveGround(playerLocal: THREE.Vector3, velY: number, ctx: WorldContext): WorldGroundResult {
    const px = playerLocal.x;
    const pz = playerLocal.z;
    const distFromOrigin = Math.hypot(px, pz);

    if (distFromOrigin > ISLAND_RADIUS + 0.5) {
      return { groundY: null };
    }

    // Check chocolate river depression (unless standing on a wafer bridge)
    let onBridge = false;
    let groundY = 0;

    for (const br of this.bridges) {
      const dx = Math.abs(px - br.x);
      const dz = Math.abs(pz - br.z);
      if (dx <= br.halfW + 0.2 && dz <= br.halfL + 0.2) {
        onBridge = true;
        const normZ = Math.min(1, dz / br.halfL);
        const by = 0.06 + br.archH * Math.cos(normZ * (Math.PI / 2));
        if (by > groundY) groundY = by;
      }
    }

    const inRiver = !onBridge && Math.abs(pz - this.riverCenterZ(px)) < 2.35;
    if (inRiver) {
      groundY = -0.14;
      if (!this.wasInRiver && playerLocal.y <= 0.25 && this.splashCooldown <= 0) {
        this.splashCooldown = 0.6;
        ctx.sfx('splash');
        this.tmpPos.set(px, 0.12, pz);
        ctx.burst(this.tmpPos, '#8B4A2B', 10, false);
      }
    }
    this.wasInRiver = inRiver && playerLocal.y <= 0.25;

    // Walkable smooth gumdrop hills
    for (const hill of this.hills) {
      const d = Math.hypot(px - hill.x, pz - hill.z);
      if (d < hill.radius) {
        const domeY = hill.height * Math.cos((d / hill.radius) * (Math.PI / 2));
        if (domeY > groundY) groundY = domeY;
      }
    }

    // Walkable marshmallow cube tops
    for (const box of this.marshmallows) {
      if (
        Math.abs(px - box.x) <= box.halfW + 0.24 &&
        Math.abs(pz - box.z) <= box.halfD + 0.24 &&
        playerLocal.y >= box.topY - 0.55
      ) {
        if (box.topY > groundY) groundY = box.topY;
      }
    }

    // Giant Centerpiece Cupcake frosting plateau + Giant Cherry Easter Egg top
    const distCupcake = Math.hypot(px - CUPCAKE_X, pz - CUPCAKE_Z);
    if (distCupcake < CUPCAKE_FROSTING_R && playerLocal.y >= CUPCAKE_FROSTING_Y - 0.65) {
      if (CUPCAKE_FROSTING_Y > groundY) groundY = CUPCAKE_FROSTING_Y;
    }
    if (distCupcake < CUPCAKE_CHERRY_R && playerLocal.y >= CUPCAKE_CHERRY_Y - 0.55) {
      if (CUPCAKE_CHERRY_Y > groundY) groundY = CUPCAKE_CHERRY_Y;

      // Easter Egg: jumping on the giant cupcake cherry top!
      if (!this.cherryClaimed && playerLocal.y <= CUPCAKE_CHERRY_Y + 0.45 && velY <= 2.5) {
        this.cherryClaimed = true;
        ctx.addStars(3);
        ctx.sfx('victory');
        this.tmpPos.set(CUPCAKE_X, CUPCAKE_CHERRY_Y + 0.4, CUPCAKE_Z);
        ctx.burst(this.tmpPos, '#FF2457', 32, true);
        ctx.notify('Gizli Kiraz! 🍒 (+3 ⭐)');
        ctx.refreshHud();
      }
    }

    // Bouncy Jelly Trampolines
    for (const tr of this.trampolines) {
      const d = Math.hypot(px - tr.x, pz - tr.z);
      if (d <= tr.radius + 0.15) {
        if (tr.topY > groundY && playerLocal.y >= tr.topY - 0.45) {
          groundY = tr.topY;
        }
        if (playerLocal.y <= tr.topY + 0.55 && velY <= 1.5 && tr.cooldown <= 0) {
          tr.squish = 1.0;
          tr.cooldown = 0.28;
          ctx.sfx('trampoline');
          this.tmpPos.set(tr.x, tr.topY + 0.15, tr.z);
          ctx.burst(this.tmpPos, tr.color, 16, false);
          return { groundY: tr.topY, launchVelY: 15 };
        }
      }
    }

    return { groundY };
  }

  public resolveCollisions(playerLocal: THREE.Vector3, radius: number): void {
    this.colliders.resolve(playerLocal, radius);

    // Side collisions for marshmallow cubes when player is below their top surface
    for (const box of this.marshmallows) {
      if (playerLocal.y >= box.topY - 0.45) continue;
      const closestX = THREE.MathUtils.clamp(playerLocal.x, box.x - box.halfW, box.x + box.halfW);
      const closestZ = THREE.MathUtils.clamp(playerLocal.z, box.z - box.halfD, box.z + box.halfD);
      const dx = playerLocal.x - closestX;
      const dz = playerLocal.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          playerLocal.x = closestX + (dx / dist) * radius;
          playerLocal.z = closestZ + (dz / dist) * radius;
        } else {
          // Player center inside box: push out along nearest axis
          const penX = box.halfW - Math.abs(playerLocal.x - box.x);
          const penZ = box.halfD - Math.abs(playerLocal.z - box.z);
          if (penX < penZ) {
            playerLocal.x = box.x + (playerLocal.x >= box.x ? box.halfW + radius : -(box.halfW + radius));
          } else {
            playerLocal.z = box.z + (playerLocal.z >= box.z ? box.halfD + radius : -(box.halfD + radius));
          }
        }
      }
    }

    clampToRadius(playerLocal, PLAY_CLAMP_RADIUS);
  }

  public getRespawn(): THREE.Vector3 {
    return this.respawnPos;
  }

  public getHud(): WorldHudInfo {
    const bestVal = this.best.get();
    const best = bestVal !== null ? `🏆 En İyi: ${fmtSec(bestVal)}` : undefined;
    const collected = this.candies.takenCount;

    if (this.phase === 'countdown') {
      const digit = this.countdownLeft > 1.66 ? 3 : this.countdownLeft > 0.83 ? 2 : 1;
      return {
        status: `🚦 ${digit}... • 🍬 0/${TOTAL_CANDIES}`,
        best,
        hint: '60 saniyede 20 şekeri topla! Altın şekerler +5 sn verir ✨',
        finished: false
      };
    }

    if (this.phase === 'won') {
      return {
        status: `🎉 ${TOTAL_CANDIES}/${TOTAL_CANDIES} Şeker • ⏱️ ${fmtSec(this.elapsed)}`,
        best,
        hint: 'Harika! Daha hızlı süre için Tekrar Oyna 💪',
        finished: true
      };
    }

    if (this.phase === 'lost') {
      return {
        status: `⏱️ 0.0 sn • 🍬 ${collected}/${TOTAL_CANDIES}`,
        best,
        hint: 'Az kaldı! Tekrar Oyna butonuna bas 💪',
        finished: true
      };
    }

    return {
      status: `🍬 ${collected}/${TOTAL_CANDIES} • ⏱️ ${fmtSec(Math.max(0, this.timeLeft))}`,
      best,
      hint: this.cherryClaimed
        ? 'Süper gidiyorsun! Altın şekerler +5 sn verir ✨'
        : 'Jöle trambolinle dev kapkekin kirazına zıpla 🍒',
      finished: false
    };
  }
}
