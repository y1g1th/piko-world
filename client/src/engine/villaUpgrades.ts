import * as THREE from 'three';
import type { VillaStyleId } from './houses';

export interface VillaUpgradeAnimHandles {
  fountainDrops?: {
    mesh: THREE.InstancedMesh;
    origin: [number, number, number]; // Blender local (bx, by, bz)
    basinBz: number;
    count: number;
    maxH: number;
    spreadR: number;
  };
  fountainRipple?: THREE.Mesh;
  poolFloaties: { obj: THREE.Object3D; baseY: number; phase: number; spinSpeed: number }[];
  jacuzziBubbles?: {
    mesh: THREE.InstancedMesh;
    cx: number;
    cy: number;
    baseZ: number;
    seeds: [number, number, number][]; // [offsetX, offsetY, phase]
  };
  aquariumFish: {
    obj: THREE.Object3D;
    baseX: number;
    baseY: number;
    baseZ: number;
    ampX: number;
    speed: number;
    phase: number;
  }[];
  firepitFlame?: THREE.Object3D;
  neonPulseMats: THREE.MeshStandardMaterial[];
}

const tmpDummy = new THREE.Object3D();

// Exact Blender-local (bx, by, bz) -> Three.js local (bx, bz, -by)
const bPos = (bx: number, by: number, bz: number): [number, number, number] => [bx, bz, -by];

function makeMat(
  name: string,
  color: string,
  rough = 0.42,
  metal = 0.0,
  emissive?: string,
  emissiveIntensity = 0,
  alpha = 1
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: rough,
    metalness: metal,
    transparent: alpha < 1,
    opacity: alpha,
    depthWrite: alpha >= 1
  });
  m.name = name;
  if (emissive) {
    m.emissive = new THREE.Color(emissive);
    m.emissiveIntensity = emissiveIntensity;
  }
  return m;
}

function addBox(
  parent: THREE.Object3D,
  name: string,
  bx: number,
  by: number,
  bz: number,
  sx: number,
  sy: number,
  sz: number,
  mat: THREE.Material,
  castShadow = false,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sz, sy), mat);
  m.name = name;
  m.position.set(...bPos(bx, by, bz));
  m.rotation.set(rx, rz, -ry);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addCyl(
  parent: THREE.Object3D,
  name: string,
  bx: number,
  by: number,
  bz: number,
  rTop: number,
  rBot: number,
  h: number,
  mat: THREE.Material,
  seg = 12,
  castShadow = false
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
  m.name = name;
  m.position.set(...bPos(bx, by, bz));
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addSph(
  parent: THREE.Object3D,
  name: string,
  bx: number,
  by: number,
  bz: number,
  r: number,
  mat: THREE.Material,
  scale: [number, number, number] = [1, 1, 1]
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat);
  m.name = name;
  m.position.set(...bPos(bx, by, bz));
  m.scale.set(scale[0], scale[2], scale[1]);
  parent.add(m);
  return m;
}

function createStarGeo(outerR: number, innerR: number, depth: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.center();
  return geo;
}

function createHeartGeo(size: number, depth: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -size * 0.65);
  s.bezierCurveTo(size * 0.9, -size * 0.1, size * 0.95, size * 0.72, 0, size * 0.32);
  s.bezierCurveTo(-size * 0.95, size * 0.72, -size * 0.9, -size * 0.1, 0, -size * 0.65);
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  geo.center();
  return geo;
}

function buildFairyLightStrand(
  root: THREE.Object3D,
  prefix: string,
  p1: [number, number, number],
  p2: [number, number, number],
  sag: number,
  count: number,
  palette: string[],
  emissiveHex: string
) {
  const g = new THREE.Group();
  g.name = `${prefix}Group`;

  const linePts: THREE.Vector3[] = [];
  const bulbMat = makeMat(`Mat_Glow_Fairy_${prefix}`, '#ffffff', 0.25, 0, emissiveHex, 0.95);
  const bulbInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 7, 6), bulbMat, count);
  bulbInst.name = `${prefix}Bulbs`;
  bulbInst.castShadow = false;

  const col = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const t = count <= 1 ? 0.5 : i / (count - 1);
    const bx = p1[0] + (p2[0] - p1[0]) * t;
    const by = p1[1] + (p2[1] - p1[1]) * t;
    const bz = p1[2] + (p2[2] - p1[2]) * t - 4 * sag * t * (1 - t);
    const [tx, ty, tz] = bPos(bx, by, bz);
    linePts.push(new THREE.Vector3(tx, ty + 0.03, tz));

    tmpDummy.position.set(tx, ty, tz);
    tmpDummy.rotation.set(0, 0, 0);
    tmpDummy.scale.setScalar(1);
    tmpDummy.updateMatrix();
    bulbInst.setMatrixAt(i, tmpDummy.matrix);
    col.set(palette[i % palette.length]);
    bulbInst.setColorAt(i, col);
  }
  bulbInst.instanceMatrix.needsUpdate = true;
  if (bulbInst.instanceColor) bulbInst.instanceColor.needsUpdate = true;

  const cord = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(linePts),
    new THREE.LineBasicMaterial({ color: '#3b3228' })
  );
  cord.name = `${prefix}Cord`;
  g.add(cord, bulbInst);
  root.add(g);
}

function buildNeonCanvasSign(
  root: THREE.Object3D,
  name: string,
  bx: number,
  by: number,
  bz: number,
  w: number,
  h: number,
  rotY: number,
  frameHex: string,
  drawFn: (ctx: CanvasRenderingContext2D, cw: number, ch: number) => void,
  neonPulseMats?: THREE.MeshStandardMaterial[]
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(...bPos(bx, by, bz));
  g.rotation.y = rotY;

  const frameMat = makeMat(`Mat_LED_NeonFrame_${name}`, frameHex, 0.2, 0, frameHex, 1.35);
  if (neonPulseMats) neonPulseMats.push(frameMat);
  const backMat = makeMat(`Mat_DarkBack_${name}`, '#1b1630', 0.45);

  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.09), frameMat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h + 0.04, 0.11), backMat);
  g.add(frame, back);

  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  drawFn(c.getContext('2d')!, 512, 192);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const faceMat = new THREE.MeshStandardMaterial({
    map: tex,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: tex,
    emissiveIntensity: 1.05,
    roughness: 0.22
  });
  faceMat.name = `Mat_LED_NeonSign_${name}`;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), faceMat);
  face.position.z = 0.062;
  g.add(face);
  root.add(g);
  return g;
}

function buildHollywoodVanity(
  root: THREE.Object3D,
  prefix: string,
  bx: number,
  by: number,
  bz: number,
  rotY: number,
  theme: 'gold' | 'galakxy' | 'craftsman' | 'mansion'
) {
  const g = new THREE.Group();
  g.name = `${prefix}Group`;
  g.position.set(...bPos(bx, by, bz));
  g.rotation.y = rotY;

  const isKromi = theme === 'galakxy';
  const deskHex = isKromi ? '#231934' : theme === 'craftsman' ? '#fff5f8' : '#fffaf0';
  const trimHex = isKromi ? '#ff5da2' : theme === 'craftsman' ? '#ffb3d1' : '#ffd24c';
  const stoolHex = isKromi ? '#c084fc' : theme === 'mansion' ? '#e11d48' : '#ff85b3';

  const deskMat = makeMat(`${prefix}DeskMat`, deskHex, 0.32);
  const trimMat = makeMat(`${prefix}TrimMat`, trimHex, 0.26, theme === 'gold' || theme === 'mansion' ? 0.45 : 0.1);
  const mirrorMat = makeMat(`${prefix}MirrorMat`, '#dbeafe', 0.06, 0.55);
  const bulbMat = makeMat(`Mat_Glow_Vanity_${prefix}`, '#fffbeb', 0.15, 0, isKromi ? '#ff85c8' : '#ffd875', 1.35);
  const stoolMat = makeMat(`${prefix}StoolMat`, stoolHex, 0.52);

  // Vanity Table (local +Z faces the player sitting at vanity!)
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.1, 0.62), deskMat);
  top.position.set(0, 0.76, 0);
  const drawer = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.22, 0.54), trimMat);
  drawer.position.set(0, 0.62, 0.02);
  g.add(top, drawer);
  for (const lx of [-0.64, 0.64]) {
    for (const lz of [-0.22, 0.22]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.028, 0.72, 8), trimMat);
      leg.position.set(lx, 0.36, lz);
      g.add(leg);
    }
  }

  // Hollywood Mirror + 10 Glowing Bulbs
  const mFrame = new THREE.Mesh(new THREE.BoxGeometry(1.24, 1.0, 0.08), trimMat);
  mFrame.position.set(0, 1.34, -0.24);
  const mGlass = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.84, 0.09), mirrorMat);
  mGlass.position.set(0, 1.34, -0.23);
  g.add(mFrame, mGlass);

  const bulbPos: [number, number][] = [
    [-0.56, 0.96],
    [-0.56, 1.24],
    [-0.56, 1.52],
    [-0.42, 1.78],
    [-0.14, 1.78],
    [0.14, 1.78],
    [0.42, 1.78],
    [0.56, 1.52],
    [0.56, 1.24],
    [0.56, 0.96]
  ];
  for (const [ux, uy] of bulbPos) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.044, 7, 6), bulbMat);
    b.position.set(ux, uy, -0.18);
    g.add(b);
  }

  // Kuromi Jester Ears on Galakxy Vanity Mirror!
  if (isKromi) {
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.36, 6), deskMat);
      ear.position.set(sx * 0.42, 1.98, -0.24);
      ear.rotation.z = sx * -0.28;
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), trimMat);
      pom.position.set(sx * 0.48, 2.15, -0.24);
      g.add(ear, pom);
    }
  }

  // Tabletop Perfume Bottle & Brush Cup
  const perfume = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.16, 10), makeMat(`${prefix}Perf`, '#ff7eb6', 0.15));
  perfume.position.set(-0.46, 0.89, 0.04);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), trimMat);
  cap.position.set(-0.46, 1.0, 0.04);
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.14, 10), makeMat(`${prefix}Cup`, '#c084fc', 0.35));
  cup.position.set(0.46, 0.88, 0.04);
  g.add(perfume, cap, cup);

  // Plush Round Stool in front
  const stoolSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 0.16, 14), stoolMat);
  stoolSeat.position.set(0, 0.46, 0.64);
  const stoolPed = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.18, 0.38, 10), trimMat);
  stoolPed.position.set(0, 0.2, 0.64);
  g.add(stoolSeat, stoolPed);

  root.add(g);
}

