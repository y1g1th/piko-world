import * as THREE from 'three';

/** Shared procedural toolkit for portal worlds (60 FPS friendly, zero texture downloads). */

export function mat(
  color: string,
  opts: { rough?: number; metal?: number; emissive?: string; ei?: number; opacity?: number; side?: THREE.Side; name?: string } = {}
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.rough ?? 0.5,
    metalness: opts.metal ?? 0.02,
    transparent: opts.opacity !== undefined && opts.opacity < 1,
    opacity: opts.opacity ?? 1,
    depthWrite: opts.opacity === undefined || opts.opacity >= 1,
    side: opts.side ?? THREE.FrontSide
  });
  if (opts.emissive) {
    m.emissive = new THREE.Color(opts.emissive);
    m.emissiveIntensity = opts.ei ?? 0.8;
  }
  if (opts.name) m.name = opts.name;
  return m;
}

export function mesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  castShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Huge gradient sky sphere that ignores fog — gives every world its own magical sky. */
export function addBackdrop(parent: THREE.Object3D, top: string, bottom: string, radius = 170): THREE.Mesh {
  const geo = new THREE.SphereGeometry(radius, 24, 16);
  const cTop = new THREE.Color(top);
  const cBot = new THREE.Color(bottom);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp(pos.getY(i) / radius * 0.5 + 0.5, 0, 1);
    tmp.copy(cBot).lerp(cTop, Math.pow(t, 0.8));
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  m.renderOrder = -5;
  m.frustumCulled = false;
  parent.add(m);
  return m;
}

/** Flat round island ground with a decorative rim. Returns the top Y (0). */
export function addIslandGround(parent: THREE.Object3D, radius: number, topColor: string, rimColor: string): THREE.Mesh {
  const top = mesh(parent, new THREE.CylinderGeometry(radius, radius * 0.96, 1.2, 48), mat(topColor, { rough: 0.85 }), 0, -0.6, 0, false);
  mesh(parent, new THREE.CylinderGeometry(radius * 0.96, radius * 0.55, 6, 48), mat(rimColor, { rough: 0.9 }), 0, -4.2, 0, false);
  return top;
}

export function createStarGeo(outerR: number, innerR: number, depth: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: depth * 0.25, bevelSize: depth * 0.2, bevelSegments: 2 });
  geo.center();
  return geo;
}

export function createHeartGeo(size: number, depth: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -size * 0.65);
  s.bezierCurveTo(size * 0.9, -size * 0.1, size * 0.95, size * 0.72, 0, size * 0.32);
  s.bezierCurveTo(-size * 0.95, size * 0.72, -size * 0.9, -size * 0.1, 0, -size * 0.65);
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: depth * 0.3, bevelSize: depth * 0.25, bevelSegments: 2 });
  geo.center();
  return geo;
}

/** Simple circular solid colliders (trees, pillars, rocks). */
export class CircleColliders {
  private items: { x: number; z: number; r: number; maxY: number }[] = [];
  add(x: number, z: number, r: number, maxY = 99) {
    this.items.push({ x, z, r, maxY });
  }
  resolve(p: THREE.Vector3, radius: number) {
    for (const c of this.items) {
      if (p.y > c.maxY) continue;
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      const d = Math.hypot(dx, dz);
      const min = c.r + radius;
      if (d < min && d > 0.0001) {
        p.x = c.x + (dx / d) * min;
        p.z = c.z + (dz / d) * min;
      }
    }
  }
}

/** Keeps the player inside a circular arena. */
export function clampToRadius(p: THREE.Vector3, r: number) {
  const d = Math.hypot(p.x, p.z);
  if (d > r) {
    p.x = (p.x / d) * r;
    p.z = (p.z / d) * r;
  }
}

