import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphalt: THREE.MeshStandardMaterial;
  sidewalk: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  brickRed: THREE.MeshStandardMaterial;
  stuccoWhite: THREE.MeshStandardMaterial;
  stuccoCream: THREE.MeshStandardMaterial;
  stuccoSlate: THREE.MeshStandardMaterial;
  checkerFloor: THREE.MeshStandardMaterial;
  hospitalTile: THREE.MeshStandardMaterial;
  policeTile: THREE.MeshStandardMaterial;
  woodFloor: THREE.MeshStandardMaterial;
  marble: THREE.MeshStandardMaterial;
  windowMat: THREE.MeshStandardMaterial;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let textureAnisotropy = 4;
const cachedTextures: THREE.CanvasTexture[] = [];

export function setTextureAnisotropy(maxAniso: number): void {
  const clamped = Math.max(1, Math.min(8, Math.round(maxAniso)));
  textureAnisotropy = clamped;
  for (let i = 0; i < cachedTextures.length; i++) {
    const tex = cachedTextures[i];
    tex.anisotropy = clamped;
    tex.needsUpdate = true;
  }
}

function makeCanvasTex(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = textureAnisotropy;
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedTextures.push(tex);
  return tex;
}

function makeDataTex(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = textureAnisotropy;
  cachedTextures.push(tex);
  return tex;
}

let cached: ProceduralTextureSet | null = null;

