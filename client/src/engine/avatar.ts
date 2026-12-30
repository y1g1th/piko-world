import * as THREE from 'three';
import type { AvatarConfig, EmoteType, HeldItemId } from '../../../shared/types';

export class AvatarMesh {
  public readonly root = new THREE.Group();
  private bodyGroup = new THREE.Group();
  private headGroup = new THREE.Group();
  private leftArm = new THREE.Group();
  private rightArm = new THREE.Group();
  private leftLeg = new THREE.Group();
  private rightLeg = new THREE.Group();
  private hatMount = new THREE.Group();
  private backMount = new THREE.Group();
  private handMount = new THREE.Group();
  private feetMount = new THREE.Group();
  private wingsGroup: THREE.Group | null = null;

  private flashCone: THREE.Mesh | null = null;
  private flashSpot: THREE.SpotLight | null = null;
  private flashTarget = new THREE.Object3D();
  private skateboardMesh: THREE.Group | null = null;
  private bubbleMesh: THREE.Mesh | null = null;
  private kickflipSpin = 0;

  private nameSprite: THREE.Sprite | null = null;
  private chatSprite: THREE.Sprite | null = null;
  private chatHideAt = 0;

  private animTime = Math.random() * 10;
  public currentEmote: EmoteType = 'none';
  private emoteEndAt = 0;
  private isLocal: boolean;

  constructor(private config: AvatarConfig, isLocal = false) {
    this.isLocal = isLocal;
    this.root.add(this.bodyGroup);
    this.root.add(this.feetMount);
    this.flashTarget.position.set(0, 1.1, 8);
    this.root.add(this.flashTarget);
    this.rebuild(config);
  }

