import * as THREE from 'three';

/**
 * Reusable Architectural Exterior & Storybook Interior Decor Builders
 * for all 5 Walk-In Buildings (Hospital, Police, Pizza Cafe, School, Mini Market).
 * Zero extra PointLights — 60 FPS web-optimized!
 */

export function addInteriorWainscoting(
  root: THREE.Group,
  w: number,
  d: number,
  facingZ: 1 | -1,
  panelColor: string,
  railColor = '#ffffff',
  panelH = 1.22
) {
  const hw = w / 2;
  const hd = d / 2;
  const inset = 0.255;
  const doorHalf = 1.82;
  const frontZ = facingZ * (hd - inset);
  const backZ = -facingZ * (hd - inset);

  const panelMat = new THREE.MeshStandardMaterial({ color: panelColor, roughness: 0.6 });
  const railMat = new THREE.MeshStandardMaterial({ color: railColor, roughness: 0.45 });

  const addRun = (cx: number, cz: number, len: number, alongX: boolean) => {
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? len : 0.06, 0.14, alongX ? 0.06 : len),
      railMat
    );
    base.position.set(cx, 0.28, cz);
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? len : 0.04, panelH, alongX ? 0.04 : len),
      panelMat
    );
    panel.position.set(cx, 0.21 + panelH / 2, cz);
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? len : 0.08, 0.09, alongX ? 0.08 : len),
      railMat
    );
    cap.position.set(cx, 0.21 + panelH + 0.04, cz);
    root.add(base, panel, cap);
  };

  // Back, West, East full runs
  addRun(0, backZ, w - 0.72, true);
  addRun(-hw + inset, 0, d - 0.72, false);
  addRun(hw - inset, 0, d - 0.72, false);

  // Front-Left & Front-Right split around sliding doorway
  const frontSideLen = hw - 0.36 - doorHalf;
  if (frontSideLen > 0.4) {
    addRun(-(doorHalf + frontSideLen / 2), frontZ, frontSideLen, true);
    addRun(doorHalf + frontSideLen / 2, frontZ, frontSideLen, true);
  }
}

export function addPottedMonstera(root: THREE.Group, lx: number, lz: number, scale = 1.0, potColor = '#d97706') {
  const g = new THREE.Group();
  g.position.set(lx, 0.21, lz);
  g.scale.setScalar(scale);

  const potMat = new THREE.MeshStandardMaterial({ color: potColor, roughness: 0.65 });
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.23, 0.46, 12), potMat);
  pot.position.y = 0.23;
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.34, 0.08, 12), potMat);
  rim.position.y = 0.46;
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.04, 10), new THREE.MeshStandardMaterial({ color: '#4a3222' }));
  soil.position.y = 0.47;
  g.add(pot, rim, soil);

  const leafA = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.58 });
  const leafB = new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.55 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.48, 6), leafA);
    stem.position.set(Math.cos(a) * 0.14, 0.65, Math.sin(a) * 0.14);
    stem.rotation.set(Math.sin(a) * 0.42, 0, -Math.cos(a) * 0.42);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.23, 8, 6), i % 2 === 0 ? leafA : leafB);
    leaf.scale.set(1.0, 0.12, 1.35);
    leaf.position.set(Math.cos(a) * 0.28, 0.85 + (i % 2) * 0.18, Math.sin(a) * 0.28);
    leaf.rotation.set(0.55, a, 0);
    g.add(stem, leaf);
  }
  root.add(g);
}

