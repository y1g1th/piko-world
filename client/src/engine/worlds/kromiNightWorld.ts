import * as THREE from 'three';
import type { AdventureWorld, AdventureWorldId, WorldContext, WorldGroundResult, WorldHudInfo } from './types';
import { mat, mesh, addBackdrop, createHeartGeo, CircleColliders, clampToRadius, BestRecord, fmtSec } from './worldKit';

type Phase = 'idle' | 'countdown' | 'play' | 'gap' | 'won' | 'failed';

const GRID = 6;
const TILE = 2.4;
const FLOOR_CX = 0;
const FLOOR_CZ = -4;
const FLOOR_MIN_X = FLOOR_CX - (GRID * TILE) / 2; // -7.2
const FLOOR_MIN_Z = FLOOR_CZ - (GRID * TILE) / 2; // -11.2
const ROUNDS = 3;
const STEPS_PER_ROUND = 8;
const MAX_MISSES = 3;
const ROUND_WINDOWS = [2.9, 2.35, 1.85];
const WIN_REWARD = 30;
const PRANK_REWARD = 3;
const MAX_PRANKS = 2;
const COUNTDOWN = 2.5;
const BPM = 120;
const ARENA_R = 38;

/** Kuromi Neon Gecesi — tile rhythm dance party under a purple moon. */
export class KromiNightWorld implements AdventureWorld {
  readonly id: AdventureWorldId = 'kromi_night';
  readonly label = 'Kuromi Neon Gecesi';
  readonly icon = '🖤';
  readonly tagline = 'Neon karolarda dans et, Kuromi şakasına yakalanma!';
  readonly accent = '#ff4fd8';
  readonly group = new THREE.Group();
  readonly spawnLocal = new THREE.Vector3(0, 0.02, 6.2);
  readonly exitLocal = new THREE.Vector3(-10.5, 0, 14.5);
  readonly gravityMul = 1;
  readonly speedMul = 1.1;

  private colliders = new CircleColliders();
  private best = new BestRecord('kromi_night', false);

  // tiles
  private tileMats: THREE.MeshStandardMaterial[] = [];
  private tileMeshes: THREE.Mesh[] = [];
  private tileFlash = new Float32Array(GRID * GRID); // >0 hit flash (white)
  private tileMissFlash = new Float32Array(GRID * GRID); // >0 miss flash (red)
  private candidates = new Int32Array(GRID * GRID);
  private marker!: THREE.Group;
  private timerRing!: THREE.Mesh;
  private timerRingMat!: THREE.MeshStandardMaterial;

  // colors (preallocated)
  private cPurple = new THREE.Color('#9D4EDD');
  private cCyan = new THREE.Color('#00F0FF');
  private cPink = new THREE.Color('#FF4FD8');
  private cGold = new THREE.Color('#FFC83D');
  private cWhite = new THREE.Color('#FFFFFF');
  private cRed = new THREE.Color('#FF3355');
  private cDark = new THREE.Color('#1A0B2E');
  private cTileBase = new THREE.Color('#2a1450');
  private cTileGold = new THREE.Color('#5a4300');

  // animated props
  private lampHeads: THREE.Object3D[] = [];
  private speakers: THREE.Object3D[] = [];
  private speakerConeMats: THREE.MeshStandardMaterial[] = [];
  private heartsInst!: THREE.InstancedMesh;
  private heartData: { x: number; y: number; z: number; ph: number; s: number }[] = [];
  private candies: THREE.Object3D[] = [];
  private bats: { obj: THREE.Object3D; wl: THREE.Object3D; wr: THREE.Object3D; r: number; h: number; sp: number; ph: number }[] = [];
  private bow!: THREE.Object3D;
  private dj!: THREE.Object3D;
  private djArmL!: THREE.Object3D;
  private djArmR!: THREE.Object3D;
  private djHead!: THREE.Object3D;
  private turntables: THREE.Object3D[] = [];
  private djLight!: THREE.PointLight;
  private moonHalo!: THREE.Mesh;
  private gridMat!: THREE.LineBasicMaterial;
  private dummy = new THREE.Object3D();
  private tmpPos = new THREE.Vector3();

  // game state
  private phase: Phase = 'idle';
  private t = 0;
  private countdown = 0;
  private elapsed = 0;
  private round = 0;
  private step = 0; // step within round (0..11)
  private score = 0;
  private misses = 0;
  private target = -1;
  private targetIsPrank = false;
  private window = ROUND_WINDOWS[0];
  private remaining = 0;
  private gapTimer = 0;
  private pranks = 0;
  private streak = 0;
  private rewarded = false;
  private lastCountShown = -1;
  private newRecord = false;

  constructor() {
    this.build();
  }

  // ---------------------------------------------------------------- build
  private build() {
    const g = this.group;
    addBackdrop(g, '#0D0221', '#3b0f63', 170);
    this.buildSky();
    this.buildGround();
    this.buildDanceFloor();
    this.buildLamps();
    this.buildSpeakers();
    this.buildDJ();
    this.buildBow();
    this.buildHearts();
    this.buildCandies();
    this.buildBats();
  }

