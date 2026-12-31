import * as THREE from 'three';
import type { AdventureWorld, AdventureWorldId, WorldContext, WorldGroundResult, WorldHudInfo } from './types';
import {
  BestRecord,
  CircleColliders,
  RingRace,
  addBackdrop,
  addIslandGround,
  clampToRadius,
  createStarGeo,
  fmtSec,
  mat,
  mesh
} from './worldKit';

interface BoostPad {
  pos: THREE.Vector3;
  chevrons: THREE.MeshStandardMaterial[];
}

interface FanSeat {
  x: number;
  baseY: number;
  z: number;
  phase: number;
  speed: number;
}

interface WavingFlag {
  cloth: THREE.Mesh;
  baseRotY: number;
  phase: number;
}

const TRACK_HALF_WIDTH = 5.0;
const TOTAL_LAPS = 2;
const GATE_COUNT = 10;
const COUNTDOWN_DURATION = 2.5;
const PLAY_RADIUS = 37;

export class KartWorld implements AdventureWorld {
  readonly id: AdventureWorldId = 'kart';
  readonly label = 'Turbo Kart Pisti';
  readonly icon = '🏎️';
  readonly tagline = 'Kemerini tak! 2 tur at, rekoru kır!';
  readonly accent = '#ffd60a';
  readonly group = new THREE.Group();
  readonly spawnLocal = new THREE.Vector3(20, 0, 6.5);
  readonly exitLocal = new THREE.Vector3(-2, 0, 10);
  readonly gravityMul = 1;
  readonly speedMul = 1;
  readonly autoVehicle = 'sport' as const;

  private readonly colliders = new CircleColliders();
  private readonly best = new BestRecord('kart', true);
  private readonly rings: RingRace;
  private readonly boostPads: BoostPad[] = [];
  private readonly fanSeats: FanSeat[] = [];
  private readonly wavingFlags: WavingFlag[] = [];
  private readonly startLights: THREE.MeshStandardMaterial[] = [];

  private fanBodyInst!: THREE.InstancedMesh;
  private fanHeadInst!: THREE.InstancedMesh;
  private trophyCupGroup!: THREE.Group;
  private trophyStar!: THREE.Mesh;
  private pizzaSliceGroup!: THREE.Group;
  private pizzaGlowMat!: THREE.MeshStandardMaterial;
  private gateBeacon!: THREE.Group;
  private readonly pizzaPos = new THREE.Vector3(34.1, 0, -2);

  // Reusable scratch objects (zero per-frame allocations)
  private readonly dummy = new THREE.Object3D();
  private readonly respawnPos = new THREE.Vector3(20, 0, 6.5);
  private readonly groundResult: WorldGroundResult = { groundY: 0 };

  // Game state
  private phase: 'countdown' | 'racing' | 'finished' = 'countdown';
  private time = 0;
  private countdown = COUNTDOWN_DURATION;
  private lastCountdownDigit = 3;
  private elapsed = 0;
  private lap = 1;
  private rewarded = false;
  private pizzaFound = false;
  private boostCooldown = 0;
  private touchMode = false;

  constructor() {
    this.rings = new RingRace(this.group, '#3A86FF', '#FFD60A');

    // Sky & island ground
    addBackdrop(this.group, '#2678F3', '#C9EEFF', 170);
    addIslandGround(this.group, 40, '#4EC64E', '#2F6F38');

    // Decorative lighter grass infield sheen
    mesh(
      this.group,
      new THREE.CylinderGeometry(16, 16, 0.02, 36),
      mat('#5AD154', { rough: 0.9 }),
      -1,
      0.01,
      0,
      false
    );

    // Build smooth closed track loop passing strictly through (20, 0, 5) heading -Z
    const curve = this.createTrackCurve();
    this.buildTrackSurface(curve);
    this.buildStartFinishArch();
    this.buildGrandstandAndFans();
    this.buildPizzaEasterEgg();
    this.buildTrophyPodium();
    this.buildTrackProps(curve);
    this.buildBoostPads(curve);
    this.buildCheckpointGates(curve);
    this.buildGateBeacon();
    this.buildOuterDecor();
    this.setArchLights('red');
  }

