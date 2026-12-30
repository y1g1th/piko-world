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
  windowMat: THREE.MeshStandardMaterial;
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
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBumpTex(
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
  tex.anisotropy = 4;
  return tex;
}

let cached: ProceduralTextureSet | null = null;

export function getTownTextures(): ProceduralTextureSet {
  if (cached) return cached;

  // 1. Weathered Realistic Asphalt with aggregate grain
  const asphaltMap = makeCanvasTex(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#2f343d';
      ctx.fillRect(0, 0, s, s);
      // Subtle tire wear bands
      ctx.fillStyle = 'rgba(20,24,30,0.22)';
      ctx.fillRect(s * 0.18, 0, s * 0.18, s);
      ctx.fillRect(s * 0.64, 0, s * 0.18, s);
      // Fine gravel noise
      for (let i = 0; i < 3600; i++) {
        const x = Math.random() * s;
        const y = Math.random() * s;
        const v = 35 + Math.floor(Math.random() * 42);
        ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
        ctx.fillRect(x, y, 2, 2);
      }
    },
    6,
    6
  );

  const asphaltBump = makeBumpTex(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 1800; i++) {
        const v = 90 + Math.floor(Math.random() * 80);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
      }
    },
    6,
    6
  );

  // 2. Concrete 4x4 Sidewalk Paving Tiles
  const sidewalkMap = makeCanvasTex(
    256,
    (ctx, s) => {
      const cells = 4;
      const step = s / cells;
      for (let gx = 0; gx < cells; gx++) {
        for (let gy = 0; gy < cells; gy++) {
          const delta = Math.floor((Math.random() - 0.5) * 14);
          ctx.fillStyle = `rgb(${207 + delta},${203 + delta},${194 + delta})`;
          ctx.fillRect(gx * step, gy * step, step, step);
          ctx.strokeStyle = '#9e988d';
          ctx.lineWidth = 3;
          ctx.strokeRect(gx * step + 1.5, gy * step + 1.5, step - 3, step - 3);
        }
      }
      for (let i = 0; i < 800; i++) {
        ctx.fillStyle = 'rgba(0,0,0,0.05)';
        ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
      }
    },
    6,
    6
  );

  const sidewalkBump = makeBumpTex(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#d0d0d0';
      ctx.fillRect(0, 0, s, s);
      const step = s / 4;
      ctx.strokeStyle = '#303030';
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

  // 3. Painterly Multi-Tone Lush Grass
  const grassMap = makeCanvasTex(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#65b35a';
      ctx.fillRect(0, 0, s, s);
      const shades = ['#589f4f', '#72c264', '#6ab85d', '#4f9147', '#7ecc6e'];
      for (let i = 0; i < 2200; i++) {
        ctx.fillStyle = shades[i % shades.length];
        ctx.fillRect(Math.random() * s, Math.random() * s, 3 + Math.random() * 5, 2 + Math.random() * 4);
      }
    },
    22,
    22
  );

  // 4. Staggered Warm Red Brick
  const brickMap = makeCanvasTex(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#d9cfc1'; // mortar
      ctx.fillRect(0, 0, s, s);
      const rows = 8;
      const cols = 4;
      const rh = s / rows;
      const cw = s / cols;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (cw / 2);
        for (let c = -1; c <= cols; c++) {
          const d = Math.floor((Math.random() - 0.5) * 26);
          ctx.fillStyle = `rgb(${182 + d},${74 + Math.floor(d * 0.5)},${62 + Math.floor(d * 0.4)})`;
          ctx.fillRect(c * cw + offset + 2, r * rh + 2, cw - 4, rh - 4);
        }
      }
    },
    3,
    2
  );

  const brickBump = makeBumpTex(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#303030';
      ctx.fillRect(0, 0, s, s);
      const rows = 8;
      const cols = 4;
      const rh = s / rows;
      const cw = s / cols;
      ctx.fillStyle = '#dcdcdc';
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

  // 5. Subtle Architectural Stucco Helper
  const makeStucco = (baseRgb: [number, number, number]) => {
    const map = makeCanvasTex(
      128,
      (ctx, s) => {
        ctx.fillStyle = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 1200; i++) {
          const d = Math.floor((Math.random() - 0.5) * 14);
          ctx.fillStyle = `rgb(${Math.min(255, baseRgb[0] + d)},${Math.min(255, baseRgb[1] + d)},${Math.min(255, baseRgb[2] + d)})`;
          ctx.fillRect(Math.random() * s, Math.random() * s, 3, 3);
        }
      },
      3,
      2
    );
    return new THREE.MeshStandardMaterial({ map, roughness: 0.72 });
  };

  // 6. Pizza Cafe Cream & Terracotta Checkered Floor
  const checkerMap = makeCanvasTex(
    256,
    (ctx, s) => {
      const cells = 4;
      const step = s / cells;
      for (let x = 0; x < cells; x++) {
        for (let y = 0; y < cells; y++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#f6ecd9' : '#c85a48';
          ctx.fillRect(x * step, y * step, step, step);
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

  // 9. Modern Villa Hardwood Plank Floor
  const woodMap = makeCanvasTex(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#dcb88e';
      ctx.fillRect(0, 0, s, s);
      const rows = 8;
      const rh = s / rows;
      for (let r = 0; r < rows; r++) {
        const d = Math.floor((Math.random() - 0.5) * 18);
        ctx.fillStyle = `rgb(${216 + d},${178 + d},${136 + d})`;
        ctx.fillRect(0, r * rh + 1, s, rh - 2);
      }
    },
    3,
    3
  );

  // 10. Architectural Mullioned Window + Warm Night Interior Glow Emissive Map
  const winMap = makeCanvasTex(128, (ctx, s) => {
    const grad = ctx.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, '#5ba9e6');
    grad.addColorStop(1, '#9cd6fa');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);
    // Subtle diagonal glass shine
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(0, s * 0.4);
    ctx.lineTo(s * 0.55, 0);
    ctx.lineTo(s * 0.78, 0);
    ctx.lineTo(0, s * 0.65);
    ctx.fill();
    // Crisp window mullions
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
    // Subtle curtain silhouette on top edges
    ctx.fillStyle = '#d49a52';
    ctx.fillRect(8, 8, 22, s - 16);
    ctx.fillRect(s - 30, 8, 22, s - 16);
    // Dark mullion frame so frame stays crisp at night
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
      bumpScale: 0.05,
      roughness: 0.88
    }),
    sidewalk: new THREE.MeshStandardMaterial({
      map: sidewalkMap,
      bumpMap: sidewalkBump,
      bumpScale: 0.06,
      roughness: 0.78
    }),
    grass: new THREE.MeshStandardMaterial({
      map: grassMap,
      roughness: 0.94
    }),
    brickRed: new THREE.MeshStandardMaterial({
      map: brickMap,
      bumpMap: brickBump,
      bumpScale: 0.09,
      roughness: 0.82
    }),
    stuccoWhite: makeStucco([246, 248, 252]),
    stuccoCream: makeStucco([252, 241, 214]),
    stuccoSlate: makeStucco([220, 228, 238]),
    checkerFloor: new THREE.MeshStandardMaterial({ map: checkerMap, roughness: 0.45 }),
    hospitalTile: new THREE.MeshStandardMaterial({ map: hospTileMap, roughness: 0.35 }),
    policeTile: new THREE.MeshStandardMaterial({ map: policeTileMap, roughness: 0.42 }),
    woodFloor: new THREE.MeshStandardMaterial({ map: woodMap, roughness: 0.55 }),
    windowMat: new THREE.MeshStandardMaterial({
      map: winMap,
      emissive: new THREE.Color('#ffd28a'),
      emissiveMap: winEmissive,
      emissiveIntensity: 0,
      roughness: 0.18,
      metalness: 0.18
    })
  };

  return cached;
}