function buildAnimatedFountainJets(
  root: THREE.Object3D,
  prefix: string,
  fx: number,
  fy: number,
  topBz: number,
  basinBz: number,
  handles: VillaUpgradeAnimHandles
) {
  const dropMat = makeMat(`Mat_Glow_Fountain_${prefix}`, '#e0f7ff', 0.1, 0, '#7dd3fc', 0.72, 0.88);
  const count = 24;
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.058, 0), dropMat, count);
  mesh.name = `${prefix}Drops`;
  mesh.castShadow = false;
  root.add(mesh);

  const ripple = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.74, 20),
    new THREE.MeshBasicMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  );
  ripple.name = `${prefix}Ripple`;
  ripple.rotation.x = -Math.PI / 2;
  ripple.position.set(...bPos(fx, fy, basinBz + 0.04));
  root.add(ripple);

  handles.fountainDrops = {
    mesh,
    origin: [fx, fy, topBz],
    basinBz,
    count,
    maxH: 0.55,
    spreadR: 1.05
  };
  handles.fountainRipple = ripple;
}

function buildJacuzziBubbles(
  root: THREE.Object3D,
  prefix: string,
  cx: number,
  cy: number,
  waterBz: number,
  tintHex: string,
  handles: VillaUpgradeAnimHandles
) {
  const count = 14;
  const bMat = makeMat(`${prefix}Mat`, tintHex, 0.12, 0.1, tintHex, 0.45, 0.76);
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), bMat, count);
  mesh.name = `${prefix}Bubbles`;
  mesh.castShadow = false;
  root.add(mesh);

  const seeds: [number, number, number][] = [];
  for (let i = 0; i < count; i++) {
    const ox = ((i * 37) % 100 / 100 - 0.5) * 1.65;
    const oy = ((i * 61) % 100 / 100 - 0.5) * 1.15;
    seeds.push([ox, oy, (i / count) * Math.PI * 2]);
  }
  handles.jacuzziBubbles = { mesh, cx, cy, baseZ: waterBz, seeds };
}

function buildPoolDonutFloatie(root: THREE.Object3D, name: string, bx: number, by: number, bz: number, handles: VillaUpgradeAnimHandles) {
  const g = new THREE.Group();
  g.name = name;
  const [tx, ty, tz] = bPos(bx, by, bz);
  g.position.set(tx, ty, tz);

  const dough = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.18, 10, 20), makeMat(`${name}_Dough`, '#f5c37a', 0.34));
  dough.rotation.x = Math.PI / 2;
  const icing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.16, 10, 20), makeMat(`${name}_Icing`, '#ff6fb5', 0.18));
  icing.rotation.x = Math.PI / 2;
  icing.position.y = 0.05;
  g.add(dough, icing);

  const sprCols = ['#fde047', '#38bdf8', '#4ade80', '#ffffff', '#c084fc'];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.035), makeMat(`${name}_Sp${i}`, sprCols[i % sprCols.length], 0.3));
    sp.position.set(Math.cos(a) * 0.46, 0.21, Math.sin(a) * 0.46);
    sp.rotation.y = a + 0.5;
    g.add(sp);
  }
  root.add(g);
  handles.poolFloaties.push({ obj: g, baseY: ty, phase: 0.4, spinSpeed: 0.28 });
}

function buildPoolFlamingoFloatie(root: THREE.Object3D, name: string, bx: number, by: number, bz: number, handles: VillaUpgradeAnimHandles) {
  const g = new THREE.Group();
  g.name = name;
  const [tx, ty, tz] = bPos(bx, by, bz);
  g.position.set(tx, ty, tz);

  const pinkMat = makeMat(`${name}_Pink`, '#ff5da2', 0.2, 0.05);
  const goldMat = makeMat(`${name}_Gold`, '#ffd24c', 0.25, 0.5);
  const body = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.17, 10, 20), pinkMat);
  body.rotation.x = Math.PI / 2;
  g.add(body);
  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), pinkMat);
    wing.scale.set(0.85, 0.65, 1.5);
    wing.position.set(sx * 0.44, 0.12, 0);
    g.add(wing);
  }
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.085, 0.54, 8), pinkMat);
  neck.position.set(0, 0.32, 0.42);
  neck.rotation.x = 0.2;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), pinkMat);
  head.position.set(0, 0.6, 0.46);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 6), makeMat(`${name}_Beak`, '#1e293b', 0.35));
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.58, 0.6);
  const miniCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.07, 6), goldMat);
  miniCrown.position.set(0, 0.74, 0.46);
  g.add(neck, head, beak, miniCrown);
  root.add(g);
  handles.poolFloaties.push({ obj: g, baseY: ty, phase: 2.2, spinSpeed: -0.2 });
}

function buildPoolStarFloatie(root: THREE.Object3D, name: string, bx: number, by: number, bz: number, hex: string, handles: VillaUpgradeAnimHandles) {
  const g = new THREE.Group();
  g.name = name;
  const [tx, ty, tz] = bPos(bx, by, bz);
  g.position.set(tx, ty, tz);
  const starMesh = new THREE.Mesh(createStarGeo(0.72, 0.36, 0.2), makeMat(`Mat_LED_${name}`, hex, 0.22, 0.08, hex, 0.4));
  starMesh.rotation.x = Math.PI / 2;
  g.add(starMesh);
  root.add(g);
  handles.poolFloaties.push({ obj: g, baseY: ty, phase: 1.1, spinSpeed: 0.35 });
}

function buildStripedPoolUmbrella(root: THREE.Object3D, name: string, bx: number, by: number, bz: number, c1: string, c2: string) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(...bPos(bx, by, bz));

  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? c1 : c2;
    ctx.fillRect(i * 16, 0, 16, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.45, 8), makeMat(`${name}_Pole`, '#ffd24c', 0.28, 0.55));
  pole.position.y = 1.22;
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.45, 0.46, 12), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.48 }));
  canopy.position.y = 2.42;
  const tbl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.38, 0.06, 14), makeMat(`${name}_Tbl`, '#fffaf0', 0.3));
  tbl.position.y = 0.65;
  const cup1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.16, 8), makeMat(`${name}_C1`, '#ff7eb6', 0.2));
  cup1.position.set(-0.14, 0.76, 0.05);
  const cup2 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.16, 8), makeMat(`${name}_C2`, '#38bdf8', 0.2));
  cup2.position.set(0.14, 0.76, -0.05);
  g.add(pole, canopy, tbl, cup1, cup2);
  root.add(g);
}

