import * as THREE from 'three';
import type { AdventureWorld, WorldContext, WorldGroundResult, WorldHudInfo } from './types';
import { mat, mesh, addBackdrop, addIslandGround, CircleColliders, clampToRadius, BestRecord, fmtSec } from './worldKit';

type Phase = 'idle' | 'countdown' | 'play' | 'won' | 'fail';

const TIME_LIMIT = 75;
const GOALS_TO_WIN = 5;
const BALL_R = 0.9;
const PUSH_SPEED = 9;
const RINK_MIN_X = -11;
const RINK_MAX_X = 11;
const RINK_MIN_Z = -16;
const RINK_MAX_Z = 10;
const GOAL_HALF = 4.0;
const BALL_SPAWN_X = 0;
const BALL_SPAWN_Z = -3;
const SNOW_COUNT = 700;

interface Penguin {
  root: THREE.Group;
  baseY: number;
  phase: number;
  /** wander circle (0 radius = stands still) */
  cx: number;
  cz: number;
  orbit: number;
  orbitSpeed: number;
  goalFan: boolean;
}

interface Crystal {
  obj: THREE.Mesh;
  baseY: number;
  phase: number;
}

/** Deterministic tiny RNG so the world looks the same every visit. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export class IceWorld implements AdventureWorld {
  readonly id = 'ice' as const;
  readonly label = 'Buz Diyarı';
  readonly icon = '❄️';
  readonly tagline = 'Kaygan buzda kartoplarını penguen kalesine it!';
  readonly accent = '#5ab0e0';
  readonly group = new THREE.Group();
  readonly spawnLocal = new THREE.Vector3(0, 0, 24);
  readonly exitLocal = new THREE.Vector3(-8.5, 0, 28);
  readonly gravityMul = 1;
  readonly speedMul = 1;

  private colliders = new CircleColliders();
  private best = new BestRecord('ice', true);

  // game state
  private phase: Phase = 'idle';
  private countdown = 0;
  private elapsed = 0;
  private score = 0;
  private rewarded = false;
  private lastCountShown = -1;
  private t = 0;

  // ball
  private ball!: THREE.Mesh;
  private ballShadowRing!: THREE.Mesh;
  private ballVel = new THREE.Vector2();
  private ballActive = false;
  private ballSpawnDelay = 0;
  private ballPop = 1;
  private goalAnim = 0;

  // scratch (no per-frame allocations)
  private tmpAxis = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();
  private tmpPos = new THREE.Vector3();

  // decorations
  private snow!: THREE.Points;
  private snowSpeed = new Float32Array(SNOW_COUNT);
  private penguins: Penguin[] = [];
  private penguinJump = 0;
  private crystals: Crystal[] = [];
  private steam: THREE.Mesh[] = [];
  private scoreLights: THREE.Mesh[] = [];
  private lightOff = mat('#cfe9f7', { rough: 0.4 });
  private lightOn = mat('#FF8FAB', { emissive: '#FF8FAB', ei: 1.3, rough: 0.3 });
  private netMat!: THREE.MeshBasicMaterial;
  private rinkMarkMat!: THREE.MeshStandardMaterial;
  private iceChevrons: THREE.MeshStandardMaterial[] = [];

  // easter egg snowman
  private bigSnowman!: THREE.Group;
  private bigSnowmanPos = new THREE.Vector3(-17, 0, 5);
  private snowmanTouches = 0;
  private snowmanTouching = false;
  private snowmanDance = 0;
  private eggDone = false;
  private smallSnowmen: THREE.Group[] = [];

  constructor() {
    this.build();
  }

  // ---------------------------------------------------------------- build
  private build() {
    const g = this.group;
    addBackdrop(g, '#5AB0E0', '#E8F7FF', 170);
    addIslandGround(g, 40, '#F4FBFF', '#A0D8F1');

    this.buildRink();
    this.buildGoal();
    this.buildBall();
    this.buildTrees();
    this.buildSnowmen();
    this.buildIgloo();
    this.buildPenguins();
    this.buildCrystals();
    this.buildCocoaStand();
    this.buildSnow();
    this.buildSnowMounds();
  }

  private buildRink() {
    const g = this.group;
    const w = RINK_MAX_X - RINK_MIN_X;
    const d = RINK_MAX_Z - RINK_MIN_Z;
    const cz = (RINK_MIN_Z + RINK_MAX_Z) / 2;
    const ice = mat('#A0D8F1', { rough: 0.06, metal: 0.25, emissive: '#5AB0E0', ei: 0.12 });
    const rink = mesh(g, new THREE.BoxGeometry(w, 0.06, d), ice, 0, 0.03, cz, false);
    rink.receiveShadow = true;

    // shiny streaks
    const streakMat = mat('#FFFFFF', { opacity: 0.35, rough: 0.1 });
    const streakGeo = new THREE.PlaneGeometry(0.25, 3.2);
    const r = rng(7);
    for (let i = 0; i < 14; i++) {
      const s = mesh(g, streakGeo, streakMat, RINK_MIN_X + 1.5 + r() * (w - 3), 0.065, RINK_MIN_Z + 2 + r() * (d - 4), false);
      s.rotation.x = -Math.PI / 2;
      s.rotation.z = r() * Math.PI;
    }

    // markings: center circle + center line + goal crease
    this.rinkMarkMat = mat('#FF8FAB', { emissive: '#FF8FAB', ei: 0.5, rough: 0.3 });
    const circle = mesh(g, new THREE.TorusGeometry(2.6, 0.09, 6, 40), this.rinkMarkMat, BALL_SPAWN_X, 0.07, BALL_SPAWN_Z, false);
    circle.rotation.x = -Math.PI / 2;
    const line = mesh(g, new THREE.BoxGeometry(w - 0.4, 0.02, 0.16), this.rinkMarkMat, 0, 0.07, BALL_SPAWN_Z, false);
    line.castShadow = false;
    const crease = mesh(g, new THREE.TorusGeometry(GOAL_HALF + 0.4, 0.09, 6, 30, Math.PI), mat('#5AB0E0', { emissive: '#5AB0E0', ei: 0.6 }), 0, 0.07, RINK_MIN_Z, false);
    crease.rotation.x = -Math.PI / 2;

    // 3 glowing animated cyan chevron arrows on the ice leading toward the penguin goal (-Z)
    const chevGeo = new THREE.BoxGeometry(1.5, 0.02, 0.28);
    const chevZs = [-6.2, -9.6, -13.0];
    for (let i = 0; i < chevZs.length; i++) {
      const cm = mat('#00E5FF', { emissive: '#00E5FF', ei: 1.0, opacity: 0.88, rough: 0.2 });
      this.iceChevrons.push(cm);
      const czArrow = chevZs[i];
      const leftBar = mesh(g, chevGeo, cm, -0.54, 0.072, czArrow, false);
      leftBar.rotation.y = 0.55;
      const rightBar = mesh(g, chevGeo, cm, 0.54, 0.072, czArrow, false);
      rightBar.rotation.y = -0.55;
    }

    // low chunky snow walls around the rink (gap at the goal)
    const wallMat = mat('#FFFFFF', { rough: 0.8 });
    const capMat = mat('#5AB0E0', { emissive: '#5AB0E0', ei: 0.35, rough: 0.4 });
    const addWall = (x: number, z: number, sx: number, sz: number) => {
      mesh(g, new THREE.BoxGeometry(sx, 0.5, sz), wallMat, x, 0.25, z, false);
      mesh(g, new THREE.BoxGeometry(sx + 0.06, 0.1, sz + 0.06), capMat, x, 0.53, z, false);
    };
    const t = 0.4;
    addWall(RINK_MIN_X - t / 2, cz, t, d + t * 2);
    addWall(RINK_MAX_X + t / 2, cz, t, d + t * 2);
    addWall(0, RINK_MAX_Z + t / 2, w, t);
    const sideLen = (w / 2) - GOAL_HALF;
    addWall(RINK_MIN_X + sideLen / 2, RINK_MIN_Z - t / 2, sideLen, t);
    addWall(RINK_MAX_X - sideLen / 2, RINK_MIN_Z - t / 2, sideLen, t);

    // candy-cane corner posts
    const postGeo = new THREE.CylinderGeometry(0.22, 0.22, 1.4, 10);
    const ballGeo = new THREE.SphereGeometry(0.34, 12, 10);
    const pinkMat = mat('#FF8FAB', { rough: 0.35 });
    const glowMat = mat('#FFFFFF', { emissive: '#A0D8F1', ei: 1.1 });
    for (const [x, z] of [[RINK_MIN_X, RINK_MIN_Z], [RINK_MAX_X, RINK_MIN_Z], [RINK_MIN_X, RINK_MAX_Z], [RINK_MAX_X, RINK_MAX_Z]]) {
      mesh(g, postGeo, pinkMat, x, 0.7, z, false);
      mesh(g, ballGeo, glowMat, x, 1.55, z, false);
    }
  }

  private buildGoal() {
    const g = this.group;
    const frameMat = mat('#FF8FAB', { rough: 0.3, emissive: '#FF8FAB', ei: 0.25 });
    const whiteMat = mat('#FFFFFF', { rough: 0.3 });
    const h = 2.6;
    const depth = 2.6;
    const z0 = RINK_MIN_Z - 0.2;
    const postGeo = new THREE.CylinderGeometry(0.2, 0.2, h, 12);
    for (const sx of [-1, 1]) {
      mesh(g, postGeo, frameMat, sx * (GOAL_HALF + 0.2), h / 2, z0);
      mesh(g, new THREE.SphereGeometry(0.3, 12, 10), whiteMat, sx * (GOAL_HALF + 0.2), h + 0.05, z0, false);
      const back = mesh(g, new THREE.CylinderGeometry(0.12, 0.12, Math.hypot(h, depth), 8), whiteMat, sx * (GOAL_HALF + 0.2), h / 2, z0 - depth / 2, false);
      back.rotation.x = -Math.atan2(depth, h);
      this.colliders.add(sx * (GOAL_HALF + 0.2), z0, 0.3);
    }
    const bar = mesh(g, new THREE.CylinderGeometry(0.2, 0.2, GOAL_HALF * 2 + 0.4, 12), frameMat, 0, h, z0);
    bar.rotation.z = Math.PI / 2;
    const bottom = mesh(g, new THREE.CylinderGeometry(0.12, 0.12, GOAL_HALF * 2 + 0.4, 8), whiteMat, 0, 0.12, z0 - depth, false);
    bottom.rotation.z = Math.PI / 2;

    // net (wireframe, slightly see-through)
    this.netMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF', wireframe: true, transparent: true, opacity: 0.75 });
    const netBack = new THREE.Mesh(new THREE.PlaneGeometry(GOAL_HALF * 2 + 0.4, Math.hypot(h, depth), 14, 10), this.netMat);
    netBack.position.set(0, h / 2, z0 - depth / 2);
    netBack.rotation.x = -Math.atan2(depth, h);
    g.add(netBack);
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.BufferGeometry(), this.netMat);
      const pos = new Float32Array([0, 0, 0, 0, h, 0, 0, 0, -depth]);
      side.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      side.position.set(sx * (GOAL_HALF + 0.2), 0, z0);
      g.add(side);
    }
    this.colliders.add(0, z0 - depth - 0.2, 0.5);

    // scoreboard with 5 lights above the goal
    const board = mesh(g, new THREE.BoxGeometry(5.6, 1.1, 0.35), mat('#5AB0E0', { rough: 0.4 }), 0, h + 1.5, z0 - 0.4);
    board.castShadow = false;
    mesh(g, new THREE.BoxGeometry(0.2, 1.2, 0.2), whiteMat, -2.2, h + 0.6, z0 - 0.4, false);
    mesh(g, new THREE.BoxGeometry(0.2, 1.2, 0.2), whiteMat, 2.2, h + 0.6, z0 - 0.4, false);
    const lightGeo = new THREE.SphereGeometry(0.33, 14, 12);
    for (let i = 0; i < GOALS_TO_WIN; i++) {
      const l = mesh(g, lightGeo, this.lightOff, -2.0 + i * 1.0, h + 1.5, z0 - 0.15, false);
      this.scoreLights.push(l);
    }
  }

  private buildBall() {
    const g = this.group;
    const snowMat = mat('#FFFFFF', { rough: 0.7, emissive: '#E8F7FF', ei: 0.15 });
    this.ball = mesh(g, new THREE.IcosahedronGeometry(BALL_R, 3), snowMat, BALL_SPAWN_X, BALL_R, BALL_SPAWN_Z, true);
    // little sparkly bumps so the roll is visible
    const bumpGeo = new THREE.SphereGeometry(0.18, 8, 6);
    const bumpMat = mat('#A0D8F1', { emissive: '#5AB0E0', ei: 0.4 });
    const pinkBump = mat('#FF8FAB', { emissive: '#FF8FAB', ei: 0.4 });
    const dirs = [
      [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
      [0.6, 0.6, 0.5], [-0.6, -0.5, 0.6], [0.5, -0.6, -0.6], [-0.5, 0.6, -0.6]
    ];
    dirs.forEach((d, i) => {
      const v = new THREE.Vector3(d[0], d[1], d[2]).normalize().multiplyScalar(BALL_R * 0.93);
      mesh(this.ball, bumpGeo, i % 2 ? pinkBump : bumpMat, v.x, v.y, v.z, false);
    });
    this.ballShadowRing = mesh(g, new THREE.TorusGeometry(1.25, 0.1, 6, 30), mat('#FF8FAB', { emissive: '#FF8FAB', ei: 1 }), BALL_SPAWN_X, 0.08, BALL_SPAWN_Z, false);
    this.ballShadowRing.rotation.x = -Math.PI / 2;
  }

  private buildTrees() {
    const g = this.group;
    const r = rng(42);
    const spots: { x: number; z: number; s: number }[] = [];
    let tries = 0;
    while (spots.length < 46 && tries < 1000) {
      tries++;
      const a = r() * Math.PI * 2;
      const rad = 25 + r() * 12;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      if (Math.abs(x) < 8 && z > 14) continue; // keep spawn clear
      if (Math.hypot(x - this.exitLocal.x, z - this.exitLocal.z) < 6.5) continue; // keep exit clear
      if (Math.hypot(x - 19, z + 12) < 7) continue; // igloo
      if (Math.hypot(x - 17, z - 12) < 6) continue; // cocoa stand
      if (Math.hypot(x - this.bigSnowmanPos.x, z - this.bigSnowmanPos.z) < 5) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 3.2)) continue;
      spots.push({ x, z, s: 0.8 + r() * 0.6 });
    }
    const n = spots.length;
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.32, 1.2, 8), mat('#8B5A3C', { rough: 0.9 }), n);
    const cone1 = new THREE.InstancedMesh(new THREE.ConeGeometry(1.7, 2.2, 10), mat('#2FA36B', { rough: 0.7 }), n);
    const cone2 = new THREE.InstancedMesh(new THREE.ConeGeometry(1.25, 1.9, 10), mat('#3DBA7A', { rough: 0.7 }), n);
    const cap = new THREE.InstancedMesh(new THREE.ConeGeometry(0.75, 1.0, 10), mat('#FFFFFF', { rough: 0.8 }), n);
    const skirt = new THREE.InstancedMesh(new THREE.TorusGeometry(1.3, 0.28, 6, 14), mat('#FFFFFF', { rough: 0.8 }), n);
    const star = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.22), mat('#FF8FAB', { emissive: '#FF8FAB', ei: 1.2 }), n);
    const dummy = new THREE.Object3D();
    spots.forEach((p, i) => {
      const s = p.s;
      const set = (im: THREE.InstancedMesh, y: number, rx = 0) => {
        dummy.position.set(p.x, y * s, p.z);
        dummy.rotation.set(rx, 0, 0);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
      };
      set(trunk, 0.6);
      set(cone1, 2.1);
      set(cone2, 3.3);
      set(cap, 4.15);
      set(skirt, 1.35, Math.PI / 2);
      set(star, 4.8);
      this.colliders.add(p.x, p.z, 0.7 * s);
    });
    for (const im of [trunk, cone1, cone2, cap, skirt, star]) {
      im.instanceMatrix.needsUpdate = true;
      im.receiveShadow = true;
      g.add(im);
    }
    cone1.castShadow = true;
  }

  private makeSnowman(scale: number): THREE.Group {
    const s = new THREE.Group();
    const snow = mat('#FFFFFF', { rough: 0.75 });
    const black = mat('#2B2B3A', { rough: 0.4 });
    const carrot = mat('#FF9433', { rough: 0.5 });
    const scarf = mat('#FF8FAB', { rough: 0.6 });
    mesh(s, new THREE.SphereGeometry(1.0, 18, 14), snow, 0, 0.9, 0);
    const mid = mesh(s, new THREE.SphereGeometry(0.75, 18, 14), snow, 0, 2.15, 0);
    mid.name = 'mid';
    const head = new THREE.Group();
    head.position.set(0, 3.1, 0);
    head.name = 'head';
    s.add(head);
    mesh(head, new THREE.SphereGeometry(0.55, 18, 14), snow, 0, 0, 0);
    const nose = mesh(head, new THREE.ConeGeometry(0.11, 0.55, 10), carrot, 0, 0, 0.75, false);
    nose.rotation.x = Math.PI / 2;
    const eyeGeo = new THREE.SphereGeometry(0.075, 8, 6);
    mesh(head, eyeGeo, black, -0.19, 0.15, 0.48, false);
    mesh(head, eyeGeo, black, 0.19, 0.15, 0.48, false);
    for (let i = 0; i < 5; i++) {
      const a = -0.6 + i * 0.3;
      mesh(head, new THREE.SphereGeometry(0.04, 6, 5), black, Math.sin(a) * 0.32, -0.22 - Math.cos(a * 1.4) * 0.04, 0.44, false);
    }
    const cheekMat = mat('#FF8FAB', { opacity: 0.7 });
    mesh(head, new THREE.SphereGeometry(0.09, 8, 6), cheekMat, -0.33, -0.05, 0.4, false);
    mesh(head, new THREE.SphereGeometry(0.09, 8, 6), cheekMat, 0.33, -0.05, 0.4, false);
    // hat
    mesh(head, new THREE.CylinderGeometry(0.55, 0.55, 0.08, 16), black, 0, 0.42, 0, false);
    mesh(head, new THREE.CylinderGeometry(0.36, 0.38, 0.55, 16), black, 0, 0.72, 0, false);
    mesh(head, new THREE.CylinderGeometry(0.385, 0.385, 0.12, 16), scarf, 0, 0.52, 0, false);
    // scarf
    const ring = mesh(s, new THREE.TorusGeometry(0.5, 0.15, 8, 18), scarf, 0, 2.72, 0, false);
    ring.rotation.x = Math.PI / 2;
    const tail = mesh(s, new THREE.BoxGeometry(0.26, 0.7, 0.1), scarf, 0.3, 2.4, 0.5, false);
    tail.rotation.z = 0.25;
    // buttons
    for (let i = 0; i < 3; i++) mesh(s, new THREE.SphereGeometry(0.08, 8, 6), black, 0, 1.9 + i * 0.25, 0.72 - Math.abs(i - 1) * 0.04, false);
    // stick arms
    const armMat = mat('#8B5A3C', { rough: 0.9 });
    for (const sx of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(sx * 0.65, 2.3, 0);
      arm.name = sx < 0 ? 'armL' : 'armR';
      s.add(arm);
      const stick = mesh(arm, new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6), armMat, sx * 0.5, 0.2, 0, false);
      stick.rotation.z = -sx * 1.1;
      mesh(arm, new THREE.SphereGeometry(0.12, 8, 6), mat('#FF8FAB'), sx * 0.98, 0.42, 0, false);
    }
    s.scale.setScalar(scale);
    return s;
  }

  private buildSnowmen() {
    const g = this.group;
    this.bigSnowman = this.makeSnowman(1.6);
    this.bigSnowman.position.copy(this.bigSnowmanPos);
    this.bigSnowman.rotation.y = 0.9;
    g.add(this.bigSnowman);
    this.colliders.add(this.bigSnowmanPos.x, this.bigSnowmanPos.z, 1.6);
    // sparkle hint ring
    const ring = mesh(g, new THREE.TorusGeometry(2.6, 0.08, 6, 36), mat('#FF8FAB', { emissive: '#FF8FAB', ei: 0.6, opacity: 0.7 }), this.bigSnowmanPos.x, 0.05, this.bigSnowmanPos.z, false);
    ring.rotation.x = -Math.PI / 2;

    const spots: [number, number, number, number][] = [
      [14, 18, 0.9, -0.6],
      [-14, -20, 1.0, 0.7],
      [-20, 16, 0.8, 2.2]
    ];
    for (const [x, z, s, ry] of spots) {
      const sm = this.makeSnowman(s);
      sm.position.set(x, 0, z);
      sm.rotation.y = ry;
      g.add(sm);
      this.smallSnowmen.push(sm);
      this.colliders.add(x, z, s);
    }
  }

  private buildIgloo() {
    const g = this.group;
    const x = 19;
    const z = -12;
    const iceMat = mat('#F4FBFF', { rough: 0.5, emissive: '#A0D8F1', ei: 0.12 });
    const dome = mesh(g, new THREE.SphereGeometry(3.6, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), iceMat, x, 0, z);
    dome.castShadow = true;
    // brick lines
    const lineMat = mat('#A0D8F1', { rough: 0.5 });
    for (let i = 1; i <= 3; i++) {
      const y = i * 0.85;
      const rr = Math.sqrt(3.6 * 3.6 - y * y) + 0.02;
      const ring = mesh(g, new THREE.TorusGeometry(rr, 0.05, 4, 32), lineMat, x, y, z, false);
      ring.rotation.x = Math.PI / 2;
    }
    // entrance tunnel facing the rink (towards -x)
    const tunnel = mesh(g, new THREE.CylinderGeometry(1.2, 1.2, 2.2, 16, 1, false, 0, Math.PI), iceMat, x - 3.6, 0, z, false);
    tunnel.rotation.set(0, 0, Math.PI / 2);
    tunnel.rotation.x = Math.PI / 2;
    tunnel.rotation.order = 'ZXY';
    const door = mesh(g, new THREE.CircleGeometry(0.95, 16, 0, Math.PI), mat('#2B4A6B', { rough: 0.9 }), x - 4.72, 0.02, z, false);
    door.rotation.y = -Math.PI / 2;
    // warm glow inside
    mesh(g, new THREE.SphereGeometry(0.25, 10, 8), mat('#FFD27A', { emissive: '#FFB347', ei: 1.6 }), x - 4.4, 0.5, z, false);
    // pink flag on top
    mesh(g, new THREE.CylinderGeometry(0.05, 0.05, 1.4, 6), mat('#FFFFFF'), x, 4.2, z, false);
    const flag = mesh(g, new THREE.BoxGeometry(0.7, 0.42, 0.04), mat('#FF8FAB', { emissive: '#FF8FAB', ei: 0.3 }), x + 0.37, 4.65, z, false);
    flag.name = 'iglooFlag';
    this.colliders.add(x, z, 3.7);
    this.colliders.add(x - 3.8, z, 1.3);
  }

  private makePenguin(): THREE.Group {
    const p = new THREE.Group();
    const black = mat('#2B3550', { rough: 0.45 });
    const white = mat('#FFFFFF', { rough: 0.5 });
    const orange = mat('#FFA53D', { rough: 0.4 });
    const body = mesh(p, new THREE.SphereGeometry(0.5, 16, 12), black, 0, 0.62, 0);
    body.scale.set(1, 1.25, 0.95);
    const belly = mesh(p, new THREE.SphereGeometry(0.42, 16, 12), white, 0, 0.56, 0.14, false);
    belly.scale.set(0.95, 1.15, 0.8);
    const head = mesh(p, new THREE.SphereGeometry(0.36, 16, 12), black, 0, 1.3, 0, false);
    head.name = 'head';
    mesh(p, new THREE.SphereGeometry(0.27, 12, 10), white, 0, 1.27, 0.14, false);
    const eyeGeo = new THREE.SphereGeometry(0.06, 8, 6);
    mesh(p, eyeGeo, black, -0.11, 1.36, 0.36, false);
    mesh(p, eyeGeo, black, 0.11, 1.36, 0.36, false);
    const beak = mesh(p, new THREE.ConeGeometry(0.09, 0.24, 8), orange, 0, 1.24, 0.46, false);
    beak.rotation.x = Math.PI / 2;
    const cheek = mat('#FF8FAB', { opacity: 0.75 });
    mesh(p, new THREE.SphereGeometry(0.06, 8, 6), cheek, -0.2, 1.22, 0.3, false);
    mesh(p, new THREE.SphereGeometry(0.06, 8, 6), cheek, 0.2, 1.22, 0.3, false);
    const footGeo = new THREE.SphereGeometry(0.14, 8, 6);
    for (const sx of [-1, 1]) {
      const f = mesh(p, footGeo, orange, sx * 0.18, 0.06, 0.15, false);
      f.scale.set(1, 0.4, 1.5);
      const wing = mesh(p, new THREE.SphereGeometry(0.16, 10, 8), black, sx * 0.48, 0.7, 0, false);
      wing.scale.set(0.45, 1.6, 0.9);
      wing.rotation.z = sx * 0.25;
      wing.name = sx < 0 ? 'wingL' : 'wingR';
    }
    // tiny pink beanie
    mesh(p, new THREE.SphereGeometry(0.3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#FF8FAB', { rough: 0.6 }), 0, 1.46, 0, false);
    mesh(p, new THREE.SphereGeometry(0.1, 8, 6), white, 0, 1.78, 0, false);
    return p;
  }

  private buildPenguins() {
    const g = this.group;
    const add = (x: number, y: number, z: number, ry: number, opts: Partial<Penguin> = {}) => {
      const root = this.makePenguin();
      root.position.set(x, y, z);
      root.rotation.y = ry;
      g.add(root);
      this.penguins.push({
        root,
        baseY: y,
        phase: Math.random() * 6,
        cx: x,
        cz: z,
        orbit: 0,
        orbitSpeed: 0,
        goalFan: false,
        ...opts
      });
    };
    const zg = RINK_MIN_Z - 0.2;
    // goal fans: beside goal + one on the crossbar
    add(-GOAL_HALF - 1.6, 0, zg + 0.3, 0.3, { goalFan: true });
    add(GOAL_HALF + 1.6, 0, zg + 0.3, -0.3, { goalFan: true });
    add(0, 2.82, zg, 0, { goalFan: true });
    add(-1.3, 2.82, zg, 0.15, { goalFan: true });
    // wanderers near igloo and around the rink
    add(14, 0, -6, 0, { cx: 14, cz: -6, orbit: 2.2, orbitSpeed: 0.6 });
    add(22, 0, -4, 0, { cx: 22, cz: -4, orbit: 1.6, orbitSpeed: -0.8 });
    add(-15, 0, -10, 0, { cx: -15, cz: -10, orbit: 2.5, orbitSpeed: 0.5 });
    // cocoa vendor penguin (behind the counter)
    add(17, 0.05, 13.4, Math.PI + 0.5);
  }

  private buildCrystals() {
    const g = this.group;
    const geo = new THREE.OctahedronGeometry(0.6, 0);
    const m1 = mat('#A0D8F1', { emissive: '#5AB0E0', ei: 0.9, rough: 0.1, metal: 0.3, opacity: 0.9 });
    const m2 = mat('#FFD1DF', { emissive: '#FF8FAB', ei: 0.8, rough: 0.1, metal: 0.3, opacity: 0.9 });
    const spots: [number, number][] = [
      [-24, -2], [24, 2], [-9, -24], [9, -24], [-26, -14], [26, 14], [-11, 20], [11, 21], [0, -27], [-22, 10]
    ];
    spots.forEach(([x, z], i) => {
      // cluster base
      mesh(g, new THREE.SphereGeometry(0.7, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#FFFFFF', { rough: 0.8 }), x, 0, z, false);
      for (let k = 0; k < 3; k++) {
        const c = mesh(g, geo, (i + k) % 2 ? m1 : m2, x + (k - 1) * 0.55, 1.2 + k * 0.15, z + (k === 1 ? 0.3 : -0.2), false);
        c.scale.set(0.6 + k * 0.15, 1.3 + (k % 2) * 0.5, 0.6 + k * 0.15);
        this.crystals.push({ obj: c, baseY: c.position.y, phase: i * 1.7 + k });
      }
      this.colliders.add(x, z, 0.9);
    });
  }

  private buildCocoaStand() {
    const g = this.group;
    const x = 17;
    const z = 12;
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    root.rotation.y = Math.PI + 0.5; // face toward the rink center
    g.add(root);
    const wood = mat('#B9784E', { rough: 0.8 });
    const cream = mat('#FFF3E0', { rough: 0.6 });
    mesh(root, new THREE.BoxGeometry(3.4, 1.1, 1.3), wood, 0, 0.55, 0);
    mesh(root, new THREE.BoxGeometry(3.6, 0.16, 1.5), cream, 0, 1.18, 0, false);
    // pink & white striped awning
    for (let i = 0; i < 6; i++) {
      mesh(root, new THREE.BoxGeometry(0.62, 0.14, 1.9), i % 2 ? mat('#FFFFFF') : mat('#FF8FAB'), -1.55 + i * 0.62, 3.0, -0.2, false);
    }
    const postGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.9, 8);
    for (const sx of [-1, 1]) mesh(root, postGeo, cream, sx * 1.6, 2.05, -0.2 + 0.7, false);
    // sign
    mesh(root, new THREE.BoxGeometry(1.6, 0.5, 0.1), mat('#5AB0E0', { emissive: '#5AB0E0', ei: 0.4 }), 0, 3.4, 0.6, false);
    // mugs with marshmallows and steam
    const mugGeo = new THREE.CylinderGeometry(0.17, 0.15, 0.32, 12);
    const cocoa = mat('#6B3B22', { rough: 0.3 });
    const marsh = mat('#FFFFFF', { rough: 0.6 });
    const steamMat = mat('#FFFFFF', { opacity: 0.55 });
    const steamGeo = new THREE.SphereGeometry(0.12, 8, 6);
    const mugMats = [mat('#FF8FAB'), mat('#5AB0E0'), mat('#FFFFFF')];
    for (let i = 0; i < 3; i++) {
      const mx = -0.9 + i * 0.9;
      mesh(root, mugGeo, mugMats[i], mx, 1.42, 0.25, false);
      const top = mesh(root, new THREE.CylinderGeometry(0.14, 0.14, 0.02, 12), cocoa, mx, 1.575, 0.25, false);
      top.castShadow = false;
      mesh(root, new THREE.BoxGeometry(0.08, 0.08, 0.08), marsh, mx + 0.04, 1.6, 0.25, false);
      for (let k = 0; k < 2; k++) {
        const s = mesh(root, steamGeo, steamMat, mx, 1.8 + k * 0.3, 0.25, false);
        s.userData.base = 1.8;
        s.userData.phase = i * 0.7 + k * 0.5;
        this.steam.push(s);
      }
    }
    // big cocoa pot
    mesh(root, new THREE.CylinderGeometry(0.4, 0.35, 0.6, 14), mat('#C0C8D8', { metal: 0.5, rough: 0.3 }), 1.3, 1.55, -0.2, false);
    this.colliders.add(x, z, 2.0);
  }

  private buildSnowMounds() {
    const g = this.group;
    const r = rng(99);
    const geo = new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    const m = mat('#FFFFFF', { rough: 0.85 });
    const n = 26;
    const im = new THREE.InstancedMesh(geo, m, n);
    const dummy = new THREE.Object3D();
    let i = 0;
    let tries = 0;
    while (i < n && tries < 500) {
      tries++;
      const x = (r() - 0.5) * 70;
      const z = (r() - 0.5) * 70;
      if (Math.hypot(x, z) > 36) continue;
      if (x > RINK_MIN_X - 2 && x < RINK_MAX_X + 2 && z > RINK_MIN_Z - 5 && z < RINK_MAX_Z + 2) continue;
      if (Math.abs(x) < 7 && z > 16) continue;
      if (Math.hypot(x - this.exitLocal.x, z - this.exitLocal.z) < 6.5) continue;
      const s = 0.5 + r() * 0.8;
      dummy.position.set(x, 0, z);
      dummy.scale.set(s * 1.4, s * 0.5, s);
      dummy.rotation.y = r() * 3;
      dummy.updateMatrix();
      im.setMatrixAt(i++, dummy.matrix);
    }
    im.count = i;
    im.instanceMatrix.needsUpdate = true;
    im.receiveShadow = true;
    g.add(im);
  }

  private buildSnow() {
    const pos = new Float32Array(SNOW_COUNT * 3);
    const r = rng(5);
    for (let i = 0; i < SNOW_COUNT; i++) {
      pos[i * 3] = (r() - 0.5) * 84;
      pos[i * 3 + 1] = r() * 26;
      pos[i * 3 + 2] = (r() - 0.5) * 84;
      this.snowSpeed[i] = 1.0 + r() * 1.4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    let tex: THREE.Texture | null = null;
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = c.height = 32;
      const cx = c.getContext('2d');
      if (cx) {
        const grd = cx.createRadialGradient(16, 16, 0, 16, 16, 16);
        grd.addColorStop(0, 'rgba(255,255,255,1)');
        grd.addColorStop(0.5, 'rgba(255,255,255,0.8)');
        grd.addColorStop(1, 'rgba(255,255,255,0)');
        cx.fillStyle = grd;
        cx.fillRect(0, 0, 32, 32);
        tex = new THREE.CanvasTexture(c);
      }
    }
    const m = new THREE.PointsMaterial({ color: '#FFFFFF', size: 0.38, transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true });
    if (tex) m.map = tex;
    this.snow = new THREE.Points(geo, m);
    this.snow.frustumCulled = false;
    this.group.add(this.snow);
  }

  // ---------------------------------------------------------------- game flow
  start(ctx: WorldContext): void {
    this.phase = 'countdown';
    this.countdown = 2.5;
    this.elapsed = 0;
    this.score = 0;
    this.rewarded = false;
    this.lastCountShown = -1;
    this.snowmanTouches = 0;
    this.snowmanTouching = false;
    this.snowmanDance = 0;
    this.eggDone = false;
    this.penguinJump = 0;
    this.goalAnim = 0;
    this.placeBall();
    this.paintScore();
    ctx.refreshHud();
  }

  private placeBall() {
    this.ballActive = true;
    this.ballSpawnDelay = 0;
    this.ballVel.set(0, 0);
    this.ball.position.set(BALL_SPAWN_X, BALL_R, BALL_SPAWN_Z);
    this.ball.visible = true;
    this.ballShadowRing.visible = true;
    this.ballPop = 0;
  }

  private paintScore() {
    for (let i = 0; i < this.scoreLights.length; i++) {
      this.scoreLights[i].material = i < this.score ? this.lightOn : this.lightOff;
    }
  }

  update(dt: number, playerLocal: THREE.Vector3, ctx: WorldContext): void {
    this.t += dt;
    const t = this.t;

    // --- phase timers
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      const shown = Math.ceil(this.countdown);
      if (shown !== this.lastCountShown) {
        this.lastCountShown = shown;
        if (this.countdown > 0) ctx.sfx('click');
        ctx.refreshHud();
      }
      if (this.countdown <= 0) {
        this.phase = 'play';
        ctx.notify('🚦 Hazır... BAŞLA!');
        ctx.sfx('horn');
        ctx.refreshHud();
      }
    } else if (this.phase === 'play') {
      this.elapsed += dt;
      if (this.elapsed >= TIME_LIMIT) {
        this.elapsed = TIME_LIMIT;
        this.phase = 'fail';
        ctx.sfx('fail');
        ctx.notify('Az kaldı! Tekrar Oyna butonuna bas 💪');
        ctx.refreshHud();
      }
    }

    this.updateBall(dt, playerLocal, ctx);
    this.updateSnowmanEgg(dt, t, playerLocal, ctx);
    this.animateDecor(dt, t);
  }

  private updateBall(dt: number, p: THREE.Vector3, ctx: WorldContext) {
    const ball = this.ball;

    // goal shrink animation / respawn delay
    if (!this.ballActive) {
      if (this.goalAnim > 0) {
        this.goalAnim -= dt;
        const k = Math.max(0, this.goalAnim / 0.5);
        ball.scale.setScalar(Math.max(0.001, k));
        if (this.goalAnim <= 0) ball.visible = false;
      }
      if (this.ballSpawnDelay > 0 && this.phase === 'play') {
        this.ballSpawnDelay -= dt;
        if (this.ballSpawnDelay <= 0) {
          this.placeBall();
          ctx.sfx('magic');
          this.tmpPos.set(BALL_SPAWN_X, 1, BALL_SPAWN_Z);
          ctx.burst(this.tmpPos, '#A0D8F1', 16);
        }
      }
      return;
    }

    // pop-in
    if (this.ballPop < 1) {
      this.ballPop = Math.min(1, this.ballPop + dt * 3);
      const k = this.ballPop;
      ball.scale.setScalar(k < 0.7 ? k / 0.7 * 1.15 : 1.15 - (k - 0.7) / 0.3 * 0.15);
    }

    const canPlay = this.phase === 'play';

    // player push
    if (canPlay && p.y < 1.6) {
      const dx = ball.position.x - p.x;
      const dz = ball.position.z - p.z;
      const d = Math.hypot(dx, dz);
      const touch = BALL_R + 0.45 + 0.2;
      if (d < touch && d > 0.0001) {
        const nx = dx / d;
        const nz = dz / d;
        const along = this.ballVel.x * nx + this.ballVel.y * nz;
        if (along < PUSH_SPEED) {
          const add = PUSH_SPEED - along;
          this.ballVel.x += nx * add;
          this.ballVel.y += nz * add;
          ctx.sfx('whoosh');
        }
        // move ball out of the player
        const push = touch - d;
        ball.position.x += nx * push;
        ball.position.z += nz * push;
      }
    }

    // integrate with low friction
    const vx = this.ballVel.x;
    const vz = this.ballVel.y;
    const speed = Math.hypot(vx, vz);
    if (speed > 0.01) {
      ball.position.x += vx * dt;
      ball.position.z += vz * dt;
      const fr = Math.exp(-0.45 * dt);
      this.ballVel.multiplyScalar(fr);
      // rolling rotation
      this.tmpAxis.set(vz / speed, 0, -vx / speed);
      this.tmpQuat.setFromAxisAngle(this.tmpAxis, (speed * dt) / BALL_R);
      ball.quaternion.premultiply(this.tmpQuat);
    } else {
      this.ballVel.set(0, 0);
    }

    // bounds bounce
    const minX = RINK_MIN_X + BALL_R;
    const maxX = RINK_MAX_X - BALL_R;
    const maxZ = RINK_MAX_Z - BALL_R;
    const minZ = RINK_MIN_Z + BALL_R;
    const inMouth = Math.abs(ball.position.x) < GOAL_HALF - 0.35;
    if (ball.position.x < minX) {
      ball.position.x = minX;
      this.ballVel.x = Math.abs(this.ballVel.x) * 0.85;
    } else if (ball.position.x > maxX) {
      ball.position.x = maxX;
      this.ballVel.x = -Math.abs(this.ballVel.x) * 0.85;
    }
    if (ball.position.z > maxZ) {
      ball.position.z = maxZ;
      this.ballVel.y = -Math.abs(this.ballVel.y) * 0.85;
    } else if (ball.position.z < minZ && !inMouth) {
      if (ball.position.z > RINK_MIN_Z - 0.2 || Math.abs(ball.position.x) > GOAL_HALF) {
        ball.position.z = minZ;
        this.ballVel.y = Math.abs(this.ballVel.y) * 0.85;
      }
    }
    // inside the goal mouth, keep it between the posts
    if (ball.position.z < RINK_MIN_Z) {
      const lim = GOAL_HALF - BALL_R + 0.3;
      if (ball.position.x > lim) {
        ball.position.x = lim;
        this.ballVel.x = -Math.abs(this.ballVel.x);
      } else if (ball.position.x < -lim) {
        ball.position.x = -lim;
        this.ballVel.x = Math.abs(this.ballVel.x);
      }
    }

    // Gentle corner-unstick nudge so the snowball never gets trapped in rink corners
    const nearLeftRight = ball.position.x < minX + 1.35 || ball.position.x > maxX - 1.35;
    const nearTopBot = ball.position.z > maxZ - 1.35 || (ball.position.z < minZ + 1.35 && !inMouth);
    if (nearLeftRight && nearTopBot) {
      const nudge = 4.5 * dt;
      this.ballVel.x += (ball.position.x < 0 ? 1 : -1) * nudge;
      this.ballVel.y += (ball.position.z < BALL_SPAWN_Z ? 1 : -1) * nudge;
    }

    this.ballShadowRing.position.x = ball.position.x;
    this.ballShadowRing.position.z = ball.position.z;
    this.ballShadowRing.scale.setScalar(1 + Math.sin(this.t * 5) * 0.08);

    // GOAL!
    if (canPlay && ball.position.z < RINK_MIN_Z - 0.6) {
      this.scoreGoal(ctx);
    }
  }

  private scoreGoal(ctx: WorldContext) {
    this.score++;
    this.ballActive = false;
    this.ballVel.set(0, 0);
    this.goalAnim = 0.5;
    this.ballShadowRing.visible = false;
    this.penguinJump = 2.2;
    this.paintScore();
    this.tmpPos.set(this.ball.position.x, 1.2, this.ball.position.z);
    ctx.burst(this.tmpPos, '#FF8FAB', 26, true);
    ctx.sfx('star');
    if (this.score >= GOALS_TO_WIN) {
      this.win(ctx);
    } else {
      ctx.notify(`🥅 GOL! ${this.score}/${GOALS_TO_WIN} ⛄`);
      this.ballSpawnDelay = 1.2;
    }
    ctx.refreshHud();
  }

  private win(ctx: WorldContext) {
    this.phase = 'won';
    if (this.rewarded) return;
    this.rewarded = true;
    ctx.sfx('victory');
    this.tmpPos.set(0, 2, RINK_MIN_Z + 1);
    ctx.burst(this.tmpPos, '#5AB0E0', 40, true);
    ctx.addStars(20);
    const isRecord = this.best.submit(this.elapsed);
    ctx.markCleared();
    ctx.notify(
      isRecord
        ? `🎉 YENİ REKOR! ${fmtSec(this.elapsed)} • +20 ⭐`
        : `🏆 Kazandın! ${fmtSec(this.elapsed)} • +20 ⭐`
    );
    ctx.refreshHud();
  }

  private updateSnowmanEgg(dt: number, t: number, p: THREE.Vector3, ctx: WorldContext) {
    const sm = this.bigSnowman;
    const d = Math.hypot(p.x - this.bigSnowmanPos.x, p.z - this.bigSnowmanPos.z);
    const touching = d < 1.6 + 0.45 + 0.35 && p.y < 3;
    if (touching && !this.snowmanTouching && !this.eggDone && this.phase !== 'idle') {
      this.snowmanTouches++;
      ctx.sfx('click');
      this.tmpPos.set(this.bigSnowmanPos.x, 3.5, this.bigSnowmanPos.z);
      ctx.burst(this.tmpPos, '#FFFFFF', 8);
      this.snowmanDance = Math.max(this.snowmanDance, 0.35); // little wobble
      if (this.snowmanTouches >= 3) {
        this.eggDone = true;
        this.snowmanDance = 6;
        ctx.sfx('magic');
        this.tmpPos.set(this.bigSnowmanPos.x, 4, this.bigSnowmanPos.z);
        ctx.burst(this.tmpPos, '#FF8FAB', 30, true);
        ctx.addStars(3);
        ctx.notify('⛄ Kardan adam canlandı! +3 ⭐');
        ctx.refreshHud();
      }
    }
    this.snowmanTouching = touching;

    const head = sm.getObjectByName('head');
    const armL = sm.getObjectByName('armL');
    const armR = sm.getObjectByName('armR');
    if (this.snowmanDance > 0) {
      this.snowmanDance -= dt;
      const k = t * 9;
      sm.position.y = Math.abs(Math.sin(k)) * 0.45;
      sm.rotation.z = Math.sin(k) * 0.12;
      sm.rotation.y = 0.9 + (this.snowmanDance > 0.4 ? Math.sin(t * 3) * 0.8 : 0);
      if (head) head.rotation.z = Math.sin(k * 0.5) * 0.3;
      if (armL) armL.rotation.z = Math.sin(k) * 0.9;
      if (armR) armR.rotation.z = -Math.sin(k) * 0.9;
      if (this.snowmanDance <= 0) {
        sm.position.y = 0;
        sm.rotation.z = 0;
        sm.rotation.y = 0.9;
      }
    } else {
      // gentle idle breathing (and occasional dance after egg)
      const dance = this.eggDone && Math.sin(t * 0.5) > 0.85;
      sm.position.y = dance ? Math.abs(Math.sin(t * 9)) * 0.3 : 0;
      if (head) head.rotation.z = Math.sin(t * 1.3) * 0.06;
      if (armL) armL.rotation.z = dance ? Math.sin(t * 9) * 0.8 : Math.sin(t * 1.6) * 0.1;
      if (armR) armR.rotation.z = dance ? -Math.sin(t * 9) * 0.8 : -Math.sin(t * 1.6) * 0.1;
    }
  }

  private animateDecor(dt: number, t: number) {
    // snowfall
    const attr = this.snow.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < SNOW_COUNT; i++) {
      const j = i * 3;
      arr[j + 1] -= this.snowSpeed[i] * dt;
      arr[j] += Math.sin(t * 0.8 + i) * 0.25 * dt;
      if (arr[j + 1] < 0) arr[j + 1] += 26;
    }
    attr.needsUpdate = true;

    // penguins
    if (this.penguinJump > 0) this.penguinJump -= dt;
    for (const pg of this.penguins) {
      const r = pg.root;
      if (pg.orbit > 0) {
        const a = t * pg.orbitSpeed + pg.phase;
        r.position.x = pg.cx + Math.cos(a) * pg.orbit;
        r.position.z = pg.cz + Math.sin(a) * pg.orbit;
        r.rotation.y = -a + (pg.orbitSpeed > 0 ? Math.PI : 0);
        r.rotation.z = Math.sin(t * 8 + pg.phase) * 0.12;
        r.position.y = pg.baseY + Math.abs(Math.sin(t * 8 + pg.phase)) * 0.06;
      } else if (pg.goalFan && this.penguinJump > 0) {
        r.position.y = pg.baseY + Math.abs(Math.sin(t * 10 + pg.phase)) * 0.9;
        r.rotation.z = Math.sin(t * 10 + pg.phase) * 0.2;
      } else {
        r.position.y = pg.baseY + Math.abs(Math.sin(t * 2.4 + pg.phase)) * 0.12;
        r.rotation.z = Math.sin(t * 1.8 + pg.phase) * 0.06;
      }
      const flap = pg.goalFan && this.penguinJump > 0 ? Math.sin(t * 20) * 0.8 : Math.sin(t * 3 + pg.phase) * 0.15;
      const wl = r.getObjectByName('wingL');
      const wr = r.getObjectByName('wingR');
      if (wl) wl.rotation.z = -0.25 - flap;
      if (wr) wr.rotation.z = 0.25 + flap;
    }

    // crystals
    for (const c of this.crystals) {
      c.obj.rotation.y += dt * 0.9;
      c.obj.position.y = c.baseY + Math.sin(t * 2 + c.phase) * 0.15;
    }

    // cocoa steam
    for (const s of this.steam) {
      const ph = (t * 0.6 + (s.userData.phase as number)) % 1;
      s.position.y = (s.userData.base as number) + ph * 0.8;
      s.scale.setScalar(0.6 + ph * 1.1);
    }

    // small snowmen sway
    for (let i = 0; i < this.smallSnowmen.length; i++) {
      this.smallSnowmen[i].rotation.z = Math.sin(t * 1.5 + i * 2) * 0.04;
    }

    // rink markings pulse, net sway, cyan goal chevrons wave
    this.rinkMarkMat.emissiveIntensity = 0.4 + Math.sin(t * 3) * 0.25;
    this.netMat.opacity = this.penguinJump > 0 ? 0.6 + Math.sin(t * 25) * 0.3 : 0.75;
    for (let i = 0; i < this.iceChevrons.length; i++) {
      this.iceChevrons[i].emissiveIntensity = 0.45 + (Math.sin(t * 5.5 - i * 1.3) * 0.5 + 0.5) * 1.35;
    }
  }

  // ---------------------------------------------------------------- physics
  resolveGround(_playerLocal: THREE.Vector3, _velY: number, _ctx: WorldContext): WorldGroundResult {
    return { groundY: 0 };
  }

  resolveCollisions(playerLocal: THREE.Vector3, radius: number): void {
    this.colliders.resolve(playerLocal, radius);
    clampToRadius(playerLocal, 38);
  }

  getRespawn(): THREE.Vector3 {
    return this.spawnLocal;
  }

  getHud(): WorldHudInfo {
    const b = this.best.get();
    const best = b !== null ? `🏆 En İyi: ${fmtSec(b)}` : undefined;
    const left = Math.max(0, TIME_LIMIT - this.elapsed);
    switch (this.phase) {
      case 'countdown':
        return { status: `🚦 ${Math.max(1, Math.ceil(this.countdown))}...`, best, hint: 'Kartopuna çarparak it, penguen kalesine sok! 🐧' };
      case 'play':
        return {
          status: `⛄ ${this.score}/${GOALS_TO_WIN} • ⏱️ ${fmtSec(left)}`,
          best,
          hint: this.ballActive ? 'Kartopuna arkasından koş, kaleye doğru it! 🥅' : '🎉 GOL! Yeni kartopu geliyor...'
        };
      case 'won':
        return { status: `🏆 Kazandın! ${fmtSec(this.elapsed)} • +20 ⭐`, best, hint: 'Harika! Tekrar oynayıp rekorunu kır! ❄️', finished: true };
      case 'fail':
        return { status: `⛄ ${this.score}/${GOALS_TO_WIN} • ⏰ Süre bitti!`, best, hint: 'Az kaldı! Tekrar Oyna butonuna bas 💪', finished: true };
      default:
        return { status: `❄️ Buz Diyarı • ${GOALS_TO_WIN} gol at!`, best, hint: 'Kartoplarını penguen kalesine it! 🐧' };
    }
  }
}
