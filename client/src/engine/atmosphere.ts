import * as THREE from 'three';
import type { WeatherAtmosphereMod } from './weather';

export type TimePreset = 'day' | 'sunset' | 'night';

export interface StreetLampRef {
  pos: THREE.Vector3;
  bulbMat: THREE.MeshStandardMaterial;
  cone: THREE.Mesh;
  groundGlow: THREE.Mesh;
}

const SKY_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldDir;
void main() {
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uZenithColor;
uniform vec3 uMidSkyColor;
uniform vec3 uHorizonColor;
uniform vec3 uGroundColor;
uniform vec3 uSunDir;
uniform vec3 uSunGlowColor;
uniform float uSunGlowStrength;

varying vec3 vWorldDir;

void main() {
  vec3 dir = normalize(vWorldDir);
  float h = dir.y;

  vec3 sky;
  if (h >= 0.0) {
    float lowBand = smoothstep(0.0, 0.24, h);
    float highBand = smoothstep(0.18, 0.85, h);
    sky = mix(uHorizonColor, uMidSkyColor, lowBand);
    sky = mix(sky, uZenithColor, highBand);
  } else {
    float downBand = smoothstep(0.0, -0.35, h);
    sky = mix(uHorizonColor, uGroundColor, downBand);
  }

  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
  float horizonMask = 1.0 - smoothstep(-0.08, 0.55, abs(h));
  float wideScatter = pow(sunDot, 5.0) * (0.26 + 0.22 * horizonMask);
  float sunHalo = pow(sunDot, 42.0) * 0.40;
  sky += uSunGlowColor * (wideScatter + sunHalo) * uSunGlowStrength;

  gl_FragColor = vec4(sky, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class AtmosphereSystem {
  public readonly group = new THREE.Group();
  public sunLight: THREE.DirectionalLight;
  public hemiLight: THREE.HemisphereLight;

  public timeOfDay = 0.25;
  public autoCycle = true;
  public nightFactor = 0;

  private skyDome: THREE.Mesh;
  private skyUniforms: {
    uZenithColor: { value: THREE.Color };
    uMidSkyColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uGroundColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunGlowColor: { value: THREE.Color };
    uSunGlowStrength: { value: number };
  };

  private sunMesh: THREE.Mesh;
  private moonMesh: THREE.Mesh;
  private starsPoints: THREE.Points;
  private starsMat: THREE.PointsMaterial;
  private pooledLampLights: THREE.PointLight[] = [];

  private shadowMapSize = 2048;
  private shadowHalfSize = 46;
  private readonly shadowDist = 78;

  private readonly cDayZenith = new THREE.Color('#1f6fd4');
  private readonly cDayMid = new THREE.Color('#5cb4f5');
  private readonly cDayHorizon = new THREE.Color('#cde9ff');
  private readonly cDayGround = new THREE.Color('#8ec1de');

  private readonly cSunsetZenith = new THREE.Color('#353978');
  private readonly cSunsetMid = new THREE.Color('#d67486');
  private readonly cSunsetHorizon = new THREE.Color('#ffb370');
  private readonly cSunsetGround = new THREE.Color('#8f5c70');

  private readonly cNightZenith = new THREE.Color('#0c1530');
  private readonly cNightMid = new THREE.Color('#182852');
  private readonly cNightHorizon = new THREE.Color('#283f70');
  private readonly cNightGround = new THREE.Color('#131c36');

  private readonly cSunDay = new THREE.Color('#fff3d9');
  private readonly cSunSunset = new THREE.Color('#ff9d52');
  private readonly cMoonNight = new THREE.Color('#8bb8ff');

  private readonly cGlowDay = new THREE.Color('#ffe8b3');
  private readonly cGlowSunset = new THREE.Color('#ff9248');
  private readonly cGlowNight = new THREE.Color('#7ca8ff');

  private readonly cHemiSkyDay = new THREE.Color('#78c4f8');
  private readonly cHemiSkySunset = new THREE.Color('#c07eab');
  private readonly cHemiSkyNight = new THREE.Color('#35528a');

  private readonly cHemiGndDay = new THREE.Color('#5a6e43');
  private readonly cHemiGndSunset = new THREE.Color('#563e49');
  private readonly cHemiGndNight = new THREE.Color('#1c233b');

  private readonly cFlashWhite = new THREE.Color('#f8fafc');
  private readonly fogColor = new THREE.Color('#d6f0ff');

  private readonly tmpLightDir = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpTarget = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {
    this.hemiLight = new THREE.HemisphereLight('#78c4f8', '#5a6e43', 0.58);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff3d9', 1.28);
    this.sunLight.position.set(35, 55, 25);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(this.shadowMapSize, this.shadowMapSize);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 175;
    const d = this.shadowHalfSize;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00025;
    this.sunLight.shadow.normalBias = 0.035;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.skyUniforms = {
      uZenithColor: { value: this.cDayZenith.clone() },
      uMidSkyColor: { value: this.cDayMid.clone() },
      uHorizonColor: { value: this.cDayHorizon.clone() },
      uGroundColor: { value: this.cDayGround.clone() },
      uSunDir: { value: new THREE.Vector3(0.45, 0.78, -0.35).normalize() },
      uSunGlowColor: { value: this.cGlowDay.clone() },
      uSunGlowStrength: { value: 0.75 }
    };
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(220, 24, 16),
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms,
        vertexShader: SKY_VERTEX_SHADER,
        fragmentShader: SKY_FRAGMENT_SHADER,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false
      })
    );
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -10;
    this.group.add(this.skyDome);

    this.sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#fff3b8', fog: false })
    );
    this.sunMesh.renderOrder = -6;
    this.group.add(this.sunMesh);

    this.moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(4.2, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#dbeafe', fog: false })
    );
    this.moonMesh.renderOrder = -6;
    this.group.add(this.moonMesh);

    const starPositions = new Float32Array(260 * 3);
    for (let i = 0; i < 260; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 155;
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
    this.starsPoints.renderOrder = -7;
    this.group.add(this.starsPoints);

    for (let i = 0; i < 2; i++) {
      const pl = new THREE.PointLight('#ffbe6b', 0, 18, 1.5);
      pl.castShadow = false;
      this.scene.add(pl);
      this.pooledLampLights.push(pl);
    }

    this.scene.add(this.group);
  }

  public setShadowQuality(mapSize: number, halfSize: number, enabled: boolean): void {
    const nextMapSize = Math.max(1, Math.round(mapSize));
    const nextHalfSize = Math.max(1, halfSize);
    this.shadowMapSize = nextMapSize;
    this.shadowHalfSize = nextHalfSize;
    this.sunLight.castShadow = enabled;
    this.sunLight.shadow.mapSize.set(nextMapSize, nextMapSize);
    this.sunLight.shadow.camera.left = -nextHalfSize;
    this.sunLight.shadow.camera.right = nextHalfSize;
    this.sunLight.shadow.camera.top = nextHalfSize;
    this.sunLight.shadow.camera.bottom = -nextHalfSize;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.sunLight.shadow.map?.dispose();
    this.sunLight.shadow.map = null;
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

  private blend3(out: THREE.Color, day: THREE.Color, sunset: THREE.Color, night: THREE.Color, nf: number) {
    if (nf < 0.5) out.copy(day).lerp(sunset, nf * 2);
    else out.copy(sunset).lerp(night, (nf - 0.5) * 2);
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
      this.timeOfDay = (this.timeOfDay + dt / 240) % 1;
    }

    const sunAngle = this.timeOfDay * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);

    const skyCenterY = Math.max(0, playerPos.y * 0.65);
    this.skyDome.position.set(playerPos.x, skyCenterY, playerPos.z);
    this.starsPoints.position.set(playerPos.x, skyCenterY, playerPos.z);

    this.sunMesh.position.set(playerPos.x + sunX * 145, skyCenterY + sunY * 125, playerPos.z - 45);
    this.sunMesh.visible = sunY > -0.12;

    this.moonMesh.position.set(playerPos.x - sunX * 145, skyCenterY - sunY * 125, playerPos.z + 45);
    this.moonMesh.visible = sunY < 0.12;

    this.nightFactor = THREE.MathUtils.clamp((0.28 - sunY) / 0.65, 0, 1);
    const nf = this.nightFactor;

    this.blend3(this.skyUniforms.uZenithColor.value, this.cDayZenith, this.cSunsetZenith, this.cNightZenith, nf);
    this.blend3(this.skyUniforms.uMidSkyColor.value, this.cDayMid, this.cSunsetMid, this.cNightMid, nf);
    this.blend3(this.skyUniforms.uHorizonColor.value, this.cDayHorizon, this.cSunsetHorizon, this.cNightHorizon, nf);
    this.blend3(this.skyUniforms.uGroundColor.value, this.cDayGround, this.cSunsetGround, this.cNightGround, nf);
    this.blend3(this.skyUniforms.uSunGlowColor.value, this.cGlowDay, this.cGlowSunset, this.cGlowNight, nf);

    if (sunY >= -0.05) {
      this.skyUniforms.uSunDir.value.set(sunX * 145, sunY * 125, -45).normalize();
    } else {
      this.skyUniforms.uSunDir.value.set(-sunX * 145, -sunY * 125, 45).normalize();
    }

    const sunMul = weatherMod ? weatherMod.sunMultiplier : 1;
    const baseGlow = nf < 0.5 ? THREE.MathUtils.lerp(0.62, 1.05, nf * 2) : THREE.MathUtils.lerp(1.05, 0.28, (nf - 0.5) * 2);
    this.skyUniforms.uSunGlowStrength.value = baseGlow * sunMul;

    if (weatherMod && weatherMod.tintAmount > 0.001) {
      const t = weatherMod.tintAmount;
      this.skyUniforms.uZenithColor.value.lerp(weatherMod.skyTint, t * 0.92);
      this.skyUniforms.uMidSkyColor.value.lerp(weatherMod.skyTint, t * 0.95);
      this.skyUniforms.uHorizonColor.value.lerp(weatherMod.fogTint, t);
      this.skyUniforms.uGroundColor.value.lerp(weatherMod.fogTint, t);
      if (weatherMod.lightningFlash > 0.01) {
        const lf = weatherMod.lightningFlash * 0.65;
        this.skyUniforms.uZenithColor.value.lerp(this.cFlashWhite, lf);
        this.skyUniforms.uMidSkyColor.value.lerp(this.cFlashWhite, lf);
        this.skyUniforms.uHorizonColor.value.lerp(this.cFlashWhite, lf * 0.8);
      }
    }

    this.fogColor.copy(this.skyUniforms.uHorizonColor.value).lerp(this.skyUniforms.uMidSkyColor.value, 0.22);
    this.scene.background = this.fogColor;
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(this.fogColor);
      if (weatherMod && weatherMod.tintAmount > 0.001 && !insideInterior) {
        this.scene.fog.near = THREE.MathUtils.lerp(72, weatherMod.fogNear, weatherMod.tintAmount);
        this.scene.fog.far = THREE.MathUtils.lerp(195, weatherMod.fogFar, weatherMod.tintAmount);
      } else {
        this.scene.fog.near = insideInterior ? 105 : 74;
        this.scene.fog.far = insideInterior ? 245 : 198;
      }
    }

    if (sunY >= -0.05) {
      this.tmpLightDir.set(sunX * 65, Math.max(14, sunY * 65), 25).normalize();
      const warm = THREE.MathUtils.clamp(1 - sunY * 1.4, 0, 1);
      this.sunLight.color.copy(this.cSunDay).lerp(this.cSunSunset, warm);
      this.sunLight.intensity = THREE.MathUtils.lerp(1.28, 0.92, warm) * sunMul;
    } else {
      this.tmpLightDir.set(-sunX * 55, Math.max(20, -sunY * 60), -25).normalize();
      this.sunLight.color.copy(this.cMoonNight);
      this.sunLight.intensity = 0.52 * sunMul;
    }

    this.tmpRight.crossVectors(this.worldUp, this.tmpLightDir).normalize();
    this.tmpUp.crossVectors(this.tmpLightDir, this.tmpRight).normalize();
    const texelSize = (this.shadowHalfSize * 2) / this.shadowMapSize;
    const snapX = Math.round(playerPos.dot(this.tmpRight) / texelSize) * texelSize;
    const snapY = Math.round(playerPos.dot(this.tmpUp) / texelSize) * texelSize;
    const projZ = playerPos.dot(this.tmpLightDir);

    this.tmpTarget
      .set(0, 0, 0)
      .addScaledVector(this.tmpRight, snapX)
      .addScaledVector(this.tmpUp, snapY)
      .addScaledVector(this.tmpLightDir, projZ);

    this.sunLight.target.position.copy(this.tmpTarget);
    this.sunLight.position.copy(this.tmpTarget).addScaledVector(this.tmpLightDir, this.shadowDist);

    this.blend3(this.hemiLight.color, this.cHemiSkyDay, this.cHemiSkySunset, this.cHemiSkyNight, nf);
    this.blend3(this.hemiLight.groundColor, this.cHemiGndDay, this.cHemiGndSunset, this.cHemiGndNight, nf);
    this.hemiLight.intensity =
      THREE.MathUtils.lerp(0.58, 0.46, nf) + (weatherMod ? weatherMod.lightningFlash * 0.9 : 0);

    const outdoorEnv =
      nf < 0.5 ? THREE.MathUtils.lerp(0.52, 0.42, nf * 2) : THREE.MathUtils.lerp(0.42, 0.24, (nf - 0.5) * 2);
    const weatherEnv = outdoorEnv * THREE.MathUtils.lerp(1.0, 0.78, weatherMod ? weatherMod.tintAmount : 0);
    this.scene.environmentIntensity = insideInterior ? Math.max(0.38, weatherEnv) : weatherEnv;

    this.starsMat.opacity = THREE.MathUtils.clamp((nf - 0.45) * 1.8, 0, 0.95);
    this.starsPoints.rotation.y += dt * 0.008;

    windowMat.emissiveIntensity = THREE.MathUtils.clamp((nf - 0.25) * 1.45, 0, 1.15);

    const lampStrength = THREE.MathUtils.clamp((nf - 0.25) * 1.5, 0, 1);
    for (const lamp of streetLamps) {
      lamp.bulbMat.emissiveIntensity = lampStrength * 1.55;
      lamp.cone.visible = lampStrength > 0.05;
      lamp.groundGlow.visible = lampStrength > 0.05;
      (lamp.cone.material as THREE.MeshBasicMaterial).opacity = lampStrength * 0.16;
      (lamp.groundGlow.material as THREE.MeshBasicMaterial).opacity = lampStrength * 0.28;
    }

    if (lampStrength > 0.05 && streetLamps.length > 0 && !insideInterior) {
      let nearest0: StreetLampRef | null = null;
      let nearest1: StreetLampRef | null = null;
      let bestDist0 = Infinity;
      let bestDist1 = Infinity;

      for (let i = 0; i < streetLamps.length; i++) {
        const lamp = streetLamps[i];
        const distSq = lamp.pos.distanceToSquared(playerPos);
        if (distSq < bestDist0) {
          bestDist1 = bestDist0;
          nearest1 = nearest0;
          bestDist0 = distSq;
          nearest0 = lamp;
        } else if (distSq < bestDist1) {
          bestDist1 = distSq;
          nearest1 = lamp;
        }
      }

      const lampIntensity = lampStrength * 2.6;
      if (this.pooledLampLights[0]) {
        if (nearest0) {
          this.pooledLampLights[0].position.set(nearest0.pos.x, 4.4, nearest0.pos.z);
          this.pooledLampLights[0].intensity = lampIntensity;
        } else {
          this.pooledLampLights[0].intensity = 0;
        }
      }
      if (this.pooledLampLights[1]) {
        if (nearest1) {
          this.pooledLampLights[1].position.set(nearest1.pos.x, 4.4, nearest1.pos.z);
          this.pooledLampLights[1].intensity = lampIntensity;
        } else {
          this.pooledLampLights[1].intensity = 0;
        }
      }
    } else {
      for (let i = 0; i < this.pooledLampLights.length; i++) {
        this.pooledLampLights[i].intensity = 0;
      }
    }
  }
}