function buildFlowerbed(
  root: THREE.Object3D,
  name: string,
  cx: number,
  cy: number,
  bz: number,
  shape: 'heart' | 'rect',
  rimHex: string,
  flowerColors: string[]
) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(...bPos(cx, cy, bz));

  const rimMat = makeMat(`${name}_Rim`, rimHex, 0.35);
  const bushMat = makeMat(`${name}_Bush`, '#22c55e', 0.68);
  if (shape === 'heart') {
    const base = new THREE.Mesh(createHeartGeo(1.08, 0.24), rimMat);
    base.rotation.x = Math.PI / 2;
    base.position.y = 0.12;
    const hedge = new THREE.Mesh(createHeartGeo(0.92, 0.22), bushMat);
    hedge.rotation.x = Math.PI / 2;
    hedge.position.y = 0.26;
    g.add(base, hedge);
  } else {
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.24, 0.95), rimMat);
    base.position.y = 0.12;
    const hedge = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.26, 0.72), bushMat);
    hedge.position.y = 0.28;
    g.add(base, hedge);
  }

  const count = 16;
  const fInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 7, 6), new THREE.MeshStandardMaterial({ roughness: 0.45 }), count);
  const col = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const fx = shape === 'heart' ? Math.cos((i / count) * Math.PI * 2) * (0.25 + (i % 3) * 0.18) : -0.82 + (i % 8) * 0.23;
    const fz = shape === 'heart' ? Math.sin((i / count) * Math.PI * 2) * (0.25 + (i % 3) * 0.16) : i < 8 ? -0.18 : 0.18;
    tmpDummy.position.set(fx, 0.43 + (i % 2) * 0.05, fz);
    tmpDummy.rotation.set(0, 0, 0);
    tmpDummy.scale.setScalar(0.85 + (i % 3) * 0.18);
    tmpDummy.updateMatrix();
    fInst.setMatrixAt(i, tmpDummy.matrix);
    col.set(flowerColors[i % flowerColors.length]);
    fInst.setColorAt(i, col);
  }
  fInst.instanceMatrix.needsUpdate = true;
  if (fInst.instanceColor) fInst.instanceColor.needsUpdate = true;
  g.add(fInst);
  root.add(g);
}

function buildDoubleFrenchDoors(root: THREE.Object3D, theme: 'craftsman' | 'mansion') {
  const isMansion = theme === 'mansion';
  const doorBx = isMansion ? 0 : -1.8;
  const doorBy = isMansion ? -4.25 : -3.9;
  const floorBz = isMansion ? 0.4 : 0.595;
  const halfSpan = isMansion ? 1.26 : 1.15;
  const leafW = isMansion ? 1.22 : 1.12;
  const leafH = isMansion ? 2.6 : 2.48;
  const portalW = halfSpan * 2 + 0.34;
  const portalTopBz = floorBz + leafH + 0.16;

  const frameMat = makeMat(`DoorFrame_${theme}`, isMansion ? '#ffd24c' : '#fff5f8', 0.28, isMansion ? 0.45 : 0.05);
  const leafMat = makeMat(`DoorLeaf_${theme}`, isMansion ? '#fffaf0' : '#ffc8dd', 0.34);
  const trimMat = makeMat(`DoorTrim_${theme}`, isMansion ? '#c81d4e' : '#ffffff', 0.38);
  const glassMat = makeMat(`Mat_WinGlass_Door_${theme}`, '#93c5fd', 0.08, 0.12, '#ffcf7a', 0.18, 0.78);
  const handleMat = makeMat(`DoorHandle_${theme}`, '#ffd24c', 0.22, 0.65);

  // Decorative arched portal header frame flush with the actual front wall
  addBox(root, `PortalTop_${theme}`, doorBx, doorBy - 0.02, portalTopBz, portalW, 0.34, 0.24, frameMat);
  addBox(root, `PortalL_${theme}`, doorBx - (halfSpan + 0.1), doorBy - 0.02, floorBz + leafH / 2 + 0.05, 0.18, 0.34, leafH + 0.15, frameMat);
  addBox(root, `PortalR_${theme}`, doorBx + (halfSpan + 0.1), doorBy - 0.02, floorBz + leafH / 2 + 0.05, 0.18, 0.34, leafH + 0.15, frameMat);

  const doorL = new THREE.Group();
  doorL.name = 'Interactive_FrontDoorL';
  doorL.position.set(...bPos(doorBx - halfSpan, doorBy, floorBz));
  root.add(doorL);
  addBox(doorL, 'DoorL_Leaf', leafW / 2, 0, leafH / 2, leafW, 0.14, leafH, leafMat);
  addBox(doorL, 'DoorL_Glass', leafW / 2, 0, leafH * 0.6, leafW * 0.68, 0.17, leafH * 0.56, glassMat);
  addBox(doorL, 'DoorL_Trim', leafW / 2, 0, leafH * 0.22, leafW * 0.72, 0.17, leafH * 0.2, trimMat);
  addCyl(doorL, 'DoorL_Handle', leafW - 0.12, -0.1, leafH * 0.47, 0.035, 0.035, 0.28, handleMat, 8);

  const doorR = new THREE.Group();
  doorR.name = 'Interactive_FrontDoorR';
  doorR.position.set(...bPos(doorBx + halfSpan, doorBy, floorBz));
  root.add(doorR);
  addBox(doorR, 'DoorR_Leaf', -leafW / 2, 0, leafH / 2, leafW, 0.14, leafH, leafMat);
  addBox(doorR, 'DoorR_Glass', -leafW / 2, 0, leafH * 0.6, leafW * 0.68, 0.17, leafH * 0.56, glassMat);
  addBox(doorR, 'DoorR_Trim', -leafW / 2, 0, leafH * 0.22, leafW * 0.72, 0.17, leafH * 0.2, trimMat);
  addCyl(doorR, 'DoorR_Handle', -(leafW - 0.12), -0.1, leafH * 0.47, 0.035, 0.035, 0.28, handleMat, 8);
}

// =========================================================================
// STYLE 1: ALTIN MALİKÂNE (2K)
// =========================================================================
function enhanceGoldVilla(root: THREE.Group, isPlayerVilla: boolean, handles: VillaUpgradeAnimHandles) {
  const mGold = makeMat('Mat_GoldTrim_Up', '#ffd24c', 0.24, 0.42, '#f59e0b', 0.2);
  const mGlow = makeMat('Mat_Glow_GoldUp', '#fff4c2', 0.2, 0, '#ffd24c', 1.2);
  const mBlush = makeMat('Mat_BlushWall_Up', '#ffd6e8', 0.45);

  // Exterior Crown Parapet Trim + 7 Golden Spire Finials + Star Crest
  addBox(root, 'TopRoofCutaway_GoldParapetF', 0, -7.25, 8.38, 15.9, 0.32, 0.12, mGold);
  addBox(root, 'TopRoofCutaway_GoldParapetL', -7.82, -0.78, 8.38, 0.32, 13.1, 0.12, mGold);
  addBox(root, 'TopRoofCutaway_GoldParapetR', 7.82, -0.78, 8.38, 0.32, 13.1, 0.12, mGold);
  [-7.2, -4.8, -2.4, 0, 2.4, 4.8, 7.2].forEach((fx, i) => {
    addBox(root, `TopRoofCutaway_FinBase_${i}`, fx, -7.25, 8.5, 0.28, 0.28, 0.16, mGold);
    addSph(root, `TopRoofCutaway_FinOrb_${i}`, fx, -7.25, 8.76, 0.15, i === 3 ? mGlow : mGold);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.36, 8), mGold);
    spire.name = `TopRoofCutaway_FinSpire_${i}`;
    spire.position.set(...bPos(fx, -7.25, 9.04));
    root.add(spire);
  });

  // Warm Champagne-Gold Fairy String Lights across Lower Portico & 2F Rear Balcony
  buildFairyLightStrand(root, 'Floor2Cutaway_GoldFairyF_', [-7.2, -7.32, 3.66], [7.2, -7.32, 3.66], 0.22, 24, ['#fff4d2', '#ffd24c', '#ffb8dc'], '#ffbe4f');
  buildFairyLightStrand(root, 'Floor2Cutaway_GoldFairyB_', [-5.3, 8.3, 5.2], [3.7, 8.3, 5.2], 0.22, 18, ['#fff4d2', '#ffb8dc'], '#ffbe4f');

  // Animated Sparkling Courtyard Fountain Jets + 2 Pink/Gold Heart Flowerbeds
  buildAnimatedFountainJets(root, 'GoldFountain_', -5.2, -8.6, 2.42, 0.48, handles);
  buildFlowerbed(root, 'Gold_HeartBedL', -2.75, -8.45, 0.04, 'heart', '#ffd24c', ['#ff6fb5', '#ffd24c', '#fff0f6', '#ff85c0']);
  buildFlowerbed(root, 'Gold_HeartBedR', 2.75, -8.45, 0.04, 'heart', '#ffd24c', ['#ff6fb5', '#ffd24c', '#fff0f6', '#ff85c0']);

  // Backyard Pool Floaties (Pink Sprinkled Donut + Crowned Pink Flamingo) + Striped Umbrella!
  buildPoolDonutFloatie(root, 'Gold_PoolDonut', -1.65, 11.2, 0.3, handles);
  buildPoolFlamingoFloatie(root, 'Gold_PoolFlamingo', 3.35, 10.55, 0.3, handles);
  buildStripedPoolUmbrella(root, 'Gold_PoolUmbrella', -5.5, 11.35, 0.34, '#ff6fb5', '#ffffff');

  if (!isPlayerVilla) return;

  // 2F Interior Upgrades: Blush Wainscoting, Princess Art, Hollywood Vanity Mirror & Animated Jacuzzi Bubbles!
  addBox(root, 'Floor2Cutaway_WainscotW', -7.17, -0.3, 4.42, 0.06, 9.8, 1.05, mBlush);
  addBox(root, 'Floor2Cutaway_WainscotRailW', -7.14, -0.3, 4.96, 0.08, 9.8, 0.07, mGold);
  addBox(root, 'Floor2Cutaway_WainscotF', 0, -5.17, 4.42, 14.1, 0.06, 1.05, mBlush);
  addBox(root, 'Floor2Cutaway_WainscotRailF', 0, -5.14, 4.96, 14.1, 0.08, 0.07, mGold);

  buildNeonCanvasSign(
    root,
    'Floor2Cutaway_GoldPrincessArt',
    -7.12,
    0.0,
    5.88,
    1.8,
    0.95,
    Math.PI / 2,
    '#ffd24c',
    (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#fdf2f8');
      g.addColorStop(1, '#fef9c3');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#db2777';
      ctx.font = '800 44px Fredoka, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('👑 PRENSES SÜİTİ 💖', w / 2, 112);
    }
  );

  buildHollywoodVanity(root, 'Floor2Cutaway_GoldVanity_', -6.78, -1.15, 3.87, Math.PI / 2, 'gold');
  buildJacuzziBubbles(root, 'Floor2Cutaway_GoldBubbles_', -5.65, 4.15, 4.64, '#e0f7ff', handles);
}