export function addAreaRug(
  root: THREE.Group,
  lx: number,
  lz: number,
  w: number,
  d: number,
  opts: { base: string; border: string; pattern?: 'stripes' | 'dots' | 'check' | 'medallion'; shape?: 'rect' | 'round' }
) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = opts.base;
  ctx.fillRect(0, 0, 256, 256);

  if (opts.pattern === 'stripes') {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let y = 24; y < 232; y += 34) ctx.fillRect(16, y, 224, 14);
  } else if (opts.pattern === 'dots') {
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (let x = 36; x <= 220; x += 38) {
      for (let y = 36; y <= 220; y += 38) {
        ctx.beginPath();
        ctx.arc(x, y, 8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (opts.pattern === 'check') {
    ctx.fillStyle = 'rgba(220,38,38,0.18)';
    for (let x = 0; x < 8; x++) {
      for (let y = 0; y < 8; y++) {
        if ((x + y) % 2 === 0) ctx.fillRect(x * 32, y * 32, 32, 32);
      }
    }
  } else if (opts.pattern === 'medallion') {
    ctx.strokeStyle = opts.border;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(128, 128, 108, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = opts.border;
    ctx.font = '700 88px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⭐', 128, 158);
  }

  if (opts.shape !== 'round') {
    ctx.strokeStyle = opts.border;
    ctx.lineWidth = 16;
    ctx.strokeRect(8, 8, 240, 240);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
  const mesh =
    opts.shape === 'round'
      ? new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 0.012, 24), mat)
      : new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), mat);
  mesh.position.set(lx, 0.216, lz);
  mesh.receiveShadow = true;
  root.add(mesh);
}

export function addWallPoster(
  root: THREE.Group,
  opts: {
    lx: number;
    ly: number;
    lz: number;
    w: number;
    h: number;
    rotY: number;
    frameColor: string;
    cw?: number;
    ch?: number;
    emissiveIntensity?: number;
    draw: (ctx: CanvasRenderingContext2D, cw: number, ch: number) => void;
  }
) {
  const g = new THREE.Group();
  g.position.set(opts.lx, opts.ly, opts.lz);
  g.rotation.y = opts.rotY;

  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(opts.w + 0.16, opts.h + 0.16, 0.07),
    new THREE.MeshStandardMaterial({ color: opts.frameColor, roughness: 0.42 })
  );
  g.add(frame);

  const cw = opts.cw ?? 384;
  const ch = opts.ch ?? 256;
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  opts.draw(c.getContext('2d')!, cw, ch);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const faceMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.42,
    ...(opts.emissiveIntensity
      ? { emissive: new THREE.Color('#ffffff'), emissiveMap: tex, emissiveIntensity: opts.emissiveIntensity }
      : {})
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(opts.w, opts.h), faceMat);
  face.position.z = 0.042;
  g.add(face);
  root.add(g);
}

export function addHangingStringLights(
  root: THREE.Group,
  x1: number,
  x2: number,
  lz: number,
  yEnds: number,
  sag: number,
  bulbCount = 9,
  bulbColor = '#fef08a'
) {
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(x1, yEnds, lz),
    new THREE.Vector3((x1 + x2) / 2, yEnds - sag, lz),
    new THREE.Vector3(x2, yEnds, lz)
  );
  const wire = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 16, 0.016, 5, false),
    new THREE.MeshBasicMaterial({ color: '#1f2937' })
  );
  root.add(wire);

  const bulbMat = new THREE.MeshStandardMaterial({
    color: bulbColor,
    emissive: '#fbbf24',
    emissiveIntensity: 1.4,
    roughness: 0.2
  });
  const p = new THREE.Vector3();
  for (let i = 0; i < bulbCount; i++) {
    const t = 0.08 + (i / Math.max(1, bulbCount - 1)) * 0.84;
    curve.getPoint(t, p);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), bulbMat);
    bulb.position.copy(p);
    bulb.position.y -= 0.08;
    root.add(bulb);
  }
}

export function addPennantBunting(root: THREE.Group, x1: number, x2: number, lz: number, yEnds: number, sag: number, count = 12) {
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(x1, yEnds, lz),
    new THREE.Vector3((x1 + x2) / 2, yEnds - sag, lz),
    new THREE.Vector3(x2, yEnds, lz)
  );
  const colors = ['#ef4444', '#facc15', '#10b981', '#38bdf8', '#ff5d9e', '#a855f7'];
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const t = 0.06 + (i / Math.max(1, count - 1)) * 0.88;
    curve.getPoint(t, p);
    const flag = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.44, 3),
      new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.5 })
    );
    flag.rotation.z = Math.PI;
    flag.position.set(p.x, p.y - 0.2, p.z);
    root.add(flag);
  }
}
