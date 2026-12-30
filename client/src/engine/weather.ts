import * as THREE from 'three';
import type { WeatherId } from '../../../shared/types';
import { getTownTextures } from './textures';
import { sound } from '../audio/sound';

export interface WeatherAtmosphereMod {
  skyTint: THREE.Color;
  fogTint: THREE.Color;
  tintAmount: number;
  sunMultiplier: number;
  fogNear: number;
  fogFar: number;
  lightningFlash: number;
}

const WEATHER_TARGETS: Record<
  WeatherId,
  { sky: string; fog: string; tint: number; sun: number; near: number; far: number }
> = {
  sunny: { sky: '#8ad0ff', fog: '#d2f0ff', tint: 0, sun: 1.0, near: 72, far: 190 },
  snow: { sky: '#d8ecff', fog: '#e2f1ff', tint: 0.65, sun: 0.88, near: 46, far: 145 },
  rain: { sky: '#526887', fog: '#647b99', tint: 0.72, sun: 0.65, near: 40, far: 132 },
  tornado: { sky: '#435b5f', fog: '#556e70', tint: 0.78, sun: 0.56, near: 34, far: 118 }
};

export class WeatherSystem {
  public readonly group = new THREE.Group();
  public currentWeather: WeatherId = 'sunny';
  public autoWeather = false;

  public readonly mod: WeatherAtmosphereMod = {
    skyTint: new THREE.Color('#8ad0ff'),
    fogTint: new THREE.Color('#d2f0ff'),
    tintAmount: 0,
    sunMultiplier: 1,
    fogNear: 72,
    fogFar: 190,
    lightningFlash: 0
  };

  // 1. Rain (single LineSegments draw call)
  private rainLines: THREE.LineSegments;
  private rainPos: Float32Array;
  private readonly rainCount = 650;
  private activeRain = 650;

  // 2. Snow (single Points draw call)
  private snowPoints: THREE.Points;
  private snowPos: Float32Array;
  private snowPhase: Float32Array;
  private readonly snowCount = 650;
  private activeSnow = 650;

  // 3. 3D Spinning Town Tornado (funnel + sheath + dust collar + 120 instanced debris)
  private tornadoGroup = new THREE.Group();
  private funnelCore: THREE.Mesh;
  private funnelSheath: THREE.Mesh;
  private funnelTex: THREE.CanvasTexture;
  private dustCollar: THREE.Mesh;
  private debrisInst: THREE.InstancedMesh;
  private readonly debrisCount = 120;
  private activeDebris = 120;
  private debrisAngles: Float32Array;
  private debrisHeights: Float32Array;
  private debrisSpeeds: Float32Array;
  private debrisRadii: Float32Array;
  private dummy = new THREE.Object3D();

  public tornadoPos = new THREE.Vector3(12, 0, 12);
  private tornadoPathT = 0;
  private tornadoLaunchCooldown = 0;
  private animTime = 0;
  private nextLightningAt = performance.now() + 8000;
  private nextAutoSwitchAt = performance.now() + 100000;

  private tmpSky = new THREE.Color();
  private tmpFog = new THREE.Color();
  private grassWhite = new THREE.Color('#ffffff');
  private grassSnow = new THREE.Color('#e0f2fe');