  public rebuild(config: AvatarConfig) {
    this.config = { ...config };
    this.bodyGroup.clear();
    this.headGroup.clear();
    this.leftArm.clear();
    this.rightArm.clear();
    this.leftLeg.clear();
    this.rightLeg.clear();
    this.hatMount.clear();
    this.backMount.clear();
    this.handMount.clear();
    this.feetMount.clear();
    this.wingsGroup = null;
    this.flashCone = null;
    this.flashSpot = null;
    this.skateboardMesh = null;
    this.bubbleMesh = null;

    // Hilarious Walking Giant Umbrella Transformation (inspired by Nehir's viral video!)
    if (config.umbrellaMode) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 1.8, 10),
        new THREE.MeshStandardMaterial({ color: '#1e293b' })
      );
      pole.position.y = 1.1;
      this.bodyGroup.add(pole);
      const canopy = new THREE.Mesh(
        new THREE.ConeGeometry(1.15, 0.65, 8),
        new THREE.MeshStandardMaterial({ color: config.shirtColor || '#ff5d9e', roughness: 0.4 })
      );
      canopy.position.y = 2.05;
      canopy.castShadow = true;
      this.bodyGroup.add(canopy);
      const shoeMatU = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
      this.leftLeg.position.set(-0.22, 0.5, 0);
      this.rightLeg.position.set(0.22, 0.5, 0);
      for (const lg of [this.leftLeg, this.rightLeg]) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.38), shoeMatU);
        s.position.y = -0.38;
        lg.add(s);
        this.bodyGroup.add(lg);
      }
      if (this.nameSprite) this.root.remove(this.nameSprite);
      this.nameSprite = this.createTextSprite(`🌂 ${config.name || 'PikoKaşif'}`, '#27304d', 'rgba(255,255,255,0.92)', 24);
      this.nameSprite.position.set(0, 2.75, 0);
      this.root.add(this.nameSprite);
      return;
    }

    const skinMat = new THREE.MeshStandardMaterial({ color: config.skinColor, roughness: 0.65 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: config.shirtColor, roughness: 0.55 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: config.pantsColor, roughness: 0.6 });
    const hairMat = new THREE.MeshStandardMaterial({ color: config.hairColor, roughness: 0.7 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#1f2438', roughness: 0.2 });
    const cheekMat = new THREE.MeshStandardMaterial({ color: '#ff8fab', roughness: 0.8 });

    // Roblox Brookhaven R15-style clean modern blocky-beveled torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.78, 0.42), shirtMat);
    torso.position.y = 1.08;
    torso.castShadow = true;
    this.bodyGroup.add(torso);

    // Belt accent
    const belt = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.1, 0.44),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 })
    );
    belt.position.y = 0.74;
    this.bodyGroup.add(belt);

    // Head (classic smooth Roblox cylinder-sphere head)
    this.headGroup.position.set(0, 1.76, 0);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.56, 20), skinMat);
    head.castShadow = true;
    this.headGroup.add(head);
    const headTop = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), skinMat);
    headTop.position.y = 0.28;
    this.headGroup.add(headTop);
    const headBot = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), skinMat);
    headBot.position.y = -0.28;
    this.headGroup.add(headBot);

    // Cute Eyes + White Sparkle
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 12), eyeMat);
      eye.position.set(side * 0.13, 0.04, 0.34);
      this.headGroup.add(eye);

      const glint = new THREE.Mesh(
        new THREE.SphereGeometry(0.018, 8, 8),
        new THREE.MeshBasicMaterial({ color: '#ffffff' })
      );
      glint.position.set(side * 0.15, 0.065, 0.38);
      this.headGroup.add(glint);

      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), cheekMat);
      cheek.scale.set(1.2, 0.7, 0.5);
      cheek.position.set(side * 0.23, -0.05, 0.3);
      this.headGroup.add(cheek);
    }

    // Smile
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.018, 8, 16, Math.PI), eyeMat);
    smile.position.set(0, -0.06, 0.34);
    smile.rotation.z = Math.PI;
    this.headGroup.add(smile);

    // Stylized Hair Cap + Twin Space-Bun Braids (Galakxy Signature Hairstyle!)
    const hairTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.41, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    hairTop.position.y = 0.2;
    hairTop.rotation.x = -0.18;
    hairTop.castShadow = true;
    this.headGroup.add(hairTop);

    if (config.hairStyle === 'space_buns') {
      for (const side of [-1, 1]) {
        const bun = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), hairMat);
        bun.position.set(side * 0.34, 0.44, -0.04);
        bun.castShadow = true;
        this.headGroup.add(bun);

        // Long Twin Braided Pigtails!
        for (let b = 0; b < 4; b++) {
          const bead = new THREE.Mesh(new THREE.SphereGeometry(0.1 - b * 0.012, 10, 10), hairMat);
          bead.position.set(side * (0.42 + b * 0.02), 0.22 - b * 0.19, -0.06);
          this.headGroup.add(bead);
        }
      }
    } else {
      const tuft = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.22), hairMat);
      tuft.position.set(0, 0.55, 0.16);
      this.headGroup.add(tuft);
    }

    // Oversized Round Pink Glasses (Galakxy Signature!)
    if (config.glasses) {
      const frameMat = new THREE.MeshStandardMaterial({ color: '#ff6ba9', roughness: 0.3 });
      const lensMat = new THREE.MeshStandardMaterial({ color: '#ffd6eb', transparent: true, opacity: 0.38, roughness: 0.1 });
      for (const side of [-1, 1]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.022, 8, 18), frameMat);
        ring.position.set(side * 0.145, 0.04, 0.36);
        this.headGroup.add(ring);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.11, 16), lensMat);
        lens.position.set(side * 0.145, 0.04, 0.362);
        this.headGroup.add(lens);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.024, 0.024), frameMat);
      bridge.position.set(0, 0.05, 0.36);
      this.headGroup.add(bridge);
    }

    // Blowable Pink Bubblegum Accessory!
    if (config.bubblegum) {
      const bub = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 14, 14),
        new THREE.MeshStandardMaterial({ color: '#ff7eb6', transparent: true, opacity: 0.85, roughness: 0.15 })
      );
      bub.position.set(0, -0.07, 0.44);
      this.bubbleMesh = bub;
      this.headGroup.add(bub);
    }

    // Hat Mount
    this.hatMount.position.set(0, 0.48, 0);
    this.buildHat(config.hat);
    this.headGroup.add(this.hatMount);
    this.bodyGroup.add(this.headGroup);

    // Blocky-modern Roblox Arms
    this.leftArm.position.set(-0.5, 1.38, 0);
    this.rightArm.position.set(0.5, 1.38, 0);
    for (const armGroup of [this.leftArm, this.rightArm]) {
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.44, 0.26), shirtMat);
      sleeve.position.y = -0.2;
      sleeve.castShadow = true;
      armGroup.add(sleeve);

      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.24), skinMat);
      hand.position.y = -0.5;
      armGroup.add(hand);
      this.bodyGroup.add(armGroup);
    }

    // Blocky-modern Roblox Legs
    this.leftLeg.position.set(-0.19, 0.68, 0);
    this.rightLeg.position.set(0.19, 0.68, 0);
    for (const legGroup of [this.leftLeg, this.rightLeg]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.56, 0.32), pantsMat);
      leg.position.y = -0.28;
      leg.castShadow = true;
      legGroup.add(leg);

      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.38), shoeMat);
      shoe.position.set(0, -0.6, 0.04);
      shoe.castShadow = true;
      legGroup.add(shoe);
      this.bodyGroup.add(legGroup);
    }

    // Back accessory mount
    this.backMount.position.set(0, 1.1, -0.36);
    this.buildBack(config.back);
    this.bodyGroup.add(this.backMount);

    // Right hand RP Item Mount + Feet Skateboard Mount
    this.handMount.position.set(0, -0.54, 0.14);
    this.rightArm.add(this.handMount);
    this.buildHeldItem(config.heldItem || 'none', Boolean(config.flashlightOn));

    // Name tag
    if (this.nameSprite) {
      this.root.remove(this.nameSprite);
    }
    this.nameSprite = this.createTextSprite(config.name || 'PikoKaşif', '#27304d', 'rgba(255,255,255,0.9)', 24);
    this.nameSprite.position.set(0, 2.55, 0);
    this.root.add(this.nameSprite);
  }

  private buildHat(hat: AvatarConfig['hat']) {
    if (hat === 'none') return;

    if (hat === 'cat_ears') {
      const earMat = new THREE.MeshStandardMaterial({ color: '#ff6b9d', roughness: 0.45 });
      const innerMat = new THREE.MeshStandardMaterial({ color: '#ffd6e5', roughness: 0.6 });
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.28, 4), earMat);
        ear.position.set(side * 0.24, 0.12, 0);
        ear.rotation.z = -side * 0.32;
        this.hatMount.add(ear);

        const inner = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 4), innerMat);
        inner.position.set(side * 0.24, 0.11, 0.04);
        inner.rotation.z = -side * 0.32;
        this.hatMount.add(inner);
      }
    } else if (hat === 'crown') {
      const goldMat = new THREE.MeshStandardMaterial({ color: '#ffd23f', metalness: 0.35, roughness: 0.3 });
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.18, 8), goldMat);
      ring.position.y = 0.1;
      this.hatMount.add(ring);
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 4), goldMat);
        spike.position.set(Math.cos(angle) * 0.19, 0.24, Math.sin(angle) * 0.19);
        this.hatMount.add(spike);
      }
    } else if (hat === 'cap') {
      const capMat = new THREE.MeshStandardMaterial({ color: '#4d96ff', roughness: 0.5 });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.48), capMat);
      dome.position.y = -0.26;
      this.hatMount.add(dome);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.34), capMat);
      visor.position.set(0, -0.05, 0.36);
      this.hatMount.add(visor);
    } else if (hat === 'astro') {
      const glassMat = new THREE.MeshStandardMaterial({
        color: '#a8e6ff',
        transparent: true,
        opacity: 0.38,
        roughness: 0.1,
        metalness: 0.2
      });
      const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.54, 20, 20), glassMat);
      bubble.position.y = -0.35;
      this.hatMount.add(bubble);
      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.06, 10, 20),
        new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 })
      );
      collar.rotation.x = Math.PI / 2;
      collar.position.y = -0.7;
      this.hatMount.add(collar);
    } else if (hat === 'reversed_cap') {
      const capMat = new THREE.MeshStandardMaterial({ color: '#1e1b2e', roughness: 0.45 });
      const whiteMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.41, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.48), capMat);
      dome.position.y = -0.22;
      this.hatMount.add(dome);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.06, 0.34), whiteMat);
      visor.position.set(0, -0.04, -0.36); // Reversed backward visor!
      this.hatMount.add(visor);
    } else if (hat === 'jester_ears') {
      const blkMat = new THREE.MeshStandardMaterial({ color: '#14121d', roughness: 0.35 });
      const pnkMat = new THREE.MeshStandardMaterial({ color: '#ff5d9e', emissive: '#ff5d9e', emissiveIntensity: 0.35 });
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.52, 8), blkMat);
        ear.position.set(side * 0.26, 0.22, 0);
        ear.rotation.z = -side * 0.42;
        this.hatMount.add(ear);
        const bob = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), pnkMat);
        bob.position.set(side * 0.38, 0.44, 0);
        this.hatMount.add(bob);
      }
    } else if (hat === 'wizard') {
      const wizMat = new THREE.MeshStandardMaterial({ color: '#7545db', roughness: 0.55 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.06, 18), wizMat);
      brim.position.y = 0.02;
      this.hatMount.add(brim);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.72, 16), wizMat);
      cone.position.y = 0.38;
      cone.rotation.z = 0.12;
      this.hatMount.add(cone);
    }
  }

  private buildBack(back: AvatarConfig['back']) {
    if (back === 'none') return;

    if (back === 'wings' || back === 'bat_wings') {
      const isBat = back === 'bat_wings';
      const wings = new THREE.Group();
      const wingMat = new THREE.MeshStandardMaterial({
        color: isBat ? '#1f1630' : '#b8f2ff',
        emissive: isBat ? '#9333ea' : '#6ad9ff',
        emissiveIntensity: isBat ? 0.35 : 0.3,
        transparent: !isBat,
        opacity: isBat ? 1.0 : 0.85,
        roughness: 0.25
      });
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(isBat ? 0.68 : 0.55, isBat ? 0.5 : 0.42, 0.05), wingMat);
        wing.position.set(side * 0.4, 0.14, -0.08);
        wing.rotation.y = side * 0.42;
        wing.rotation.z = side * (isBat ? 0.35 : 0.2);
        wings.add(wing);
      }
      this.wingsGroup = wings;
      this.backMount.add(wings);
    } else if (back === 'backpack') {
      const bagMat = new THREE.MeshStandardMaterial({ color: '#ff8c42', roughness: 0.55 });
      const bag = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 0.26), bagMat);
      bag.position.set(0, 0, -0.1);
      bag.castShadow = true;
      this.backMount.add(bag);
    } else if (back === 'jetpack') {
      const bodyMat = new THREE.MeshStandardMaterial({ color: '#e6eef8', metalness: 0.3, roughness: 0.3 });
      const flameMat = new THREE.MeshBasicMaterial({ color: '#ff9f1c' });
      for (const side of [-1, 1]) {
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.54, 12), bodyMat);
        cyl.position.set(side * 0.16, 0.04, -0.08);
        this.backMount.add(cyl);
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 8), flameMat);
        flame.rotation.x = Math.PI;
        flame.position.set(side * 0.16, -0.32, -0.08);
        this.backMount.add(flame);
      }
    }
  }

  private buildHeldItem(item: HeldItemId, flashlightOn: boolean) {
    if (item === 'none') return;

    if (item === 'flashlight') {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.06, 0.36, 10),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 })
      );
      body.rotation.x = Math.PI / 2;
      this.handMount.add(body);

      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.095, 0.075, 0.08, 10),
        new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#fff3b0', emissiveIntensity: flashlightOn ? 1.5 : 0.1 })
      );
      lens.rotation.x = Math.PI / 2;
      lens.position.z = 0.2;
      this.handMount.add(lens);

      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(1.5, 6.2, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: '#fff6cc',
          transparent: true,
          opacity: flashlightOn ? 0.24 : 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide
        })
      );
      cone.rotation.x = -Math.PI / 2;
      cone.position.z = 3.35;
      cone.visible = flashlightOn;
      this.flashCone = cone;
      this.handMount.add(cone);

      if (this.isLocal) {
        const spot = new THREE.SpotLight('#fff6d6', flashlightOn ? 4.2 : 0, 28, 0.48, 0.65, 1.3);
        spot.position.set(0, 0, 0.25);
        spot.target = this.flashTarget;
        this.flashSpot = spot;
        this.handMount.add(spot);
      }
    } else if (item === 'pizza') {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.11, 0.62),
        new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 })
      );
      box.position.set(-0.22, 0.02, 0.26);
      this.handMount.add(box);
      const logo = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 0.12, 12),
        new THREE.MeshStandardMaterial({ color: '#ef4444' })
      );
      logo.position.set(-0.22, 0.025, 0.26);
      this.handMount.add(logo);
    } else if (item === 'guitar') {
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.52, 0.14),
        new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.35 })
      );
      g.add(body);
      const neck = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.72, 0.08),
        new THREE.MeshStandardMaterial({ color: '#9a5b25' })
      );
      neck.position.y = 0.56;
      g.add(neck);
      const pick = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, 0.16, 12),
        new THREE.MeshStandardMaterial({ color: '#ffffff' })
      );
      pick.rotation.x = Math.PI / 2;
      pick.position.y = -0.05;
      g.add(pick);
      g.position.set(-0.25, 0.18, 0.22);
      g.rotation.z = 0.85;
      this.handMount.add(g);
    } else if (item === 'medkit') {
      const kit = new THREE.Mesh(
        new THREE.BoxGeometry(0.44, 0.34, 0.22),
        new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 })
      );
      kit.position.set(0, -0.08, 0.1);
      this.handMount.add(kit);
      const redMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.24), redMat);
      v.position.set(0, -0.08, 0.1);
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.24), redMat);
      h.position.set(0, -0.08, 0.1);
      this.handMount.add(v, h);
    } else if (item === 'whistle') {
      const w = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.12, 0.22),
        new THREE.MeshStandardMaterial({ color: '#3b82f6', metalness: 0.5, roughness: 0.3 })
      );
      w.position.set(0, 0, 0.08);
      this.handMount.add(w);
    } else if (item === 'icecream') {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.12, 0.34, 10),
        new THREE.MeshStandardMaterial({ color: '#e2a354', roughness: 0.7 })
      );
      cone.rotation.x = Math.PI;
      cone.position.set(0, 0.06, 0.12);
      this.handMount.add(cone);
      const s1 = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 12, 12),
        new THREE.MeshStandardMaterial({ color: '#ff7aa2', roughness: 0.4 })
      );
      s1.position.set(0, 0.26, 0.12);
      const s2 = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 12, 12),
        new THREE.MeshStandardMaterial({ color: '#80ed99', roughness: 0.4 })
      );
      s2.position.set(0, 0.4, 0.12);
      this.handMount.add(s1, s2);
    } else if (item === 'skateboard') {
      const sb = new THREE.Group();
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(0.54, 0.08, 1.38),
        new THREE.MeshStandardMaterial({ color: '#ff5d9e', roughness: 0.4 })
      );
      deck.position.y = 0.14;
      deck.castShadow = true;
      sb.add(deck);
      const grip = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.09, 1.24),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.9 })
      );
      grip.position.y = 0.145;
      sb.add(grip);
      const wheelMat = new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: 0.4 });
      for (const wx of [-0.22, 0.22]) {
        for (const wz of [-0.46, 0.46]) {
          const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.09, 10), wheelMat);
          wh.rotation.z = Math.PI / 2;
          wh.position.set(wx, 0.08, wz);
          sb.add(wh);
        }
      }
      this.skateboardMesh = sb;
      this.feetMount.add(sb);
    } else if (item === 'diamond') {
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        new THREE.MeshStandardMaterial({
          color: '#38f0ff',
          emissive: '#00d4ff',
          emissiveIntensity: 1.4,
          roughness: 0.08,
          metalness: 0.2
        })
      );
      gem.position.set(0, 0.12, 0.16);
      this.handMount.add(gem);
    }
  }

  public triggerKickflip() {
    this.kickflipSpin = Math.PI * 2;
  }

  public setFlashlightState(on: boolean) {
    this.config.flashlightOn = on;
    if (this.flashCone) {
      this.flashCone.visible = on;
      (this.flashCone.material as THREE.MeshBasicMaterial).opacity = on ? 0.24 : 0;
    }
    if (this.flashSpot) {
      this.flashSpot.intensity = on ? 4.2 : 0;
    }
  }

  public playEmote(emote: EmoteType, durationSec = 2.6) {
    this.currentEmote = emote;
    this.emoteEndAt = performance.now() + durationSec * 1000;
  }

  public showChat(text: string) {
    if (!text) return;
    if (this.chatSprite) {
      this.root.remove(this.chatSprite);
    }
    this.chatSprite = this.createTextSprite(text, '#1f2b4d', 'rgba(255, 251, 224, 0.96)', 26);
    this.chatSprite.position.set(0, 3.15, 0);
    this.root.add(this.chatSprite);
    this.chatHideAt = performance.now() + 4500;
  }

  public update(dt: number, isMoving: boolean, isJumping: boolean, inCar = false) {
    this.animTime += dt;

    if (this.chatSprite && performance.now() > this.chatHideAt) {
      this.root.remove(this.chatSprite);
      this.chatSprite = null;
    }

    if (this.currentEmote !== 'none' && performance.now() > this.emoteEndAt) {
      this.currentEmote = 'none';
    }

    if (inCar) {
      this.bodyGroup.position.y = 0.25;
      this.bodyGroup.rotation.z = 0;
      this.leftLeg.rotation.x = -1.35;
      this.rightLeg.rotation.x = -1.35;
      this.leftArm.rotation.x = -1.05;
      this.rightArm.rotation.x = -1.05;
      this.leftArm.rotation.z = -0.1;
      this.rightArm.rotation.z = 0.1;
      return;
    }

    // Wings gentle flap
    if (this.wingsGroup) {
      const flap = Math.sin(this.animTime * (isJumping ? 16 : 6)) * 0.25;
      this.wingsGroup.children[0].rotation.y = -0.4 + flap;
      this.wingsGroup.children[1].rotation.y = 0.4 - flap;
    }

    // Bubblegum playful inflate & shrink cycle
    if (this.bubbleMesh) {
      const s = 0.65 + (Math.sin(this.animTime * 2.6) * 0.5 + 0.5) * 0.7;
      this.bubbleMesh.scale.setScalar(s);
    }

    // Reset base transforms
    this.bodyGroup.position.y = 0;
    this.bodyGroup.rotation.z = 0;
    this.bodyGroup.rotation.x = 0;
    this.headGroup.rotation.z = 0;

    if (this.currentEmote === 'backflip') {
      const remain = Math.max(0, (this.emoteEndAt - performance.now()) / 1200);
      this.bodyGroup.position.y = Math.sin(remain * Math.PI) * 1.45;
      this.bodyGroup.rotation.x = -remain * Math.PI * 2;
      this.leftArm.rotation.z = -2.2;
      this.rightArm.rotation.z = 2.2;
      return;
    }

    if (this.currentEmote === 'wave') {
      this.rightArm.rotation.z = 2.5 + Math.sin(this.animTime * 12) * 0.35;
      this.leftArm.rotation.z = 0;
      this.leftArm.rotation.x = 0;
      this.rightArm.rotation.x = 0;
    } else if (this.currentEmote === 'dance') {
      this.bodyGroup.position.y = Math.abs(Math.sin(this.animTime * 8)) * 0.18;
      this.bodyGroup.rotation.z = Math.sin(this.animTime * 6) * 0.14;
      this.leftArm.rotation.z = -1.6 + Math.sin(this.animTime * 8) * 0.6;
      this.rightArm.rotation.z = 1.6 + Math.cos(this.animTime * 8) * 0.6;
      this.leftLeg.rotation.x = Math.sin(this.animTime * 8) * 0.35;
      this.rightLeg.rotation.x = -Math.sin(this.animTime * 8) * 0.35;
      return;
    } else if (this.currentEmote === 'cheer' || this.currentEmote === 'heart') {
      this.bodyGroup.position.y = Math.abs(Math.sin(this.animTime * 10)) * 0.28;
      this.leftArm.rotation.z = -2.6;
      this.rightArm.rotation.z = 2.6;
    } else if (isJumping) {
      this.leftArm.rotation.z = -1.8;
      this.rightArm.rotation.z = 1.8;
      this.leftLeg.rotation.x = 0.35;
      this.rightLeg.rotation.x = -0.25;
      return;
    } else {
      this.leftArm.rotation.z = -0.15;
      this.rightArm.rotation.z = 0.15;
    }

    if (isMoving) {
      const swing = Math.sin(this.animTime * 11) * 0.72;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      if (this.currentEmote === 'none') {
        this.leftArm.rotation.x = -swing * 0.8;
        this.rightArm.rotation.x = swing * 0.8;
      }
      this.bodyGroup.position.y = Math.abs(Math.sin(this.animTime * 11)) * 0.1;
    } else {
      this.leftLeg.rotation.x *= 0.82;
      this.rightLeg.rotation.x *= 0.82;
      if (this.currentEmote === 'none') {
        this.leftArm.rotation.x *= 0.82;
        this.rightArm.rotation.x *= 0.82;
      }
      this.bodyGroup.position.y = Math.sin(this.animTime * 2.5) * 0.03;
    }

    if (this.skateboardMesh) {
      if (this.kickflipSpin > 0) {
        const step = Math.min(this.kickflipSpin, dt * 11);
        this.kickflipSpin -= step;
        this.skateboardMesh.rotation.z = this.kickflipSpin;
      } else {
        this.skateboardMesh.rotation.z = 0;
      }
      this.bodyGroup.position.y += 0.16;
    }

    const held = this.config.heldItem || 'none';
    if (
      !inCar &&
      this.currentEmote === 'none' &&
      (held === 'flashlight' || held === 'pizza' || held === 'icecream' || held === 'whistle' || held === 'guitar' || held === 'diamond')
    ) {
      this.rightArm.rotation.x = held === 'guitar' ? -0.9 : -1.25;
      if (held === 'pizza' || held === 'guitar') {
        this.leftArm.rotation.x = -1.1;
      }
    }
  }

  private createTextSprite(text: string, color: string, bg: string, fontSize: number): THREE.Sprite {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    ctx.font = `700 ${fontSize}px Nunito, Fredoka, sans-serif`;
    const metrics = ctx.measureText(text);
    const padX = 24;
    const width = Math.max(120, Math.ceil(metrics.width + padX * 2));
    const height = fontSize + 28;
    canvas.width = width;
    canvas.height = height;

    ctx.font = `700 ${fontSize}px Nunito, Fredoka, sans-serif`;
    ctx.fillStyle = bg;
    const r = height / 2;
    ctx.beginPath();
    ctx.roundRect(4, 4, width - 8, height - 8, r);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, height / 2 + 1);

    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    const scale = 0.0085;
    sprite.scale.set(width * scale, height * scale, 1);
    return sprite;
  }

  public getConfig(): AvatarConfig {
    return this.config;
  }
}
