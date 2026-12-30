import * as THREE from 'three';
import type { AdventureWorld, WorldContext, WorldGroundResult, WorldHudInfo } from './types';
import {
  mat,
  mesh,
  addBackdrop,
  addIslandGround,
  createStarGeo,
  CircleColliders,
  clampToRadius,
  BestRecord,
  RingRace,
  fmtSec
} from './worldKit';

type Phase = 'idle' | 'countdown' | 'run' | 'won' | 'fail';

interface RockPlatform {
  obj: THREE.Group;
  x: number;
  z: number;
  top: number;
  r: number;
  spin: number;
}

interface BouncePad {
  x: number;
  y: number;
  z: number;
  r: number;
  top: THREE.Mesh;
}

const RING_COUNT = 12;
const TIME_LIMIT = 90;
const COUNTDOWN = 2.5;
const WIN_STARS = 30;
const SPIRAL_R = 14;
const ARENA_R = 37;

/** Deterministic tiny PRNG so the moon looks the same every visit. */
function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class SpaceWorld implements AdventureWorld {
  readonly id = 'space' as const;
  readonly label = 'Ay Üssü';
  readonly icon = '🚀';
  readonly tagline = 'Yerçekimi az! Süzül, 12 yıldız halkasından geç!';
  readonly accent = '#6c63ff';
  readonly group = new THREE.Group();
  readonly spawnLocal = new THREE.Vector3(0, 0, 24);
  readonly exitLocal = new THREE.Vector3(-8.5, 0, 28);
  readonly gravityMul = 0.32;
  readonly speedMul = 1.15;

  private colliders = new CircleColliders();
  private best = new BestRecord('space', true);
  private race: RingRace;
  private platforms: RockPlatform[] = [];
  private pads: BouncePad[] = [];
  private padCooldown = 0;

  private phase: Phase = 'idle';
  private t = 0;
  private countdown = 0;
  private elapsed = 0;
  private finalTime = 0;
  private rewarded = false;
  private alienFound = false;
  private lastCountShown = 0;

  // animated props
  private earth!: THREE.Group;
  private saturn!: THREE.Group;
  private rocketFlame!: THREE.Mesh;
  private dishHead!: THREE.Group;
  private dishTipMat!: THREE.MeshStandardMaterial;
  private alien!: THREE.Group;
  private alienAntennaMat!: THREE.MeshStandardMaterial;
  private alienHome = new THREE.Vector2(20, 18);
  private ufo!: THREE.Group;
  private flagGeo!: THREE.PlaneGeometry;
  private flagBase!: Float32Array;
  private plantBulbMat!: THREE.MeshStandardMaterial;
  private beam!: THREE.Mesh;
  private arrow!: THREE.Mesh;
  private domeLights: THREE.MeshStandardMaterial[] = [];

  private asteroids!: THREE.InstancedMesh;
  private astData: { x: number; y: number; z: number; s: number; rx: number; ry: number; sp: number; ph: number }[] = [];
  private dummy = new THREE.Object3D();
  private tmpV = new THREE.Vector3();
  private respawn = new THREE.Vector3(0, 0, 24);
  private groundRes: WorldGroundResult = { groundY: 0 };

  constructor() {
    this.group.name = 'SpaceWorld';
    this.race = new RingRace(this.group, '#FFD23F', '#FF6EC7');
    this.buildSky();
    this.buildGround();
    this.buildCourse();
    this.buildRocket(-26, -12);
    this.buildDome(24, -16, 3.6, '#6C63FF');
    this.buildDome(29, 3, 2.6, '#FF6EC7');
    this.buildDome(-30, -26 + 12, 2.4, '#FFD23F');
    this.buildDish(-26, 14);
    this.buildFlag(-9, 21);
    this.buildPlants();
    this.buildAlien();
    this.buildUfo();
    this.buildAsteroids();
    this.race.reset();
  }

  // ───────────────────────────── build ─────────────────────────────

  private buildSky() {
    const g = this.group;
    addBackdrop(g, '#05051a', '#2a1650', 170);

    // star field
    const rng = makeRng(7);
    const N = 1400;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const palette = [new THREE.Color('#ffffff'), new THREE.Color('#FFD23F'), new THREE.Color('#FF6EC7'), new THREE.Color('#9fd8ff'), new THREE.Color('#b9b3ff')];
    for (let i = 0; i < N; i++) {
      const u = rng() * Math.PI * 2;
      const v = rng() * 0.62 + 0.38; // mostly above horizon
      const y = v * 2 - 1;
      const rr = Math.sqrt(1 - y * y);
      const R = 150 + rng() * 10;
      pos[i * 3] = Math.cos(u) * rr * R;
      pos[i * 3 + 1] = y * R;
      pos[i * 3 + 2] = Math.sin(u) * rr * R;
      const c = palette[i % 5 === 0 ? 1 + Math.floor(rng() * 4) : 0];
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const stars = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ size: 2.4, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false, transparent: true, opacity: 0.95 })
    );
    stars.frustumCulled = false;
    stars.renderOrder = -4;
    g.add(stars);

    // Earth
    this.earth = new THREE.Group();
    this.earth.position.set(-50, 58, -118);
    g.add(this.earth);
    const ocean = mat('#2f7bff', { emissive: '#1a4fd0', ei: 0.55, rough: 0.6 });
    ocean.fog = false;
    mesh(this.earth, new THREE.SphereGeometry(20, 40, 28), ocean, 0, 0, 0, false);
    const land = mat('#3ddc84', { emissive: '#1f8f4a', ei: 0.45, rough: 0.8 });
    land.fog = false;
    const landGeo = new THREE.IcosahedronGeometry(6, 1);
    const up = new THREE.Vector3(0, 1, 0);
    const er = makeRng(99);
    for (let i = 0; i < 9; i++) {
      const n = new THREE.Vector3(er() * 2 - 1, er() * 2 - 1, er() * 2 - 1).normalize();
      const blob = mesh(this.earth, landGeo, land, n.x * 19.2, n.y * 19.2, n.z * 19.2, false);
      blob.quaternion.setFromUnitVectors(up, n);
      const s = 0.6 + er() * 0.9;
      blob.scale.set(s * 1.3, 0.28, s);
    }
    const atm = mat('#8fd3ff', { emissive: '#8fd3ff', ei: 0.9, opacity: 0.22, side: THREE.BackSide });
    atm.fog = false;
    mesh(this.earth, new THREE.SphereGeometry(23, 32, 20), atm, 0, 0, 0, false);
    const clouds = mat('#ffffff', { emissive: '#ffffff', ei: 0.3, opacity: 0.35 });
    clouds.fog = false;
    mesh(this.earth, new THREE.SphereGeometry(20.6, 32, 20), clouds, 0, 0, 0, false).scale.set(1, 0.98, 1);
    this.earth.rotation.z = 0.35;

    // Saturn
    this.saturn = new THREE.Group();
    this.saturn.position.set(92, 38, -80);
    g.add(this.saturn);
    const sat = mat('#ffc86b', { emissive: '#d9893a', ei: 0.45, rough: 0.6 });
    sat.fog = false;
    mesh(this.saturn, new THREE.SphereGeometry(12, 32, 22), sat, 0, 0, 0, false);
    const band = mat('#ff9f5a', { emissive: '#c8683a', ei: 0.4 });
    band.fog = false;
    mesh(this.saturn, new THREE.CylinderGeometry(12.12, 12.12, 2.2, 32, 1, true), band, 0, 2.5, 0, false);
    mesh(this.saturn, new THREE.CylinderGeometry(12.1, 12.1, 1.4, 32, 1, true), band, 0, -3.2, 0, false);
    const ringM = mat('#FFD23F', { emissive: '#FF6EC7', ei: 0.35, opacity: 0.8, side: THREE.DoubleSide });
    ringM.fog = false;
    const ring = mesh(this.saturn, new THREE.RingGeometry(16, 25, 64), ringM, 0, 0, 0, false);
    ring.rotation.x = -Math.PI / 2;
    this.saturn.rotation.set(0.45, 0, 0.3);

    // a cute pink moonlet
    const moonlet = mat('#FF6EC7', { emissive: '#FF6EC7', ei: 0.6 });
    moonlet.fog = false;
    mesh(g, new THREE.SphereGeometry(4, 20, 14), moonlet, 40, 70, -120, false);
  }

  private buildGround() {
    const g = this.group;
    addIslandGround(g, 40, '#B8B8C8', '#7d7d95');

    // craters (instanced floor + rim)
    const rng = makeRng(42);
    const spots: { x: number; z: number; r: number }[] = [];
    const avoid = [
      [this.spawnLocal.x, this.spawnLocal.z, 7],
      [this.exitLocal.x, this.exitLocal.z, 7],
      [-26, -12, 6],
      [24, -16, 6],
      [29, 3, 5],
      [-30, -14, 5],
      [-26, 14, 4],
      [-9, 21, 3],
      [20, 18, 4]
    ];
    let guard = 0;
    while (spots.length < 22 && guard++ < 600) {
      const a = rng() * Math.PI * 2;
      const d = 4 + rng() * 32;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      const r = 1.2 + rng() * 2.4;
      if (Math.hypot(x, z) + r > 37) continue;
      let ok = true;
      for (const [ax, az, ar] of avoid) if (Math.hypot(x - ax, z - az) < ar + r) ok = false;
      for (const s of spots) if (Math.hypot(x - s.x, z - s.z) < s.r + r + 0.5) ok = false;
      for (const p of this.padSpots()) if (Math.hypot(x - p[0], z - p[1]) < r + 2) ok = false;
      if (ok) spots.push({ x, z, r });
    }
    const floor = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 0.04, 20), mat('#8f8fa6', { rough: 1 }), spots.length);
    const rim = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.22, 6, 20), mat('#cfcfdd', { rough: 0.95 }), spots.length);
    floor.receiveShadow = true;
    rim.receiveShadow = true;
    const d = this.dummy;
    spots.forEach((s, i) => {
      d.position.set(s.x, 0.02, s.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(s.r, 1, s.r);
      d.updateMatrix();
      floor.setMatrixAt(i, d.matrix);
      d.position.set(s.x, 0.04, s.z);
      d.rotation.set(-Math.PI / 2, 0, 0);
      d.scale.set(s.r, s.r, 1.4);
      d.updateMatrix();
      rim.setMatrixAt(i, d.matrix);
    });
    g.add(floor, rim);

    // small moon pebbles
    const peb = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.35, 0), mat('#9a9ab0', { rough: 0.9 }), 60);
    for (let i = 0; i < 60; i++) {
      const a = rng() * Math.PI * 2;
      const dd = 8 + rng() * 28;
      const x = Math.cos(a) * dd;
      const z = Math.sin(a) * dd;
      if (
        Math.hypot(x - this.spawnLocal.x, z - this.spawnLocal.z) < 6 ||
        Math.hypot(x - this.exitLocal.x, z - this.exitLocal.z) < 6
      ) {
        d.scale.setScalar(0.0001);
      } else {
        d.scale.setScalar(0.5 + rng() * 1.2);
      }
      d.position.set(x, 0.08, z);
      d.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      d.updateMatrix();
      peb.setMatrixAt(i, d.matrix);
    }
    peb.receiveShadow = true;
    g.add(peb);
  }

  private ringAngle(i: number) {
    return i * 0.6;
  }
  private ringY(i: number) {
    return 2 + i * (14 / (RING_COUNT - 1));
  }

  private padSpots(): [number, number][] {
    const out: [number, number][] = [];
    for (const k of [3, 6, 9]) {
      const a = this.ringAngle(k);
      out.push([Math.sin(a) * 7.5, Math.cos(a) * 7.5]);
    }
    return out;
  }

  private buildCourse() {
    const g = this.group;

    // rings along an ascending spiral
    for (let i = 0; i < RING_COUNT; i++) {
      const a = this.ringAngle(i);
      const x = Math.sin(a) * SPIRAL_R;
      const z = Math.cos(a) * SPIRAL_R;
      const rotY = i === 0 ? 0 : Math.atan2(Math.cos(a), -Math.sin(a));
      this.race.add(x, this.ringY(i), z, rotY, 2.4);
    }
    // little star badge inside each ring
    const badgeGeo = createStarGeo(0.45, 0.2, 0.12);
    const badgeMat = mat('#FFD23F', { emissive: '#FFD23F', ei: 1 });
    for (const r of this.race.rings) {
      const b = mesh(r.obj, badgeGeo, badgeMat, 0, 2.05, 0, false);
      b.rotation.z = 0;
    }

    // floating rock platforms between rings
    const rockGeo = new THREE.DodecahedronGeometry(2.1, 0);
    const topGeo = new THREE.CylinderGeometry(2.2, 2.05, 0.45, 18);
    const rimGeo = new THREE.TorusGeometry(2.15, 0.12, 6, 24);
    const rockMat = mat('#8a84b8', { rough: 0.85 });
    const topMat = mat('#c9c4ef', { rough: 0.7 });
    const rimMat = mat('#6C63FF', { emissive: '#6C63FF', ei: 0.9 });
    const crystalGeo = new THREE.OctahedronGeometry(0.4, 0);
    const crystalMats = [mat('#FF6EC7', { emissive: '#FF6EC7', ei: 1 }), mat('#7df9ff', { emissive: '#7df9ff', ei: 1 }), mat('#FFD23F', { emissive: '#FFD23F', ei: 1 })];

    const addRock = (x: number, z: number, top: number, idx: number) => {
      const obj = new THREE.Group();
      obj.position.set(x, top, z);
      g.add(obj);
      mesh(obj, topGeo, topMat, 0, -0.225, 0, true);
      const rock = mesh(obj, rockGeo, rockMat, 0, -1.25, 0, true);
      rock.scale.set(1, 0.55, 1);
      const rim = mesh(obj, rimGeo, rimMat, 0, -0.05, 0, false);
      rim.rotation.x = -Math.PI / 2;
      const c = mesh(obj, crystalGeo, crystalMats[idx % 3], 1.25, 0.4, 0.6, false);
      c.scale.set(0.7, 1.4, 0.7);
      this.platforms.push({ obj, x, z, top, r: 2.7, spin: (idx % 2 === 0 ? 1 : -1) * (0.12 + (idx % 3) * 0.05) });
    };

    for (let k = 0; k < RING_COUNT - 1; k++) {
      const a = (this.ringAngle(k) + this.ringAngle(k + 1)) / 2;
      addRock(Math.sin(a) * SPIRAL_R, Math.cos(a) * SPIRAL_R, this.ringY(k) - 0.3, k);
    }
    // summit rock after the last ring
    const aS = this.ringAngle(RING_COUNT - 1) + 0.55;
    addRock(Math.sin(aS) * SPIRAL_R, Math.cos(aS) * SPIRAL_R, this.ringY(RING_COUNT - 1) - 0.5, 99);
    // a couple of helper stepping stones in the middle
    addRock(0, 0, 4.2, 5);
    addRock(-5, -3, 8.6, 7);

    // low-gravity bounce pads on the ground
    const baseGeo = new THREE.CylinderGeometry(1.35, 1.55, 0.35, 22);
    const padGeo = new THREE.CylinderGeometry(1.15, 1.15, 0.12, 22);
    const baseMat = mat('#4b4a7a', { rough: 0.5, metal: 0.3 });
    const padMat = mat('#FF6EC7', { emissive: '#FF6EC7', ei: 1.1 });
    const arrowGeo = new THREE.ConeGeometry(0.35, 0.6, 12);
    const arrowMat = mat('#FFD23F', { emissive: '#FFD23F', ei: 1 });
    for (const [x, z] of this.padSpots()) {
      mesh(g, baseGeo, baseMat, x, 0.175, z, false);
      const top = mesh(g, padGeo, padMat, x, 0.4, z, false);
      const ar = mesh(top, arrowGeo, arrowMat, 0, 1.2, 0, false);
      ar.scale.set(1, 1, 1);
      this.pads.push({ x, y: 0.35, z, r: 1.3, top });
    }

    // guide beam + arrow above next ring
    const beamMat = new THREE.MeshBasicMaterial({ color: '#FF6EC7', transparent: true, opacity: 0.18, depthWrite: false });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 1, 10, 1, true), beamMat);
    g.add(this.beam);
    this.arrow = mesh(g, new THREE.ConeGeometry(0.6, 1.1, 14), mat('#FF6EC7', { emissive: '#FF6EC7', ei: 1.2 }), 0, 0, 0, false);
    this.arrow.rotation.x = Math.PI;
  }

  private buildRocket(x: number, z: number) {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    this.group.add(root);
    mesh(root, new THREE.CylinderGeometry(4, 4.4, 0.6, 28), mat('#5a5a78', { rough: 0.6, metal: 0.3 }), 0, 0.3, 0, true);
    mesh(root, new THREE.TorusGeometry(3.6, 0.15, 6, 32), mat('#FFD23F', { emissive: '#FFD23F', ei: 0.9 }), 0, 0.62, 0, false).rotation.x = -Math.PI / 2;
    const body = mat('#ffffff', { rough: 0.35 });
    const red = mat('#ff4d6d', { rough: 0.4 });
    mesh(root, new THREE.CylinderGeometry(1.4, 1.6, 6, 24), body, 0, 4.4, 0, true);
    mesh(root, new THREE.SphereGeometry(1.4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), body, 0, 7.4, 0, false);
    mesh(root, new THREE.ConeGeometry(1.05, 2.4, 24), red, 0, 8.9, 0, true);
    mesh(root, new THREE.CylinderGeometry(1.62, 1.62, 0.5, 24), mat('#6C63FF', { emissive: '#6C63FF', ei: 0.4 }), 0, 3.0, 0, false);
    const finGeo = new THREE.BoxGeometry(0.25, 2.2, 1.5);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const fin = mesh(root, finGeo, red, Math.sin(a) * 1.7, 2.2, Math.cos(a) * 1.7, true);
      fin.rotation.y = a;
    }
    const win = mat('#7df9ff', { emissive: '#7df9ff', ei: 1.1, rough: 0.1 });
    const winGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.2, 18);
    for (const y of [5.6, 4.2]) {
      const w = mesh(root, winGeo, win, 0, y, 1.5, false);
      w.rotation.x = Math.PI / 2;
    }
    mesh(root, new THREE.CylinderGeometry(0.9, 1.1, 0.6, 18), mat('#444466', { metal: 0.6 }), 0, 1.15, 0, false);
    const flameMat = mat('#FFD23F', { emissive: '#ff8a3d', ei: 1.6, opacity: 0.9 });
    this.rocketFlame = mesh(root, new THREE.ConeGeometry(0.75, 1.8, 16), flameMat, 0, 0.0, 0, false);
    this.rocketFlame.rotation.x = Math.PI;
    this.rocketFlame.position.y = 0.4;
    this.colliders.add(x, z, 2.2);
    // little warning cones on the pad
    const cone = mat('#ff9f1c', { emissive: '#ff9f1c', ei: 0.3 });
    const cg = new THREE.ConeGeometry(0.3, 0.7, 10);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      mesh(root, cg, cone, Math.sin(a) * 3.3, 0.95, Math.cos(a) * 3.3, false);
    }
  }

  private buildDome(x: number, z: number, r: number, accent: string) {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    this.group.add(root);
    mesh(root, new THREE.CylinderGeometry(r + 0.3, r + 0.5, 0.5, 28), mat('#e8e8f4', { rough: 0.4 }), 0, 0.25, 0, true);
    const lightMat = mat(accent, { emissive: accent, ei: 1 });
    this.domeLights.push(lightMat);
    mesh(root, new THREE.TorusGeometry(r + 0.32, 0.12, 6, 32), lightMat, 0, 0.5, 0, false).rotation.x = -Math.PI / 2;
    // inside: tiny garden + table
    mesh(root, new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.3, 18), mat('#5fd35f', { rough: 0.9 }), 0, 0.65, 0, false);
    mesh(root, new THREE.SphereGeometry(r * 0.25, 14, 10), mat('#3ddc84', { emissive: '#1f8f4a', ei: 0.3 }), 0, 1.1 + r * 0.1, 0, false);
    mesh(root, new THREE.SphereGeometry(0.25, 10, 8), mat('#FF6EC7', { emissive: '#FF6EC7', ei: 0.9 }), 0, 1.4 + r * 0.3, 0, false);
    const glass = mat('#9fe8ff', { opacity: 0.32, rough: 0.05, metal: 0.1, emissive: '#6C63FF', ei: 0.15 });
    mesh(root, new THREE.SphereGeometry(r, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), glass, 0, 0.5, 0, false);
    // door tunnel
    mesh(root, new THREE.CylinderGeometry(0.9, 0.9, 1.6, 16, 1, false, 0, Math.PI), mat('#e8e8f4'), 0, 0.5, r, false).rotation.set(0, Math.PI / 2, Math.PI / 2);
    mesh(root, new THREE.BoxGeometry(1.2, 1.4, 0.1), mat(accent, { emissive: accent, ei: 0.5 }), 0, 1.1, r + 0.82, false);
    this.colliders.add(x, z, r + 0.4);
  }

  private buildDish(x: number, z: number) {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    this.group.add(root);
    const metal = mat('#d8d8e8', { metal: 0.5, rough: 0.3 });
    mesh(root, new THREE.CylinderGeometry(1.2, 1.5, 0.6, 18), mat('#5a5a78'), 0, 0.3, 0, true);
    mesh(root, new THREE.CylinderGeometry(0.25, 0.3, 3.4, 12), metal, 0, 2.2, 0, true);
    this.dishHead = new THREE.Group();
    this.dishHead.position.y = 3.9;
    root.add(this.dishHead);
    const tilt = new THREE.Group();
    tilt.rotation.x = -0.7;
    this.dishHead.add(tilt);
    const bowl = mesh(tilt, new THREE.SphereGeometry(2.2, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.32), mat('#ffffff', { rough: 0.3, side: THREE.DoubleSide }), 0, -1.9, 0, true);
    bowl.scale.y = 1;
    mesh(tilt, new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6), metal, 0, 0.8, 0, false);
    this.dishTipMat = mat('#ff4d6d', { emissive: '#ff4d6d', ei: 1.5 });
    mesh(tilt, new THREE.SphereGeometry(0.22, 12, 8), this.dishTipMat, 0, 1.7, 0, false);
    this.colliders.add(x, z, 1.4);
  }

  private buildFlag(x: number, z: number) {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    this.group.add(root);
    mesh(root, new THREE.CylinderGeometry(0.08, 0.08, 4.2, 8), mat('#e8e8f4', { metal: 0.5, rough: 0.3 }), 0, 2.1, 0, false);
    mesh(root, new THREE.SphereGeometry(0.18, 10, 8), mat('#FFD23F', { emissive: '#FFD23F', ei: 1 }), 0, 4.25, 0, false);
    mesh(root, new THREE.CylinderGeometry(0.45, 0.6, 0.3, 12), mat('#8f8fa6'), 0, 0.15, 0, false);
    this.flagGeo = new THREE.PlaneGeometry(2.2, 1.4, 10, 4);
    this.flagGeo.translate(1.1, 0, 0);
    this.flagBase = new Float32Array(this.flagGeo.attributes.position.array as ArrayLike<number>);
    const flag = mesh(root, this.flagGeo, mat('#6C63FF', { emissive: '#6C63FF', ei: 0.35, side: THREE.DoubleSide }), 0.08, 3.4, 0, false);
    const star = mesh(flag, createStarGeo(0.38, 0.17, 0.06), mat('#FFD23F', { emissive: '#FFD23F', ei: 0.9 }), 1.0, 0, 0.05, false);
    star.scale.set(1, 1, 0.6);
    this.colliders.add(x, z, 0.4);
  }

  private buildPlants() {
    const rng = makeRng(1234);
    const COUNT = 34;
    const stemGeo = new THREE.CylinderGeometry(0.08, 0.14, 1, 6);
    stemGeo.translate(0, 0.5, 0);
    const stems = new THREE.InstancedMesh(stemGeo, mat('#3ddc84', { emissive: '#1f8f4a', ei: 0.5 }), COUNT);
    this.plantBulbMat = mat('#ffffff', { emissive: '#ffffff', ei: 0.9, rough: 0.3 });
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 12, 8), this.plantBulbMat, COUNT);
    const leaves = new THREE.InstancedMesh(new THREE.SphereGeometry(0.3, 8, 6), mat('#2bc46a', { rough: 0.7 }), COUNT * 2);
    const colors = ['#FF6EC7', '#7df9ff', '#FFD23F', '#b9b3ff', '#7dff9a'].map((c) => new THREE.Color(c));
    const blocked = [
      [this.spawnLocal.x, this.spawnLocal.z, 6.5],
      [this.exitLocal.x, this.exitLocal.z, 6.5],
      [-26, -12, 5],
      [24, -16, 5],
      [29, 3, 4],
      [-30, -14, 3.5],
      [-26, 14, 2.5],
      [-9, 21, 1.5],
      [20, 18, 3]
    ];
    const d = this.dummy;
    let n = 0;
    let guard = 0;
    while (n < COUNT && guard++ < 800) {
      const a = rng() * Math.PI * 2;
      const dist = 18 + rng() * 18;
      const x = Math.cos(a) * dist;
      const z = Math.sin(a) * dist;
      let ok = true;
      for (const [bx, bz, br] of blocked) if (Math.hypot(x - bx, z - bz) < br) ok = false;
      if (!ok) continue;
      const h = 0.8 + rng() * 1.6;
      d.position.set(x, 0, z);
      d.rotation.set((rng() - 0.5) * 0.3, 0, (rng() - 0.5) * 0.3);
      d.scale.set(1, h, 1);
      d.updateMatrix();
      stems.setMatrixAt(n, d.matrix);
      d.rotation.set(0, 0, 0);
      d.position.set(x, h + 0.15, z);
      d.scale.setScalar(0.8 + rng() * 0.7);
      d.updateMatrix();
      bulbs.setMatrixAt(n, d.matrix);
      bulbs.setColorAt(n, colors[n % colors.length]);
      for (let l = 0; l < 2; l++) {
        const s = l === 0 ? 1 : -1;
        d.position.set(x + s * 0.25, h * 0.35, z);
        d.scale.set(1, 0.35, 0.6);
        d.rotation.set(0, 0, s * 0.5);
        d.updateMatrix();
        leaves.setMatrixAt(n * 2 + l, d.matrix);
      }
      n++;
    }
    stems.count = n;
    bulbs.count = n;
    leaves.count = n * 2;
    if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
    this.group.add(stems, bulbs, leaves);
  }

  private buildAlien() {
    const a = new THREE.Group();
    a.position.set(this.alienHome.x, 0, this.alienHome.y);
    this.group.add(a);
    const green = mat('#7dff6a', { emissive: '#3ddc84', ei: 0.35, rough: 0.4 });
    const body = mesh(a, new THREE.SphereGeometry(0.5, 18, 14), green, 0, 0.6, 0, true);
    body.scale.set(1, 1.15, 0.9);
    mesh(a, new THREE.SphereGeometry(0.55, 20, 16), green, 0, 1.45, 0, true);
    const white = mat('#ffffff', { rough: 0.2 });
    const black = mat('#111122', { rough: 0.1 });
    const eyeGeo = new THREE.SphereGeometry(0.17, 12, 10);
    const pupilGeo = new THREE.SphereGeometry(0.08, 10, 8);
    for (const sx of [-0.2, 0.2]) {
      mesh(a, eyeGeo, white, sx, 1.55, 0.44, false);
      mesh(a, pupilGeo, black, sx, 1.56, 0.59, false);
    }
    // big middle eye for extra cuteness
    mesh(a, new THREE.SphereGeometry(0.12, 10, 8), white, 0, 1.78, 0.42, false);
    mesh(a, new THREE.SphereGeometry(0.06, 8, 6), black, 0, 1.79, 0.53, false);
    const smile = mesh(a, new THREE.TorusGeometry(0.13, 0.03, 6, 12, Math.PI), black, 0, 1.33, 0.5, false);
    smile.rotation.z = Math.PI;
    const blush = mat('#FF6EC7', { emissive: '#FF6EC7', ei: 0.5 });
    for (const sx of [-0.36, 0.36]) mesh(a, new THREE.SphereGeometry(0.07, 8, 6), blush, sx, 1.38, 0.4, false);
    this.alienAntennaMat = mat('#FFD23F', { emissive: '#FFD23F', ei: 1.3 });
    for (const sx of [-0.22, 0.22]) {
      const st = mesh(a, new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), green, sx, 2.1, 0, false);
      st.rotation.z = -sx;
      mesh(a, new THREE.SphereGeometry(0.1, 10, 8), this.alienAntennaMat, sx * 1.55, 2.36, 0, false);
    }
    for (const sx of [-0.5, 0.5]) {
      const arm = mesh(a, new THREE.CylinderGeometry(0.07, 0.07, 0.5, 6), green, sx, 0.75, 0, false);
      arm.rotation.z = sx > 0 ? -0.9 : 0.9;
    }
    for (const sx of [-0.2, 0.2]) mesh(a, new THREE.SphereGeometry(0.14, 10, 8), green, sx, 0.12, 0.05, false);
    this.alien = a;
  }

  private buildUfo() {
    const u = new THREE.Group();
    this.group.add(u);
    mesh(u, new THREE.SphereGeometry(2.2, 24, 10), mat('#c9c4ef', { metal: 0.5, rough: 0.3 }), 0, 0, 0, false).scale.set(1, 0.28, 1);
    mesh(u, new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat('#7df9ff', { opacity: 0.6, emissive: '#7df9ff', ei: 0.6 }), 0, 0.3, 0, false);
    const lights = mat('#FFD23F', { emissive: '#FFD23F', ei: 1.4 });
    const lg = new THREE.SphereGeometry(0.18, 8, 6);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      mesh(u, lg, lights, Math.cos(a) * 1.9, 0, Math.sin(a) * 1.9, false);
    }
    this.ufo = u;
  }

  private buildAsteroids() {
    const rng = makeRng(555);
    const N = 36;
    const geo = new THREE.DodecahedronGeometry(1, 0);
    this.asteroids = new THREE.InstancedMesh(geo, mat('#8a84b8', { rough: 0.85, emissive: '#2a1650', ei: 0.3 }), N);
    for (let i = 0; i < N; i++) {
      const a = rng() * Math.PI * 2;
      const d = 22 + rng() * 40;
      this.astData.push({
        x: Math.cos(a) * d,
        y: 14 + rng() * 30,
        z: Math.sin(a) * d,
        s: 0.6 + rng() * 2.2,
        rx: rng() * 3,
        ry: rng() * 3,
        sp: (rng() - 0.5) * 0.8,
        ph: rng() * 6
      });
    }
    this.asteroids.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.asteroids.frustumCulled = false;
    this.group.add(this.asteroids);
    this.updateAsteroids();
  }

  private updateAsteroids() {
    const d = this.dummy;
    for (let i = 0; i < this.astData.length; i++) {
      const a = this.astData[i];
      d.position.set(a.x, a.y + Math.sin(this.t * 0.6 + a.ph) * 0.8, a.z);
      d.rotation.set(a.rx + this.t * a.sp, a.ry + this.t * a.sp * 0.7, 0);
      d.scale.set(a.s, a.s * 0.8, a.s * 0.9);
      d.updateMatrix();
      this.asteroids.setMatrixAt(i, d.matrix);
    }
    this.asteroids.instanceMatrix.needsUpdate = true;
  }

  // ───────────────────────────── game ─────────────────────────────

  start(ctx: WorldContext): void {
    this.phase = 'countdown';
    this.countdown = 0;
    this.elapsed = 0;
    this.finalTime = 0;
    this.rewarded = false;
    this.alienFound = false;
    this.lastCountShown = 0;
    this.padCooldown = 0;
    this.race.reset();
    this.respawn.copy(this.spawnLocal);
    ctx.notify('🚀 Ay Üssüne hoş geldin! Halkalardan süzülerek geç!');
    ctx.refreshHud();
  }

  update(dt: number, playerLocal: THREE.Vector3, ctx: WorldContext): void {
    this.t += dt;
    const t = this.t;
    if (this.padCooldown > 0) this.padCooldown -= dt;

    // ── ambient animation ──
    this.earth.rotation.y += dt * 0.05;
    this.saturn.rotation.y += dt * 0.08;
    for (const p of this.platforms) p.obj.rotation.y += dt * p.spin;
    this.updateAsteroids();
    const fl = 0.85 + Math.sin(t * 22) * 0.12 + Math.sin(t * 37) * 0.08;
    this.rocketFlame.scale.set(fl, fl * 1.1, fl);
    this.dishHead.rotation.y = t * 0.4;
    this.dishTipMat.emissiveIntensity = Math.sin(t * 5) > 0 ? 2 : 0.3;
    this.plantBulbMat.emissiveIntensity = 0.7 + Math.sin(t * 2.2) * 0.35;
    for (let i = 0; i < this.domeLights.length; i++) this.domeLights[i].emissiveIntensity = 0.7 + Math.sin(t * 3 + i * 2) * 0.4;
    for (let i = 0; i < this.pads.length; i++) {
      const s = 1 + Math.sin(t * 5 + i) * 0.06;
      this.pads[i].top.scale.set(s, 1, s);
      const ar = this.pads[i].top.children[0];
      if (ar) ar.position.y = 1.2 + Math.abs(Math.sin(t * 3 + i)) * 0.5;
    }
    this.ufo.position.set(Math.cos(t * 0.25) * 30, 26 + Math.sin(t * 0.9) * 2, Math.sin(t * 0.25) * 30);
    this.ufo.rotation.y = t * 1.5;
    this.ufo.rotation.z = Math.sin(t * 0.7) * 0.12;

    // flag wave
    const pos = this.flagGeo.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const base = this.flagBase;
    for (let i = 0; i < pos.count; i++) {
      const bx = base[i * 3];
      arr[i * 3 + 2] = Math.sin(bx * 2.6 - t * 3.5) * 0.14 * bx;
    }
    pos.needsUpdate = true;

    // alien waddle
    const at = t * 0.5;
    const ax = this.alienHome.x + Math.cos(at) * 2.2;
    const az = this.alienHome.y + Math.sin(at) * 2.2;
    this.alien.position.set(ax, Math.abs(Math.sin(t * 4)) * 0.35, az);
    this.alien.rotation.y = -at + Math.PI; // face walking direction
    this.alien.rotation.z = Math.sin(t * 8) * 0.08;
    this.alienAntennaMat.emissiveIntensity = 1 + Math.sin(t * 6) * 0.6;
    if (!this.alienFound) {
      const dx = playerLocal.x - ax;
      const dz = playerLocal.z - az;
      if (dx * dx + dz * dz < 1.7 * 1.7 && Math.abs(playerLocal.y - this.alien.position.y) < 2) {
        this.alienFound = true;
        ctx.addStars(3);
        ctx.sfx('magic');
        ctx.notify('Bip bop! 👽 +3 ⭐');
        this.tmpV.set(ax, 1.4, az);
        ctx.burst(this.tmpV, '#7dff6a', 24, false);
        ctx.refreshHud();
      }
    }

    // guide beam
    const cur = this.race.rings[this.race.next];
    if (cur && (this.phase === 'run' || this.phase === 'countdown')) {
      this.beam.visible = true;
      this.arrow.visible = true;
      const top = cur.pos.y - 2.4;
      this.beam.position.set(cur.pos.x, top / 2, cur.pos.z);
      this.beam.scale.set(1, Math.max(0.1, top), 1);
      this.arrow.position.set(cur.pos.x, cur.pos.y + 3.4 + Math.sin(t * 4) * 0.3, cur.pos.z);
      this.arrow.rotation.y = t * 2;
    } else {
      this.beam.visible = false;
      this.arrow.visible = false;
    }

    // ── phases ──
    if (this.phase === 'countdown') {
      this.countdown += dt;
      const n = Math.max(1, Math.ceil(((COUNTDOWN - this.countdown) / COUNTDOWN) * 3));
      if (n !== this.lastCountShown) {
        this.lastCountShown = n;
        ctx.sfx('click');
        ctx.refreshHud();
      }
      if (this.countdown >= COUNTDOWN) {
        this.phase = 'run';
        this.elapsed = 0;
        ctx.notify('🚦 Hazır... BAŞLA!');
        ctx.sfx('horn');
        ctx.refreshHud();
      }
      // idle animation of rings even before start
      this.race.update(t, this.tmpV.set(9999, 9999, 9999));
      return;
    }

    if (this.phase === 'run') {
      this.elapsed += dt;
      if (this.race.update(t, playerLocal, 3.3)) {
        const passed = this.race.rings[this.race.next - 1];
        ctx.burst(passed.pos, '#FFD23F', 22, false);
        if (this.race.done) {
          this.win(playerLocal, ctx);
        } else {
          ctx.sfx('checkpoint');
          if (this.race.next === 6) ctx.notify('🌟 Yarıladın! Süper süzülüyorsun!');
          ctx.refreshHud();
        }
        return;
      }
      if (this.elapsed >= TIME_LIMIT) {
        this.phase = 'fail';
        ctx.sfx('fail');
        ctx.notify('Az kaldı! Tekrar Oyna butonuna bas 💪');
        ctx.refreshHud();
      }
    }
  }

  private win(playerLocal: THREE.Vector3, ctx: WorldContext) {
    this.phase = 'won';
    this.finalTime = this.elapsed;
    if (this.rewarded) return;
    this.rewarded = true;
    ctx.sfx('victory');
    this.tmpV.set(playerLocal.x, playerLocal.y + 1.2, playerLocal.z);
    ctx.burst(this.tmpV, '#6C63FF', 40, true);
    ctx.addStars(WIN_STARS);
    const isRecord = this.best.submit(this.finalTime);
    ctx.markCleared();
    ctx.notify(
      isRecord
        ? `🏆 YENİ REKOR! 12 halka ${fmtSec(this.finalTime)} • +${WIN_STARS} ⭐`
        : `🎉 Harika astronot! 12 halka ${fmtSec(this.finalTime)} • +${WIN_STARS} ⭐`
    );
    ctx.refreshHud();
  }

  resolveGround(playerLocal: THREE.Vector3, velY: number, ctx: WorldContext): WorldGroundResult {
    const res = this.groundRes;
    res.launchVelY = undefined;
    res.respawn = undefined;
    const px = playerLocal.x;
    const pz = playerLocal.z;
    let best: number | null = Math.hypot(px, pz) <= 39.5 ? 0 : null;
    for (const p of this.platforms) {
      const dx = px - p.x;
      const dz = pz - p.z;
      if (dx * dx + dz * dz <= p.r * p.r && p.top <= playerLocal.y + 0.6 && (best === null || p.top > best)) best = p.top;
    }
    for (const pad of this.pads) {
      const dx = px - pad.x;
      const dz = pz - pad.z;
      if (dx * dx + dz * dz <= pad.r * pad.r && pad.y <= playerLocal.y + 0.6 && (best === null || pad.y > best)) best = pad.y;
    }
    // bounce pads
    if (this.padCooldown <= 0 && velY <= 0.5) {
      for (const pad of this.pads) {
        const dx = px - pad.x;
        const dz = pz - pad.z;
        if (dx * dx + dz * dz <= pad.r * pad.r && Math.abs(playerLocal.y - pad.y) < 0.45) {
          res.launchVelY = 14;
          this.padCooldown = 0.45;
          ctx.sfx('trampoline');
          this.tmpV.set(pad.x, pad.y + 0.4, pad.z);
          ctx.burst(this.tmpV, '#FF6EC7', 14, false);
          break;
        }
      }
    }
    if (best === null && playerLocal.y < -10) res.respawn = true;
    res.groundY = best;
    return res;
  }

  resolveCollisions(playerLocal: THREE.Vector3, radius: number): void {
    this.colliders.resolve(playerLocal, radius);
    clampToRadius(playerLocal, ARENA_R);
  }

  getRespawn(): THREE.Vector3 {
    return this.respawn;
  }

  getHud(): WorldHudInfo {
    const b = this.best.get();
    const best = b === null ? undefined : `🏆 En İyi: ${fmtSec(b)}`;
    const passed = this.race.next;
    const total = RING_COUNT;
    switch (this.phase) {
      case 'countdown': {
        const n = Math.max(1, Math.ceil(((COUNTDOWN - this.countdown) / COUNTDOWN) * 3));
        return { status: `🚦 ${n}...`, best, hint: 'Hazırlan! Pembe halka sıradaki hedef 🎯' };
      }
      case 'run': {
        const left = Math.max(0, TIME_LIMIT - this.elapsed);
        const hint =
          passed === 0
            ? 'Önündeki halkaya koş ve zıpla! 🦘'
            : left < 15
              ? 'Acele et, süre azalıyor! ⏳'
              : 'Uçan kayalara zıpla, pembe pedler seni fırlatır! 🚀';
        return { status: `💫 ${passed}/${total} • ⏱️ ${left.toFixed(1)} sn`, best, hint };
      }
      case 'won':
        return { status: `🎉 Tebrikler! ${fmtSec(this.finalTime)} • +${WIN_STARS} ⭐`, best, hint: 'Uzaylı dostumuzu buldun mu? 👽', finished: true };
      case 'fail':
        return { status: `⌛ Süre doldu! 💫 ${passed}/${total}`, best, hint: 'Az kaldı! Tekrar Oyna butonuna bas 💪', finished: true };
      default:
        return { status: `💫 ${passed}/${total} • ⏱️ ${TIME_LIMIT.toFixed(1)} sn`, best, hint: 'Yerçekimi az! Süzül 🌙' };
    }
  }
}