// =========================================================================
// STYLE 2: GALAKXY KROMİ (2K) — @Nehirlovesdaisy PK XD Hero House!
// =========================================================================
function enhanceGalakxyVilla(root: THREE.Group, isPlayerVilla: boolean, handles: VillaUpgradeAnimHandles) {
  const mPinkNeon = makeMat('Mat_LED_KromiPink', '#ff4fd8', 0.18, 0, '#ff3ea5', 1.55);
  const mPurpNeon = makeMat('Mat_LED_KromiPurp', '#c084fc', 0.18, 0, '#a855f7', 1.45);
  const mLilac = makeMat('Mat_KromiLilac', '#d8b4fe', 0.36);
  const mDark = makeMat('Mat_KromiDark', '#1e1b2e', 0.38);
  const mCotton = makeMat('Mat_KromiCotton', '#fbcfe8', 0.4);
  handles.neonPulseMats.push(mPinkNeon, mPurpNeon);

  // Exterior Glowing Hot-Pink & Electric-Purple Neon Roofline & Balcony Strips!
  addBox(root, 'TopRoofCutaway_KromiNeonF', 0, -5.65, 7.66, 15.6, 0.12, 0.12, mPinkNeon);
  addBox(root, 'TopRoofCutaway_KromiNeonB', 0, 5.65, 7.66, 15.6, 0.12, 0.12, mPurpNeon);
  addBox(root, 'TopRoofCutaway_KromiNeonL', -7.75, 0, 7.66, 0.12, 11.4, 0.12, mPurpNeon);
  addBox(root, 'TopRoofCutaway_KromiNeonR', 7.75, 0, 7.66, 0.12, 11.4, 0.12, mPurpNeon);
  addBox(root, 'Floor2Cutaway_KromiBalcNeon', 0, -7.25, 3.84, 15.1, 0.12, 0.1, mPinkNeon);
  addBox(root, 'F1_KromiPorchNeon', 0, -5.62, 3.6, 15.1, 0.1, 0.1, mPurpNeon);

  // Scalloped Cute Pastel Roof & Porch Trim
  for (let i = 0; i < 15; i++) {
    const sx = -7.0 + i * 1.0;
    addSph(root, `TopRoofCutaway_Scallop_${i}`, sx, -5.68, 7.45, 0.28, i % 2 === 0 ? mCotton : mLilac, [1.2, 0.35, 0.75]);
    addSph(root, `F1_KromiScallop_${i}`, sx, -5.65, 3.46, 0.24, i % 2 === 0 ? mLilac : mCotton, [1.2, 0.35, 0.7]);
  }

  // Glowing "💜 KROMİ VİLLA ✨" Neon Marquee Sign cleanly in front of rooftop jester pearl!
  const signG = buildNeonCanvasSign(
    root,
    'TopRoofCutaway_KromiSign',
    0,
    -6.45,
    8.55,
    4.6,
    1.22,
    0,
    '#ff4fd8',
    (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#2e1065');
      g.addColorStop(0.5, '#4c1d95');
      g.addColorStop(1, '#2e1065');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fdf4ff';
      ctx.font = '800 52px Fredoka, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('💜 KROMİ VİLLA ✨', w / 2, 118);
    },
    handles.neonPulseMats
  );
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.55, 6), mDark);
    ear.position.set(sx * 2.0, 0.85, 0);
    ear.rotation.z = sx * -0.3;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), mPinkNeon);
    pom.position.set(sx * 2.1, 1.12, 0);
    signG.add(ear, pom);
  }

  // Glowing 3D Floating Stars & Hearts on Front Facade
  for (const [fx, fz, col] of [
    [-5.8, 5.8, '#ff4fd8'],
    [5.8, 5.8, '#fde047'],
    [-5.8, 2.9, '#c084fc'],
    [5.8, 2.9, '#ff4fd8']
  ] as [number, number, string][]) {
    const star = new THREE.Mesh(createStarGeo(0.32, 0.15, 0.08), makeMat(`Mat_LED_FacStar_${fx}_${fz}`, col, 0.2, 0, col, 1.35));
    star.name = `Floor2Cutaway_FacStar_${fx}_${fz}`;
    star.position.set(...bPos(fx, -5.66, fz));
    root.add(star);
  }

  // 2F Balcony Pastel Lounge Chairs + Hanging Neon Fairy Lights!
  for (const lx of [-4.2, 4.2]) {
    addBox(root, `Floor2Cutaway_KromiChairBase_${lx}`, lx, -6.35, 4.18, 1.1, 0.92, 0.34, mDark);
    addBox(root, `Floor2Cutaway_KromiChairCush_${lx}`, lx, -6.35, 4.4, 0.96, 0.82, 0.16, mCotton);
    addBox(root, `Floor2Cutaway_KromiChairBack_${lx}`, lx, -5.92, 4.78, 1.04, 0.22, 0.72, mLilac);
    const heartCush = new THREE.Mesh(createHeartGeo(0.24, 0.1), mPinkNeon);
    heartCush.name = `Floor2Cutaway_KromiHeartCush_${lx}`;
    heartCush.position.set(...bPos(lx, -6.12, 4.72));
    root.add(heartCush);
  }
  buildFairyLightStrand(root, 'TopRoofCutaway_KromiFairyF_', [-7.2, -7.15, 7.2], [7.2, -7.15, 7.2], 0.26, 26, ['#ff4fd8', '#c084fc', '#fde68a'], '#ff4fd8');
  buildFairyLightStrand(root, 'Floor2Cutaway_KromiFairyB_', [-5.3, 8.2, 5.4], [3.7, 8.2, 5.4], 0.28, 18, ['#ff4fd8', '#c084fc', '#38bdf8'], '#e879f9');

  // Pastel Checkerboard Stepping Stones + Lilac/Pink Flowerbeds + Backyard Star Pool Floatie
  const tileMats = [mLilac, mCotton, mDark];
  for (let row = 0; row < 4; row++) {
    for (let c = -1; c <= 1; c++) {
      addBox(root, `KromiTile_${row}_${c}`, c * 0.72, -9.2 + row * 0.72, 0.032, 0.62, 0.62, 0.04, tileMats[(row + c + 3) % 3]);
    }
  }
  buildFlowerbed(root, 'Kromi_BedL', -4.5, -7.8, 0.04, 'heart', '#c084fc', ['#ff4fd8', '#c084fc', '#fbcfe8', '#fde047']);
  buildFlowerbed(root, 'Kromi_BedR', 4.5, -7.8, 0.04, 'heart', '#ff4fd8', ['#c084fc', '#ff4fd8', '#fbcfe8', '#38bdf8']);
  buildPoolStarFloatie(root, 'Galakxy_PoolStar', -1.65, 11.2, 0.3, '#c084fc', handles);
  buildPoolDonutFloatie(root, 'Galakxy_PoolDonut', 3.25, 10.65, 0.3, handles);
  buildStripedPoolUmbrella(root, 'Galakxy_PoolUmbrella', -5.5, 11.35, 0.34, '#a855f7', '#fbcfe8');

  if (!isPlayerVilla) return;

  // 1F Interior: Kawaii Neon Wall Signs, Pastel Cake & Boba Treats, Fluffy Star & Heart Rugs!
  buildNeonCanvasSign(
    root,
    'F1_KromiNeonMoon',
    -7.12,
    -1.85,
    2.45,
    1.7,
    0.85,
    Math.PI / 2,
    '#c084fc',
    (ctx, w, h) => {
      ctx.fillStyle = '#1e1038';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f5d0fe';
      ctx.font = '800 50px Fredoka, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🌙✨ SWEET GOTH', w / 2, 116);
    },
    handles.neonPulseMats
  );
  buildNeonCanvasSign(
    root,
    'F1_KromiNeonGalakxy',
    0,
    5.12,
    2.88,
    2.8,
    0.72,
    Math.PI,
    '#ff4fd8',
    (ctx, w, h) => {
      ctx.fillStyle = '#2e1065';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ff99e5';
      ctx.font = '800 54px Fredoka, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('✨ GALAKXY 💜', w / 2, 120);
    },
    handles.neonPulseMats
  );

  // Pastel Cake Stand + 2 Kawaii Boba Cups + 3 Candy Jars on Kitchen Island & Counter
  addCyl(root, 'F1_KromiCakePed', 3.9, -1.85, 1.46, 0.24, 0.14, 0.16, mCotton, 12);
  addCyl(root, 'F1_KromiCakeTier1', 3.9, -1.85, 1.66, 0.28, 0.28, 0.24, mLilac, 14);
  addCyl(root, 'F1_KromiCakeTier2', 3.9, -1.85, 1.86, 0.19, 0.19, 0.18, mPinkNeon, 14);
  addSph(root, 'F1_KromiCakeCherry', 3.9, -1.85, 2.0, 0.06, makeMat('Mat_Cherry', '#ef4444', 0.2));
  for (const [bx, by, col] of [
    [3.85, -2.72, '#c084fc'],
    [4.22, -2.92, '#ff7eb6']
  ] as [number, number, string][]) {
    addCyl(root, `F1_BobaCup_${bx}`, bx, by, 1.5, 0.085, 0.065, 0.24, makeMat(`Mat_Boba_${bx}`, col, 0.18, 0, undefined, 0, 0.85), 10);
    addCyl(root, `F1_BobaStraw_${bx}`, bx, by, 1.68, 0.014, 0.014, 0.18, mDark, 6);
  }
  [-1.15, -1.85, -2.55].forEach((jy, i) => {
    addCyl(root, `F1_CandyJar_${i}`, 6.32, jy, 1.52, 0.11, 0.11, 0.24, i % 2 === 0 ? mCotton : mLilac, 10);
    addSph(root, `F1_CandyLid_${i}`, 6.32, jy, 1.66, 0.09, mDark);
  });

  // 1F Fluffy Star & Heart Rugs
  const starRug = new THREE.Mesh(createStarGeo(1.75, 0.88, 0.025), mLilac);
  starRug.name = 'F1_KromiStarRug';
  starRug.rotation.x = Math.PI / 2;
  starRug.position.set(...bPos(-4.35, -0.2, 0.432));
  const heartRug = new THREE.Mesh(createHeartGeo(1.05, 0.025), mCotton);
  heartRug.name = 'F1_KromiHeartRug';
  heartRug.rotation.x = Math.PI / 2;
  heartRug.position.set(...bPos(0, -3.65, 0.432));
  root.add(starRug, heartRug);

  // 2F Interior: Kuromi Hollywood Vanity (on open 2F north wall, clear of BedFrame!) + Streamer Ring Light + Neon Bubbly Jacuzzi!
  buildHollywoodVanity(root, 'Floor2Cutaway_KromiVanity_', -0.3, -4.85, 3.87, Math.PI, 'galakxy');

  // Streamer Ring Light beside Gamer Desk
  const rlG = new THREE.Group();
  rlG.name = 'Floor2Cutaway_KromiRingLight';
  rlG.position.set(...bPos(-6.05, 2.75, 3.87));
  const rlPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.5, 8), mDark);
  rlPole.position.y = 0.75;
  const rlRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.034, 8, 20), makeMat('Mat_Glow_RingLight', '#ffffff', 0.12, 0, '#ff85d8', 1.75));
  rlRing.position.y = 1.62;
  rlRing.rotation.y = Math.PI / 3;
  rlG.add(rlPole, rlRing);
  root.add(rlG);

  addBox(root, 'Floor2Cutaway_KromiJacNeon', -5.65, 4.15, 4.66, 2.48, 1.92, 0.08, mPinkNeon);
  buildJacuzziBubbles(root, 'Floor2Cutaway_KromiBubbles_', -5.65, 4.15, 4.64, '#f5d0fe', handles);
}