  constructor() {
    // --- RAIN ---
    this.rainPos = new Float32Array(this.rainCount * 2 * 3);
    for (let i = 0; i < this.rainCount; i++) {
      const x = (Math.random() - 0.5) * 54;
      const y = Math.random() * 26;
      const z = (Math.random() - 0.5) * 54;
      this.setRainVert(i, x, y, z);
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainLines = new THREE.LineSegments(
      rainGeo,
      new THREE.LineBasicMaterial({ color: '#bae6fd', transparent: true, opacity: 0.58 })
    );
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    this.group.add(this.rainLines);

    // --- SNOW ---
    this.snowPos = new Float32Array(this.snowCount * 3);
    this.snowPhase = new Float32Array(this.snowCount);
    for (let i = 0; i < this.snowCount; i++) {
      this.snowPos[i * 3] = (Math.random() - 0.5) * 58;
      this.snowPos[i * 3 + 1] = Math.random() * 26;
      this.snowPos[i * 3 + 2] = (Math.random() - 0.5) * 58;
      this.snowPhase[i] = Math.random() * Math.PI * 2;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    const flakeCanvas = document.createElement('canvas');
    flakeCanvas.width = 32;
    flakeCanvas.height = 32;
    const fctx = flakeCanvas.getContext('2d')!;
    const fg = fctx.createRadialGradient(16, 16, 2, 16, 16, 15);
    fg.addColorStop(0, 'rgba(255,255,255,1)');
    fg.addColorStop(0.55, 'rgba(240,249,255,0.85)');
    fg.addColorStop(1, 'rgba(255,255,255,0)');
    fctx.fillStyle = fg;
    fctx.fillRect(0, 0, 32, 32);
    const flakeTex = new THREE.CanvasTexture(flakeCanvas);
    this.snowPoints = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({
        map: flakeTex,
        color: '#ffffff',
        size: 0.48,
        transparent: true,
        opacity: 0.92,
        depthWrite: false
      })
    );
    this.snowPoints.visible = false;
    this.snowPoints.frustumCulled = false;
    this.group.add(this.snowPoints);

    // --- 3D SPINNING TOWN TORNADO ---
    const tCanvas = document.createElement('canvas');
    tCanvas.width = 128;
    tCanvas.height = 128;
    const tctx = tCanvas.getContext('2d')!;
    tctx.fillStyle = '#475569';
    tctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 16; i++) {
      tctx.strokeStyle = i % 2 === 0 ? 'rgba(203, 213, 225, 0.55)' : 'rgba(51, 65, 85, 0.65)';
      tctx.lineWidth = 6;
      tctx.beginPath();
      tctx.moveTo(0, i * 12);
      tctx.lineTo(128, i * 12 - 36);
      tctx.stroke();
    }
    this.funnelTex = new THREE.CanvasTexture(tCanvas);
    this.funnelTex.wrapS = THREE.RepeatWrapping;
    this.funnelTex.wrapT = THREE.RepeatWrapping;
    this.funnelTex.repeat.set(2, 4);

    const coreGeo = new THREE.CylinderGeometry(5.2, 0.85, 25, 18, 12, true);
    const cPos = coreGeo.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const y = cPos.getY(i);
      const t = (y + 12.5) / 25;
      cPos.setX(i, cPos.getX(i) + Math.sin(t * 5.0) * 0.65);
      cPos.setZ(i, cPos.getZ(i) + Math.cos(t * 4.5) * 0.55);
    }
    coreGeo.computeVertexNormals();

    this.funnelCore = new THREE.Mesh(
      coreGeo,
      new THREE.MeshStandardMaterial({
        map: this.funnelTex,
        color: '#94a3b8',
        transparent: true,
        opacity: 0.78,
        roughness: 0.85,
        side: THREE.DoubleSide
      })
    );
    this.funnelCore.position.y = 12.5;
    this.tornadoGroup.add(this.funnelCore);

    this.funnelSheath = new THREE.Mesh(
      new THREE.CylinderGeometry(7.0, 1.5, 23, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#cbd5e1',
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    this.funnelSheath.position.y = 11.8;
    this.tornadoGroup.add(this.funnelSheath);

    this.dustCollar = new THREE.Mesh(
      new THREE.TorusGeometry(2.5, 0.65, 8, 20),
      new THREE.MeshStandardMaterial({ color: '#94a3b8', transparent: true, opacity: 0.65, roughness: 0.95 })
    );
    this.dustCollar.rotation.x = Math.PI / 2;
    this.dustCollar.position.y = 0.65;
    this.tornadoGroup.add(this.dustCollar);

    // 120 swirling debris / leaf blocks (1 single InstancedMesh draw call!)
    this.debrisInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.32, 0.18, 0.32),
      new THREE.MeshStandardMaterial({ roughness: 0.65 }),
      this.debrisCount
    );
    this.debrisAngles = new Float32Array(this.debrisCount);
    this.debrisHeights = new Float32Array(this.debrisCount);
    this.debrisSpeeds = new Float32Array(this.debrisCount);
    this.debrisRadii = new Float32Array(this.debrisCount);
    const palette = [new THREE.Color('#4ade80'), new THREE.Color('#fbbf24'), new THREE.Color('#cbd5e1'), new THREE.Color('#f472b6')];
    for (let i = 0; i < this.debrisCount; i++) {
      this.debrisAngles[i] = Math.random() * Math.PI * 2;
      this.debrisHeights[i] = Math.random() * 23;
      this.debrisSpeeds[i] = 0.7 + Math.random() * 1.1;
      this.debrisRadii[i] = (Math.random() - 0.5) * 1.8;
      this.debrisInst.setColorAt(i, palette[i % palette.length]);
    }
    this.tornadoGroup.add(this.debrisInst);