/** Persistent per-world best record (time = lower is better, score = higher is better). */
export class BestRecord {
  constructor(private key: string, private lowerIsBetter: boolean) {}
  get(): number | null {
    try {
      const v = localStorage.getItem(`piko_world_best_${this.key}`);
      if (v === null) return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    } catch {
      return null;
    }
  }
  /** Returns true if this is a new record. */
  submit(v: number): boolean {
    const prev = this.get();
    const better = prev === null || (this.lowerIsBetter ? v < prev : v > prev);
    if (better) {
      try {
        localStorage.setItem(`piko_world_best_${this.key}`, String(Number(v.toFixed(2))));
      } catch {
        // ignore
      }
    }
    return better;
  }
}

/** Spinning, bobbing collectible items (candies, stars, shells...). */
export class CollectibleField {
  public items: { obj: THREE.Object3D; base: THREE.Vector3; taken: boolean; phase: number }[] = [];
  constructor(private parent: THREE.Object3D) {}
  add(obj: THREE.Object3D, x: number, y: number, z: number) {
    obj.position.set(x, y, z);
    this.parent.add(obj);
    this.items.push({ obj, base: new THREE.Vector3(x, y, z), taken: false, phase: Math.random() * 6 });
  }
  reset() {
    for (const it of this.items) {
      it.taken = false;
      it.obj.visible = true;
    }
  }
  get takenCount() {
    return this.items.filter((i) => i.taken).length;
  }
  /** Animates and returns newly collected items this frame. */
  update(dt: number, t: number, player: THREE.Vector3, pickRadius = 1.35): THREE.Vector3[] {
    const got: THREE.Vector3[] = [];
    for (const it of this.items) {
      if (it.taken) continue;
      it.obj.rotation.y += dt * 2.4;
      it.obj.position.y = it.base.y + Math.sin(t * 3 + it.phase) * 0.22;
      const dx = player.x - it.base.x;
      const dz = player.z - it.base.z;
      const dy = player.y + 0.9 - it.base.y;
      if (dx * dx + dz * dz < pickRadius * pickRadius && Math.abs(dy) < 1.8) {
        it.taken = true;
        it.obj.visible = false;
        got.push(it.base.clone());
      }
    }
    return got;
  }
}

/** Ordered checkpoint ring race (on foot, kart, or flight). */
export class RingRace {
  public rings: { obj: THREE.Mesh; pos: THREE.Vector3; mat: THREE.MeshStandardMaterial }[] = [];
  public next = 0;
  constructor(private parent: THREE.Object3D, private color: string, private nextColor = '#ffffff') {}
  add(x: number, y: number, z: number, rotY: number, radius = 2.4) {
    const m = mat(this.color, { emissive: this.color, ei: 0.7, rough: 0.3 });
    const ring = mesh(this.parent, new THREE.TorusGeometry(radius, 0.22, 10, 28), m, x, y, z, false);
    ring.rotation.y = rotY;
    this.rings.push({ obj: ring, pos: new THREE.Vector3(x, y, z), mat: m });
  }
  reset() {
    this.next = 0;
    this.paint();
  }
  private paint() {
    this.rings.forEach((r, i) => {
      r.obj.visible = i >= this.next;
      const c = i === this.next ? this.nextColor : this.color;
      r.mat.color.set(c);
      r.mat.emissive.set(c);
      r.mat.emissiveIntensity = i === this.next ? 1.4 : 0.5;
    });
  }
  get done() {
    return this.next >= this.rings.length;
  }
  /** Returns true when the player passes through the current target ring. */
  update(t: number, player: THREE.Vector3, passRadius = 2.6): boolean {
    const cur = this.rings[this.next];
    if (cur) {
      const s = 1 + Math.sin(t * 6) * 0.08;
      cur.obj.scale.setScalar(s);
      const dy = player.y + 1.0 - cur.pos.y;
      const dx = player.x - cur.pos.x;
      const dz = player.z - cur.pos.z;
      if (dx * dx + dz * dz + dy * dy < passRadius * passRadius) {
        cur.obj.scale.setScalar(1);
        this.next++;
        this.paint();
        return true;
      }
    }
    return false;
  }
}

/** Formats seconds as "34.2 sn". */
export const fmtSec = (s: number) => `${s.toFixed(1)} sn`;