// =========================================================================
// STYLE 3: MODERN VİLLA (2K) — LA Quiet-Luxury Aesthetic
// =========================================================================
function enhanceModernVilla(root: THREE.Group, isPlayerVilla: boolean, handles: VillaUpgradeAnimHandles) {
  const mOak = makeMat('Mat_WarmOak', '#c8945c', 0.52);
  const mSlate = makeMat('Mat_ModSlate', '#334155', 0.42);
  const mGlow = makeMat('Mat_Glow_ModWarm', '#fff4d4', 0.2, 0, '#ffd275', 1.25);
  const mCream = makeMat('Mat_ModCream', '#faf6ef', 0.38);

  // Exterior Warm Oak Accent Louvers + Recessed Soffit LEDs
  for (let i = 0; i < 4; i++) {
    addBox(root, `ModOakL_${i}`, -2.55 + i * 0.22, -5.58, 2.1, 0.1, 0.14, 3.2, mOak);
    addBox(root, `ModOakR_${i}`, 1.88 + i * 0.22, -5.58, 2.1, 0.1, 0.14, 3.2, mOak);
  }
  [-5.6, -2.8, 0, 2.8, 5.6].forEach((sx, i) => {
    addCyl(root, `ModSoffit1_${i}`, sx, -5.75, 3.55, 0.12, 0.12, 0.05, mGlow, 10);
    addCyl(root, `TopRoofCutaway_ModSoffit2_${i}`, sx, -6.75, 7.34, 0.12, 0.12, 0.05, mGlow, 10);
  });

  // 4 Lush Sculpted Palm Trees!
  const trunkMat = makeMat('Mat_PalmTrunk', '#8c6239', 0.78);
  const frondMat = makeMat('Mat_PalmFrond', '#16a34a', 0.62);
  [
    [-6.5, -8.5, 0],
    [6.5, -8.5, 0],
    [-6.6, 13.6, 0.34],
    [6.6, 13.6, 0.34]
  ].forEach(([px, py, pz], idx) => {
    const pg = new THREE.Group();
    pg.name = `Modern_Palm_${idx}`;
    pg.position.set(...bPos(px, py, pz));
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 4.2, 8), trunkMat);
    trunk.position.y = 2.1;
    trunk.castShadow = true;
    pg.add(trunk);
    for (let f = 0; f < 7; f++) {
      const a = (f / 7) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 1.85), frondMat);
      frond.position.set(Math.sin(a) * 0.9, 4.15, Math.cos(a) * 0.9);
      frond.rotation.set(0.38, a, 0);
      pg.add(frond);
    }
    root.add(pg);
  });

  // 6 Glowing Garden Bollards flanking Driveway
  for (const bx of [-2.45, 2.45]) {
    for (const by of [-9.0, -7.6, -6.2]) {
      addCyl(root, `ModBollard_${bx}_${by}`, bx, by, 0.34, 0.1, 0.11, 0.68, mSlate, 10);
      addCyl(root, `ModBollardGlow_${bx}_${by}`, bx, by, 0.72, 0.095, 0.095, 0.12, mGlow, 10);
    }
  }

  // 2F Balcony Resort Loungers + Umbrella + Animated Tabletop Firepit!
  for (const [lx, ly] of [
    [-4.4, 6.25],
    [3.05, 6.45]
  ]) {
    addBox(root, `Floor2Cutaway_ModLounger_${lx}`, lx, ly, 4.12, 0.88, 1.75, 0.26, mOak);
    addBox(root, `Floor2Cutaway_ModCush_${lx}`, lx, ly, 4.3, 0.8, 1.65, 0.12, mCream);
  }
  addCyl(root, 'Floor2Cutaway_FirepitBase', -1.35, 7.25, 4.14, 0.54, 0.46, 0.46, mSlate, 14);
  const fpFlame = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.38, 8), makeMat('Mat_Glow_Fire_Mod', '#ff8c42', 0.2, 0, '#ff6200', 1.9));
  fpFlame.name = 'Floor2Cutaway_FirepitFlame';
  fpFlame.position.set(...bPos(-1.35, 7.25, 4.55));
  root.add(fpFlame);
  handles.firepitFlame = fpFlame;

  // Backyard Pool Floaties & Cream Umbrella
  buildPoolFlamingoFloatie(root, 'Modern_PoolFlamingo', -1.65, 11.2, 0.3, handles);
  buildStripedPoolUmbrella(root, 'Modern_PoolUmbrella', -5.5, 11.35, 0.34, '#38bdf8', '#ffffff');

  if (!isPlayerVilla) return;

  // 1F Modern Triptych Wall Art (East Wall)
  [0.65, 1.65, 2.65].forEach((ay, idx) => {
    buildNeonCanvasSign(
      root,
      `F1_ModTriptych_${idx}`,
      7.14,
      ay,
      2.15,
      0.78,
      1.18,
      -Math.PI / 2,
      '#1e293b',
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, idx === 1 ? '#fde68a' : '#bae6fd');
        g.addColorStop(0.55, '#fda4af');
        g.addColorStop(1, '#0284c7');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.beginPath();
        ctx.arc(w * (0.25 + idx * 0.25), h * 0.35, 45, 0, Math.PI * 2);
        ctx.fill();
      }
    );
  });

  // 1F Glowing Blue Wall Aquarium with 5 Swimming Tropical Fish (Back-West Wall)!
  const aqG = new THREE.Group();
  aqG.name = 'F1_ModernAquarium';
  const [ax, ay, az] = bPos(-4.5, 5.06, 1.95);
  aqG.position.set(ax, ay, az);
  const aqFrame = new THREE.Mesh(new THREE.BoxGeometry(2.72, 1.24, 0.38), mSlate);
  const aqWater = new THREE.Mesh(
    new THREE.BoxGeometry(2.5, 1.04, 0.32),
    makeMat('Mat_Glow_Aquarium', '#0ea5e9', 0.1, 0, '#0284c7', 0.85, 0.82)
  );
  aqWater.position.z = 0.05;
  aqG.add(aqFrame, aqWater);
  const fishCols = ['#ff6b00', '#facc15', '#ff5d9e', '#38bdf8', '#4ade80'];
  fishCols.forEach((fc, i) => {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), makeMat(`Mat_Fish_${i}`, fc, 0.3));
    f.scale.set(1.5, 0.85, 0.55);
    const fy = -0.3 + i * 0.15;
    f.position.set(0, fy, 0.1);
    aqG.add(f);
    handles.aquariumFish.push({ obj: f, baseX: 0, baseY: fy, baseZ: 0.1, ampX: 0.92, speed: 0.75 + i * 0.18, phase: i * 1.3 });
  });
  root.add(aqG);

  // 1F Living Room Throw Pillows + Laptop & Boba on Coffee Table
  [
    [-1.1, '#86efac'],
    [-0.2, '#fda4af'],
    [0.7, '#fcd34d']
  ].forEach(([py, col], i) => {
    addBox(root, `F1_ModPillow_${i}`, -3.1, py as number, 1.02, 0.24, 0.42, 0.36, makeMat(`Mat_Pil_${i}`, col as string, 0.65));
  });
  addBox(root, 'F1_ModLaptopBase', -4.6, -0.35, 0.73, 0.42, 0.32, 0.03, mSlate);
  addBox(root, 'F1_ModLaptopScr', -4.78, -0.35, 0.88, 0.03, 0.3, 0.28, makeMat('Mat_Glow_Lap', '#38bdf8', 0.15, 0, '#0ea5e9', 0.95));

  // 2F Walk-In Closet Backlit Mirror Wall (on open 2F north wall, clear of BedFrame, facing +by!) + Brass Globe Pendants!
  addBox(root, 'Floor2Cutaway_ModClosetCab', -0.3, -4.85, 5.05, 2.4, 0.48, 2.35, mOak);
  addBox(root, 'Floor2Cutaway_ModClosetMir', -0.3, -4.59, 5.07, 1.15, 0.06, 2.15, makeMat('Mat_ModMir', '#dbeafe', 0.06, 0.6));
  addBox(root, 'Floor2Cutaway_ModClosetLED', -0.3, -4.61, 6.17, 2.25, 0.08, 0.06, mGlow);
  for (const py of [-1.85, -2.85]) {
    addSph(root, `Floor2Cutaway_ModPend_${py}`, 3.9, py, 2.75, 0.2, mGlow);
  }
  addSph(root, 'TopRoofCutaway_ModPend2F', -2.2, -0.8, 6.82, 0.32, mGlow);
  buildJacuzziBubbles(root, 'Floor2Cutaway_ModBubbles_', -5.65, 4.15, 4.64, '#bae6fd', handles);
}