    this.tornadoGroup.visible = false;
    this.group.add(this.tornadoGroup);
    this.setQualityScale(1.0);
  }

  public setQualityScale(scale: number): void {
    const clamped = THREE.MathUtils.clamp(scale, 0.25, 1.0);
    this.activeRain = Math.max(1, Math.round(this.rainCount * clamped));
    this.activeSnow = Math.max(1, Math.round(this.snowCount * clamped));
    this.activeDebris = Math.max(1, Math.round(this.debrisCount * clamped));
    this.rainLines.geometry.setDrawRange(0, this.activeRain * 2);
    this.snowPoints.geometry.setDrawRange(0, this.activeSnow);
    this.debrisInst.count = this.activeDebris;
  }

  private setRainVert(i: number, x: number, y: number, z: number) {
    const idx = i * 6;
    this.rainPos[idx] = x;
    this.rainPos[idx + 1] = y;
    this.rainPos[idx + 2] = z;
    this.rainPos[idx + 3] = x - 0.14;
    this.rainPos[idx + 4] = y - 0.85;
    this.rainPos[idx + 5] = z;
  }

  public setWeather(w: WeatherId) {
    this.currentWeather = w;
    if (w === 'tornado') {
      this.tornadoPathT = 0.6;
      sound.thunder();
    } else if (w === 'rain') {
      sound.thunder();
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    showParticles: boolean,
    onAutoChange?: (w: WeatherId) => void
  ) {
    this.animTime += dt;
    const now = performance.now();

    if (this.autoWeather && now >= this.nextAutoSwitchAt) {
      if (this.currentWeather === 'sunny') {
        const pool: WeatherId[] = ['snow', 'rain', 'tornado'];
        const next = pool[Math.floor(Math.random() * pool.length)];
        this.setWeather(next);
        this.nextAutoSwitchAt = now + 45000;
        onAutoChange?.(next);
      } else {
        this.setWeather('sunny');
        this.nextAutoSwitchAt = now + 100000;
        onAutoChange?.('sunny');
      }
    }

    // Smooth atmosphere target interpolation
    const tgt = WEATHER_TARGETS[this.currentWeather];
    const k = Math.min(1, dt * 1.4);
    this.tmpSky.set(tgt.sky);
    this.tmpFog.set(tgt.fog);
    this.mod.skyTint.lerp(this.tmpSky, k);
    this.mod.fogTint.lerp(this.tmpFog, k);
    this.mod.tintAmount += (tgt.tint - this.mod.tintAmount) * k;
    this.mod.sunMultiplier += (tgt.sun - this.mod.sunMultiplier) * k;
    this.mod.fogNear += (tgt.near - this.mod.fogNear) * k;
    this.mod.fogFar += (tgt.far - this.mod.fogFar) * k;

    // Gentle snow frost tint on town grass
    const tex = getTownTextures();
    tex.grass.color.lerp(this.currentWeather === 'snow' ? this.grassSnow : this.grassWhite, Math.min(1, dt * 1.2));

    // Lightning flash in rain / tornado
    if (this.mod.lightningFlash > 0) {
      this.mod.lightningFlash = Math.max(0, this.mod.lightningFlash - dt * 4.5);
    }
    if ((this.currentWeather === 'rain' || this.currentWeather === 'tornado') && now >= this.nextLightningAt) {
      this.mod.lightningFlash = 1.0;
      this.nextLightningAt = now + 9000 + Math.random() * 6000;
      sound.thunder();
    }

    // --- UPDATE RAIN ---
    const rainVis = showParticles && (this.currentWeather === 'rain' || this.currentWeather === 'tornado');
    this.rainLines.visible = rainVis;
    if (rainVis) {
      const half = 27;
      for (let i = 0; i < this.activeRain; i++) {
        const idx = i * 6;
        let x = this.rainPos[idx] - 3.5 * dt;
        let y = this.rainPos[idx + 1] - 26 * dt;
        let z = this.rainPos[idx + 2];
        if (y < 0.2) y += 26;
        if (x < playerPos.x - half) x += half * 2;
        if (x > playerPos.x + half) x -= half * 2;
        if (z < playerPos.z - half) z += half * 2;
        if (z > playerPos.z + half) z -= half * 2;
        this.setRainVert(i, x, y, z);
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    }

    // --- UPDATE SNOW ---
    const snowVis = showParticles && this.currentWeather === 'snow';
    this.snowPoints.visible = snowVis;
    if (snowVis) {
      const half = 29;
      for (let i = 0; i < this.activeSnow; i++) {
        const idx = i * 3;
        const ph = this.snowPhase[i];
        let x = this.snowPos[idx] + Math.sin(this.animTime * 1.4 + ph) * 1.2 * dt;
        let y = this.snowPos[idx + 1] - 2.9 * dt;
        let z = this.snowPos[idx + 2] + Math.cos(this.animTime * 1.1 + ph) * 0.9 * dt;
        if (y < 0.1) y += 26;
        if (x < playerPos.x - half) x += half * 2;
        if (x > playerPos.x + half) x -= half * 2;
        if (z < playerPos.z - half) z += half * 2;
        if (z > playerPos.z + half) z -= half * 2;
        this.snowPos[idx] = x;
        this.snowPos[idx + 1] = y;
        this.snowPos[idx + 2] = z;
      }
      this.snowPoints.geometry.attributes.position.needsUpdate = true;
    }

    // --- UPDATE TORNADO ---
    const tornVis = this.currentWeather === 'tornado';
    this.tornadoGroup.visible = tornVis;
    if (this.tornadoLaunchCooldown > 0) this.tornadoLaunchCooldown -= dt;
    if (tornVis) {
      this.tornadoPathT += dt;
      this.tornadoPos.set(
        Math.sin(this.tornadoPathT * 0.2) * 19,
        0,
        Math.sin(this.tornadoPathT * 0.4) * 15
      );
      this.tornadoGroup.position.copy(this.tornadoPos);

      this.funnelCore.rotation.y += 6.2 * dt;
      this.funnelTex.offset.y -= 1.6 * dt;
      this.funnelSheath.rotation.y -= 3.8 * dt;
      this.dustCollar.rotation.z += 7.5 * dt;
      const ds = 1 + Math.sin(this.animTime * 7) * 0.14;
      this.dustCollar.scale.set(ds, ds, 1);

      for (let i = 0; i < this.activeDebris; i++) {
        this.debrisHeights[i] = (this.debrisHeights[i] + (3.2 + this.debrisSpeeds[i] * 0.8) * dt) % 24;
        const h = this.debrisHeights[i];
        const r = Math.max(0.8, 1.2 + h * 0.27 + this.debrisRadii[i]);
        this.debrisAngles[i] += (7.2 - h * 0.15) * dt;
        const a = this.debrisAngles[i];
        this.dummy.position.set(Math.cos(a) * r, h + 0.5, Math.sin(a) * r);
        this.dummy.rotation.set(a * 1.4, a, h * 0.5);
        this.dummy.updateMatrix();
        this.debrisInst.setMatrixAt(i, this.dummy.matrix);
      }
      this.debrisInst.instanceMatrix.needsUpdate = true;
    }
  }

  public applyTornadoForces(
    dt: number,
    playerPos: THREE.Vector3,
    isOutdoors: boolean,
    onLaunch: () => void
  ): { shake: number; launched: boolean } {
    if (this.currentWeather !== 'tornado' || !isOutdoors) {
      return { shake: 0, launched: false };
    }
    const dx = this.tornadoPos.x - playerPos.x;
    const dz = this.tornadoPos.z - playerPos.z;
    const dist = Math.hypot(dx, dz);
    const shake = dist < 18 ? 0.13 * (1 - dist / 18) : 0;

    if (dist < 11.5 && dist > 0.1) {
      const pull = (1 - dist / 11.5) * 6.5 * dt;
      const nx = dx / dist;
      const nz = dz / dist;
      // Tangential swirl + gentle pull
      playerPos.x += (-nz * pull * 0.85 + nx * pull * 0.45);
      playerPos.z += (nx * pull * 0.85 + nz * pull * 0.45);
    }

    if (dist < 3.6 && this.tornadoLaunchCooldown <= 0) {
      this.tornadoLaunchCooldown = 2.6;
      onLaunch();
      return { shake, launched: true };
    }

    return { shake, launched: false };
  }
}
