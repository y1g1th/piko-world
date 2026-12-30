import * as THREE from 'three';
import type { VehicleId } from '../../../shared/types';

export class VehicleMesh {
  public readonly root = new THREE.Group();
  private bodyGroup = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private redLight: THREE.Mesh | null = null;
  private blueLight: THREE.Mesh | null = null;
  private headCones: THREE.Mesh[] = [];
  private headPointLight: THREE.PointLight | null = null;
  private limoCrownGroup: THREE.Group | null = null;
  private paintMaterials: THREE.MeshStandardMaterial[] = [];
  private defaultPaintHex = '#3b82f6';
  private customColor: string | null = null;
  private isLocal: boolean;
  private animTime = 0;
  private shadowCasting = true;
  public currentId: VehicleId = 'none';

  constructor(isLocal = false) {
    this.isLocal = isLocal;
    this.root.add(this.bodyGroup);
  }

  /** Vertical offset for the seated/standing chibi player so they never clip through chassis or roofs */
  public getDriverSeatY(): number {
    switch (this.currentId) {
      case 'monster_truck':
        return 1.38;
      case 'cyber_car':
        return 0.62;
      case 'sport':
        return 0.42;
      case 'suv':
        return 0.52;
      case 'police':
        return 0.52;
      case 'gold_limo':
        return 0.56;
      case 'scooter':
        return 0.24;
      default:
        return 0;
    }
  }

  public getMaxPassengers(): number {
    switch (this.currentId) {
      case 'gold_limo':
      case 'suv':
      case 'police':
        return 3;
      case 'sport':
      case 'cyber_car':
      case 'monster_truck':
        return 1;
      case 'none':
      case 'scooter':
      default:
        return 0;
    }
  }

  public getPassengerSeatOffset(slotIndex: number, out = new THREE.Vector3()): THREE.Vector3 {
    const idx = Math.max(0, Math.floor(slotIndex));
    switch (this.currentId) {
      case 'sport':
        return out.set(0.56, 0.42, -0.26);
      case 'cyber_car':
        return out.set(0.56, 0.62, -0.28);
      case 'monster_truck':
        return out.set(0.58, 1.38, -0.25);
      case 'gold_limo': {
        const seats: [number, number, number][] = [
          [0.56, 0.56, -0.22],
          [-0.48, 0.56, -1.65],
          [0.48, 0.56, -1.65]
        ];
        const s = seats[Math.min(idx, seats.length - 1)];
        return out.set(s[0], s[1], s[2]);
      }
      case 'suv':
      case 'police': {
        const seats: [number, number, number][] = [
          [0.54, 0.52, -0.15],
          [-0.46, 0.52, -0.72],
          [0.46, 0.52, -0.72]
        ];
        const s = seats[Math.min(idx, seats.length - 1)];
        return out.set(s[0], s[1], s[2]);
      }
      default:
        return out.set(0, 0, 0);
    }
  }

  public getHoverOffsetY(): number {
    return this.bodyGroup.position.y;
  }

  public setShadowCasting(enabled: boolean): void {
    if (this.shadowCasting === enabled) return;
    this.shadowCasting = enabled;
    this.applyShadowCasting();
  }