// =========================================================================
// STYLE 4: COQUETTE BANLİYÖ EVİ (`craftsman`) — Full Walk-In Cozy Dream Home!
// =========================================================================
function enhanceCraftsmanVilla(root: THREE.Group, isPlayerVilla: boolean, _handles: VillaUpgradeAnimHandles) {
  const mBlush = makeMat('Mat_CoqBlush', '#ffc8dd', 0.42);
  const mHotPink = makeMat('Mat_CoqHotPink', '#ff6fb5', 0.36);
  const mCream = makeMat('Mat_CoqCream', '#fffaf5', 0.38);
  const mWood = makeMat('Mat_CoqWood', '#deb887', 0.52);
  const mSage = makeMat('Mat_CoqSage', '#bbf7d0', 0.45);
  const mGold = makeMat('Mat_CoqGold', '#ffd24c', 0.28, 0.45);
  const mGlow = makeMat('Mat_Glow_Coq', '#fff2cc', 0.2, 0, '#ffbe55', 1.25);

  // Hinged Pastel French Front Double Doors flush with Craftsman's real front wall (bx = -1.8, by = -3.9)!
  buildDoubleFrenchDoors(root, 'craftsman');

  // Exterior: Coquette Porch Swing + Blooming Flowerbeds + Warm Fairy Lights + Heart Stepping Stones aligned to front door!
  addBox(root, 'Coq_SwingSeat', -4.85, -5.25, 0.92, 1.6, 0.62, 0.16, mCream);
  addBox(root, 'Coq_SwingCush', -4.85, -5.25, 1.04, 1.5, 0.54, 0.1, mBlush);
  addBox(root, 'Coq_SwingBack', -4.85, -4.96, 1.4, 1.56, 0.16, 0.66, mCream);
  for (const sx of [-5.58, -4.12]) {
    addCyl(root, `Coq_SwingRope_${sx}`, sx, -5.15, 2.08, 0.025, 0.025, 2.15, mGold, 6);
  }
  buildFairyLightStrand(root, 'Coq_PorchFairy_', [-6.4, -5.85, 3.22], [2.8, -5.85, 3.22], 0.22, 20, ['#ffe5a8', '#ffc2d9'], '#ffbe55');
  buildFlowerbed(root, 'Coq_FrontBedL', -4.7, -7.25, 0.04, 'rect', '#ffffff', ['#ff85b3', '#fde68a', '#bae6fd', '#ffc8dd']);
  buildFlowerbed(root, 'Coq_FrontBedR', 1.1, -7.25, 0.04, 'rect', '#ffffff', ['#ffc8dd', '#bbf7d0', '#ff85b3', '#fde68a']);
  for (let i = 0; i < 4; i++) {
    const stone = new THREE.Mesh(createHeartGeo(0.42, 0.04), i % 2 === 0 ? mBlush : mCream);
    stone.name = `Coq_StepHeart_${i}`;
    stone.rotation.x = Math.PI / 2;
    stone.position.set(...bPos(-1.8, -8.8 + i * 0.72, 0.032));
    root.add(stone);
  }

  if (!isPlayerVilla) return;

  // Full Walk-In Cozy Coquette Interior — strictly inside bx ∈ [-6.4, +2.8], by ∈ [-3.5, +4.6] at bz = 0.595 (zero garage overlap!)
  const fz = 0.595;
  addBox(root, 'F1_CoqFloor', -1.8, 0.55, fz, 9.0, 8.0, 0.014, mWood);

  // Cozy Living Room (West): Interactive TV + Cottage Fireplace + Plush Sofa + Scalloped Rug
  addBox(root, 'F1_CoqTVFrame', -6.32, 0.35, fz + 1.52, 0.14, 2.2, 1.24, mBlush);
  const tvScr = new THREE.Mesh(new THREE.PlaneGeometry(1.98, 1.04), mCream);
  tvScr.name = 'Interactive_TVScreen';
  tvScr.position.set(...bPos(-6.22, 0.35, fz + 1.52));
  tvScr.rotation.y = Math.PI / 2;
  root.add(tvScr);

  addBox(root, 'F1_CoqFireplace', -6.1, -1.75, fz + 0.46, 0.6, 1.45, 0.92, mCream);
  addBox(root, 'F1_CoqFireTrim', -5.78, -1.75, fz + 0.96, 0.16, 1.58, 0.12, mBlush);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.4, 8), makeMat('Mat_Glow_Fire_Coq', '#ff7a14', 0.25, 0, '#ff6200', 1.9));
  flame.name = 'Interactive_FireFlame';
  flame.position.set(...bPos(-5.98, -1.75, fz + 0.34));
  root.add(flame);

  addCyl(root, 'F1_CoqRug', -4.55, 0.15, fz + 0.014, 1.55, 1.55, 0.02, mBlush, 24);
  addBox(root, 'F1_CoqSofaBase', -3.48, 0.15, fz + 0.26, 0.94, 2.5, 0.5, mCream);
  addBox(root, 'F1_CoqSofaBack', -3.08, 0.15, fz + 0.68, 0.24, 2.5, 0.6, mBlush);
  addCyl(root, 'F1_CoqCoffeeTbl', -4.75, 0.15, fz + 0.2, 0.58, 0.52, 0.1, mCream, 16);

  // Pastel Kitchen (East side of living area, cleanly inside bx <= 2.8, zero overlap with Garage_Body!)
  addBox(root, 'F1_CoqFridgeBody', 2.32, -2.85, fz + 1.075, 0.92, 0.96, 2.15, mBlush);
  const fridgeDoor = new THREE.Group();
  fridgeDoor.name = 'Interactive_FridgeDoor';
  fridgeDoor.position.set(...bPos(1.86, -2.4, fz));
  root.add(fridgeDoor);
  addBox(fridgeDoor, 'CoqFridge_Panel', 0, -0.45, 1.06, 0.1, 0.9, 2.1, mBlush);
  addBox(fridgeDoor, 'CoqFridge_Handle', -0.08, -0.8, 1.15, 0.06, 0.06, 0.8, mGold);
  addBox(root, 'F1_CoqCounter', 2.32, -0.65, fz + 0.45, 0.92, 2.75, 0.9, mSage);
  addBox(root, 'F1_CoqIsland', 0.35, -0.75, fz + 0.45, 1.05, 2.15, 0.9, mCream);
  addCyl(root, 'F1_CoqCake', 0.35, -0.75, fz + 1.02, 0.24, 0.24, 0.22, mHotPink, 14);

  // Dreamy 4-Poster Canopy Bed (Back-West) + Hollywood Vanity (Back-East, facing into room!)
  addBox(root, 'F1_CoqBedBase', -4.95, 3.55, fz + 0.21, 2.0, 1.85, 0.42, mCream);
  addBox(root, 'F1_CoqBedQuilt', -4.95, 3.42, fz + 0.49, 1.9, 1.5, 0.2, mBlush);
  for (const px of [-5.9, -4.0]) {
    for (const py of [2.68, 4.42]) {
      addCyl(root, `F1_CoqPost_${px}_${py}`, px, py, fz + 1.12, 0.045, 0.045, 2.24, mGold, 8);
    }
  }
  addBox(root, 'F1_CoqCanopyTop', -4.95, 3.55, fz + 2.24, 2.05, 1.9, 0.14, mBlush);
  buildHollywoodVanity(root, 'F1_CoqVanity_', 1.45, 4.2, fz, 0, 'craftsman');
  addSph(root, 'TopRoofCutaway_CoqChandelier', -1.8, 0.55, 3.35, 0.34, mGlow);
}