export function getTownTextures(): ProceduralTextureSet {
  if (cached) return cached;

  // 1. Weathered Realistic Asphalt (Color + Bump + Roughness)
  const asphaltMap = makeCanvasTex(
    256,
    (ctx, s) => {
      const rand = mulberry32(101);
      ctx.fillStyle = '#2b303a';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = 'rgba(16, 19, 25, 0.24)';
      ctx.fillRect(s * 0.16, 0, s * 0.18, s);
      ctx.fillRect(s * 0.66, 0, s * 0.18, s);
      for (let i = 0; i < 4200; i++) {
        const x = rand() * s;
        const y = rand() * s;
        const r = rand();
        const sz = r > 0.85 ? 3 : 2;
        const v = Math.floor(28 + r * 62);
        ctx.fillStyle = `rgb(${v},${v + 2},${v + 7})`;
        ctx.fillRect(x, y, sz, sz);
      }
      // Subtle sealed tar hairline cracks
      ctx.strokeStyle = 'rgba(18,21,28,0.65)';
      ctx.lineWidth = 1.5;
      for (let c = 0; c < 3; c++) {
        let cx = rand() * s;
        let cy = rand() * s;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let k = 0; k < 6; k++) {
          cx += (rand() - 0.5) * 28;
          cy += (rand() - 0.5) * 28;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    },
    6,
    6
  );

  const asphaltBump = makeDataTex(
    256,
    (ctx, s) => {
      const rand = mulberry32(101);
      ctx.fillStyle = '#888888';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 3200; i++) {
        const x = rand() * s;
        const y = rand() * s;
        const v = Math.floor(90 + rand() * 115);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    },
    6,
    6
  );

  const asphaltRough = makeDataTex(
    128,
    (ctx, s) => {
      ctx.fillStyle = 'rgb(232,232,232)';
      ctx.fillRect(0, 0, s, s);
      // Slightly smoother worn tire lanes
      ctx.fillStyle = 'rgb(168,168,168)';
      ctx.fillRect(s * 0.16, 0, s * 0.18, s);
      ctx.fillRect(s * 0.66, 0, s * 0.18, s);
    },
    6,
    6
  );

  // 2. Chamfered Architectural Sidewalk Slabs (Color + Bump + Roughness)
  const sidewalkMap = makeCanvasTex(
    256,
    (ctx, s) => {
      const rand = mulberry32(202);
      const step = s / 4;
      for (let gx = 0; gx < 4; gx++) {
        for (let gy = 0; gy < 4; gy++) {
          const delta = Math.floor((rand() - 0.5) * 14);
          ctx.fillStyle = `rgb(${210 + delta},${205 + delta},${196 + delta})`;
          ctx.fillRect(gx * step, gy * step, step, step);
          // Warm chamfer highlight on top & left
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.fillRect(gx * step + 2, gy * step + 2, step - 4, 2);
          ctx.fillRect(gx * step + 2, gy * step + 2, 2, step - 4);
          ctx.strokeStyle = '#8e887d';
          ctx.lineWidth = 3;
          ctx.strokeRect(gx * step + 1.5, gy * step + 1.5, step - 3, step - 3);
        }
      }
      for (let i = 0; i < 1200; i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.055)';
        ctx.fillRect(rand() * s, rand() * s, 2, 2);
      }
    },
    6,
    6
  );

  const sidewalkBump = makeDataTex(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#cfcfcf';
      ctx.fillRect(0, 0, s, s);
      const step = s / 4;
      ctx.strokeStyle = '#282828';
      ctx.lineWidth = 4;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(i * step, 0);
        ctx.lineTo(i * step, s);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i * step);
        ctx.lineTo(s, i * step);
        ctx.stroke();
      }
    },
    6,
    6
  );

  const sidewalkRough = makeDataTex(
    128,
    (ctx, s) => {
      ctx.fillStyle = 'rgb(196,196,196)';
      ctx.fillRect(0, 0, s, s);
      const step = s / 4;
      ctx.strokeStyle = 'rgb(238,238,238)';
      ctx.lineWidth = 3;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(i * step, 0);
        ctx.lineTo(i * step, s);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i * step);
        ctx.lineTo(s, i * step);
        ctx.stroke();
      }
    },
    6,
    6
  );

  // 3. Painterly Sunlit Park Grass with subtle mower stripes & clover flecks
  const grassMap = makeCanvasTex(
    256,
    (ctx, s) => {
      const rand = mulberry32(303);
      ctx.fillStyle = '#62b356';
      ctx.fillRect(0, 0, s, s);
      // Subtle park-mower bands
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      for (let i = 0; i < 4; i += 2) {
        ctx.fillRect((i * s) / 4, 0, s / 4, s);
      }
      const shades = ['#55a34e', '#66b858', '#78ca64', '#84d468', '#4b8f46'];
      for (let i = 0; i < 2600; i++) {
        ctx.fillStyle = shades[i % shades.length];
        ctx.fillRect(rand() * s, rand() * s, 2 + rand() * 4, 2 + rand() * 5);
      }
      // Micro clover/daisy sunlit dots
      for (let i = 0; i < 42; i++) {
        ctx.fillStyle = i % 3 === 0 ? 'rgba(255,251,235,0.55)' : 'rgba(217,249,157,0.5)';
        ctx.fillRect(rand() * s, rand() * s, 2, 2);
      }
    },
    20,
    20
  );

  const grassBump = makeDataTex(
    128,
    (ctx, s) => {
      const rand = mulberry32(303);
      ctx.fillStyle = '#707070';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 1400; i++) {
        const v = Math.floor(85 + rand() * 100);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(rand() * s, rand() * s, 2, 3);
      }
    },
    20,
    20
  );

  // 4. Synchronized Terracotta Red Brick (Color + Bump + Roughness)
  const brickMap = makeCanvasTex(
    256,
    (ctx, s) => {
      const rand = mulberry32(404);
      ctx.fillStyle = '#d6cbb8';
      ctx.fillRect(0, 0, s, s);
      const rows = 8;
      const cols = 4;
      const rh = s / rows;
      const cw = s / cols;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (cw / 2);
        for (let c = -1; c <= cols; c++) {
          const d = Math.floor((rand() - 0.5) * 30);
          const x = c * cw + offset + 2;
          const y = r * rh + 2;
          const w = cw - 4;
          const h = rh - 4;
          ctx.fillStyle = `rgb(${184 + d},${74 + Math.floor(d * 0.45)},${62 + Math.floor(d * 0.35)})`;
          ctx.fillRect(x, y, w, h);
          ctx.fillStyle = 'rgba(255,220,190,0.20)';
          ctx.fillRect(x, y, w, 2);
          ctx.fillStyle = 'rgba(60,18,12,0.26)';
          ctx.fillRect(x, y + h - 2, w, 2);
        }
      }
    },
    3,
    2
  );

  const brickBump = makeDataTex(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#262626';
      ctx.fillRect(0, 0, s, s);
      const rows = 8;
      const cols = 4;
      const rh = s / rows;
      const cw = s / cols;
      ctx.fillStyle = '#dadada';
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (cw / 2);
        for (let c = -1; c <= cols; c++) {
          ctx.fillRect(c * cw + offset + 3, r * rh + 3, cw - 6, rh - 6);
        }
      }
    },
    3,
    2
  );

  const brickRough = makeDataTex(
    256,
    (ctx, s) => {
      ctx.fillStyle = 'rgb(242,242,242)';
      ctx.fillRect(0, 0, s, s);
      const rows = 8;
      const cols = 4;
      const rh = s / rows;
      const cw = s / cols;
      ctx.fillStyle = 'rgb(192,192,192)';
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (cw / 2);
        for (let c = -1; c <= cols; c++) {
          ctx.fillRect(c * cw + offset + 3, r * rh + 3, cw - 6, rh - 6);
        }
      }
    },
    3,
    2
  );

  // 5. Architectural Stucco with shared plaster trowel bump & roughness
  const stuccoBump = makeDataTex(
    256,
    (ctx, s) => {
      const rand = mulberry32(505);
      ctx.fillStyle = '#909090';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 900; i++) {
        const v = Math.floor(110 + rand() * 75);
        ctx.strokeStyle = `rgb(${v},${v},${v})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(rand() * s, rand() * s, 6 + rand() * 10, 0, Math.PI * 0.85);
        ctx.stroke();
      }
    },
    3,
    2
  );

  const makeStucco = (baseRgb: [number, number, number], seed: number) => {
    const map = makeCanvasTex(
      256,
      (ctx, s) => {
        const rand = mulberry32(seed);
        ctx.fillStyle = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 1400; i++) {
          const d = Math.floor((rand() - 0.5) * 14);
          ctx.fillStyle = `rgb(${Math.min(255, baseRgb[0] + d)},${Math.min(255, baseRgb[1] + d)},${Math.min(255, baseRgb[2] + d)})`;
          ctx.fillRect(rand() * s, rand() * s, 4, 4);
        }
      },
      3,
      2
    );
    return new THREE.MeshStandardMaterial({
      map,
      bumpMap: stuccoBump,
      bumpScale: 0.032,
      roughness: 0.76
    });
  };

  // 6. Pizza Cafe Cream & Terracotta Checkered Floor
  const checkerMap = makeCanvasTex(
    256,
    (ctx, s) => {
      const step = s / 4;
      for (let x = 0; x < 4; x++) {
        for (let y = 0; y < 4; y++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#f6ecd9' : '#c85a48';
          ctx.fillRect(x * step, y * step, step, step);
          ctx.strokeStyle = 'rgba(0,0,0,0.08)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x * step + 1, y * step + 1, step - 2, step - 2);
        }
      }
    },
    4,
    4
  );

  // 7. Hospital Bright Clean Tile Floor
  const hospTileMap = makeCanvasTex(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#eff8fb';
      ctx.fillRect(0, 0, s, s);
      const step = s / 4;
      ctx.strokeStyle = '#cde4ec';
      ctx.lineWidth = 3;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(i * step, 0);
        ctx.lineTo(i * step, s);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i * step);
        ctx.lineTo(s, i * step);
        ctx.stroke();
      }
    },
    4,
    4
  );

  // 8. Police Slate Tile Floor
  const policeTileMap = makeCanvasTex(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(0, 0, s, s);
      const step = s / 4;
      for (let x = 0; x < 4; x++) {
        for (let y = 0; y < 4; y++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#d8e1ec' : '#c2cedd';
          ctx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
        }
      }
    },
    4,
    4
  );

  // 9. Staggered Honey-Oak Hardwood Floor (Color + Bump + Roughness)
  const woodMap = makeCanvasTex(
    256,
    (ctx, s) => {
      const rand = mulberry32(606);
      ctx.fillStyle = '#7a5130';
      ctx.fillRect(0, 0, s, s);
      const rows = 8;
      const rh = s / rows;
      for (let r = 0; r < rows; r++) {
        const d = Math.floor((rand() - 0.5) * 20);
        ctx.fillStyle = `rgb(${217 + d},${177 + d},${132 + d})`;
        ctx.fillRect(0, r * rh + 1, s, rh - 2);
        // Subtle wood grain waves
        ctx.strokeStyle = 'rgba(110, 65, 28, 0.16)';
        ctx.lineWidth = 1.2;
        for (let g = 0; g < 3; g++) {
          const gy = r * rh + 5 + g * 8;
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.bezierCurveTo(s * 0.33, gy + (rand() - 0.5) * 4, s * 0.66, gy + (rand() - 0.5) * 4, s, gy);
          ctx.stroke();
        }
        // Staggered vertical plank joint
        const jx = ((r * 83 + 40) % (s - 30)) + 15;
        ctx.fillStyle = '#7a5130';
        ctx.fillRect(jx, r * rh, 2, rh);
      }
    },
    3,
    3
  );

  const woodBump = makeDataTex(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#d2d2d2';
      ctx.fillRect(0, 0, s, s);
      const rows = 8;
      const rh = s / rows;
      ctx.fillStyle = '#282828';
      for (let r = 0; r < rows; r++) {
        ctx.fillRect(0, r * rh, s, 2);
        const jx = ((r * 83 + 40) % (s - 30)) + 15;
        ctx.fillRect(jx, r * rh, 2, rh);
      }
    },
    3,
    3
  );

  // 10. NEW Polished Carrara Marble (Town Square Plaza, Fountain, Bistro Tops)
  const marbleMap = makeCanvasTex(
    256,
    (ctx, s) => {
      const rand = mulberry32(707);
      const step = s / 2;
      for (let gx = 0; gx < 2; gx++) {
        for (let gy = 0; gy < 2; gy++) {
          const d = Math.floor((rand() - 0.5) * 8);
          ctx.fillStyle = `rgb(${245 + d},${243 + d},${237 + d})`;
          ctx.fillRect(gx * step, gy * step, step, step);
        }
      }
      // Layered mineral veins
      for (let v = 0; v < 6; v++) {
        const y0 = rand() * s;
        const y1 = rand() * s;
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, y0);
        ctx.bezierCurveTo(s * 0.35, y0 + (rand() - 0.5) * 70, s * 0.65, y1 + (rand() - 0.5) * 70, s, y1);
        ctx.stroke();

        ctx.strokeStyle = v % 3 === 0 ? 'rgba(214, 185, 140, 0.35)' : 'rgba(100, 116, 139, 0.30)';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
      // Slab grout lines
      ctx.strokeStyle = '#c4bfb4';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, s - 2, s - 2);
      ctx.beginPath();
      ctx.moveTo(step, 0);
      ctx.lineTo(step, s);
      ctx.moveTo(0, step);
      ctx.lineTo(s, step);
      ctx.stroke();
    },
    4,
    4
  );

  // 11. Architectural Mullioned Window + Warm Night Interior Glow Emissive Map
  const winMap = makeCanvasTex(128, (ctx, s) => {
    const grad = ctx.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, '#5ba9e6');
    grad.addColorStop(1, '#9cd6fa');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = 'rgba(255,255,255,0.26)';
    ctx.beginPath();
    ctx.moveTo(0, s * 0.4);
    ctx.lineTo(s * 0.55, 0);
    ctx.lineTo(s * 0.78, 0);
    ctx.lineTo(0, s * 0.65);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 7;
    ctx.strokeRect(3, 3, s - 6, s - 6);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(s / 2, 0);
    ctx.lineTo(s / 2, s);
    ctx.moveTo(0, s / 2);
    ctx.lineTo(s, s / 2);
    ctx.stroke();
  });

  const winEmissive = makeCanvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#ffd28a';
    ctx.fillRect(8, 8, s - 16, s - 16);
    ctx.fillStyle = '#d49a52';
    ctx.fillRect(8, 8, 22, s - 16);
    ctx.fillRect(s - 30, 8, 22, s - 16);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 7;
    ctx.strokeRect(3, 3, s - 6, s - 6);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(s / 2, 0);
    ctx.lineTo(s / 2, s);
    ctx.moveTo(0, s / 2);
    ctx.lineTo(s, s / 2);
    ctx.stroke();
  });

  cached = {
    asphalt: new THREE.MeshStandardMaterial({
      map: asphaltMap,
      bumpMap: asphaltBump,
      bumpScale: 0.06,
      roughnessMap: asphaltRough,
      roughness: 1.0
    }),
    sidewalk: new THREE.MeshStandardMaterial({
      map: sidewalkMap,
      bumpMap: sidewalkBump,
      bumpScale: 0.065,
      roughnessMap: sidewalkRough,
      roughness: 1.0
    }),
    grass: new THREE.MeshStandardMaterial({
      map: grassMap,
      bumpMap: grassBump,
      bumpScale: 0.04,
      roughness: 0.92
    }),
    brickRed: new THREE.MeshStandardMaterial({
      map: brickMap,
      bumpMap: brickBump,
      bumpScale: 0.11,
      roughnessMap: brickRough,
      roughness: 1.0
    }),
    stuccoWhite: makeStucco([246, 248, 252], 511),
    stuccoCream: makeStucco([252, 241, 214], 522),
    stuccoSlate: makeStucco([220, 228, 238], 533),
    checkerFloor: new THREE.MeshStandardMaterial({ map: checkerMap, roughness: 0.42 }),
    hospitalTile: new THREE.MeshStandardMaterial({ map: hospTileMap, roughness: 0.30 }),
    policeTile: new THREE.MeshStandardMaterial({ map: policeTileMap, roughness: 0.38 }),
    woodFloor: new THREE.MeshStandardMaterial({
      map: woodMap,
      bumpMap: woodBump,
      bumpScale: 0.045,
      roughness: 0.48
    }),
    marble: new THREE.MeshStandardMaterial({
      map: marbleMap,
      roughness: 0.22,
      metalness: 0.05
    }),
    windowMat: new THREE.MeshStandardMaterial({
      map: winMap,
      emissive: new THREE.Color('#ffd28a'),
      emissiveMap: winEmissive,
      emissiveIntensity: 0,
      roughness: 0.14,
      metalness: 0.24
    })
  };

  return cached;
}
