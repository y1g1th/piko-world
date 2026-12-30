import * as THREE from 'three';
import type { VehicleId } from '../../../shared/types';

export class VehicleMesh {
  public readonly root = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private redLight: THREE.Mesh | null = null;
  private blueLight: THREE.Mesh | null = null;
  private headCones: THREE.Mesh[] = [];
  private headPointLight: THREE.PointLight | null = null;
  private isLocal: boolean;
  private animTime = 0;
  public currentId: VehicleId = 'none';

  constructor(isLocal = false) {
    this.isLocal = isLocal;
  }

  public setVehicle(id: VehicleId) {
    this.currentId = id;
    this.root.clear();
    this.wheels = [];
    this.redLight = null;
    this.blueLight = null;
    this.headCones = [];
    this.headPointLight = null;

    if (id === 'none') return;

    const wheelMat = new THREE.MeshStandardMaterial({ color: '#1f2430', roughness: 0.8 });
    const hubMat = new THREE.MeshStandardMaterial({ color: '#dce4f0', metalness: 0.4, roughness: 0.3 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#7cc6fe',
      transparent: true,
      opacity: 0.78,
      roughness: 0.12,
      metalness: 0.2
    });
    const headLightMat = new THREE.MeshBasicMaterial({ color: '#fff8c4' });
    const tailLightMat = new THREE.MeshBasicMaterial({ color: '#ff3b5c' });

    const addWheel = (x: number, y: number, z: number, radius = 0.36) => {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.26, 16), wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(x, y, z);
      w.castShadow = true;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, 0.28, 12), hubMat);
      w.add(hub);
      this.root.add(w);
      this.wheels.push(w);
    };

    if (id === 'scooter') {
      const deckMat = new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: 0.35 });
      const stemMat = new THREE.MeshStandardMaterial({ color: '#2b3348', roughness: 0.4 });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 1.35), deckMat);
      deck.position.set(0, 0.22, 0);
      deck.castShadow = true;
      this.root.add(deck);

      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.15, 10), stemMat);
      stem.position.set(0, 0.78, 0.55);
      stem.rotation.x = -0.15;
      this.root.add(stem);

      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.72, 10), stemMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, 1.32, 0.46);
      this.root.add(bar);

      addWheel(0, 0.18, 0.56, 0.18);
      addWheel(0, 0.18, -0.56, 0.18);
      return;
    }

    // 🚚 SPIKY ORANGE-NEON MONSTER TRUCK (Inspired by Nehir's PK XD video!)
    if (id === 'monster_truck') {
      const matteBlk = new THREE.MeshStandardMaterial({ color: '#14161e', roughness: 0.42, metalness: 0.25 });
      const neonOrange = new THREE.MeshStandardMaterial({ color: '#ff7a00', emissive: '#ff6200', emissiveIntensity: 0.85, roughness: 0.25 });
      const spikeMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.75, roughness: 0.25 });

      const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.95, 4.4), matteBlk);
      chassis.position.set(0, 1.25, 0);
      chassis.castShadow = true;
      this.root.add(chassis);

      const hoodTrim = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.16, 4.45), neonOrange);
      hoodTrim.position.set(0, 1.12, 0);
      this.root.add(hoodTrim);

      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.88, 2.0), matteBlk);
      cab.position.set(0, 2.05, -0.2);
      cab.castShadow = true;
      this.root.add(cab);

      const ws = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.65, 0.14), glassMat);
      ws.position.set(0, 2.05, 0.82);
      ws.rotation.x = -0.25;
      this.root.add(ws);

      // Metallic Bumper Spikes!
      for (const sx of [-0.95, -0.35, 0.35, 0.95]) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55, 6), spikeMat);
        spike.rotation.x = Math.PI / 2;
        spike.position.set(sx, 1.15, 2.42);
        this.root.add(spike);
      }

      // Giant Oversized Monster Wheels with Glowing Orange Neon Rims!
      const addMonsterWheel = (wx: number, wz: number) => {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.56, 18), wheelMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(wx, 0.76, wz);
        w.castShadow = true;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.08, 8, 16), neonOrange);
        rim.rotation.y = Math.PI / 2;
        rim.position.x = wx > 0 ? 0.28 : -0.28;
        w.add(rim);
        this.root.add(w);
        this.wheels.push(w);
      };
      addMonsterWheel(-1.45, 1.45);
      addMonsterWheel(1.45, 1.45);
      addMonsterWheel(-1.45, -1.45);
      addMonsterWheel(1.45, -1.45);

      for (const x of [-0.82, 0.82]) {
        const beam = new THREE.Mesh(
          new THREE.ConeGeometry(1.5, 6.8, 14, 1, true),
          new THREE.MeshBasicMaterial({ color: '#ffcf87', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
        );
        beam.rotation.x = -Math.PI / 2;
        beam.position.set(x, 1.25, 5.4);
        beam.visible = false;
        this.headCones.push(beam);
        this.root.add(beam);
      }
      if (this.isLocal) {
        const pl = new THREE.PointLight('#ffcf87', 0, 20, 1.4);
        pl.position.set(0, 1.6, 5.0);
        this.headPointLight = pl;
        this.root.add(pl);
      }
      return;
    }

    // 🚀 HOVERING PURPLE NEON CYBER SPORTS CAR!
    if (id === 'cyber_car') {
      const cyberMat = new THREE.MeshStandardMaterial({ color: '#6d28d9', roughness: 0.22, metalness: 0.45 });
      const neonGlow = new THREE.MeshStandardMaterial({ color: '#f472b6', emissive: '#ec4899', emissiveIntensity: 1.2 });
      const cyanThruster = new THREE.MeshBasicMaterial({ color: '#38bdf8' });

      const body = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.56, 4.4), cyberMat);
      body.position.set(0, 0.82, 0);
      body.castShadow = true;
      this.root.add(body);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.12, 4.45), neonGlow);
      trim.position.set(0, 0.72, 0);
      this.root.add(trim);

      const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.58, 2.0), glassMat);
      canopy.position.set(0, 1.32, -0.15);
      this.root.add(canopy);

      // Glowing Hover Pads instead of Wheels!
      for (const hx of [-0.95, 0.95]) {
        for (const hz of [-1.35, 1.35]) {
          const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.45, 0.12, 14), cyanThruster);
          pad.position.set(hx, 0.45, hz);
          this.root.add(pad);
        }
      }
      for (const x of [-0.75, 0.75]) {
        const beam = new THREE.Mesh(
          new THREE.ConeGeometry(1.35, 6.2, 14, 1, true),
          new THREE.MeshBasicMaterial({ color: '#e879f9', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
        );
        beam.rotation.x = -Math.PI / 2;
        beam.position.set(x, 0.82, 5.2);
        beam.visible = false;
        this.headCones.push(beam);
        this.root.add(beam);
      }
      return;
    }

    // Car dimensions (Brookhaven clean blocky-modern vehicles!)
    const isSport = id === 'sport';
    const isPolice = id === 'police';
    const bodyColor = isSport ? '#ff4757' : isPolice ? '#1e293b' : '#3b82f6';
    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.32, metalness: 0.15 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 });

    const chassisH = isSport ? 0.58 : 0.72;
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.15, chassisH, 4.1), bodyMat);
    chassis.position.set(0, 0.58, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    this.root.add(chassis);

    // Police white doors stripe
    if (isPolice) {
      const midBand = new THREE.Mesh(new THREE.BoxGeometry(2.19, chassisH + 0.02, 1.75), whiteMat);
      midBand.position.set(0, 0.58, -0.05);
      this.root.add(midBand);
    }

    // Cabin / Windshield (open interior vibe so player avatar is visible!)
    const cabinH = isSport ? 0.68 : 0.85;
    const cabinLen = isSport ? 1.85 : 2.35;
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.88, cabinH, 0.16), glassMat);
    windshield.position.set(0, 0.92 + cabinH * 0.35, 0.82);
    windshield.rotation.x = -0.35;
    this.root.add(windshield);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.14, cabinLen),
      isPolice ? whiteMat : bodyMat
    );
    roof.position.set(0, 1.0 + cabinH, -0.15);
    roof.castShadow = true;
    this.root.add(roof);

    // Pillars
    for (const x of [-0.88, 0.88]) {
      for (const z of [0.68, -1.05]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.12, cabinH, 0.14), isPolice ? whiteMat : bodyMat);
        pillar.position.set(x, 0.95 + cabinH * 0.5, z);
        this.root.add(pillar);
      }
    }

    // Sport Spoiler
    if (isSport) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.1, 0.42), bodyMat);
      wing.position.set(0, 1.15, -1.85);
      this.root.add(wing);
      for (const x of [-0.75, 0.75]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.35, 0.2), bodyMat);
        strut.position.set(x, 0.96, -1.85);
        this.root.add(strut);
      }
    }

    // Police Rooftop Flashing Siren Bar
    if (isPolice) {
      const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.32), bodyMat);
      barBase.position.set(0, 1.0 + cabinH + 0.12, -0.05);
      this.root.add(barBase);

      this.redLight = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.18, 0.28),
        new THREE.MeshBasicMaterial({ color: '#ff2a4b' })
      );
      this.redLight.position.set(-0.32, 1.0 + cabinH + 0.22, -0.05);
      this.root.add(this.redLight);

      this.blueLight = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.18, 0.28),
        new THREE.MeshBasicMaterial({ color: '#2b8cff' })
      );
      this.blueLight.position.set(0.32, 1.0 + cabinH + 0.22, -0.05);
      this.root.add(this.blueLight);
    }

    // Headlights, Taillights & Volumetric Night Headlight Cones!
    for (const x of [-0.72, 0.72]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.08), headLightMat);
      hl.position.set(x, 0.66, 2.06);
      this.root.add(hl);

      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(1.35, 6.2, 14, 1, true),
        new THREE.MeshBasicMaterial({
          color: '#fff4cc',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide
        })
      );
      beam.rotation.x = -Math.PI / 2;
      beam.position.set(x, 0.62, 5.15);
      beam.visible = false;
      this.headCones.push(beam);
      this.root.add(beam);

      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.2, 0.08), tailLightMat);
      tl.position.set(x, 0.66, -2.06);
      this.root.add(tl);
    }

    if (this.isLocal) {
      const pl = new THREE.PointLight('#fff4d6', 0, 18, 1.5);
      pl.position.set(0, 1.2, 4.8);
      this.headPointLight = pl;
      this.root.add(pl);
    }

    // 4 Wheels
    addWheel(-1.08, 0.36, 1.25);
    addWheel(1.08, 0.36, 1.25);
    addWheel(-1.08, 0.36, -1.25);
    addWheel(1.08, 0.36, -1.25);
  }

  public setNightFactor(nightFactor: number) {
    const strength = Math.max(0, Math.min(1, (nightFactor - 0.2) * 1.4));
    for (const c of this.headCones) {
      c.visible = strength > 0.04;
      (c.material as THREE.MeshBasicMaterial).opacity = strength * 0.24;
    }
    if (this.headPointLight) {
      this.headPointLight.intensity = strength * 3.0;
    }
  }

  public update(dt: number, isMoving: boolean) {
    this.animTime += dt;
    if (isMoving) {
      for (const w of this.wheels) {
        w.rotation.x += dt * 12;
      }
    }
    if (this.redLight && this.blueLight) {
      const flash = Math.floor(this.animTime * 7) % 2 === 0;
      (this.redLight.material as THREE.MeshBasicMaterial).color.set(flash ? '#ff1e42' : '#551122');
      (this.blueLight.material as THREE.MeshBasicMaterial).color.set(flash ? '#112255' : '#1e90ff');
    }
  }
}