// =========================================================================
// STYLE 5: KRALİYET MALİKÂNESİ (`mansion`) — Royal Walk-In Luxury Palace!
// =========================================================================
function enhanceMansionVilla(root: THREE.Group, isPlayerVilla: boolean, handles: VillaUpgradeAnimHandles) {
  const mGold = makeMat('Mat_ManGold', '#ffd24c', 0.24, 0.48, '#f59e0b', 0.2);
  const mCrimson = makeMat('Mat_ManCrimson', '#c81d4e', 0.56);
  const mMarble = makeMat('Mat_ManMarble', '#fffaf2', 0.3);
  const mGlow = makeMat('Mat_Glow_Man', '#fff4cc', 0.18, 0, '#ffd24c', 1.3);

  // Hinged Princess-Gold & Crimson French Front Double Doors!
  buildDoubleFrenchDoors(root, 'mansion');

  // Exterior: Spiral Golden Fairy Lights wrapped onto the 2 real atrium columns (cx = [-2.2, 2.2], by = -5.2)!
  const bulbMat = makeMat('Mat_Glow_Fairy_Mansion', '#fff4d2', 0.2, 0, '#ffbe4f', 1.15);
  const colXs = [-2.2, 2.2];
  const bulbsPerCol = 16;
  const colFairy = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 6, 6), bulbMat, colXs.length * bulbsPerCol);
  colFairy.name = 'TopRoofCutaway_Mansion_ColFairy';
  let bi = 0;
  for (const cx of colXs) {
    for (let k = 0; k < bulbsPerCol; k++) {
      const t = k / (bulbsPerCol - 1);
      const ang = t * Math.PI * 6;
      const [tx, ty, tz] = bPos(cx + Math.cos(ang) * 0.36, -5.2 + Math.sin(ang) * 0.36, 0.65 + t * 2.85);
      tmpDummy.position.set(tx, ty, tz);
      tmpDummy.rotation.set(0, 0, 0);
      tmpDummy.scale.setScalar(1);
      tmpDummy.updateMatrix();
      colFairy.setMatrixAt(bi++, tmpDummy.matrix);
    }
  }
  colFairy.instanceMatrix.needsUpdate = true;
  root.add(colFairy);

  for (const [ux, uy] of [
    [-2.5, -6.9],
    [2.5, -6.9],
    [-6.6, -7.2],
    [6.6, -7.2]
  ]) {
    addCyl(root, `ManUrn_${ux}`, ux, uy, 0.42, 0.42, 0.28, 0.72, mMarble, 10);
    addCyl(root, `ManUrnRim_${ux}`, ux, uy, 0.8, 0.46, 0.44, 0.08, mGold, 10);
    addSph(root, `ManUrnRoses_${ux}`, ux, uy, 1.05, 0.38, mCrimson);
  }

  // Grand Animated Courtyard Fountain (-5.0, -8.7)
  addCyl(root, 'ManFountain_Basin', -5.0, -8.7, 0.26, 1.45, 1.45, 0.52, mMarble, 10);
  addCyl(root, 'ManFountain_Rim', -5.0, -8.7, 0.54, 1.52, 1.52, 0.08, mGold, 10);
  addCyl(root, 'ManFountain_Water', -5.0, -8.7, 0.46, 1.32, 1.32, 0.06, makeMat('Mat_ManPool', '#38bdf8', 0.1, 0.05, '#0284c7', 0.35, 0.82), 16);
  addCyl(root, 'ManFountain_Stem', -5.0, -8.7, 1.28, 0.2, 0.26, 1.65, mGold, 10);
  addSph(root, 'ManFountain_Top', -5.0, -8.7, 2.28, 0.2, mGlow);
  buildAnimatedFountainJets(root, 'MansionFountain_', -5.0, -8.7, 2.34, 0.48, handles);

  // Royal Red-Velvet Entry Runner (cleanly outside front wall by = -4.25)
  addBox(root, 'Man_EntryCarpet', 0, -5.55, 0.18, 2.3, 2.2, 0.04, mCrimson);

  if (!isPlayerVilla) return;

  // Full Royal Walk-In Interior (pulled cleanly inside by >= -3.9 so nothing protrudes outside facade!)
  addBox(root, 'F1_ManFloor', 0, 0.6, 0.412, 13.8, 9.0, 0.02, mMarble);
  addBox(root, 'F1_ManRoyalRunner', 0, 0.25, 0.424, 2.35, 8.0, 0.015, mCrimson);
  addBox(root, 'F1_ManRunnerTrimL', -1.22, 0.25, 0.426, 0.12, 8.0, 0.018, mGold);
  addBox(root, 'F1_ManRunnerTrimR', 1.22, 0.25, 0.426, 0.12, 8.0, 0.018, mGold);

  // Velvet Lounge + Interactive Baroque Smart TV + Royal Marble Fireplace
  addBox(root, 'F1_ManTVFrame', -7.02, 0.15, 1.95, 0.14, 2.4, 1.32, mGold);
  const tvScr = new THREE.Mesh(new THREE.PlaneGeometry(2.16, 1.1), mMarble);
  tvScr.name = 'Interactive_TVScreen';
  tvScr.position.set(...bPos(-6.92, 0.15, 1.95));
  tvScr.rotation.y = Math.PI / 2;
  root.add(tvScr);

  addBox(root, 'F1_ManFireplace', -6.82, -1.85, 0.88, 0.72, 1.55, 0.96, mMarble);
  addBox(root, 'F1_ManFireGold', -6.48, -1.85, 1.38, 0.16, 1.68, 0.12, mGold);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 8), makeMat('Mat_Glow_Fire_Man', '#ff7a14', 0.25, 0, '#ff6200', 1.9));
  flame.name = 'Interactive_FireFlame';
  flame.position.set(...bPos(-6.7, -1.85, 0.76));
  root.add(flame);

  addBox(root, 'F1_ManSofaBase', -3.25, -0.2, 0.68, 1.1, 3.1, 0.52, mCrimson);
  addBox(root, 'F1_ManSofaBack', -2.78, -0.2, 1.12, 0.28, 3.1, 0.66, mCrimson);
  addBox(root, 'F1_ManSofaTrim', -2.76, -0.2, 1.48, 0.3, 3.15, 0.08, mGold);
  addBox(root, 'F1_ManCoffeeTbl', -4.6, -0.2, 0.62, 0.95, 1.8, 0.14, mMarble);

  // Royal Banquet Pantry + Interactive Fridge pulled inside by >= -3.9 (zero GF_PillarFR clipping!)
  addBox(root, 'F1_ManFridgeBody', 6.42, -3.3, 1.48, 0.92, 0.96, 2.15, mMarble);
  const fridgeDoor = new THREE.Group();
  fridgeDoor.name = 'Interactive_FridgeDoor';
  fridgeDoor.position.set(...bPos(5.96, -2.85, 0.4));
  root.add(fridgeDoor);
  addBox(fridgeDoor, 'ManFridge_Panel', 0, -0.45, 1.06, 0.1, 0.9, 2.1, mMarble);
  addBox(fridgeDoor, 'ManFridge_Handle', -0.08, -0.8, 1.15, 0.06, 0.06, 0.85, mGold);
  addBox(root, 'F1_ManBuffet', 6.42, -1.1, 0.86, 0.92, 2.8, 0.92, mMarble);
  addBox(root, 'F1_ManIsland', 3.9, -1.85, 0.86, 1.25, 2.6, 0.92, mMarble);
  addCyl(root, 'F1_ManCake1', 3.9, -1.85, 1.44, 0.32, 0.32, 0.2, mGold, 14);
  addCyl(root, 'F1_ManCake2', 3.9, -1.85, 1.66, 0.22, 0.22, 0.2, mCrimson, 14);

  // Princess Canopy Bed (Back-West) + Royal Hollywood Vanity (Back-East, facing into room!) + Glowing Star Candelabras!
  addBox(root, 'F1_ManBedBase', -4.6, 3.65, 0.64, 2.15, 1.95, 0.44, mGold);
  addBox(root, 'F1_ManBedQuilt', -4.6, 3.5, 0.94, 2.02, 1.55, 0.22, mCrimson);
  for (const px of [-5.62, -3.58]) {
    for (const py of [2.7, 4.6]) {
      addCyl(root, `F1_ManPost_${px}_${py}`, px, py, 1.58, 0.05, 0.05, 2.3, mGold, 8);
    }
  }
  addBox(root, 'F1_ManCanopy', -4.6, 3.65, 2.72, 2.2, 2.0, 0.16, mCrimson);
  buildHollywoodVanity(root, 'F1_ManVanity_', 5.05, 4.45, 0.42, 0, 'mansion');

  for (const cx of [-2.15, 2.15]) {
    addCyl(root, `F1_ManCandStem_${cx}`, cx, 4.55, 1.2, 0.05, 0.18, 1.55, mGold, 10);
    const starTop = new THREE.Mesh(createStarGeo(0.28, 0.13, 0.08), mGlow);
    starTop.name = `F1_ManCandStar_${cx}`;
    starTop.position.set(...bPos(cx, 4.55, 2.14));
    root.add(starTop);
  }
  addSph(root, 'TopRoofCutaway_ManChandelier', 0, 0, 3.45, 0.42, mGlow);
}

