import * as THREE from 'three';
import { mat, mesh, createStarGeo } from './worldKit';

export interface PortalGateHandle {
  group: THREE.Group;
  update(dt: number, t: number, nightFactor: number): void;
}

function makeSwirlTexture(accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 128);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, accent);
  g.addColorStop(1, 'rgba(20,10,60,0.9)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  // Spiral arms
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (let arm = 0; arm < 4; arm++) {
    ctx.beginPath();
    for (let i = 0; i < 60; i++) {
      const t = i / 60;
      const a = arm * (Math.PI / 2) + t * Math.PI * 2.4;
      const r = 10 + t * 112;
      const x = 128 + Math.cos(a) * r;
      const y = 128 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Sparkles
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 26; i++) {
    const a = (i * 137.5 * Math.PI) / 180;
    const r = 20 + ((i * 53) % 100);
    ctx.beginPath();
    ctx.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 2 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSignTexture(icon: string, label: string, tagline: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 200;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 512, 200);
  g.addColorStop(0, '#1e1b4b');
  g.addColorStop(1, '#312e81');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(6, 6, 500, 188, 36);
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = accent;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 54px Fredoka, Nunito, sans-serif';
  ctx.fillText(`${icon} ${label}`, 256, 92);
  ctx.fillStyle = '#fde68a';
  ctx.font = '700 25px Nunito, sans-serif';
  ctx.fillText(tagline, 256, 150);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a magical teleport gate. The gate faces local +Z (players walk toward -Z into it).
 * `exit` variant shows a "Kasabaya Dön" sign.
 */
export function buildPortalGate(opts: { icon: string; label: string; tagline: string; accent: string; exit?: boolean }): PortalGateHandle {
  const g = new THREE.Group();
  const accent = opts.accent;
  const stoneMat = mat('#f8fafc', { rough: 0.4 });
  const goldMat = mat('#ffd24c', { rough: 0.25, metal: 0.55 });
  const glowMat = mat(accent, { emissive: accent, ei: 1.1, rough: 0.3, name: 'Mat_Glow_Portal' });

  // Stepped round platform
  mesh(g, new THREE.CylinderGeometry(4.2, 4.5, 0.26, 32), stoneMat, 0, 0.13, 0, false);
  mesh(g, new THREE.CylinderGeometry(3.4, 3.6, 0.2, 32), mat(accent, { rough: 0.45, emissive: accent, ei: 0.25 }), 0, 0.34, 0, false);
  const runeRing = mesh(g, new THREE.TorusGeometry(3.85, 0.07, 8, 48), glowMat, 0, 0.3, 0, false);
  runeRing.rotation.x = Math.PI / 2;

  // Twin crystal pillars with floating gems
  const gems: THREE.Mesh[] = [];
  for (const sx of [-3.1, 3.1]) {
    mesh(g, new THREE.CylinderGeometry(0.36, 0.46, 4.4, 10), stoneMat, sx, 2.6, 0);
    mesh(g, new THREE.CylinderGeometry(0.5, 0.5, 0.22, 10), goldMat, sx, 4.85, 0);
    mesh(g, new THREE.CylinderGeometry(0.52, 0.52, 0.22, 10), goldMat, sx, 0.5, 0);
    const gem = mesh(g, new THREE.OctahedronGeometry(0.42, 0), glowMat, sx, 5.6, 0, false);
    gems.push(gem);
  }

  // Big vertical ring arch
  const arch = mesh(g, new THREE.TorusGeometry(2.75, 0.32, 14, 40), goldMat, 0, 3.15, 0);
  const archGlow = mesh(g, new THREE.TorusGeometry(2.48, 0.1, 8, 40), glowMat, 0, 3.15, 0, false);
  void arch;
  void archGlow;

  // Swirling vortex discs (front + back)
  const swirlTex = makeSwirlTexture(accent);
  const swirlMat = new THREE.MeshBasicMaterial({ map: swirlTex, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false });
  const swirl = mesh(g, new THREE.CircleGeometry(2.45, 40), swirlMat, 0, 3.15, 0, false);
  const swirl2Mat = new THREE.MeshBasicMaterial({
    map: swirlTex,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const swirl2 = mesh(g, new THREE.CircleGeometry(2.3, 40), swirl2Mat, 0, 3.15, 0.04, false);

  // Crown star on top
  const topStar = mesh(g, createStarGeo(0.62, 0.28, 0.18), glowMat, 0, 6.35, 0, false);

  // Orbiting sparkle motes
  const motes: THREE.Mesh[] = [];
  const moteMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const moteGeo = new THREE.OctahedronGeometry(0.12, 0);
  for (let i = 0; i < 10; i++) {
    motes.push(mesh(g, moteGeo, i % 2 === 0 ? moteMat : glowMat, 0, 3, 0, false));
  }

  // Ground glow pool
  const pool = mesh(
    g,
    new THREE.CircleGeometry(4.0, 32),
    new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }),
    0,
    0.46,
    0,
    false
  );
  pool.rotation.x = -Math.PI / 2;

  // Floating title sign
  const signTex = makeSignTexture(
    opts.exit ? '🏙️' : opts.icon,
    opts.exit ? 'Kasabaya Dön' : opts.label,
    opts.exit ? 'PikoHaven Kasabasına ışınlan!' : opts.tagline,
    accent
  );
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 2.03),
    new THREE.MeshBasicMaterial({ map: signTex, transparent: true, side: THREE.DoubleSide })
  );
  sign.position.set(0, 8.0, 0);
  g.add(sign);

  return {
    group: g,
    update(dt: number, t: number, nightFactor: number) {
      swirl.rotation.z -= dt * 1.6;
      swirl2.rotation.z += dt * 2.4;
      const pulse = 1 + Math.sin(t * 3.2) * 0.04;
      swirl.scale.setScalar(pulse);
      topStar.rotation.y += dt * 1.8;
      sign.position.y = 8.0 + Math.sin(t * 1.6) * 0.18;
      gems.forEach((gm, i) => {
        gm.rotation.y += dt * 2;
        gm.position.y = 5.6 + Math.sin(t * 2.4 + i * 2) * 0.15;
      });
      motes.forEach((m, i) => {
        const a = t * 1.3 + (i / motes.length) * Math.PI * 2;
        const r = 2.9 + Math.sin(t * 2 + i) * 0.25;
        m.position.set(Math.cos(a) * r, 3.15 + Math.sin(a) * r, Math.sin(t * 3 + i) * 0.35);
        m.rotation.y += dt * 4;
      });
      glowMat.emissiveIntensity = 0.9 + nightFactor * 0.9 + Math.sin(t * 4) * 0.15;
      (pool.material as THREE.MeshBasicMaterial).opacity = 0.18 + nightFactor * 0.22 + Math.sin(t * 3) * 0.05;
    }
  };
}