  private createTrackCurve(): THREE.CatmullRomCurve3 {
    // East straight has 4 collinear points on x = 20 so spawnLocal (20,0,5) faces exact -Z
    const pts = [
      new THREE.Vector3(20, 0, 14),
      new THREE.Vector3(20, 0, 6),
      new THREE.Vector3(20, 0, -2),
      new THREE.Vector3(20, 0, -10),
      new THREE.Vector3(15, 0, -22),
      new THREE.Vector3(0, 0, -27),
      new THREE.Vector3(-16, 0, -24),
      new THREE.Vector3(-26, 0, -13),
      new THREE.Vector3(-20, 0, 0),
      new THREE.Vector3(-26, 0, 14),
      new THREE.Vector3(-15, 0, 25),
      new THREE.Vector3(2, 0, 27),
      new THREE.Vector3(16, 0, 22)
    ];
    return new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.45);
  }

  private buildTrackSurface(curve: THREE.CatmullRomCurve3): void {
    const segments = 150;
    const points = curve.getSpacedPoints(segments);

    // Single BufferGeometry ribbon for asphalt
    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    const tangent = new THREE.Vector3();
    const right = new THREE.Vector3();

    for (let i = 0; i <= segments; i++) {
      const p = points[i % segments];
      const prev = points[(i - 1 + segments) % segments];
      const next = points[(i + 1) % segments];
      tangent.subVectors(next, prev).normalize();
      right.crossVectors(tangent, up).normalize();

      const lx = p.x - right.x * TRACK_HALF_WIDTH;
      const lz = p.z - right.z * TRACK_HALF_WIDTH;
      const rx = p.x + right.x * TRACK_HALF_WIDTH;
      const rz = p.z + right.z * TRACK_HALF_WIDTH;

      positions.push(lx, 0.03, lz, rx, 0.03, rz);
      normals.push(0, 1, 0, 0, 1, 0);

      if (i < segments) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        // CCW winding viewed from +Y so FrontSide faces upward
        indices.push(a, b, c, b, d, c);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    roadGeo.setIndex(indices);

    const roadMesh = new THREE.Mesh(roadGeo, mat('#222831', { rough: 0.88, metal: 0.04 }));
    roadMesh.receiveShadow = true;
    roadMesh.castShadow = false;
    this.group.add(roadMesh);

    // Instanced dashed white centerline
    const dashCount = 75;
    const dashGeo = new THREE.BoxGeometry(0.28, 0.02, 1.25);
    const dashInst = new THREE.InstancedMesh(dashGeo, mat('#FFFFFF', { rough: 0.5 }), dashCount);
    dashInst.receiveShadow = true;
    dashInst.castShadow = false;
    const dObj = new THREE.Object3D();

    for (let i = 0; i < dashCount; i++) {
      const idx = Math.floor((i / dashCount) * segments);
      const p = points[idx];
      const next = points[(idx + 1) % segments];
      const angle = Math.atan2(next.x - p.x, next.z - p.z);
      dObj.position.set(p.x, 0.045, p.z);
      dObj.rotation.set(0, angle, 0);
      dObj.scale.setScalar(1);
      dObj.updateMatrix();
      dashInst.setMatrixAt(i, dObj.matrix);
    }
    dashInst.instanceMatrix.needsUpdate = true;
    this.group.add(dashInst);

    // Instanced red & white alternating curbs on both edges (2 draw calls total)
    const curbGeo = new THREE.BoxGeometry(0.85, 0.12, 1.38);
    const redCount = segments; // half on left + half on right
    const whiteCount = segments;
    const redCurbInst = new THREE.InstancedMesh(curbGeo, mat('#FF3B3B', { rough: 0.55 }), redCount);
    const whiteCurbInst = new THREE.InstancedMesh(curbGeo, mat('#FFFFFF', { rough: 0.55 }), whiteCount);
    redCurbInst.receiveShadow = true;
    whiteCurbInst.receiveShadow = true;
    redCurbInst.castShadow = false;
    whiteCurbInst.castShadow = false;

    let ri = 0;
    let wi = 0;
    for (let i = 0; i < segments; i++) {
      const p = points[i];
      const next = points[(i + 1) % segments];
      tangent.subVectors(next, p).normalize();
      right.crossVectors(tangent, up).normalize();
      const angle = Math.atan2(tangent.x, tangent.z);
      const isRed = i % 2 === 0;

      // Inner/left curb
      dObj.position.set(p.x - right.x * (TRACK_HALF_WIDTH + 0.42), 0.06, p.z - right.z * (TRACK_HALF_WIDTH + 0.42));
      dObj.rotation.set(0, angle, 0);
      dObj.updateMatrix();
      if (isRed) redCurbInst.setMatrixAt(ri++, dObj.matrix);
      else whiteCurbInst.setMatrixAt(wi++, dObj.matrix);

      // Outer/right curb
      dObj.position.set(p.x + right.x * (TRACK_HALF_WIDTH + 0.42), 0.06, p.z + right.z * (TRACK_HALF_WIDTH + 0.42));
      dObj.rotation.set(0, angle, 0);
      dObj.updateMatrix();
      if (isRed) redCurbInst.setMatrixAt(ri++, dObj.matrix);
      else whiteCurbInst.setMatrixAt(wi++, dObj.matrix);
    }
    redCurbInst.instanceMatrix.needsUpdate = true;
    whiteCurbInst.instanceMatrix.needsUpdate = true;
    this.group.add(redCurbInst, whiteCurbInst);

    // Checkered start/finish line strip flush on the asphalt at spawnLocal (20, 0, 5)
    const cols = 10;
    const rows = 2;
    const tileW = (TRACK_HALF_WIDTH * 2) / cols;
    const tileGeo = new THREE.BoxGeometry(tileW, 0.02, 0.9);
    const whiteTiles = new THREE.InstancedMesh(tileGeo, mat('#FFFFFF', { rough: 0.45 }), (cols * rows) / 2);
    const blackTiles = new THREE.InstancedMesh(tileGeo, mat('#222831', { rough: 0.55 }), (cols * rows) / 2);
    whiteTiles.receiveShadow = true;
    blackTiles.receiveShadow = true;
    let wt = 0;
    let bt = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        dObj.position.set(
          this.spawnLocal.x - TRACK_HALF_WIDTH + (c + 0.5) * tileW,
          0.048,
          this.spawnLocal.z - 0.45 + r * 0.9
        );
        dObj.rotation.set(0, 0, 0);
        dObj.updateMatrix();
        if ((r + c) % 2 === 0) whiteTiles.setMatrixAt(wt++, dObj.matrix);
        else blackTiles.setMatrixAt(bt++, dObj.matrix);
      }
    }
    whiteTiles.instanceMatrix.needsUpdate = true;
    blackTiles.instanceMatrix.needsUpdate = true;
    this.group.add(whiteTiles, blackTiles);
  }

  private buildStartFinishArch(): void {
    const sx = this.spawnLocal.x;
    const sz = 2.0; // 4.5m ahead of spawnLocal so the player views the arch & countdown lights cleanly!
    const pillarOffset = 6.3; // > 6m clearance from track center

    const pillarMat = mat('#FFFFFF', { rough: 0.4 });
    const redMat = mat('#FF3B3B', { rough: 0.4 });
    const darkMat = mat('#222831', { rough: 0.5, metal: 0.2 });
    const goldMat = mat('#FFD60A', { emissive: '#FFD60A', ei: 0.35, rough: 0.3 });

    // Left & right pillars
    for (const side of [-1, 1]) {
      const px = sx + side * pillarOffset;
      mesh(this.group, new THREE.BoxGeometry(1.1, 6.8, 1.1), pillarMat, px, 3.4, sz, true);
      mesh(this.group, new THREE.BoxGeometry(1.3, 0.9, 1.3), redMat, px, 0.45, sz, true);
      mesh(this.group, new THREE.BoxGeometry(1.3, 0.45, 1.3), goldMat, px, 6.95, sz, false);
      this.colliders.add(px, sz, 0.72, 7.2);
    }

    // Overhead checkered banner beam spanning track
    const span = pillarOffset * 2 + 1.2;
    mesh(this.group, new THREE.BoxGeometry(span, 1.45, 0.95), darkMat, sx, 6.3, sz, true);
    mesh(this.group, new THREE.BoxGeometry(span + 0.2, 0.24, 1.05), redMat, sx, 7.12, sz, false);
    mesh(this.group, new THREE.BoxGeometry(span + 0.2, 0.22, 1.05), goldMat, sx, 5.48, sz, false);

    // Checkered squares on both sides of overhead arch
    const sqCount = 12;
    const sqW = (span - 0.8) / sqCount;
    const sqGeo = new THREE.BoxGeometry(sqW, 0.58, 0.06);
    const whiteCheckInst = new THREE.InstancedMesh(sqGeo, mat('#FFFFFF', { rough: 0.35 }), sqCount * 2);
    const obj = new THREE.Object3D();
    let wi = 0;
    for (const zOff of [-0.5, 0.5]) {
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < sqCount; col++) {
          if ((row + col) % 2 === 0) {
            obj.position.set(
              sx - (span - 0.8) / 2 + (col + 0.5) * sqW,
              6.0 + row * 0.58,
              sz + zOff
            );
            obj.rotation.set(0, 0, 0);
            obj.updateMatrix();
            whiteCheckInst.setMatrixAt(wi++, obj.matrix);
          }
        }
      }
    }
    whiteCheckInst.instanceMatrix.needsUpdate = true;
    this.group.add(whiteCheckInst);

    // 3 Starting countdown lights facing the spawn driver (+Z side) and incoming (-Z side)
    mesh(this.group, new THREE.BoxGeometry(3.4, 0.95, 1.25), darkMat, sx, 4.95, sz, false);
    for (let i = 0; i < 3; i++) {
      const lightMat = mat('#331111', { emissive: '#FF3B3B', ei: 0.15, rough: 0.2 });
      this.startLights.push(lightMat);
      mesh(this.group, new THREE.SphereGeometry(0.32, 12, 10), lightMat, sx - 1.0 + i * 1.0, 4.95, sz + 0.55, false);
      mesh(this.group, new THREE.SphereGeometry(0.32, 12, 10), lightMat, sx - 1.0 + i * 1.0, 4.95, sz - 0.55, false);
    }
  }

  private buildGrandstandAndFans(): void {
    // Positioned outside east straight at x = 29.2, z = -2 (depth 4m: x in [27.2, 31.2], length 13m: z in [-8.5, 4.5])
    // Leaves a generous 5.8m secret lane behind it (x in [31.2, 37]) for the hidden pizza gate!
    const gx = 29.2;
    const gz = -2;
    const length = 13;

    const blueMat = mat('#3A86FF', { rough: 0.5 });
    const whiteMat = mat('#FFFFFF', { rough: 0.5 });
    const redMat = mat('#FF3B3B', { rough: 0.45 });
    const darkMat = mat('#222831', { rough: 0.65 });
    const goldMat = mat('#FFD60A', { rough: 0.35, emissive: '#FFD60A', ei: 0.25 });

    // Base platform & 4 rising bleacher steps (facing -X toward track)
    mesh(this.group, new THREE.BoxGeometry(4.0, 0.5, length), darkMat, gx, 0.25, gz, true);
    for (let row = 0; row < 4; row++) {
      const stepX = gx - 1.35 + row * 0.9;
      const stepH = 0.7 + row * 0.75;
      mesh(
        this.group,
        new THREE.BoxGeometry(0.88, stepH, length - 0.4),
        row % 2 === 0 ? blueMat : whiteMat,
        stepX,
        stepH * 0.5,
        gz,
        row === 3
      );
    }

    // Side guard walls & back wall
    mesh(this.group, new THREE.BoxGeometry(4.1, 3.6, 0.35), redMat, gx, 1.8, gz - length * 0.5, true);
    mesh(this.group, new THREE.BoxGeometry(4.1, 3.6, 0.35), redMat, gx, 1.8, gz + length * 0.5, true);
    mesh(this.group, new THREE.BoxGeometry(0.32, 4.4, length + 0.3), darkMat, gx + 1.9, 2.2, gz, true);

    // Roof poles & angled grandstand canopy
    for (const zOff of [-length * 0.46, 0, length * 0.46]) {
      mesh(this.group, new THREE.CylinderGeometry(0.14, 0.14, 5.2, 8), whiteMat, gx + 1.75, 2.6, gz + zOff, false);
      mesh(this.group, new THREE.CylinderGeometry(0.12, 0.12, 4.6, 8), whiteMat, gx - 1.75, 2.3, gz + zOff, false);
    }
    const canopy = mesh(this.group, new THREE.BoxGeometry(4.8, 0.3, length + 0.8), redMat, gx - 0.1, 5.05, gz, true);
    canopy.rotation.z = -0.14;
    const stripe = mesh(this.group, new THREE.BoxGeometry(0.28, 0.45, length + 0.85), goldMat, gx - 2.35, 5.38, gz, false);
    stripe.rotation.z = -0.14;

    // Solid colliders covering the grandstand footprint
    for (const zc of [-6.5, -3.5, -0.5, 2.5]) {
      this.colliders.add(gx, zc, 2.0, 5.5);
    }

    // Colorful bouncing sphere fans (4 rows x 12 cols = 48 instanced fans)
    const palette = ['#FF3B3B', '#FFD60A', '#3A86FF', '#FFFFFF', '#FF6EC7', '#2EC4B6', '#FF9F1C'];
    const skinTones = ['#FFDBAC', '#F1C27D', '#E0AC69', '#C68642', '#FFD1DC'];

    const rows = 4;
    const cols = 12;
    const count = rows * cols;

    this.fanBodyInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.32, 10, 8),
      mat('#FFFFFF', { rough: 0.45 }),
      count
    );
    this.fanHeadInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.22, 10, 8),
      mat('#FFFFFF', { rough: 0.45 }),
      count
    );
    this.fanBodyInst.castShadow = false;
    this.fanHeadInst.castShadow = false;

    const tmpColor = new THREE.Color();
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      const fx = gx - 1.35 + r * 0.9;
      const fy = 0.7 + r * 0.75 + 0.34;
      for (let c = 0; c < cols; c++) {
        const fz = gz - (length - 1.6) * 0.5 + (c / (cols - 1)) * (length - 1.6);
        this.fanSeats.push({
          x: fx,
          baseY: fy,
          z: fz,
          phase: r * 1.3 + c * 0.7,
          speed: 5.2 + ((r * 7 + c * 3) % 5) * 0.55
        });

        tmpColor.set(palette[(r * 5 + c) % palette.length]);
        this.fanBodyInst.setColorAt(idx, tmpColor);

        tmpColor.set(skinTones[(r * 3 + c) % skinTones.length]);
        this.fanHeadInst.setColorAt(idx, tmpColor);
        idx++;
      }
    }
    if (this.fanBodyInst.instanceColor) this.fanBodyInst.instanceColor.needsUpdate = true;
    if (this.fanHeadInst.instanceColor) this.fanHeadInst.instanceColor.needsUpdate = true;

    this.group.add(this.fanBodyInst, this.fanHeadInst);
    this.updateFans(0);
  }

  private buildPizzaEasterEgg(): void {
    // Hidden glowing pizza sign gate in the secret lane behind the grandstand at (34.1, 0, -2)
    const px = this.pizzaPos.x;
    const pz = this.pizzaPos.z;
    const halfSpan = 2.05;

    this.pizzaGlowMat = mat('#FFD60A', { emissive: '#FF9F1C', ei: 1.25, rough: 0.25 });
    const neonRedMat = mat('#FF3B3B', { emissive: '#FF3B3B', ei: 0.85, rough: 0.3 });
    const crustMat = mat('#E8A143', { emissive: '#C97B1E', ei: 0.3, rough: 0.55 });
    const darkMat = mat('#222831', { rough: 0.5 });

    // Slim neon archway spanning across the secret lane (X axis so player drives along Z through it)
    mesh(this.group, new THREE.CylinderGeometry(0.16, 0.2, 3.8, 10), neonRedMat, px - halfSpan, 1.9, pz, false);
    mesh(this.group, new THREE.CylinderGeometry(0.16, 0.2, 3.8, 10), neonRedMat, px + halfSpan, 1.9, pz, false);
    mesh(this.group, new THREE.BoxGeometry(halfSpan * 2 + 0.5, 0.38, 0.42), this.pizzaGlowMat, px, 3.8, pz, false);
    mesh(this.group, new THREE.BoxGeometry(halfSpan * 2 - 0.1, 0.04, 1.6), mat('#FFD60A', { emissive: '#FF9F1C', ei: 0.55, opacity: 0.55 }), px, 0.03, pz, false);

    // Sign backing board
    mesh(this.group, new THREE.BoxGeometry(2.4, 1.4, 0.24), darkMat, px, 4.75, pz, false);

    // Spinning 3D Pizza Slice emblem mounted above the arch
    this.pizzaSliceGroup = new THREE.Group();
    this.pizzaSliceGroup.position.set(px, 4.75, pz);
    this.group.add(this.pizzaSliceGroup);

    const sliceShape = new THREE.Shape();
    sliceShape.moveTo(0, -0.7);
    sliceShape.lineTo(0.65, 0.55);
    sliceShape.lineTo(-0.65, 0.55);
    sliceShape.closePath();
    const cheeseGeo = new THREE.ExtrudeGeometry(sliceShape, { depth: 0.18, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04 });
    cheeseGeo.center();

    mesh(this.pizzaSliceGroup, cheeseGeo, this.pizzaGlowMat, 0, 0, 0, false);
    mesh(this.pizzaSliceGroup, new THREE.BoxGeometry(1.42, 0.22, 0.28), crustMat, 0, 0.62, 0, false);

    // Pepperoni dots on both faces of the pizza slice
    const pepGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.32, 10);
    pepGeo.rotateX(Math.PI / 2);
    mesh(this.pizzaSliceGroup, pepGeo, neonRedMat, -0.22, 0.2, 0, false);
    mesh(this.pizzaSliceGroup, pepGeo, neonRedMat, 0.22, 0.15, 0, false);
    mesh(this.pizzaSliceGroup, pepGeo, neonRedMat, 0.0, -0.24, 0, false);
  }

  private buildTrophyPodium(): void {
    // Center-north of the infield at (0, 0, -4), well clear of exitLocal (-2, 0, 10)
    const cx = 0;
    const cz = -4;

    const whiteMat = mat('#FFFFFF', { rough: 0.38 });
    const blueMat = mat('#3A86FF', { rough: 0.42 });
    const redMat = mat('#FF3B3B', { rough: 0.42 });
    const goldMat = mat('#FFD60A', { metal: 0.65, rough: 0.2, emissive: '#FFB703', ei: 0.4 });
    const darkMat = mat('#222831', { rough: 0.6 });

    // Circular decorative plaza base
    mesh(this.group, new THREE.CylinderGeometry(4.4, 4.7, 0.18, 28), darkMat, cx, 0.09, cz, false);
    mesh(this.group, new THREE.CylinderGeometry(4.1, 4.1, 0.21, 28), whiteMat, cx, 0.105, cz, false);

    // 3 Podium tiers (1st center, 2nd left, 3rd right)
    mesh(this.group, new THREE.BoxGeometry(2.1, 1.55, 2.0), whiteMat, cx, 0.9, cz, true);
    mesh(this.group, new THREE.BoxGeometry(2.22, 0.22, 2.12), goldMat, cx, 1.68, cz, false);

    mesh(this.group, new THREE.BoxGeometry(1.9, 1.05, 1.85), blueMat, cx - 2.05, 0.65, cz, true);
    mesh(this.group, new THREE.BoxGeometry(2.0, 0.18, 1.95), whiteMat, cx - 2.05, 1.18, cz, false);

    mesh(this.group, new THREE.BoxGeometry(1.9, 0.72, 1.85), redMat, cx + 2.05, 0.48, cz, true);
    mesh(this.group, new THREE.BoxGeometry(2.0, 0.18, 1.95), whiteMat, cx + 2.05, 0.85, cz, false);

    // Solid colliders for the podium blocks
    this.colliders.add(cx, cz, 1.45, 4.5);
    this.colliders.add(cx - 2.05, cz, 1.22, 3.0);
    this.colliders.add(cx + 2.05, cz, 1.22, 2.5);

    // Spinning Gold Trophy Cup
    this.trophyCupGroup = new THREE.Group();
    this.trophyCupGroup.position.set(cx, 1.85, cz);
    this.group.add(this.trophyCupGroup);

    mesh(this.trophyCupGroup, new THREE.CylinderGeometry(0.55, 0.7, 0.25, 16), darkMat, 0, 0.12, 0, true);
    mesh(this.trophyCupGroup, new THREE.CylinderGeometry(0.22, 0.32, 0.65, 14), goldMat, 0, 0.55, 0, true);
    mesh(this.trophyCupGroup, new THREE.CylinderGeometry(0.82, 0.42, 1.15, 18), goldMat, 0, 1.38, 0, true);
    mesh(this.trophyCupGroup, new THREE.TorusGeometry(0.82, 0.09, 8, 22), goldMat, 0, 1.94, 0, false).rotation.x = Math.PI / 2;

    // Trophy handles
    const handleGeo = new THREE.TorusGeometry(0.38, 0.09, 8, 16, Math.PI * 1.15);
    const leftHandle = mesh(this.trophyCupGroup, handleGeo, goldMat, -0.74, 1.45, 0, false);
    leftHandle.rotation.z = Math.PI * 0.45;
    const rightHandle = mesh(this.trophyCupGroup, handleGeo, goldMat, 0.74, 1.45, 0, false);
    rightHandle.rotation.z = -Math.PI * 0.6;

    // Floating spinning star above trophy
    this.trophyStar = mesh(this.trophyCupGroup, createStarGeo(0.52, 0.24, 0.16), goldMat, 0, 2.75, 0, false);

    // Single non-shadow PointLight in the entire world
    const trophyLight = new THREE.PointLight('#FFD60A', 2.4, 18);
    trophyLight.position.set(cx, 4.4, cz);
    trophyLight.castShadow = false;
    this.group.add(trophyLight);
  }

  private buildTrackProps(curve: THREE.CatmullRomCurve3): void {
    const up = new THREE.Vector3(0, 1, 0);
    const tangent = new THREE.Vector3();
    const right = new THREE.Vector3();

    // Candidate tire stack spots around corners (u along curve, side +1 outer / -1 inner)
    const stackSpecs: { u: number; side: number }[] = [
      { u: 0.22, side: 1 },
      { u: 0.27, side: 1 },
      { u: 0.34, side: -1 },
      { u: 0.41, side: 1 },
      { u: 0.47, side: 1 },
      { u: 0.55, side: -1 },
      { u: 0.60, side: -1 },
      { u: 0.68, side: 1 },
      { u: 0.74, side: 1 },
      { u: 0.82, side: 1 },
      { u: 0.88, side: -1 },
      { u: 0.93, side: 1 }
    ];

    const validStacks: THREE.Vector3[] = [];
    for (const s of stackSpecs) {
      const p = curve.getPointAt(s.u);
      curve.getTangentAt(s.u, tangent);
      right.crossVectors(tangent, up).normalize();
      const x = p.x + right.x * s.side * (TRACK_HALF_WIDTH + 1.85);
      const z = p.z + right.z * s.side * (TRACK_HALF_WIDTH + 1.85);

      if (Math.hypot(x, z) > 35.5) continue;
      if (Math.hypot(x - this.spawnLocal.x, z - this.spawnLocal.z) < 7.5) continue;
      if (Math.hypot(x - this.exitLocal.x, z - this.exitLocal.z) < 7.5) continue;
      if (x > 25 && z > -11 && z < 8) continue; // keep grandstand & pizza lane clear

      validStacks.push(new THREE.Vector3(x, 0, z));
      this.colliders.add(x, z, 0.98, 2.0);
    }

    // Build all stacked tires in a single InstancedMesh (3 tires per stack)
    const tiresPerStack = 3;
    const tireGeo = new THREE.TorusGeometry(0.56, 0.26, 8, 16);
    tireGeo.rotateX(Math.PI / 2);
    const tireInst = new THREE.InstancedMesh(
      tireGeo,
      mat('#FFFFFF', { rough: 0.78 }),
      validStacks.length * tiresPerStack
    );
    tireInst.castShadow = true;
    tireInst.receiveShadow = true;

    const tireColors = ['#222831', '#FF3B3B', '#FFFFFF'];
    const obj = new THREE.Object3D();
    const tmpCol = new THREE.Color();
    let ti = 0;

    for (let i = 0; i < validStacks.length; i++) {
      const v = validStacks[i];
      for (let h = 0; h < tiresPerStack; h++) {
        obj.position.set(v.x + (h === 2 ? 0.04 : 0), 0.26 + h * 0.48, v.z);
        obj.rotation.set(0, (i + h) * 0.7, 0);
        obj.scale.setScalar(1);
        obj.updateMatrix();
        tireInst.setMatrixAt(ti, obj.matrix);
        tmpCol.set(tireColors[(i + h) % tireColors.length]);
        tireInst.setColorAt(ti, tmpCol);
        ti++;
      }
    }
    tireInst.instanceMatrix.needsUpdate = true;
    if (tireInst.instanceColor) tireInst.instanceColor.needsUpdate = true;
    this.group.add(tireInst);

    // Instanced Traffic Cones around corners (28 cones, 2 InstancedMeshes)
    const conePositions: THREE.Vector3[] = [];
    const coneSamples = 32;
    for (let i = 0; i < coneSamples; i++) {
      const u = (i + 0.35) / coneSamples;
      const p = curve.getPointAt(u);
      curve.getTangentAt(u, tangent);
      right.crossVectors(tangent, up).normalize();
      const side = i % 2 === 0 ? 1 : -1;
      const x = p.x + right.x * side * (TRACK_HALF_WIDTH + 1.45);
      const z = p.z + right.z * side * (TRACK_HALF_WIDTH + 1.45);

      if (Math.hypot(x, z) > 35.8) continue;
      if (Math.hypot(x - this.spawnLocal.x, z - this.spawnLocal.z) < 6.8) continue;
      if (Math.hypot(x - this.exitLocal.x, z - this.exitLocal.z) < 6.8) continue;
      if (x > 25.5 && z > -10.5 && z < 7.5) continue;
      if (validStacks.some((st) => Math.hypot(st.x - x, st.z - z) < 2.1)) continue;

      conePositions.push(new THREE.Vector3(x, 0, z));
    }

    if (conePositions.length > 0) {
      const coneBodyGeo = new THREE.ConeGeometry(0.32, 0.82, 10);
      const coneBandGeo = new THREE.CylinderGeometry(0.16, 0.23, 0.2, 10);
      const coneBodyInst = new THREE.InstancedMesh(coneBodyGeo, mat('#FF3B3B', { rough: 0.45 }), conePositions.length);
      const coneBandInst = new THREE.InstancedMesh(coneBandGeo, mat('#FFFFFF', { rough: 0.35 }), conePositions.length);
      coneBodyInst.castShadow = false;
      coneBandInst.castShadow = false;
      coneBodyInst.receiveShadow = true;

      for (let i = 0; i < conePositions.length; i++) {
        const c = conePositions[i];
        obj.position.set(c.x, 0.41, c.z);
        obj.rotation.set(0, 0, 0);
        obj.scale.setScalar(1);
        obj.updateMatrix();
        coneBodyInst.setMatrixAt(i, obj.matrix);

        obj.position.set(c.x, 0.46, c.z);
        obj.updateMatrix();
        coneBandInst.setMatrixAt(i, obj.matrix);
      }
      coneBodyInst.instanceMatrix.needsUpdate = true;
      coneBandInst.instanceMatrix.needsUpdate = true;
      this.group.add(coneBodyInst, coneBandInst);
    }
  }

  private buildBoostPads(curve: THREE.CatmullRomCurve3): void {
    // 4 glowing yellow boost-arrow pads spaced around the track loop
    const padFractions = [0.16, 0.40, 0.65, 0.87];
    const baseMat = mat('#222831', { rough: 0.55, metal: 0.25 });

    for (const u of padFractions) {
      const p = curve.getPointAt(u);
      const tangent = curve.getTangentAt(u).normalize();
      const angle = Math.atan2(tangent.x, tangent.z);

      const padGroup = new THREE.Group();
      padGroup.position.set(p.x, 0.05, p.z);
      padGroup.rotation.y = angle;
      this.group.add(padGroup);

      // Dark metallic base plate
      mesh(padGroup, new THREE.BoxGeometry(3.6, 0.05, 4.8), baseMat, 0, 0.025, 0, false);

      // Side glowing rails
      const railMat = mat('#FFD60A', { emissive: '#FFD60A', ei: 0.9, rough: 0.25 });
      mesh(padGroup, new THREE.BoxGeometry(0.16, 0.09, 4.8), railMat, -1.72, 0.045, 0, false);
      mesh(padGroup, new THREE.BoxGeometry(0.16, 0.09, 4.8), railMat, 1.72, 0.045, 0, false);

      // 3 glowing yellow chevrons pointing forward along +Z (local tangent direction)
      const chevrons: THREE.MeshStandardMaterial[] = [];
      for (let i = 0; i < 3; i++) {
        const cm = mat('#FFD60A', { emissive: '#FFD60A', ei: 1.0, rough: 0.2 });
        chevrons.push(cm);
        const zOff = -1.4 + i * 1.4;

        const leftBar = mesh(padGroup, new THREE.BoxGeometry(1.35, 0.07, 0.34), cm, -0.52, 0.055, zOff, false);
        leftBar.rotation.y = -0.55;
        const rightBar = mesh(padGroup, new THREE.BoxGeometry(1.35, 0.07, 0.34), cm, 0.52, 0.055, zOff, false);
        rightBar.rotation.y = 0.55;
      }

      this.boostPads.push({ pos: new THREE.Vector3(p.x, 0.2, p.z), chevrons });
    }
  }

  private buildCheckpointGates(curve: THREE.CatmullRomCurve3): void {
    // Find parameter u on the curve closest to spawnLocal (20, 0, 5)
    let bestU = 0;
    let bestDistSq = Infinity;
    const probe = new THREE.Vector3();
    for (let i = 0; i < 400; i++) {
      const u = i / 400;
      curve.getPointAt(u, probe);
      const dSq = probe.distanceToSquared(this.spawnLocal);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestU = u;
      }
    }

    // Place 10 big gates (radius 3.8, y = 2.2) starting well ahead of the start arch
    // and ending right at the start/finish arch (z = 2.0) so no gate sits behind the spawn camera!
    const archTarget = new THREE.Vector3(this.spawnLocal.x, 0, 2.0);
    let archU = bestU;
    let archDistSq = Infinity;
    for (let i = 0; i < 400; i++) {
      const u = i / 400;
      curve.getPointAt(u, probe);
      const dSq = probe.distanceToSquared(archTarget);
      if (dSq < archDistSq) {
        archDistSq = dSq;
        archU = u;
      }
    }
    const tangent = new THREE.Vector3();
    for (let i = 0; i < GATE_COUNT; i++) {
      const u = (archU + (i + 1) / GATE_COUNT) % 1;
      curve.getPointAt(u, probe);
      curve.getTangentAt(u, tangent).normalize();
      const rotY = Math.atan2(tangent.x, tangent.z);
      this.rings.add(probe.x, 2.2, probe.z, rotY, 3.8);
    }
    this.rings.reset();
  }

  private buildGateBeacon(): void {
    this.gateBeacon = new THREE.Group();
    const arrowMat = mat('#FFD60A', { emissive: '#FFAA00', ei: 1.5, rough: 0.2 });
    const cone = mesh(this.gateBeacon, new THREE.ConeGeometry(1.05, 1.85, 12), arrowMat, 0, 0, 0, false);
    cone.rotation.x = Math.PI;
    const stem = mesh(this.gateBeacon, new THREE.CylinderGeometry(0.32, 0.32, 1.0, 10), arrowMat, 0, 1.35, 0, false);
    stem.castShadow = false;
    const halo = mesh(this.gateBeacon, new THREE.TorusGeometry(1.18, 0.12, 8, 22), arrowMat, 0, 0.9, 0, false);
    halo.rotation.x = Math.PI / 2;
    this.group.add(this.gateBeacon);
  }

  private buildOuterDecor(): void {
    // Waving racing flags around the infield and track perimeter
    const flagSpecs: { x: number; z: number; color: string; rotY: number }[] = [
      { x: -6.2, z: -6.5, color: '#FF3B3B', rotY: 0.4 },
      { x: 6.2, z: -6.5, color: '#FFD60A', rotY: -0.4 },
      { x: -9.5, z: -13.5, color: '#3A86FF', rotY: 0.2 },
      { x: 9.5, z: -13.5, color: '#FF3B3B', rotY: -0.5 },
      { x: -11.0, z: 4.0, color: '#FFD60A', rotY: 0.8 },
      { x: 9.5, z: 14.0, color: '#3A86FF', rotY: -0.9 },
      { x: 0, z: -34.2, color: '#FF3B3B', rotY: 0 },
      { x: 2, z: 34.2, color: '#FFD60A', rotY: Math.PI }
    ];

    const poleMat = mat('#FFFFFF', { rough: 0.35, metal: 0.3 });
    const finialMat = mat('#FFD60A', { rough: 0.3, metal: 0.5 });

    for (let i = 0; i < flagSpecs.length; i++) {
      const f = flagSpecs[i];
      mesh(this.group, new THREE.CylinderGeometry(0.08, 0.11, 5.2, 8), poleMat, f.x, 2.6, f.z, false);
      mesh(this.group, new THREE.SphereGeometry(0.18, 8, 8), finialMat, f.x, 5.25, f.z, false);

      // Flag cloth pivoted from pole edge
      const clothGeo = new THREE.BoxGeometry(1.75, 0.95, 0.06);
      clothGeo.translate(0.88, 0, 0);
      const cloth = mesh(
        this.group,
        clothGeo,
        mat(f.color, { rough: 0.5, emissive: f.color, ei: 0.12 }),
        f.x,
        4.55,
        f.z,
        false
      );
      cloth.rotation.y = f.rotY;
      this.wavingFlags.push({ cloth, baseRotY: f.rotY, phase: i * 0.95 });
    }

    // Subtle decorative infield exit pad marker (non-colliding, flush with grass)
    mesh(
      this.group,
      new THREE.CylinderGeometry(2.6, 2.8, 0.04, 24),
      mat('#FFFFFF', { rough: 0.6 }),
      this.exitLocal.x,
      0.02,
      this.exitLocal.z,
      false
    );
    mesh(
      this.group,
      new THREE.RingGeometry(2.2, 2.55, 24),
      mat('#3A86FF', { rough: 0.4, side: THREE.DoubleSide }),
      this.exitLocal.x,
      0.045,
      this.exitLocal.z,
      false
    ).rotation.x = -Math.PI / 2;
  }

  private setArchLights(stage: 'red' | 'yellow1' | 'yellow2' | 'green'): void {
    for (let i = 0; i < this.startLights.length; i++) {
      const m = this.startLights[i];
      if (stage === 'red') {
        const lit = i === 0;
        m.color.set(lit ? '#FF3B3B' : '#331111');
        m.emissive.set('#FF3B3B');
        m.emissiveIntensity = lit ? 1.8 : 0.1;
      } else if (stage === 'yellow1') {
        const lit = i <= 1;
        m.color.set(lit ? '#FFD60A' : '#332A11');
        m.emissive.set('#FFD60A');
        m.emissiveIntensity = lit ? 1.8 : 0.1;
      } else if (stage === 'yellow2') {
        m.color.set('#FFD60A');
        m.emissive.set('#FFD60A');
        m.emissiveIntensity = 2.0;
      } else {
        m.color.set('#38E54D');
        m.emissive.set('#38E54D');
        m.emissiveIntensity = 2.0;
      }
    }
  }

  private updateFans(t: number): void {
    const cheerBoost = this.phase === 'finished' ? 1.8 : 1.0;
    const bounceAmp = this.phase === 'finished' ? 0.28 : 0.15;

    for (let i = 0; i < this.fanSeats.length; i++) {
      const f = this.fanSeats[i];
      const bounce = Math.abs(Math.sin(t * f.speed * cheerBoost + f.phase)) * bounceAmp;

      this.dummy.position.set(f.x, f.baseY + bounce, f.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, 1.15, 1);
      this.dummy.updateMatrix();
      this.fanBodyInst.setMatrixAt(i, this.dummy.matrix);

      this.dummy.position.set(f.x, f.baseY + 0.5 + bounce * 1.1, f.z);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.fanHeadInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.fanBodyInst.instanceMatrix.needsUpdate = true;
    this.fanHeadInst.instanceMatrix.needsUpdate = true;
  }

  start(ctx: WorldContext): void {
    this.touchMode = Boolean(ctx.isTouch);
    this.phase = 'countdown';
    this.countdown = COUNTDOWN_DURATION;
    this.lastCountdownDigit = 3;
    this.elapsed = 0;
    this.lap = 1;
    this.rewarded = false;
    this.pizzaFound = false;
    this.boostCooldown = 0;
    this.respawnPos.copy(this.spawnLocal);
    this.rings.reset();
    this.setArchLights('red');
    this.pizzaGlowMat.emissiveIntensity = 1.25;
    ctx.refreshHud();
  }

  update(dt: number, playerLocal: THREE.Vector3, ctx: WorldContext): void {
    this.time += dt;

    // 1. Animate trophy cup, fans, waving flags, boost chevrons, and hidden pizza sign
    this.trophyCupGroup.rotation.y += dt * 1.25;
    this.trophyStar.rotation.y += dt * 2.2;
    this.trophyStar.position.y = 2.75 + Math.sin(this.time * 3.4) * 0.16;

    this.pizzaSliceGroup.rotation.y += dt * (this.pizzaFound ? 4.5 : 1.8);
    this.pizzaSliceGroup.position.y = 4.75 + Math.sin(this.time * 3.2) * 0.14;

    this.updateFans(this.time);

    for (let i = 0; i < this.wavingFlags.length; i++) {
      const f = this.wavingFlags[i];
      f.cloth.rotation.y = f.baseRotY + Math.sin(this.time * 5.2 + f.phase) * 0.28;
    }

    // Animate boost pad chevron pulses & check boost pad triggers
    if (this.boostCooldown > 0) this.boostCooldown -= dt;
    const wave = this.time * 7;
    for (let i = 0; i < this.boostPads.length; i++) {
      const pad = this.boostPads[i];
      for (let c = 0; c < pad.chevrons.length; c++) {
        pad.chevrons[c].emissiveIntensity = 0.55 + (Math.sin(wave - c * 1.5) * 0.5 + 0.5) * 1.25;
      }

      if (this.phase !== 'countdown' && this.boostCooldown <= 0) {
        const dx = playerLocal.x - pad.pos.x;
        const dz = playerLocal.z - pad.pos.z;
        if (dx * dx + dz * dz < 2.8 * 2.8) {
          this.boostCooldown = 2.2;
          ctx.triggerTurbo?.();
          ctx.burst(pad.pos, '#FFD60A', 22, false);
          ctx.sfx('whoosh');
          ctx.notify('🚀 TURBO HIZ! 🔥');
        }
      }
    }

    // Animate bouncing golden arrow beacon above active yellow checkpoint gate
    const activeGate = this.rings.rings[this.rings.next];
    if (activeGate && this.phase !== 'finished') {
      this.gateBeacon.visible = true;
      this.gateBeacon.position.set(
        activeGate.pos.x,
        activeGate.pos.y + 5.1 + Math.sin(this.time * 6.2) * 0.55,
        activeGate.pos.z
      );
      this.gateBeacon.rotation.y = this.time * 2.6;
    } else {
      this.gateBeacon.visible = false;
    }

    // 2. Hidden Pizza Sign Gate easter egg behind grandstand
    if (this.phase !== 'countdown' && !this.pizzaFound) {
      const pdx = playerLocal.x - this.pizzaPos.x;
      const pdz = playerLocal.z - this.pizzaPos.z;
      if (pdx * pdx + pdz * pdz < 2.65 * 2.65) {
        this.pizzaFound = true;
        this.pizzaGlowMat.emissiveIntensity = 2.1;
        ctx.addStars(3);
        ctx.sfx('magic');
        ctx.burst(this.pizzaPos, '#FFD60A', 34, true);
        ctx.notify('Pizza Turbo! 🍕');
      }
    }

    // 3. Countdown & Race Checkpoint logic
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      const digit = Math.max(1, Math.ceil((this.countdown / COUNTDOWN_DURATION) * 3));
      if (this.countdown <= 0) {
        this.phase = 'racing';
        this.elapsed = 0;
        this.setArchLights('green');
        ctx.sfx('horn');
        ctx.notify('🚦 Hazır... BAŞLA!');
        ctx.refreshHud();
      } else if (digit !== this.lastCountdownDigit) {
        this.lastCountdownDigit = digit;
        this.setArchLights(digit === 2 ? 'yellow1' : 'yellow2');
        ctx.sfx('click');
        ctx.refreshHud();
      }
      return;
    }

    if (this.phase === 'racing') {
      this.elapsed += dt;
      if (this.rings.update(this.time, playerLocal, 5.8)) {
        const passedRing = this.rings.rings[this.rings.next - 1];
        if (passedRing) {
          this.respawnPos.set(passedRing.pos.x, 0, passedRing.pos.z);
        }

        if (this.rings.done) {
          if (this.lap < TOTAL_LAPS) {
            this.lap++;
            this.rings.reset();
            ctx.sfx('magic');
            ctx.burst(playerLocal, '#FFD60A', 28, true);
            ctx.notify(`🏁 Tur ${this.lap}/${TOTAL_LAPS}! Son tur, tam gaz!`);
            ctx.refreshHud();
          } else {
            this.phase = 'finished';
            if (!this.rewarded) {
              this.rewarded = true;
              const reward = this.elapsed < 50 ? 35 : 20;
              ctx.sfx('victory');
              ctx.burst(playerLocal, '#FFD60A', 40, true);
              ctx.addStars(reward);
              const isNewBest = this.best.submit(this.elapsed);
              ctx.markCleared();
              if (isNewBest) {
                ctx.notify(`🏆 YENİ REKOR! ${fmtSec(this.elapsed)} (+${reward} ⭐)`);
              } else {
                ctx.notify(`🏁 Yarış Bitti! ${fmtSec(this.elapsed)} (+${reward} ⭐)`);
              }
            }
            ctx.refreshHud();
          }
        } else {
          ctx.sfx('checkpoint');
          if (passedRing) {
            ctx.burst(passedRing.pos, '#FFD60A', 16, false);
          }
          ctx.refreshHud();
        }
      }
    }
  }

  public isMovementLocked(): boolean {
    return this.phase === 'countdown' && this.countdown > 0;
  }

  resolveGround(_playerLocal: THREE.Vector3, _velY: number, _ctx: WorldContext): WorldGroundResult {
    return this.groundResult;
  }

  resolveCollisions(playerLocal: THREE.Vector3, radius: number): void {
    if (this.phase === 'countdown' && this.countdown > 0) {
      playerLocal.x = this.spawnLocal.x;
      playerLocal.z = this.spawnLocal.z;
      return;
    }
    this.colliders.resolve(playerLocal, radius);
    clampToRadius(playerLocal, PLAY_RADIUS);
  }

  getRespawn(): THREE.Vector3 {
    return this.respawnPos;
  }

  getHud(): WorldHudInfo {
    const bestVal = this.best.get();
    const best = bestVal !== null ? `🏆 En İyi: ${fmtSec(bestVal)}` : undefined;
    const turboHint = this.touchMode ? '🚀 TURBO bas & sarı okları yakala!' : 'Turbo için T tuşu! 🔥';

    if (this.phase === 'countdown') {
      const digit = Math.max(1, Math.ceil((this.countdown / COUNTDOWN_DURATION) * 3));
      return {
        status: `🚦 ${digit}.. Hazırlan! • 🏁 Tur 1/${TOTAL_LAPS}`,
        best,
        hint: turboHint
      };
    }

    if (this.phase === 'finished') {
      const bonusText = this.elapsed < 50 ? '35 ⭐ Süper Hız!' : '20 ⭐ Tamamlandı!';
      return {
        status: `🏆 Bitti! • ⏱️ ${fmtSec(this.elapsed)} • ${bonusText}`,
        best,
        hint: this.pizzaFound
          ? 'Harika sürüş! Rekorunu kırmak için tekrar oyna!'
          : 'İpucu: Tribünün arkasındaki gizli 🍕 kapıyı bul!',
        finished: true
      };
    }

    const gateNo = this.rings.next;
    return {
      status: `🏁 ${this.lap}/${TOTAL_LAPS} • 🎯 ${gateNo}/${GATE_COUNT} • ⏱️ ${this.elapsed.toFixed(1)}s`,
      best,
      hint: this.lap === 1 ? turboHint : 'Son tur! 50 sn altı 35 ⭐ kazandırır!'
    };
  }
}