  private buildSky() {
    // stars
    const N = 420;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2;
      const el = 0.08 + Math.random() * 1.35;
      const r = 150;
      pos[i * 3] = Math.cos(a) * Math.cos(el) * r;
      pos[i * 3 + 1] = Math.sin(el) * r;
      pos[i * 3 + 2] = Math.sin(a) * Math.cos(el) * r;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.9 }));
    stars.frustumCulled = false;
    this.group.add(stars);

    // big purple moon
    const moon = new THREE.Mesh(new THREE.SphereGeometry(16, 32, 20), new THREE.MeshBasicMaterial({ color: '#c58bff', fog: false }));
    moon.position.set(-45, 62, -120);
    this.group.add(moon);
    const craterMat = new THREE.MeshBasicMaterial({ color: '#a46ce8', fog: false });
    const craterGeo = new THREE.SphereGeometry(3, 12, 8);
    const crs: [number, number, number][] = [[-5, 4, 2.4], [5, -3, 3], [2, 7, 1.8], [-3, -6, 2]];
    for (const [cx, cy, s] of crs) {
      const c = new THREE.Mesh(craterGeo, craterMat);
      c.scale.set(s / 3, s / 3, 0.35);
      c.position.set(-45 + cx, 62 + cy, -120 + 15.2);
      this.group.add(c);
    }
    this.moonHalo = new THREE.Mesh(
      new THREE.SphereGeometry(23, 24, 16),
      new THREE.MeshBasicMaterial({ color: '#9D4EDD', transparent: true, opacity: 0.25, fog: false, depthWrite: false })
    );
    this.moonHalo.position.copy(moon.position);
    this.group.add(this.moonHalo);
  }

  private buildGround() {
    const g = this.group;
    mesh(g, new THREE.CylinderGeometry(40, 39, 1.2, 64), mat('#0b0614', { rough: 0.12, metal: 0.65 }), 0, -0.6, 0, false);
    mesh(g, new THREE.CylinderGeometry(39, 22, 7, 48), mat('#1A0B2E', { rough: 0.8 }), 0, -4.7, 0, false);
    // neon grid
    const grid = new THREE.GridHelper(56, 28, '#00F0FF', '#9D4EDD');
    grid.position.y = 0.015;
    const gm = grid.material as THREE.LineBasicMaterial;
    gm.transparent = true;
    gm.opacity = 0.45;
    this.gridMat = gm;
    g.add(grid);
    // neon rim ring
    const rim = mesh(g, new THREE.TorusGeometry(39.6, 0.25, 8, 96), mat('#FF4FD8', { emissive: '#FF4FD8', ei: 1.4 }), 0, 0.05, 0, false);
    rim.rotation.x = Math.PI / 2;
    // glowing path from spawn to floor
    const dotGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.06, 16);
    const dotMat = mat('#00F0FF', { emissive: '#00F0FF', ei: 1.2 });
    const dots = new THREE.InstancedMesh(dotGeo, dotMat, 10);
    for (let i = 0; i < 5; i++) {
      for (let s = 0; s < 2; s++) {
        this.dummy.position.set(s === 0 ? -1.6 : 1.6, 0.03, 4.2 + i * 1.5);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        dots.setMatrixAt(i * 2 + s, this.dummy.matrix);
      }
    }
    g.add(dots);
  }

  private buildDanceFloor() {
    const g = this.group;
    // base slab
    mesh(g, new THREE.BoxGeometry(GRID * TILE + 0.6, 0.06, GRID * TILE + 0.6), mat('#120720', { rough: 0.2, metal: 0.5 }), FLOOR_CX, 0.01, FLOOR_CZ, false);
    const tileGeo = new THREE.BoxGeometry(TILE - 0.14, 0.1, TILE - 0.14);
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const m = mat('#2a1450', { rough: 0.15, metal: 0.3, emissive: '#9D4EDD', ei: 0.3 });
        const t = mesh(g, tileGeo, m, this.tileX(c), 0.03, this.tileZ(r), false);
        this.tileMats.push(m);
        this.tileMeshes.push(t);
      }
    }
    // neon frame
    const span = GRID * TILE + 0.8;
    const fm = mat('#FF4FD8', { emissive: '#FF4FD8', ei: 1.5 });
    const fx = new THREE.BoxGeometry(span, 0.16, 0.2);
    const fz = new THREE.BoxGeometry(0.2, 0.16, span);
    mesh(g, fx, fm, FLOOR_CX, 0.06, FLOOR_CZ - span / 2, false);
    mesh(g, fx, fm, FLOOR_CX, 0.06, FLOOR_CZ + span / 2, false);
    mesh(g, fz, fm, FLOOR_CX - span / 2, 0.06, FLOOR_CZ, false);
    mesh(g, fz, fm, FLOOR_CX + span / 2, 0.06, FLOOR_CZ, false);

    // floating target marker (cute arrow + mini skull)
    this.marker = new THREE.Group();
    const arrowMat = mat('#FF4FD8', { emissive: '#FF4FD8', ei: 1.2, rough: 0.3 });
    const cone = mesh(this.marker, new THREE.ConeGeometry(0.45, 0.8, 16), arrowMat, 0, 0, 0, false);
    cone.rotation.x = Math.PI;
    mesh(this.marker, new THREE.SphereGeometry(0.32, 16, 12), mat('#ffffff', { emissive: '#ffffff', ei: 0.4 }), 0, 0.65, 0, false);
    this.marker.visible = false;
    g.add(this.marker);

    // shrinking glowing neon floor timer ring on the active target tile
    this.timerRingMat = mat('#00F0FF', { emissive: '#00F0FF', ei: 1.8, opacity: 0.92, rough: 0.15 });
    this.timerRing = mesh(g, new THREE.TorusGeometry(1.04, 0.085, 8, 32), this.timerRingMat, 0, 0.15, 0, false);
    this.timerRing.rotation.x = Math.PI / 2;
    this.timerRing.visible = false;
  }

  private tileX(c: number) {
    return FLOOR_MIN_X + TILE / 2 + c * TILE;
  }
  private tileZ(r: number) {
    return FLOOR_MIN_Z + TILE / 2 + r * TILE;
  }

  private buildKuromiHead(parent: THREE.Object3D, scale: number, glow: boolean): THREE.Group {
    const head = new THREE.Group();
    head.scale.setScalar(scale);
    parent.add(head);
    const hoodMat = mat('#1b1424', { rough: 0.35 });
    const faceMat = glow ? mat('#ffffff', { emissive: '#ffd6f5', ei: 0.9 }) : mat('#ffffff', { rough: 0.4 });
    const pinkMat = mat('#FF4FD8', { emissive: '#FF4FD8', ei: 0.9, rough: 0.3 });
    // hood
    mesh(head, new THREE.SphereGeometry(0.62, 20, 16), hoodMat, 0, 0, 0, false);
    // face
    const face = mesh(head, new THREE.SphereGeometry(0.5, 20, 16), faceMat, 0, -0.06, 0.2, false);
    face.scale.set(1, 0.88, 0.8);
    // jester ears
    const earGeo = new THREE.ConeGeometry(0.2, 0.95, 12);
    const pomGeo = new THREE.SphereGeometry(0.14, 12, 10);
    for (const s of [-1, 1]) {
      const ear = mesh(head, earGeo, hoodMat, s * 0.38, 0.72, -0.05, false);
      ear.rotation.z = -s * 0.55;
      mesh(head, pomGeo, pinkMat, s * 0.66, 1.12, -0.05, false);
    }
    // pink skull badge
    mesh(head, new THREE.SphereGeometry(0.1, 10, 8), pinkMat, 0, 0.42, 0.48, false);
    // eyes + blush
    const eyeMat = mat('#1b1424', { rough: 0.2 });
    const eyeGeo = new THREE.SphereGeometry(0.07, 10, 8);
    const blushGeo = new THREE.SphereGeometry(0.06, 10, 8);
    const blushMat = mat('#ff9ad8', { emissive: '#ff6fcf', ei: 0.4 });
    for (const s of [-1, 1]) {
      const e = mesh(head, eyeGeo, eyeMat, s * 0.17, 0, 0.58, false);
      e.scale.set(1, 1.35, 0.6);
      const b = mesh(head, blushGeo, blushMat, s * 0.3, -0.13, 0.52, false);
      b.scale.set(1.3, 0.7, 0.5);
    }
    return head;
  }

  private buildLamps() {
    const spots: [number, number][] = [
      [-10, -13], [10, -13], [-10.5, -4], [10.5, -4], [-10, 5], [10, 5], [-4.5, 12], [4.5, 12]
    ];
    const poleGeo = new THREE.CylinderGeometry(0.16, 0.22, 4, 12);
    const poleMat = mat('#1b1424', { rough: 0.3, metal: 0.4 });
    const baseGeo = new THREE.CylinderGeometry(0.55, 0.65, 0.3, 16);
    const ringMat = mat('#00F0FF', { emissive: '#00F0FF', ei: 1.2 });
    const ringGeo = new THREE.TorusGeometry(0.3, 0.06, 8, 20);
    for (const [x, z] of spots) {
      const lamp = new THREE.Group();
      lamp.position.set(x, 0, z);
      this.group.add(lamp);
      mesh(lamp, baseGeo, poleMat, 0, 0.15, 0, false);
      mesh(lamp, poleGeo, poleMat, 0, 2.15, 0, true);
      const ring = mesh(lamp, ringGeo, ringMat, 0, 2.6, 0, false);
      ring.rotation.x = Math.PI / 2;
      const holder = new THREE.Group();
      holder.position.y = 4.65;
      lamp.add(holder);
      const head = this.buildKuromiHead(holder, 0.95, true);
      head.rotation.y = Math.atan2(FLOOR_CX - x, FLOOR_CZ - z);
      this.lampHeads.push(holder);
      this.colliders.add(x, z, 0.45);
    }
  }

  private buildSpeakers() {
    const spots: [number, number][] = [[-14, -17], [14, -17], [-16, 3], [16, 3]];
    const boxMat = mat('#140a22', { rough: 0.25, metal: 0.3 });
    const edgeMat = mat('#9D4EDD', { emissive: '#9D4EDD', ei: 1.1 });
    const boxGeo = new THREE.BoxGeometry(2.6, 5.4, 2.2);
    const coneGeo = new THREE.CylinderGeometry(0.75, 0.75, 0.2, 24);
    const smallConeGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.2, 20);
    const stripGeo = new THREE.BoxGeometry(2.75, 0.14, 2.35);
    for (const [x, z] of spots) {
      const sp = new THREE.Group();
      sp.position.set(x, 0, z);
      sp.rotation.y = Math.atan2(FLOOR_CX - x, FLOOR_CZ - z);
      this.group.add(sp);
      const inner = new THREE.Group();
      sp.add(inner);
      mesh(inner, boxGeo, boxMat, 0, 2.7, 0, true);
      mesh(inner, stripGeo, edgeMat, 0, 0.1, 0, false);
      mesh(inner, stripGeo, edgeMat, 0, 5.4, 0, false);
      const cm = mat('#00F0FF', { emissive: '#00F0FF', ei: 0.8, rough: 0.3 });
      this.speakerConeMats.push(cm);
      const c1 = mesh(inner, coneGeo, cm, 0, 1.7, 1.12, false);
      c1.rotation.x = Math.PI / 2;
      const c2 = mesh(inner, coneGeo, cm, 0, 3.5, 1.12, false);
      c2.rotation.x = Math.PI / 2;
      const c3 = mesh(inner, smallConeGeo, cm, 0, 4.75, 1.12, false);
      c3.rotation.x = Math.PI / 2;
      // little heart on top
      const h = mesh(inner, createHeartGeo(0.9, 0.3), mat('#FF4FD8', { emissive: '#FF4FD8', ei: 1 }), 0, 6.2, 0, false);
      h.rotation.z = Math.PI;
      this.speakers.push(inner);
      this.colliders.add(x, z, 1.75);
    }
  }

  private buildDJ() {
    const g = this.group;
    const bz = -17;
    // stage
    mesh(g, new THREE.CylinderGeometry(5, 5.3, 0.4, 32), mat('#1A0B2E', { rough: 0.2, metal: 0.4 }), 0, 0.2, bz - 1, false);
    const stageRim = mesh(g, new THREE.TorusGeometry(5.1, 0.1, 8, 48), mat('#00F0FF', { emissive: '#00F0FF', ei: 1.3 }), 0, 0.42, bz - 1, false);
    stageRim.rotation.x = Math.PI / 2;
    // desk
    const desk = new THREE.Group();
    desk.position.set(0, 0.4, bz);
    g.add(desk);
    mesh(desk, new THREE.BoxGeometry(5.4, 1.3, 1.6), mat('#120720', { rough: 0.25, metal: 0.3 }), 0, 0.65, 0, true);
    mesh(desk, new THREE.BoxGeometry(5.5, 0.18, 0.08), mat('#FF4FD8', { emissive: '#FF4FD8', ei: 1.6 }), 0, 0.9, 0.82, false);
    mesh(desk, new THREE.BoxGeometry(5.5, 0.12, 0.08), mat('#00F0FF', { emissive: '#00F0FF', ei: 1.4 }), 0, 0.4, 0.82, false);
    const ttGeo = new THREE.CylinderGeometry(0.6, 0.6, 0.08, 24);
    const ttMat = mat('#2b2b2b', { rough: 0.2, metal: 0.4 });
    const labelGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.1, 16);
    const labelMat = mat('#FF4FD8', { emissive: '#FF4FD8', ei: 1 });
    for (const s of [-1, 1]) {
      const tt = new THREE.Group();
      tt.position.set(s * 1.6, 1.36, 0);
      desk.add(tt);
      mesh(tt, ttGeo, ttMat, 0, 0, 0, false);
      mesh(tt, labelGeo, labelMat, 0, 0.02, 0, false);
      mesh(tt, new THREE.BoxGeometry(0.08, 0.1, 0.4), mat('#ffffff'), 0.35, 0.04, 0, false);
      this.turntables.push(tt);
    }
    // mixer knobs
    const knobGeo = new THREE.SphereGeometry(0.09, 8, 6);
    const knobMat = mat('#00F0FF', { emissive: '#00F0FF', ei: 1.2 });
    for (let i = 0; i < 4; i++) mesh(desk, knobGeo, knobMat, -0.45 + i * 0.3, 1.36, 0.2, false);

    // DJ Kuromi-ish character
    this.dj = new THREE.Group();
    this.dj.position.set(0, 0.4, bz - 1.4);
    g.add(this.dj);
    const bodyMat = mat('#1b1424', { rough: 0.35 });
    const body = mesh(this.dj, new THREE.SphereGeometry(0.7, 20, 16), bodyMat, 0, 1.15, 0, true);
    body.scale.set(1, 1.15, 0.9);
    mesh(this.dj, new THREE.SphereGeometry(0.45, 16, 12), mat('#ffffff'), 0, 1.15, 0.38, false).scale.set(1, 1.2, 0.5);
    this.djHead = new THREE.Group();
    this.djHead.position.y = 2.45;
    this.dj.add(this.djHead);
    this.buildKuromiHead(this.djHead, 1.2, false);
    // headphones
    const hpMat = mat('#FF4FD8', { emissive: '#FF4FD8', ei: 0.7, rough: 0.3 });
    for (const s of [-1, 1]) {
      const cup = mesh(this.djHead, new THREE.CylinderGeometry(0.24, 0.24, 0.18, 16), hpMat, s * 0.74, 0, 0, false);
      cup.rotation.z = Math.PI / 2;
    }
    const band = mesh(this.djHead, new THREE.TorusGeometry(0.76, 0.06, 8, 24, Math.PI), hpMat, 0, 0, 0, false);
    band.rotation.y = 0;
    // arms
    const armGeo = new THREE.CapsuleGeometry(0.14, 0.7, 4, 10);
    const handGeo = new THREE.SphereGeometry(0.18, 12, 10);
    const handMat = mat('#ffffff');
    const mkArm = (s: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(s * 0.62, 1.55, 0.1);
      this.dj.add(pivot);
      const a = mesh(pivot, armGeo, bodyMat, 0, -0.45, 0, false);
      a.rotation.x = 0;
      mesh(pivot, handGeo, handMat, 0, -0.95, 0, false);
      return pivot;
    };
    this.djArmL = mkArm(-1);
    this.djArmR = mkArm(1);
    // tail
    const tail = mesh(this.dj, new THREE.ConeGeometry(0.12, 0.8, 8), bodyMat, 0, 0.6, -0.75, false);
    tail.rotation.x = -1.1;
    this.colliders.add(-1.8, bz, 1.3);
    this.colliders.add(0, bz, 1.3);
    this.colliders.add(1.8, bz, 1.3);
    this.colliders.add(0, bz - 1.4, 1.0);

    this.djLight = new THREE.PointLight('#FF4FD8', 18, 26, 1.6);
    this.djLight.castShadow = false;
    this.djLight.position.set(0, 5, bz + 2);
    g.add(this.djLight);
  }

  private buildBow() {
    this.bow = new THREE.Group();
    this.bow.position.set(0, 9.5, -22);
    this.group.add(this.bow);
    const bm = mat('#FF4FD8', { emissive: '#FF4FD8', ei: 0.75, rough: 0.25 });
    const dm = mat('#c42fae', { emissive: '#ff4fd8', ei: 0.4, rough: 0.3 });
    const lobeGeo = new THREE.SphereGeometry(2.2, 24, 16);
    for (const s of [-1, 1]) {
      const lobe = mesh(this.bow, lobeGeo, bm, s * 2.3, 0, 0, false);
      lobe.scale.set(1.15, 0.85, 0.5);
      lobe.rotation.z = s * 0.25;
      const tail = mesh(this.bow, new THREE.BoxGeometry(0.9, 3, 0.4), dm, s * 1.0, -2.4, 0, false);
      tail.rotation.z = s * 0.35;
    }
    mesh(this.bow, new THREE.SphereGeometry(1.0, 20, 14), dm, 0, 0, 0.3, false);
    // white polka dots
    const dotGeo = new THREE.SphereGeometry(0.3, 10, 8);
    const dotMat = mat('#ffffff', { emissive: '#ffffff', ei: 0.5 });
    const dots: [number, number][] = [[-3, 0.6], [-1.8, -0.7], [-3.2, -0.8], [3, 0.6], [1.8, -0.7], [3.2, -0.8]];
    for (const [x, y] of dots) mesh(this.bow, dotGeo, dotMat, x, y, 1.0, false).scale.z = 0.4;
  }

  private buildHearts() {
    const N = 26;
    const geo = createHeartGeo(0.9, 0.3);
    const m = mat('#FF4FD8', { emissive: '#FF4FD8', ei: 1.1, rough: 0.3 });
    this.heartsInst = new THREE.InstancedMesh(geo, m, N);
    const palette = [this.cPink, this.cPurple, this.cCyan, this.cWhite];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const r = 20 + (i % 3) * 5;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      // keep the spawn/exit lane clear
      const zz = Math.abs(x) < 7 && z > 15 ? z + 0 : z;
      this.heartData.push({ x, y: 3 + (i % 4) * 1.4, z: zz, ph: Math.random() * 6, s: 0.8 + (i % 3) * 0.3 });
      this.heartsInst.setColorAt(i, palette[i % palette.length]);
    }
    this.heartsInst.frustumCulled = false;
    this.group.add(this.heartsInst);
  }

  private buildCandies() {
    const spots: [number, number, string][] = [
      [-22, -8, '#FF4FD8'], [22, -8, '#00F0FF'], [-20, 14, '#9D4EDD'], [20, 14, '#FF4FD8'], [-26, -24, '#00F0FF'], [26, -24, '#9D4EDD']
    ];
    const coreGeo = new THREE.SphereGeometry(1, 20, 16);
    const spikeGeo = new THREE.ConeGeometry(0.28, 0.85, 8);
    const stickGeo = new THREE.CylinderGeometry(0.12, 0.12, 2.4, 8);
    const stickMat = mat('#ffffff', { rough: 0.4 });
    const dirs: THREE.Vector3[] = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    const SP = 14;
    for (let i = 0; i < SP; i++) {
      const y = 1 - (i / (SP - 1)) * 2;
      const rr = Math.sqrt(1 - y * y);
      const th = golden * i;
      dirs.push(new THREE.Vector3(Math.cos(th) * rr, y, Math.sin(th) * rr));
    }
    const up = new THREE.Vector3(0, 1, 0);
    for (const [x, z, col] of spots) {
      mesh(this.group, stickGeo, stickMat, x, 1.2, z, false);
      const candy = new THREE.Group();
      candy.position.set(x, 3.2, z);
      this.group.add(candy);
      mesh(candy, coreGeo, mat(col, { emissive: col, ei: 0.55, rough: 0.2 }), 0, 0, 0, true);
      const spikes = new THREE.InstancedMesh(spikeGeo, mat('#ffffff', { emissive: col, ei: 0.35, rough: 0.25 }), SP);
      for (let i = 0; i < SP; i++) {
        const d = dirs[i];
        this.dummy.position.copy(d).multiplyScalar(1.15);
        this.dummy.quaternion.setFromUnitVectors(up, d);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        spikes.setMatrixAt(i, this.dummy.matrix);
      }
      candy.add(spikes);
      this.candies.push(candy);
      this.colliders.add(x, z, 1.2);
    }
    this.dummy.quaternion.identity();
  }

  private buildBats() {
    const bodyMat = mat('#9D4EDD', { emissive: '#9D4EDD', ei: 0.4, rough: 0.3 });
    const wingMat = mat('#1b1424', { rough: 0.4 });
    const eyeMat = mat('#ffffff', { emissive: '#ffffff', ei: 0.8 });
    const bodyGeo = new THREE.SphereGeometry(0.45, 16, 12);
    const wingGeo = new THREE.BoxGeometry(0.9, 0.06, 0.5);
    const eyeGeo = new THREE.SphereGeometry(0.08, 8, 6);
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Group();
      this.group.add(b);
      mesh(b, bodyGeo, bodyMat, 0, 0, 0, false);
      for (const s of [-1, 1]) mesh(b, eyeGeo, eyeMat, s * 0.15, 0.08, 0.4, false);
      const wl = new THREE.Group();
      wl.position.x = -0.35;
      b.add(wl);
      mesh(wl, wingGeo, wingMat, -0.45, 0, 0, false);
      const wr = new THREE.Group();
      wr.position.x = 0.35;
      b.add(wr);
      mesh(wr, wingGeo, wingMat, 0.45, 0, 0, false);
      this.bats.push({ obj: b, wl, wr, r: 9 + i * 3.5, h: 6 + i * 1.3, sp: 0.5 + i * 0.15, ph: i * 2.1 });
    }
  }

  // ---------------------------------------------------------------- game
  start(ctx: WorldContext): void {
    this.phase = 'countdown';
    this.countdown = COUNTDOWN;
    this.elapsed = 0;
    this.round = 0;
    this.step = 0;
    this.score = 0;
    this.misses = 0;
    this.target = -1;
    this.targetIsPrank = false;
    this.remaining = 0;
    this.gapTimer = 0;
    this.pranks = 0;
    this.streak = 0;
    this.rewarded = false;
    this.newRecord = false;
    this.lastCountShown = -1;
    this.tileFlash.fill(0);
    this.tileMissFlash.fill(0);
    this.marker.visible = false;
    this.timerRing.visible = false;
    ctx.refreshHud();
  }

  private tileAt(p: THREE.Vector3): number {
    const c = Math.floor((p.x - FLOOR_MIN_X) / TILE);
    const r = Math.floor((p.z - FLOOR_MIN_Z) / TILE);
    if (c < 0 || c >= GRID || r < 0 || r >= GRID) return -1;
    return r * GRID + c;
  }

  private pickTarget(player: THREE.Vector3) {
    const from = this.tileAt(player);
    const ref = from >= 0 ? from : this.target >= 0 ? this.target : GRID * GRID - 3;
    const rc = ref % GRID;
    const rr = (ref / GRID) | 0;
    let n = 0;
    for (let i = 0; i < GRID * GRID; i++) {
      if (i === from || i === this.target) continue;
      const d = Math.max(Math.abs((i % GRID) - rc), Math.abs(((i / GRID) | 0) - rr));
      if (d >= 1 && d <= 2) this.candidates[n++] = i;
    }
    this.target = n > 0 ? this.candidates[(Math.random() * n) | 0] : (ref + 7) % (GRID * GRID);
    this.window = Math.max(1.2, ROUND_WINDOWS[this.round] - this.step * 0.03);
    this.remaining = this.window;
    this.targetIsPrank = this.step > 1 && this.pranks < MAX_PRANKS && Math.random() < 0.09;
    this.phase = 'play';
    const tx = this.tileX(this.target % GRID);
    const tz = this.tileZ((this.target / GRID) | 0);
    this.marker.visible = true;
    this.marker.position.set(tx, 2.2, tz);
    this.timerRing.visible = true;
    this.timerRing.position.set(tx, 0.15, tz);
    this.timerRing.scale.set(1.05, 1.05, 1);
  }

  private advance(ctx: WorldContext) {
    this.target = -1;
    this.marker.visible = false;
    this.timerRing.visible = false;
    this.step++;
    if (this.step >= STEPS_PER_ROUND) {
      this.step = 0;
      this.round++;
      if (this.round >= ROUNDS) {
        this.win(ctx);
        return;
      }
      ctx.notify(`🎶 Tur ${this.round + 1}/${ROUNDS}! Daha hızlı! 💃`);
      ctx.sfx('magic');
      this.gapTimer = 1.6;
    } else {
      this.gapTimer = 0.22;
    }
    this.phase = 'gap';
  }

  private win(ctx: WorldContext) {
    this.phase = 'won';
    this.marker.visible = false;
    this.timerRing.visible = false;
    if (this.rewarded) return;
    this.rewarded = true;
    ctx.sfx('victory');
    this.tmpPos.set(FLOOR_CX, 1.5, FLOOR_CZ);
    ctx.burst(this.tmpPos, '#FF4FD8', 40, true);
    ctx.addStars(WIN_REWARD);
    this.newRecord = this.best.submit(this.score);
    ctx.markCleared();
    ctx.notify(
      this.newRecord
        ? `🏆 YENİ REKOR! ${this.score} puan • +${WIN_REWARD} ⭐`
        : `🎉 Harika dans! ${this.score} puan • +${WIN_REWARD} ⭐`
    );
    ctx.refreshHud();
  }

  private fail(ctx: WorldContext) {
    this.phase = 'failed';
    this.marker.visible = false;
    this.timerRing.visible = false;
    this.target = -1;
    ctx.notify('Az kaldı! Tekrar Oyna butonuna bas 💪');
    ctx.refreshHud();
  }

  update(dt: number, playerLocal: THREE.Vector3, ctx: WorldContext): void {
    this.t += dt;
    const t = this.t;

    // ---- game logic
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      const shown = Math.ceil(this.countdown);
      if (shown !== this.lastCountShown) {
        this.lastCountShown = shown;
        if (shown > 0) ctx.sfx('click');
        ctx.refreshHud();
      }
      if (this.countdown <= 0) {
        ctx.notify('🚦 Hazır... BAŞLA!');
        ctx.sfx('horn');
        this.pickTarget(playerLocal);
        ctx.refreshHud();
      }
    } else if (this.phase === 'play' || this.phase === 'gap') {
      this.elapsed += dt;
      if (this.phase === 'gap') {
        this.gapTimer -= dt;
        if (this.gapTimer <= 0) {
          this.pickTarget(playerLocal);
          ctx.refreshHud();
        }
      } else {
        this.remaining -= dt;
        const onTile = this.tileAt(playerLocal);
        if (onTile === this.target && playerLocal.y < 0.6) {
          const idx = this.target;
          this.tileFlash[idx] = 0.45;
          const pts = 10 + Math.round((Math.max(0, this.remaining) / this.window) * 10);
          this.score += pts;
          this.streak++;
          const isStreakBurst = this.streak % 5 === 0;
          ctx.sfx('click');
          this.tmpPos.set(this.tileX(idx % GRID), 0.6, this.tileZ((idx / GRID) | 0));
          if (this.targetIsPrank) {
            this.pranks++;
            this.score += 25;
            ctx.addStars(PRANK_REWARD);
            ctx.sfx('star');
            ctx.notify(isStreakBurst ? `🌈 ${this.streak}x Kombo + Şaka! 😈 (+3 ⭐)` : 'Şaka yaptım! 😈 – Kuromi (+3 ⭐)');
            ctx.burst(this.tmpPos, '#FFC83D', isStreakBurst ? 28 : 24, isStreakBurst);
          } else if (isStreakBurst) {
            ctx.sfx('magic');
            ctx.notify(`🌈 ${this.streak}x Süper Kombo! 🔥`);
            ctx.burst(this.tmpPos, '#FF4FD8', 26, true);
          } else {
            ctx.burst(this.tmpPos, '#FF4FD8', 12, false);
          }
          this.advance(ctx);
          ctx.refreshHud();
        } else if (this.remaining <= 0) {
          this.tileMissFlash[this.target] = 0.6;
          this.misses++;
          this.streak = 0;
          ctx.sfx('fail');
          if (this.misses >= MAX_MISSES) {
            this.fail(ctx);
          } else {
            ctx.notify(`💔 Kaçırdın! (${MAX_MISSES - this.misses} hak kaldı)`);
            this.advance(ctx);
            ctx.refreshHud();
          }
        }
      }
    }

    // ---- beat
    const beatPos = (t * BPM) / 60;
    const beatFrac = beatPos - Math.floor(beatPos);
    const pulse = Math.exp(-beatFrac * 5);
    const beatIdx = Math.floor(beatPos);

    // ---- tiles
    for (let i = 0; i < GRID * GRID; i++) {
      const m = this.tileMats[i];
      const c = i % GRID;
      const r = (i / GRID) | 0;
      if (this.tileFlash[i] > 0) this.tileFlash[i] = Math.max(0, this.tileFlash[i] - dt);
      if (this.tileMissFlash[i] > 0) this.tileMissFlash[i] = Math.max(0, this.tileMissFlash[i] - dt);
      const tm = this.tileMeshes[i];
      if (i === this.target && this.phase === 'play') {
        const frac = Math.max(0, this.remaining / this.window);
        const hot = this.targetIsPrank ? this.cGold : this.cPink;
        m.emissive.copy(this.cPurple).lerp(hot, 0.35 + 0.65 * frac);
        m.emissiveIntensity = 0.6 + 1.6 * frac + Math.sin(t * 18) * 0.25;
        m.color.copy(this.targetIsPrank ? this.cTileGold : this.cTileBase);
        tm.position.y = 0.06 + Math.sin(t * 12) * 0.03;
      } else if (this.tileFlash[i] > 0) {
        m.emissive.copy(this.cWhite);
        m.emissiveIntensity = 1 + this.tileFlash[i] * 3;
        m.color.copy(this.cTileBase);
        tm.position.y = 0.03;
      } else if (this.tileMissFlash[i] > 0) {
        m.emissive.copy(this.cRed);
        m.emissiveIntensity = 0.5 + this.tileMissFlash[i] * 2.5;
        m.color.copy(this.cTileBase);
        tm.position.y = 0.03;
      } else {
        const checker = (c + r + beatIdx) & 1;
        const wave = 0.5 + 0.5 * Math.sin(t * 3 - (c + r) * 0.7);
        m.emissive.copy(checker ? this.cPurple : this.cCyan).lerp(this.cDark, 0.35);
        const dim = this.phase === 'play' || this.phase === 'gap' ? 0.12 : 0.25;
        m.emissiveIntensity = dim + wave * 0.18 + pulse * 0.12;
        m.color.copy(this.cTileBase);
        tm.position.y = 0.03;
      }
    }
    if (this.marker.visible) {
      this.marker.position.y = 2.2 + Math.sin(t * 6) * 0.3;
      this.marker.rotation.y += dt * 3;
    }
    if (this.timerRing.visible && this.phase === 'play' && this.target >= 0) {
      const frac = Math.max(0, Math.min(1, this.remaining / this.window));
      const rs = 0.22 + 0.85 * frac;
      this.timerRing.scale.set(rs, rs, 1);
      const baseCol = this.targetIsPrank ? this.cGold : this.cCyan;
      this.timerRingMat.color.copy(this.cRed).lerp(baseCol, frac);
      this.timerRingMat.emissive.copy(this.timerRingMat.color);
      this.timerRingMat.emissiveIntensity = 1.4 + (1 - frac) * 1.2 + Math.sin(t * 16) * 0.2;
    }

    // ---- props
    this.gridMat.opacity = 0.32 + pulse * 0.25;
    for (let i = 0; i < this.lampHeads.length; i++) {
      const h = this.lampHeads[i];
      h.position.y = 4.65 + Math.sin(t * 2.4 + i) * 0.12;
      h.rotation.z = Math.sin(t * 2 + i * 0.8) * 0.12;
    }
    const sp = 1 + pulse * 0.06;
    for (let i = 0; i < this.speakers.length; i++) {
      this.speakers[i].scale.set(sp, 1 + pulse * 0.04, sp);
      const cm = this.speakerConeMats[i];
      cm.emissiveIntensity = 0.5 + pulse * 1.6;
    }
    this.djLight.intensity = 12 + pulse * 14;
    this.djLight.color.copy(this.cPink).lerp(this.cPurple, (beatIdx & 3) / 3);
    for (let i = 0; i < this.turntables.length; i++) this.turntables[i].rotation.y += dt * (i === 0 ? 4 : -4);
    this.dj.position.y = 0.4 + pulse * 0.15;
    this.djHead.rotation.z = Math.sin(t * Math.PI * 2 * (BPM / 120) * 0.5) * 0.2;
    this.djHead.rotation.x = -pulse * 0.15;
    this.djArmL.rotation.z = -0.4 - Math.abs(Math.sin(t * 3.14)) * 1.6;
    this.djArmR.rotation.x = -0.9 + Math.sin(t * 6.28) * 0.35;
    this.djArmR.rotation.z = 0.3;
    if (this.phase === 'won') {
      this.djArmR.rotation.z = 0.4 + Math.abs(Math.sin(t * 3.14)) * 1.6;
      this.djArmR.rotation.x = 0;
    }
    this.bow.rotation.z = Math.sin(t * 1.2) * 0.06;
    this.bow.position.y = 9.5 + Math.sin(t * 1.6) * 0.3;
    const bs = 1 + pulse * 0.04;
    this.bow.scale.setScalar(bs);
    (this.moonHalo.material as THREE.MeshBasicMaterial).opacity = 0.2 + Math.sin(t * 0.8) * 0.06;

    for (let i = 0; i < this.heartData.length; i++) {
      const hd = this.heartData[i];
      this.dummy.position.set(hd.x, hd.y + Math.sin(t * 1.8 + hd.ph) * 0.5, hd.z);
      this.dummy.rotation.set(0, t * 1.4 + hd.ph, Math.PI);
      this.dummy.scale.setScalar(hd.s * (1 + pulse * 0.12));
      this.dummy.updateMatrix();
      this.heartsInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.heartsInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.candies.length; i++) {
      const c = this.candies[i];
      c.rotation.y += dt * 0.9;
      c.rotation.x = Math.sin(t + i) * 0.2;
      c.position.y = 3.2 + Math.sin(t * 2 + i * 1.3) * 0.2;
    }

    for (let i = 0; i < this.bats.length; i++) {
      const b = this.bats[i];
      const a = t * b.sp + b.ph;
      b.obj.position.set(FLOOR_CX + Math.cos(a) * b.r, b.h + Math.sin(t * 2 + i) * 0.6, FLOOR_CZ + Math.sin(a) * b.r);
      b.obj.rotation.y = -a;
      const flap = Math.sin(t * 14 + i) * 0.7;
      b.wl.rotation.z = flap;
      b.wr.rotation.z = -flap;
    }
  }

  resolveGround(playerLocal: THREE.Vector3, _velY: number, _ctx: WorldContext): WorldGroundResult {
    const halfFloor = (GRID * TILE) / 2 + 0.25;
    if (
      Math.abs(playerLocal.x - FLOOR_CX) <= halfFloor &&
      Math.abs(playerLocal.z - FLOOR_CZ) <= halfFloor
    ) {
      return { groundY: 0.08 };
    }
    const d = Math.hypot(playerLocal.x, playerLocal.z);
    if (d <= 39.5) return { groundY: 0 };
    return { groundY: null };
  }

  resolveCollisions(playerLocal: THREE.Vector3, radius: number): void {
    this.colliders.resolve(playerLocal, radius);
    clampToRadius(playerLocal, ARENA_R);
  }

  getRespawn(): THREE.Vector3 {
    return this.spawnLocal;
  }

  getHud(): WorldHudInfo {
    const bestV = this.best.get();
    const best = bestV !== null ? `🏆 ${bestV}` : undefined;
    let hearts = '';
    for (let i = 0; i < MAX_MISSES; i++) hearts += i < MAX_MISSES - this.misses ? '💖' : '🖤';
    const total = ROUNDS * STEPS_PER_ROUND;
    const stepNo = Math.min(this.round * STEPS_PER_ROUND + this.step + 1, total);
    switch (this.phase) {
      case 'idle':
        return { status: '🖤 Dans pistine hoş geldin!', best, hint: 'Başlamak için Tekrar Oyna 🎵' };
      case 'countdown': {
        const n = Math.max(1, Math.ceil(this.countdown));
        return { status: `🚦 ${n}...`, best, hint: 'Dans pistine geç! Pembe karoya basmaya hazır ol 💃' };
      }
      case 'play':
      case 'gap':
        return {
          status: `🎵 ${stepNo}/${total} • ⭐ ${this.score} • ${hearts}`,
          best,
          hint: this.targetIsPrank && this.phase === 'play' ? '✨ Altın karo! Kuromi bir şaka hazırlıyor 😈' : 'Parlayan pembe karoya bas, halka küçülmeden! 💗'
        };
      case 'won':
        return {
          status: `🎉 Kazandın! ⭐ ${this.score} puan • ⏱️ ${fmtSec(this.elapsed)}`,
          best: this.newRecord ? `🏆 YENİ: ${this.score}` : best,
          hint: `+${WIN_REWARD} yıldız kazandın! Tekrar dans etmek ister misin? 🖤`,
          finished: true
        };
      case 'failed':
        return {
          status: `💔 ${MAX_MISSES} kaçırma! ⭐ ${this.score} puan • ⏱️ ${fmtSec(this.elapsed)}`,
          best,
          hint: 'Az kaldı! Tekrar Oyna butonuna bas 💪',
          finished: true
        };
    }
  }
}
