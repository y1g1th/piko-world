import * as THREE from 'three';
import type { WeatherAtmosphereMod } from './weather';

export type TimePreset = 'day' | 'sunset' | 'night';

export interface StreetLampRef {
  pos: THREE.Vector3;
  bulbMat: THREE.MeshStandardMaterial;
  cone: THREE.Mesh;
  groundGlow: THREE.Mesh;
}

export class AtmosphereSystem {
  public readonly group = new THREE.Group();
  public sunLight: THREE.DirectionalLight;
  public hemiLight: THREE.HemisphereLight;

  // Time 0..1: 0.25 = bright noon, 0.55 = golden sunset, 0.85 = starry night
  public timeOfDay = 0.25;
  public autoCycle = true;
  public nightFactor = 0;

  private sunMesh: THREE.Mesh;
  private moonMesh: THREE.Mesh;
  private starsPoints: THREE.Points;
  private starsMat: THREE.PointsMaterial;

  // 2 pooled real PointLights that jump to the 2 nearest streetlamps at night (60 FPS budget!)
  private pooledLampLights: THREE.PointLight[] = [];

  private skyColor = new THREE.Color('#8ad0ff');
  private fogColor = new THREE.Color('#cfefff');

  constructor(private scene: THREE.Scene) {
    this.hemiLight = new THREE.HemisphereLight('#b8e8ff', '#6a8f5e', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff6e5', 1.45);
    this.sunLight.position.set(35, 55, 25);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 180;
    const d = 62;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0006;
    this.scene.add(this.sunLight);

    // Sun & Moon celestial discs
    this.sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#fff3b0', fog: false })
    );
    this.group.add(this.sunMesh);

    this.moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(4.2, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#dbeafe', fog: false })
    );
    this.group.add(this.moonMesh);

    // 260 Twinkling Starfield Dome
    const starPositions = new Float32Array(260 * 3);
    for (let i = 0; i < 260; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 145;
      starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      starPositions[i * 3 + 1] = Math.cos(phi) * r + 10;
      starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    this.starsMat = new THREE.PointsMaterial({
      color: '#ffffff',
      size: 1.4,
      transparent: true,
      opacity: 0,
      fog: false
    });
    this.starsPoints = new THREE.Points(starGeo, this.starsMat);
    this.group.add(this.starsPoints);

    // 2 pooled warm streetlamp PointLights (zero shadows -> ultra fast 60 FPS!)
    for (let i = 0; i < 2; i++) {
      const pl = new THREE.PointLight('#ffbe6b', 0, 18, 1.5);
      pl.castShadow = false;
      this.scene.add(pl);
      this.pooledLampLights.push(pl);
    }

    this.scene.add(this.group);
  }

  public setPreset(preset: TimePreset) {
    this.autoCycle = false;
    if (preset === 'day') this.timeOfDay = 0.25;
    else if (preset === 'sunset') this.timeOfDay = 0.51;
    else this.timeOfDay = 0.82;
  }

  public toggleAutoCycle() {
    this.autoCycle = !this.autoCycle;
  }

  public getCurrentPreset(): TimePreset {
    if (this.nightFactor > 0.55) return 'night';
    if (this.nightFactor > 0.18) return 'sunset';
    return 'day';
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    streetLamps: StreetLampRef[],
    windowMat: THREE.MeshStandardMaterial,
    insideInterior: boolean,
    weatherMod?: WeatherAtmosphereMod
  ) {
    if (this.autoCycle) {
      // Complete day/night cycle every ~240 seconds
      this.timeOfDay = (this.timeOfDay + dt / 240) % 1;
    }

    // Sun angle around sky dome
    const sunAngle = this.timeOfDay * Math.PI * 2;
    const sunY = Math.sin(sunAngle); // +1 noon, 0 horizon, -1 midnight
    const sunX = Math.cos(sunAngle);

    this.sunMesh.position.set(sunX * 135, sunY * 115, -45);
    this.sunMesh.visible = sunY > -0.12;

    this.moonMesh.position.set(-sunX * 135, -sunY * 115, 45);
    this.moonMesh.visible = sunY < 0.12;

    // Night factor: 0 = bright day, 0.5 = golden sunset, 1 = starry night
    this.nightFactor = THREE.MathUtils.clamp((0.28 - sunY) / 0.65, 0, 1);

    // Art Director's exact 3-stage palette interpolation (never pitch black!)
    const daySky = new THREE.Color('#8ad0ff');
    const sunsetSky = new THREE.Color('#f28f6b');
    const nightSky = new THREE.Color('#16213e');

    const dayFog = new THREE.Color('#d2f0ff');
    const sunsetFog = new THREE.Color('#c77b8c');
    const nightFog = new THREE.Color('#1d2b4f');

    if (this.nightFactor < 0.5) {
      const t = this.nightFactor * 2;
      this.skyColor.copy(daySky).lerp(sunsetSky, t);
      this.fogColor.copy(dayFog).lerp(sunsetFog, t);
    } else {
      const t = (this.nightFactor - 0.5) * 2;
      this.skyColor.copy(sunsetSky).lerp(nightSky, t);
      this.fogColor.copy(sunsetFog).lerp(nightFog, t);
    }

    if (weatherMod && weatherMod.tintAmount > 0.001) {
      this.skyColor.lerp(weatherMod.skyTint, weatherMod.tintAmount);
      this.fogColor.lerp(weatherMod.fogTint, weatherMod.tintAmount);
      if (weatherMod.lightningFlash > 0.01) {
        this.skyColor.lerp(new THREE.Color('#f8fafc'), weatherMod.lightningFlash * 0.65);
      }
    }

    this.scene.background = this.skyColor;
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(this.fogColor);
      if (weatherMod && weatherMod.tintAmount > 0.001 && !insideInterior) {
        this.scene.fog.near = THREE.MathUtils.lerp(72, weatherMod.fogNear, weatherMod.tintAmount);
        this.scene.fog.far = THREE.MathUtils.lerp(190, weatherMod.fogFar, weatherMod.tintAmount);
      } else {
        this.scene.fog.near = insideInterior ? 95 : 72;
        this.scene.fog.far = insideInterior ? 230 : 190;
      }
    }

    // Directional Sun/Moon light
    if (sunY >= -0.05) {
      this.sunLight.position.set(sunX * 65, Math.max(12, sunY * 65), 25);
      const warm = THREE.MathUtils.clamp(1 - sunY * 1.4, 0, 1);
      this.sunLight.color.set('#fff6e5').lerp(new THREE.Color('#ffae66'), warm);
      this.sunLight.intensity = THREE.MathUtils.lerp(1.45, 0.85, warm) * (weatherMod ? weatherMod.sunMultiplier : 1);
    } else {
      this.sunLight.position.set(-sunX * 55, Math.max(18, -sunY * 60), -25);
      this.sunLight.color.set('#8ab4f8');
      this.sunLight.intensity = 0.52 * (weatherMod ? weatherMod.sunMultiplier : 1);
    }

    // Hemisphere ambient (bright playable night!)
    const dayHemiSky = new THREE.Color('#b8e8ff');
    const nightHemiSky = new THREE.Color('#3e5c9a');
    const dayHemiGnd = new THREE.Color('#6a8f5e');
    const nightHemiGnd = new THREE.Color('#232946');
    this.hemiLight.color.copy(dayHemiSky).lerp(nightHemiSky, this.nightFactor);
    this.hemiLight.groundColor.copy(dayHemiGnd).lerp(nightHemiGnd, this.nightFactor);
    this.hemiLight.intensity =
      THREE.MathUtils.lerp(0.85, 0.62, this.nightFactor) +
      (weatherMod ? weatherMod.lightningFlash * 1.1 : 0);

    // Stars twinkle fade
    this.starsMat.opacity = THREE.MathUtils.clamp((this.nightFactor - 0.45) * 1.8, 0, 0.95);
    this.starsPoints.rotation.y += dt * 0.008;

    // Warm glowing town windows at sunset & night
    windowMat.emissiveIntensity = THREE.MathUtils.clamp((this.nightFactor - 0.25) * 1.4, 0, 1.05);

    // Streetlamps glow & 2 pooled real PointLights near the player
    const lampStrength = THREE.MathUtils.clamp((this.nightFactor - 0.25) * 1.5, 0, 1);
    for (const lamp of streetLamps) {
      lamp.bulbMat.emissiveIntensity = lampStrength * 1.4;
      lamp.cone.visible = lampStrength > 0.05;
      lamp.groundGlow.visible = lampStrength > 0.05;
      (lamp.cone.material as THREE.MeshBasicMaterial).opacity = lampStrength * 0.16;
      (lamp.groundGlow.material as THREE.MeshBasicMaterial).opacity = lampStrength * 0.28;
    }

    if (lampStrength > 0.05 && streetLamps.length > 0 && !insideInterior) {
      const sorted = [...streetLamps].sort(
        (a, b) => a.pos.distanceToSquared(playerPos) - b.pos.distanceToSquared(playerPos)
      );
      for (let i = 0; i < this.pooledLampLights.length; i++) {
        const l = sorted[i];
        if (l) {
          this.pooledLampLights[i].position.set(l.pos.x, 4.4, l.pos.z);
          this.pooledLampLights[i].intensity = lampStrength * 2.4;
        }
      }
    } else {
      for (const pl of this.pooledLampLights) pl.intensity = 0;
    }
  }
}