// =========================================================================
// PUBLIC ENTRYPOINTS
// =========================================================================
export function applyVillaUpgrades(
  style: VillaStyleId,
  root: THREE.Group,
  isPlayerVilla: boolean
): VillaUpgradeAnimHandles {
  const handles: VillaUpgradeAnimHandles = {
    poolFloaties: [],
    aquariumFish: [],
    neonPulseMats: []
  };

  if (style === 'gold') enhanceGoldVilla(root, isPlayerVilla, handles);
  else if (style === 'galakxy') enhanceGalakxyVilla(root, isPlayerVilla, handles);
  else if (style === 'modern') enhanceModernVilla(root, isPlayerVilla, handles);
  else if (style === 'craftsman') enhanceCraftsmanVilla(root, isPlayerVilla, handles);
  else if (style === 'mansion') enhanceMansionVilla(root, isPlayerVilla, handles);

  return handles;
}

export function updateVillaUpgrades(
  handles: VillaUpgradeAnimHandles | null,
  dt: number,
  animTime: number,
  nightFactor: number
): void {
  if (!handles) return;

  // 1. Bobbing & Gently Spinning Pool Floaties
  for (const fl of handles.poolFloaties) {
    const t = animTime + fl.phase;
    fl.obj.position.y = fl.baseY + Math.sin(t * 2.1) * 0.045;
    fl.obj.rotation.x = Math.sin(t * 1.6) * 0.055;
    fl.obj.rotation.z = Math.cos(t * 1.4) * 0.055;
    fl.obj.rotation.y += dt * fl.spinSpeed;
  }

  // 2. Sparkling Animated Courtyard Fountain Water Jets
  if (handles.fountainDrops) {
    const fd = handles.fountainDrops;
    const arms = 6;
    const perArm = Math.floor(fd.count / arms);
    let idx = 0;
    const [ox, oy, oz] = bPos(fd.origin[0], fd.origin[1], fd.origin[2]);
    const basinY = fd.basinBz;
    for (let a = 0; a < arms; a++) {
      const ang = (a / arms) * Math.PI * 2 + animTime * 0.28;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      for (let k = 0; k < perArm; k++) {
        const u = (animTime * 1.05 + k / perArm + a * 0.13) % 1;
        const rad = 0.08 + u * fd.spreadR;
        const drop = oy - basinY;
        const y = oy + 4 * fd.maxH * u * (1 - u) - drop * u * u;
        const sc = 0.65 + Math.sin(u * Math.PI) * 0.65;
        tmpDummy.position.set(ox + ca * rad, Math.max(basinY, y), oz + sa * rad);
        tmpDummy.rotation.set(0, 0, 0);
        tmpDummy.scale.setScalar(sc);
        tmpDummy.updateMatrix();
        fd.mesh.setMatrixAt(idx++, tmpDummy.matrix);
      }
    }
    fd.mesh.instanceMatrix.needsUpdate = true;
  }
  if (handles.fountainRipple) {
    const cyc = (animTime * 0.85) % 1;
    const sc = 0.72 + cyc * 0.85;
    handles.fountainRipple.scale.set(sc, sc, 1);
    (handles.fountainRipple.material as THREE.MeshBasicMaterial).opacity = Math.sin(cyc * Math.PI) * 0.45;
  }

  // 3. Rising Iridescent Jacuzzi Bubbles
  if (handles.jacuzziBubbles) {
    const jb = handles.jacuzziBubbles;
    for (let i = 0; i < jb.seeds.length; i++) {
      const [ox, oy, ph] = jb.seeds[i];
      const u = (animTime * 0.6 + ph / (Math.PI * 2)) % 1;
      const bx = jb.cx + ox + Math.sin(animTime * 2.5 + ph) * 0.06;
      const by = jb.cy + oy + Math.cos(animTime * 2.2 + ph) * 0.06;
      const bz = jb.baseZ + u * 0.52;
      const [tx, ty, tz] = bPos(bx, by, bz);
      tmpDummy.position.set(tx, ty, tz);
      tmpDummy.rotation.set(0, 0, 0);
      tmpDummy.scale.setScalar(Math.sin(u * Math.PI) * 1.1);
      tmpDummy.updateMatrix();
      jb.mesh.setMatrixAt(i, tmpDummy.matrix);
    }
    jb.mesh.instanceMatrix.needsUpdate = true;
  }

  // 4. Swimming Modern Villa Aquarium Fish
  for (const fish of handles.aquariumFish) {
    const s = Math.sin(animTime * fish.speed + fish.phase);
    const c = Math.cos(animTime * fish.speed + fish.phase);
    fish.obj.position.x = fish.baseX + s * fish.ampX;
    fish.obj.position.y = fish.baseY + Math.sin(animTime * 2.4 + fish.phase) * 0.05;
    fish.obj.rotation.y = c >= 0 ? 0 : Math.PI;
  }

  // 5. Flickering Modern Balcony Firepit Flame
  if (handles.firepitFlame) {
    handles.firepitFlame.scale.set(1, 0.88 + Math.sin(animTime * 13) * 0.18, 1);
  }

  // 6. Gentle Neon Pulse
  const pulse = Math.sin(animTime * 3.0) * 0.18;
  for (const m of handles.neonPulseMats) {
    m.emissiveIntensity = 0.65 + nightFactor * 1.35 + pulse;
  }
}