  private applyShadowCasting(): void {
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (m.userData.originalCastShadow === undefined) {
          m.userData.originalCastShadow = m.castShadow;
        }
        m.castShadow = this.shadowCasting && Boolean(m.userData.originalCastShadow);
      }
    });
  }

  public getExhaustLocalOffset(): THREE.Vector3 {
    switch (this.currentId) {
      case 'scooter':
        return new THREE.Vector3(0, 0.22, -0.7);
      case 'gold_limo':
        return new THREE.Vector3(0, 0.48, -3.7);
      case 'monster_truck':
        return new THREE.Vector3(0, 1.12, -2.35);
      case 'cyber_car':
        return new THREE.Vector3(0, 0.72, -2.35);
      default:
        return new THREE.Vector3(0, 0.46, -2.2);
    }
  }

  public setColor(hex: string | null) {
    this.customColor = hex || null;
    const targetHex = this.customColor || this.defaultPaintHex;
    for (const mat of this.paintMaterials) {
      mat.color.set(targetHex);
      if (this.currentId === 'gold_limo') {
        mat.emissiveIntensity = this.customColor ? 0.04 : 0.14;
      }
    }
  }

  public setVehicle(id: VehicleId, color?: string | null) {
    this.currentId = id;
    if (color !== undefined) {
      this.customColor = color || null;
    }
    this.bodyGroup.clear();
    this.bodyGroup.position.set(0, 0, 0);
    this.wheels = [];
    this.paintMaterials = [];
    this.redLight = null;
    this.blueLight = null;
    this.headCones = [];
    this.headPointLight = null;
    this.limoCrownGroup = null;

    if (id === 'none') return;

    const wheelMat = new THREE.MeshStandardMaterial({ color: '#1f2430', roughness: 0.8 });
    const hubMat = new THREE.MeshStandardMaterial({ color: '#dce4f0', metalness: 0.4, roughness: 0.3 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#7cc6fe',
      transparent: true,
      opacity: 0.62,
      roughness: 0.12,
      metalness: 0.2
    });
    const headLightMat = new THREE.MeshBasicMaterial({ color: '#fff8c4' });
    const tailLightMat = new THREE.MeshBasicMaterial({ color: '#ff3b5c' });
    const seatMat = new THREE.MeshStandardMaterial({ color: '#27304d', roughness: 0.7 });

    const addWheel = (x: number, y: number, z: number, radius = 0.36) => {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.26, 16), wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(x, y, z);
      w.castShadow = true;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, 0.28, 12), hubMat);
      w.add(hub);
      this.bodyGroup.add(w);
      this.wheels.push(w);
    };

    const addHeadCone = (x: number, y: number, z: number, color = '#fff4cc', r = 1.35, len = 6.2) => {
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(r, len, 14, 1, true),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide
        })
      );
      beam.rotation.x = -Math.PI / 2;
      beam.position.set(x, y, z);
      beam.visible = false;
      this.headCones.push(beam);
      this.bodyGroup.add(beam);
    };

    if (id === 'scooter') {
      this.defaultPaintHex = '#ffd23f';
      const deckMat = new THREE.MeshStandardMaterial({ color: this.customColor || this.defaultPaintHex, roughness: 0.35 });
      this.paintMaterials.push(deckMat);
      const stemMat = new THREE.MeshStandardMaterial({ color: '#2b3348', roughness: 0.4 });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 1.35), deckMat);
      deck.position.set(0, 0.22, 0);
      deck.castShadow = true;
      this.bodyGroup.add(deck);

      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.15, 10), stemMat);
      stem.position.set(0, 0.78, 0.55);
      stem.rotation.x = -0.15;
      this.bodyGroup.add(stem);

      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.72, 10), stemMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, 1.32, 0.46);
      this.bodyGroup.add(bar);

      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), headLightMat);
      lamp.position.set(0, 1.24, 0.56);
      this.bodyGroup.add(lamp);
      addHeadCone(0, 1.1, 3.0, '#fff4cc', 0.9, 4.4);

      addWheel(0, 0.18, 0.56, 0.18);
      addWheel(0, 0.18, -0.56, 0.18);
      if (!this.shadowCasting) this.applyShadowCasting();
      return;
    }

    // 🚚 OPEN-CAB SPIKY ORANGE-NEON MONSTER TRUCK (Chibi sits proudly visible inside roll-cage!)
    if (id === 'monster_truck') {
      this.defaultPaintHex = '#14161e';
      const matteBlk = new THREE.MeshStandardMaterial({ color: this.customColor || this.defaultPaintHex, roughness: 0.42, metalness: 0.25 });
      this.paintMaterials.push(matteBlk);
      const neonOrange = new THREE.MeshStandardMaterial({ color: '#ff7a00', emissive: '#ff6200', emissiveIntensity: 0.85, roughness: 0.25 });
      const spikeMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.75, roughness: 0.25 });

      // Lower chassis + front hood + rear bed (leaves central cockpit open for chibi player!)
      const baseFloor = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.42, 4.45), matteBlk);
      baseFloor.position.set(0, 1.15, 0);
      baseFloor.castShadow = true;
      this.bodyGroup.add(baseFloor);

      const hood = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.62, 1.42), matteBlk);
      hood.position.set(0, 1.62, 1.48);
      hood.castShadow = true;
      this.bodyGroup.add(hood);

      const rearDeck = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.56, 1.25), matteBlk);
      rearDeck.position.set(0, 1.58, -1.55);
      rearDeck.castShadow = true;
      this.bodyGroup.add(rearDeck);

      // Side doors flanking open cockpit
      for (const sx of [-1.14, 1.14]) {
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58, 1.68), matteBlk);
        door.position.set(sx, 1.58, 0.0);
        this.bodyGroup.add(door);
      }

      const seatBack = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.72, 0.18), seatMat);
      seatBack.position.set(0, 1.88, -0.78);
      this.bodyGroup.add(seatBack);

      const hoodTrim = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.14, 4.5), neonOrange);
      hoodTrim.position.set(0, 1.12, 0);
      this.bodyGroup.add(hoodTrim);

      // Slanted windshield & tall neon orange roll-cage pillars (NO solid box burying the player!)
      const ws = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.72, 0.12), glassMat);
      ws.position.set(0, 2.22, 0.85);
      ws.rotation.x = -0.32;
      this.bodyGroup.add(ws);

      for (const rx of [-1.05, 1.05]) {
        const postB = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.55, 8), neonOrange);
        postB.position.set(rx, 2.58, -0.82);
        this.bodyGroup.add(postB);
        const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.65, 8), neonOrange);
        topRail.rotation.x = Math.PI / 2;
        topRail.position.set(rx, 3.32, 0.0);
        this.bodyGroup.add(topRail);
      }
      const rearCross = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.15, 8), neonOrange);
      rearCross.rotation.z = Math.PI / 2;
      rearCross.position.set(0, 3.32, -0.82);
      this.bodyGroup.add(rearCross);

      // Metallic Bumper Spikes!
      for (const sx of [-0.95, -0.35, 0.35, 0.95]) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55, 6), spikeMat);
        spike.rotation.x = Math.PI / 2;
        spike.position.set(sx, 1.25, 2.46);
        this.bodyGroup.add(spike);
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
        this.bodyGroup.add(w);
        this.wheels.push(w);
      };
      addMonsterWheel(-1.45, 1.45);
      addMonsterWheel(1.45, 1.45);
      addMonsterWheel(-1.45, -1.45);
      addMonsterWheel(1.45, -1.45);

      for (const x of [-0.82, 0.82]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.08), headLightMat);
        hl.position.set(x, 1.62, 2.22);
        this.bodyGroup.add(hl);
        addHeadCone(x, 1.35, 5.4, '#ffcf87', 1.5, 6.8);
      }
      if (this.isLocal) {
        const pl = new THREE.PointLight('#ffcf87', 0, 20, 1.4);
        pl.position.set(0, 1.6, 5.0);
        this.headPointLight = pl;
        this.bodyGroup.add(pl);
      }
      if (!this.shadowCasting) this.applyShadowCasting();
      return;
    }

    // 🚀 HOVERING PURPLE NEON CYBER CONVERTIBLE (Open futuristic cockpit — zero head clipping!)
    if (id === 'cyber_car') {
      this.defaultPaintHex = '#6d28d9';
      const cyberMat = new THREE.MeshStandardMaterial({ color: this.customColor || this.defaultPaintHex, roughness: 0.22, metalness: 0.45 });
      this.paintMaterials.push(cyberMat);
      const neonGlow = new THREE.MeshStandardMaterial({ color: '#f472b6', emissive: '#ec4899', emissiveIntensity: 1.2 });
      const cyanThruster = new THREE.MeshBasicMaterial({ color: '#38bdf8' });

      // Sleek hull with open cockpit recess
      const lowerDeck = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.36, 4.45), cyberMat);
      lowerDeck.position.set(0, 0.72, 0);
      lowerDeck.castShadow = true;
      this.bodyGroup.add(lowerDeck);

      const frontNose = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.36, 1.55), cyberMat);
      frontNose.position.set(0, 1.0, 1.42);
      frontNose.castShadow = true;
      this.bodyGroup.add(frontNose);

      const rearDeck = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.42, 1.35), cyberMat);
      rearDeck.position.set(0, 1.04, -1.52);
      rearDeck.castShadow = true;
      this.bodyGroup.add(rearDeck);

      for (const sx of [-1.02, 1.02]) {
        const sidePod = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.42, 1.65), cyberMat);
        sidePod.position.set(sx, 1.02, 0.0);
        this.bodyGroup.add(sidePod);
      }

      const trim = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.12, 4.5), neonGlow);
      trim.position.set(0, 0.68, 0);
      this.bodyGroup.add(trim);

      // Swept futuristic windshield (no roof!) + glowing rear wing
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.65, 0.12), glassMat);
      windshield.position.set(0, 1.42, 0.78);
      windshield.rotation.x = -0.55;
      this.bodyGroup.add(windshield);

      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.4), neonGlow);
      wing.position.set(0, 1.48, -2.02);
      this.bodyGroup.add(wing);

      // Glowing Hover Thruster Pads!
      for (const hx of [-0.95, 0.95]) {
        for (const hz of [-1.35, 1.35]) {
          const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.45, 0.12, 14), cyanThruster);
          pad.position.set(hx, 0.42, hz);
          this.bodyGroup.add(pad);
        }
      }
      for (const x of [-0.75, 0.75]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.08), cyanThruster);
        hl.position.set(x, 0.96, 2.22);
        this.bodyGroup.add(hl);
        addHeadCone(x, 0.85, 5.2, '#e879f9', 1.35, 6.2);
      }
      if (this.isLocal) {
        const pl = new THREE.PointLight('#e879f9', 0, 18, 1.5);
        pl.position.set(0, 1.2, 4.8);
        this.headPointLight = pl;
        this.bodyGroup.add(pl);
      }
      if (!this.shadowCasting) this.applyShadowCasting();
      return;
    }

    // 👑 6-WHEEL GOLDEN VIP STRETCH LIMOUSINE (Open VIP sunroof cockpit — zero head clipping!)
    if (id === 'gold_limo') {
      this.defaultPaintHex = '#facc15';
      const goldMat = new THREE.MeshStandardMaterial({
        color: this.customColor || this.defaultPaintHex,
        metalness: 0.78,
        roughness: 0.18,
        emissive: '#b45309',
        emissiveIntensity: this.customColor ? 0.04 : 0.14
      });
      this.paintMaterials.push(goldMat);
      const chromeMat = new THREE.MeshStandardMaterial({ color: '#fef08a', metalness: 0.85, roughness: 0.15 });
      const tintedGlass = new THREE.MeshStandardMaterial({
        color: '#1e1b4b',
        transparent: true,
        opacity: 0.78,
        roughness: 0.08,
        metalness: 0.45
      });
      const velvetMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.75 });

      const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.52, 6.2), goldMat);
      chassis.position.set(0, 0.52, -0.5);
      chassis.castShadow = true;
      chassis.receiveShadow = true;
      this.bodyGroup.add(chassis);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.1, 6.25), chromeMat);
      trim.position.set(0, 0.34, -0.5);
      this.bodyGroup.add(trim);

      const hood = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.34, 1.75), goldMat);
      hood.position.set(0, 0.9, 1.7);
      hood.castShadow = true;
      this.bodyGroup.add(hood);

      const grille = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.54, 0.1), chromeMat);
      grille.position.set(0, 0.68, 2.62);
      this.bodyGroup.add(grille);

      const ornament = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), chromeMat);
      ornament.position.set(0, 1.2, 2.45);
      this.bodyGroup.add(ornament);

      // Open VIP Sunroof Driver Cockpit
      const ws = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.78, 0.12), glassMat);
      ws.position.set(0, 1.28, 0.92);
      ws.rotation.x = -0.34;
      this.bodyGroup.add(ws);

      for (const sx of [-1.02, 1.02]) {
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.46, 1.75), goldMat);
        door.position.set(sx, 0.96, 0.05);
        this.bodyGroup.add(door);
      }

      const seatBack = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.68, 0.2), velvetMat);
      seatBack.position.set(0, 1.16, -0.82);
      this.bodyGroup.add(seatBack);

      // Stretched VIP Rear Lounge Cabin (cleanly behind driver)
      const lounge = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.96, 1.88), tintedGlass);
      lounge.position.set(0, 1.46, -1.78);
      this.bodyGroup.add(lounge);

      const rearRoof = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.16, 1.98), goldMat);
      rearRoof.position.set(0, 2.02, -1.78);
      rearRoof.castShadow = true;
      this.bodyGroup.add(rearRoof);

      for (const px of [-0.98, 0.98]) {
        for (const pz of [-0.84, -1.78, -2.72]) {
          const pil = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.08, 0.12), goldMat);
          pil.position.set(px, 1.48, pz);
          this.bodyGroup.add(pil);
        }
      }

      const trunk = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.36, 1.15), goldMat);
      trunk.position.set(0, 0.92, -3.0);
      this.bodyGroup.add(trunk);

      // Spinning Rooftop Golden VIP Crown!
      const crown = new THREE.Group();
      crown.position.set(0, 2.24, -1.78);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.08, 10, 18), chromeMat);
      band.rotation.x = Math.PI / 2;
      crown.add(band);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 6), goldMat);
        tip.position.set(Math.cos(a) * 0.28, 0.16, Math.sin(a) * 0.28);
        crown.add(tip);
      }
      this.limoCrownGroup = crown;
      this.bodyGroup.add(crown);

      // 6 Tandem Wheels
      for (const wz of [1.72, -1.75, -2.68]) {
        addWheel(-1.12, 0.36, wz, 0.36);
        addWheel(1.12, 0.36, wz, 0.36);
      }

      for (const x of [-0.76, 0.76]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.08), headLightMat);
        hl.position.set(x, 0.68, 2.62);
        this.bodyGroup.add(hl);
        addHeadCone(x, 0.64, 5.7, '#fff2a6', 1.45, 6.8);
      }
      const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.18, 0.08), tailLightMat);
      tailBar.position.set(0, 0.68, -3.62);
      this.bodyGroup.add(tailBar);

      const underGlow = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 6.5),
        new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      underGlow.rotation.x = -Math.PI / 2;
      underGlow.position.set(0, 0.08, -0.5);
      this.bodyGroup.add(underGlow);

      if (this.isLocal) {
        const pl = new THREE.PointLight('#ffe89c', 0, 20, 1.4);
        pl.position.set(0, 1.25, 5.2);
        this.headPointLight = pl;
        this.bodyGroup.add(pl);
      }
      if (!this.shadowCasting) this.applyShadowCasting();
      return;
    }

    // Car dimensions (Brookhaven clean modern vehicles with generous chibi headroom!)
    const isSport = id === 'sport';
    const isPolice = id === 'police';
    const bodyColor = isSport ? '#ff4757' : isPolice ? '#1e293b' : '#3b82f6';
    this.defaultPaintHex = bodyColor;
    const bodyMat = new THREE.MeshStandardMaterial({ color: this.customColor || bodyColor, roughness: 0.32, metalness: 0.15 });
    this.paintMaterials.push(bodyMat);
    const whiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 });

    const chassisH = isSport ? 0.56 : 0.68;
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.15, chassisH, 4.15), bodyMat);
    chassis.position.set(0, 0.56, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    this.bodyGroup.add(chassis);

    // Police white doors stripe
    if (isPolice) {
      const midBand = new THREE.Mesh(new THREE.BoxGeometry(2.19, chassisH + 0.02, 1.75), whiteMat);
      midBand.position.set(0, 0.56, -0.05);
      this.bodyGroup.add(midBand);
    }

    if (isSport) {
      // Sleek Convertible Sport Roadster (no roof clipping chibi space-buns or hats!)
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.68, 0.14), glassMat);
      windshield.position.set(0, 1.15, 0.88);
      windshield.rotation.x = -0.45;
      this.bodyGroup.add(windshield);

      const seatBack = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.68, 0.18), seatMat);
      seatBack.position.set(0, 1.12, -0.78);
      this.bodyGroup.add(seatBack);

      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.1, 0.44), bodyMat);
      wing.position.set(0, 1.18, -1.86);
      this.bodyGroup.add(wing);
      for (const x of [-0.75, 0.75]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.36, 0.2), bodyMat);
        strut.position.set(x, 0.98, -1.86);
        this.bodyGroup.add(strut);
      }
    } else {
      // Tall spacious SUV / Police cabin so full chibi avatar + hats sit comfortably inside!
      const cabinH = 1.48;
      const cabinLen = 2.4;
      const roofY = 0.92 + cabinH;

      const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.88, cabinH * 0.82, 0.14), glassMat);
      windshield.position.set(0, 0.92 + cabinH * 0.45, 0.88);
      windshield.rotation.x = -0.22;
      this.bodyGroup.add(windshield);

      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(1.94, 0.14, cabinLen),
        isPolice ? whiteMat : bodyMat
      );
      roof.position.set(0, roofY, -0.15);
      roof.castShadow = true;
      this.bodyGroup.add(roof);

      for (const x of [-0.88, 0.88]) {
        for (const z of [0.76, -1.12]) {
          const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.12, cabinH, 0.14), isPolice ? whiteMat : bodyMat);
          pillar.position.set(x, 0.9 + cabinH * 0.5, z);
          this.bodyGroup.add(pillar);
        }
      }

      // Police Rooftop Flashing Siren Bar
      if (isPolice) {
        const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.32), bodyMat);
        barBase.position.set(0, roofY + 0.12, -0.05);
        this.bodyGroup.add(barBase);

        this.redLight = new THREE.Mesh(
          new THREE.BoxGeometry(0.5, 0.18, 0.28),
          new THREE.MeshBasicMaterial({ color: '#ff2a4b' })
        );
        this.redLight.position.set(-0.32, roofY + 0.22, -0.05);
        this.bodyGroup.add(this.redLight);

        this.blueLight = new THREE.Mesh(
          new THREE.BoxGeometry(0.5, 0.18, 0.28),
          new THREE.MeshBasicMaterial({ color: '#2b8cff' })
        );
        this.blueLight.position.set(0.32, roofY + 0.22, -0.05);
        this.bodyGroup.add(this.blueLight);
      }
    }

    // Headlights, Taillights & Volumetric Night Headlight Cones!
    for (const x of [-0.72, 0.72]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.08), headLightMat);
      hl.position.set(x, 0.64, 2.08);
      this.bodyGroup.add(hl);
      addHeadCone(x, 0.62, 5.15);

      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.2, 0.08), tailLightMat);
      tl.position.set(x, 0.64, -2.08);
      this.bodyGroup.add(tl);
    }

    if (this.isLocal) {
      const pl = new THREE.PointLight('#fff4d6', 0, 18, 1.5);
      pl.position.set(0, 1.2, 4.8);
      this.headPointLight = pl;
      this.bodyGroup.add(pl);
    }

    // 4 Wheels
    addWheel(-1.08, 0.36, 1.25);
    addWheel(1.08, 0.36, 1.25);
    addWheel(-1.08, 0.36, -1.25);
    addWheel(1.08, 0.36, -1.25);
    if (!this.shadowCasting) this.applyShadowCasting();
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

  public update(dt: number, isMoving: boolean, turbo = false) {
    this.animTime += dt;
    if (isMoving || turbo) {
      const spin = turbo ? 24 : 12;
      for (const w of this.wheels) {
        w.rotation.x += dt * spin;
      }
    }
    if (this.currentId === 'cyber_car') {
      // Smooth sci-fi hover float!
      this.bodyGroup.position.y = Math.sin(this.animTime * 3.8) * 0.1;
    } else {
      this.bodyGroup.position.y = 0;
    }
    if (this.limoCrownGroup) {
      this.limoCrownGroup.rotation.y += dt * 1.5;
    }
    if (this.redLight && this.blueLight) {
      const flash = Math.floor(this.animTime * 7) % 2 === 0;
      (this.redLight.material as THREE.MeshBasicMaterial).color.set(flash ? '#ff1e42' : '#551122');
      (this.blueLight.material as THREE.MeshBasicMaterial).color.set(flash ? '#112255' : '#1e90ff');
    }
  }
}
