import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AvatarConfig, EmoteType, HeldItemId } from '../../../shared/types';
import { AVATAR_AGE_CATALOG, FACE_EMOTION_CATALOG } from '../data/catalog';
import { ChibiFaceRenderer, drawRoundedRect, type FaceExpression } from './faceTexture';
import {
  buildCctvTabletMesh,
  buildFoodTrayMesh,
  buildMagicWandMesh,
  buildMoneyBagMesh,
  buildStrollerMesh,
  buildSwaddledBabyMesh,
  buildSyringeMesh
} from './rpProps';

// Singleton GLB Template Cache so player + multiplayer friends + NPCs share 100% of sculpted Blender geometry!
let sharedChibiTemplate: THREE.Group | null = null;
let loadPromise: Promise<THREE.Group | null> | null = null;

function loadChibiTemplate(): Promise<THREE.Group | null> {
  if (sharedChibiTemplate) return Promise.resolve(sharedChibiTemplate);
  if (!loadPromise) {
    const loader = new GLTFLoader();
    loadPromise = loader
      .loadAsync('/models/piko_chibi_avatar.glb')
      .then((gltf) => {
        gltf.scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.castShadow = true;
            m.receiveShadow = true;
          }
        });
        sharedChibiTemplate = gltf.scene;
        return sharedChibiTemplate;
      })
      .catch((err) => {
        console.error('[AvatarMesh] Failed to load /models/piko_chibi_avatar.glb:', err);
        return null;
      });
  }
  return loadPromise;
}

export class AvatarMesh {
  public readonly root = new THREE.Group();
  private visualRoot = new THREE.Group();
  private umbrellaGroup = new THREE.Group();

  // Named Rig Nodes from Blender GLB
  private pelvisNode: THREE.Object3D | null = null;
  private torsoNode: THREE.Object3D | null = null;
  private headNode: THREE.Object3D | null = null;
  private armLNode: THREE.Object3D | null = null;
  private armRNode: THREE.Object3D | null = null;
  private legLNode: THREE.Object3D | null = null;
  private legRNode: THREE.Object3D | null = null;
  private wingsAngelNode: THREE.Object3D | null = null;
  private wingsBatNode: THREE.Object3D | null = null;
  private hairBunsNode: THREE.Object3D | null = null;
  private hairShortNode: THREE.Object3D | null = null;
  private skirtNode: THREE.Object3D | null = null;

  // Per-instance tintable cloned materials
  private matSlots: Record<string, THREE.MeshStandardMaterial> = {};
  private ownedMaterials: THREE.Material[] = [];
  private faceRenderer: ChibiFaceRenderer;
  private disposed = false;

  // Dynamic Mounts (Handheld RP Items, Skateboard, Bubblegum)
  private handMount = new THREE.Group();
  private feetMount = new THREE.Group();
  private bubbleMesh: THREE.Mesh | null = null;
  private flashCone: THREE.Mesh | null = null;
  private flashSpot: THREE.SpotLight | null = null;
  private flashTarget = new THREE.Object3D();
  private skateboardMesh: THREE.Group | null = null;
  private kickflipSpin = 0;

  private nameSprite: THREE.Sprite | null = null;
  private chatSprite: THREE.Sprite | null = null;
  private chatHideAt = 0;
  private photoHidden = false;
  private lodNameVisible = true;
  private shadowCasting = true;

  private animTime = Math.random() * 10;
  private nextBlinkAt = performance.now() + 2000 + Math.random() * 2500;
  private blinkEndAt = 0;
  public currentEmote: EmoteType = 'none';
  private emoteEndAt = 0;
  private isLocal: boolean;
  private glbReady = false;

  constructor(private config: AvatarConfig, isLocal = false) {
    this.isLocal = isLocal;
    this.faceRenderer = new ChibiFaceRenderer('#7C4DFF');
    this.root.add(this.visualRoot);
    this.root.add(this.umbrellaGroup);
    this.root.add(this.feetMount);
    this.flashTarget.position.set(0, 1.0, 8);
    this.root.add(this.flashTarget);

    this.updateNameTag();
    this.initFromTemplate();
  }

  private async initFromTemplate() {
    const tpl = await loadChibiTemplate();
    if (!tpl || this.disposed) return;

    const clone = tpl.clone(true);
    // Clone only the 5 tintable materials + FacePlate material per character instance!
    const tintNames = new Set(['Mat_Skin', 'Mat_Shirt', 'Mat_Pants', 'Mat_Hair', 'Mat_Shoes']);
    const clonedMap = new Map<string, THREE.MeshStandardMaterial>();

    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const orig = mesh.material as THREE.MeshStandardMaterial;
        if (!orig) return;

        if (obj.name === 'FacePlate') {
          const faceMat = new THREE.MeshStandardMaterial({
            map: this.faceRenderer.texture,
            transparent: true,
            alphaTest: 0.04,
            roughness: 0.32,
            emissive: new THREE.Color('#ffffff'),
            emissiveMap: this.faceRenderer.texture,
            emissiveIntensity: 0.14,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2
          });
          this.ownedMaterials.push(faceMat);
          mesh.material = faceMat;
          mesh.castShadow = false;
        } else if (tintNames.has(orig.name)) {
          let m = clonedMap.get(orig.name);
          if (!m) {
            m = orig.clone();
            clonedMap.set(orig.name, m);
            this.matSlots[orig.name] = m;
            this.ownedMaterials.push(m);
          }
          mesh.material = m;
        } else if (orig.name === 'Mat_PinkLens' || orig.name === 'Mat_AstroGlass') {
          const gm = orig.clone();
          gm.transparent = true;
          gm.opacity = orig.name === 'Mat_PinkLens' ? 0.34 : 0.32;
          gm.depthWrite = false;
          this.ownedMaterials.push(gm);
          mesh.material = gm;
        }
      }
    });

    this.pelvisNode = clone.getObjectByName('Pelvis') || null;
    this.torsoNode = clone.getObjectByName('Torso') || null;
    this.headNode = clone.getObjectByName('Head') || null;
    this.armLNode = clone.getObjectByName('ArmL') || null;
    this.armRNode = clone.getObjectByName('ArmR') || null;
    this.legLNode = clone.getObjectByName('LegL') || null;
    this.legRNode = clone.getObjectByName('LegR') || null;
    this.wingsAngelNode = clone.getObjectByName('Wings_wings') || null;
    this.wingsBatNode = clone.getObjectByName('Wings_bat_wings') || null;
    this.hairBunsNode = clone.getObjectByName('Hair_SpaceBuns') || null;
    this.hairShortNode = clone.getObjectByName('Hair_Short') || null;
    this.skirtNode = clone.getObjectByName('Skirt_Pleated') || null;

    // Attach Handheld RP Item Mount to Right Hand!
    if (this.armRNode) {
      this.handMount.position.set(0, -0.38, 0.08);
      this.armRNode.add(this.handMount);
    }

    // Attach Blowable Pink Bubblegum Bubble to Head front mouth!
    if (this.headNode) {
      const bub = new THREE.Mesh(
        new THREE.SphereGeometry(0.082, 16, 16),
        new THREE.MeshStandardMaterial({
          color: '#ff7eb6',
          transparent: true,
          opacity: 0.84,
          roughness: 0.14
        })
      );
      bub.position.set(0.04, 0.252, 0.40);
      bub.visible = false;
      this.bubbleMesh = bub;
      this.headNode.add(bub);
    }

    this.visualRoot.clear();
    this.visualRoot.add(clone);
    this.glbReady = true;
    this.applyConfig();
  }

  public rebuild(config: AvatarConfig) {
    this.config = { ...config };
    this.updateNameTag();
    this.applyConfig();
  }

  private applyConfig() {
    const cfg = this.config;

    // 1. Umbrella Prank Mode
    this.umbrellaGroup.clear();
    if (cfg.umbrellaMode) {
      this.visualRoot.visible = false;
      this.umbrellaGroup.visible = true;
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 1.7, 10),
        new THREE.MeshStandardMaterial({ color: '#1e293b' })
      );
      pole.position.y = 1.0;
      const canopy = new THREE.Mesh(
        new THREE.ConeGeometry(1.1, 0.62, 10),
        new THREE.MeshStandardMaterial({ color: cfg.shirtColor || '#ff5d9e', roughness: 0.4 })
      );
      canopy.position.y = 1.92;
      canopy.castShadow = true;
      const shoeMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
      for (const sx of [-0.18, 0.18]) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.32), shoeMat);
        s.position.set(sx, 0.1, 0.04);
        this.umbrellaGroup.add(s);
      }
      this.umbrellaGroup.add(pole, canopy);
      if (!this.shadowCasting) this.applyShadowCasting();
      return;
    }

    this.visualRoot.visible = true;
    this.umbrellaGroup.visible = false;

    if (!this.glbReady) return;

    // 2. Apply Live Colors to Cloned Materials!
    if (this.matSlots.Mat_Skin) this.matSlots.Mat_Skin.color.set(cfg.skinColor || '#FFD5B4');
    if (this.matSlots.Mat_Shirt) this.matSlots.Mat_Shirt.color.set(cfg.shirtColor || '#4D96FF');
    if (this.matSlots.Mat_Pants) this.matSlots.Mat_Pants.color.set(cfg.pantsColor || '#2B3A67');
    if (this.matSlots.Mat_Hair) this.matSlots.Mat_Hair.color.set(cfg.hairColor || '#5C3D2E');
    if (this.matSlots.Mat_Shoes) this.matSlots.Mat_Shoes.color.set(cfg.pantsColor || '#C084FC');

    // Harmonize glossy anime eye iris color nicely with character vibe!
    const isLilac = (cfg.hairColor || '').toLowerCase() === '#c8a2ff' || (cfg.hairColor || '').toLowerCase() === '#f472b6';
    this.faceRenderer.setIrisColor(isLilac ? '#9333EA' : '#3B6CFF');

    // 3. Toggle Modular Hair, Skirt, Glasses, Bubblegum, Hats & Wings!
    const useBuns = cfg.hairStyle === 'space_buns';
    if (this.hairBunsNode) this.hairBunsNode.visible = useBuns;
    if (this.hairShortNode) this.hairShortNode.visible = !useBuns;
    if (this.skirtNode) this.skirtNode.visible = useBuns;

    const rootObj = this.visualRoot.children[0];
    if (rootObj) {
      const glasses = rootObj.getObjectByName('Acc_Glasses');
      if (glasses) glasses.visible = Boolean(cfg.glasses);

      const hatIds = ['reversed_cap', 'cap', 'jester_ears', 'cat_ears', 'crown', 'wizard', 'astro'];
      for (const hid of hatIds) {
        const hn = rootObj.getObjectByName(`Hat_${hid}`);
        if (hn) hn.visible = cfg.hat === hid;
      }

      const backNodes: Record<string, string> = {
        wings: 'Wings_wings',
        bat_wings: 'Wings_bat_wings',
        backpack: 'Back_backpack',
        jetpack: 'Back_jetpack'
      };
      for (const [bid, nodeName] of Object.entries(backNodes)) {
        const bn = rootObj.getObjectByName(nodeName);
        if (bn) bn.visible = cfg.back === bid;
      }
    }

    if (this.bubbleMesh) {
      this.bubbleMesh.visible = Boolean(cfg.bubblegum);
    }

    // 3b. Avatar Age / Size Scaling (Bebek / Çocuk / Genç / Yetişkin!)
    const ageSpec = AVATAR_AGE_CATALOG.find((a) => a.id === (cfg.age || 'teen')) || AVATAR_AGE_CATALOG[2];
    this.visualRoot.scale.setScalar(ageSpec.scale);
    if (this.headNode) {
      this.headNode.scale.setScalar(ageSpec.headScaleBoost);
    }
    if (this.nameSprite) {
      this.nameSprite.position.y = ageSpec.nametagY;
    }
    if (this.chatSprite) {
      this.chatSprite.position.y = ageSpec.chatY;
    }

    // 4. Rebuild Handheld RP Items & Skateboard
    this.buildHeldItem(cfg.heldItem || 'none', Boolean(cfg.flashlightOn));
    if (!this.shadowCasting) this.applyShadowCasting();
  }

  private buildHeldItem(item: HeldItemId, flashlightOn: boolean) {
    this.handMount.clear();
    this.feetMount.clear();
    this.flashCone = null;
    this.flashSpot = null;
    this.skateboardMesh = null;

    if (item === 'none') return;

    if (item === 'flashlight') {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.052, 0.32, 10),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 })
      );
      body.rotation.x = Math.PI / 2;
      this.handMount.add(body);

      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.065, 0.07, 10),
        new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#fff3b0', emissiveIntensity: flashlightOn ? 1.5 : 0.1 })
      );
      lens.rotation.x = Math.PI / 2;
      lens.position.z = 0.18;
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
      cone.position.z = 3.3;
      cone.visible = flashlightOn;
      this.flashCone = cone;
      this.handMount.add(cone);

      if (this.isLocal) {
        const spot = new THREE.SpotLight('#fff6d6', flashlightOn ? 4.2 : 0, 28, 0.48, 0.65, 1.3);
        spot.position.set(0, 0, 0.22);
        spot.target = this.flashTarget;
        this.flashSpot = spot;
        this.handMount.add(spot);
      }
    } else if (item === 'pizza') {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 0.10, 0.56),
        new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 })
      );
      box.position.set(-0.18, 0.02, 0.24);
      this.handMount.add(box);
      const logo = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.11, 12),
        new THREE.MeshStandardMaterial({ color: '#ef4444' })
      );
      logo.position.set(-0.18, 0.025, 0.24);
      this.handMount.add(logo);
    } else if (item === 'guitar') {
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.48, 0.12),
        new THREE.MeshStandardMaterial({ color: '#ff5d9e', roughness: 0.32 })
      );
      g.add(body);
      const neck = new THREE.Mesh(
        new THREE.BoxGeometry(0.10, 0.68, 0.07),
        new THREE.MeshStandardMaterial({ color: '#9a5b25' })
      );
      neck.position.y = 0.52;
      g.add(neck);
      g.position.set(-0.22, 0.14, 0.20);
      g.rotation.z = 0.85;
      this.handMount.add(g);
    } else if (item === 'medkit') {
      const kit = new THREE.Mesh(
        new THREE.BoxGeometry(0.40, 0.30, 0.20),
        new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 })
      );
      kit.position.set(0, -0.06, 0.08);
      this.handMount.add(kit);
      const redMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.22), redMat);
      v.position.set(0, -0.06, 0.08);
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.22), redMat);
      h.position.set(0, -0.06, 0.08);
      this.handMount.add(v, h);
    } else if (item === 'whistle') {
      const w = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.11, 0.20),
        new THREE.MeshStandardMaterial({ color: '#3b82f6', metalness: 0.5, roughness: 0.3 })
      );
      w.position.set(0, 0, 0.08);
      this.handMount.add(w);
    } else if (item === 'icecream') {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.11, 0.32, 10),
        new THREE.MeshStandardMaterial({ color: '#e2a354', roughness: 0.7 })
      );
      cone.rotation.x = Math.PI;
      cone.position.set(0, 0.06, 0.10);
      this.handMount.add(cone);
      const s1 = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), new THREE.MeshStandardMaterial({ color: '#ff7aa2', roughness: 0.4 }));
      s1.position.set(0, 0.24, 0.10);
      const s2 = new THREE.Mesh(new THREE.SphereGeometry(0.10, 12, 12), new THREE.MeshStandardMaterial({ color: '#80ed99', roughness: 0.4 }));
      s2.position.set(0, 0.37, 0.10);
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
        new THREE.OctahedronGeometry(0.22, 0),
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
    } else if (item === 'stroller') {
      this.feetMount.add(buildStrollerMesh());
    } else if (item === 'baby') {
      this.handMount.add(buildSwaddledBabyMesh());
    } else if (item === 'food_tray') {
      this.handMount.add(buildFoodTrayMesh());
    } else if (item === 'wand') {
      this.handMount.add(buildMagicWandMesh());
    } else if (item === 'syringe') {
      this.handMount.add(buildSyringeMesh());
    } else if (item === 'money_bag') {
      this.handMount.add(buildMoneyBagMesh());
    } else if (item === 'cctv_tablet') {
      this.handMount.add(buildCctvTabletMesh());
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

  public setLabelsVisible(visible: boolean) {
    this.photoHidden = !visible;
    this.syncLabelVisibility();
  }

  public setNametagLodVisible(visible: boolean) {
    if (this.lodNameVisible === visible) return;
    this.lodNameVisible = visible;
    this.syncLabelVisibility();
  }

  private syncLabelVisibility() {
    if (this.nameSprite) {
      this.nameSprite.visible = !this.photoHidden && this.lodNameVisible;
    }
    if (this.chatSprite) {
      this.chatSprite.visible = !this.photoHidden;
    }
  }

  public setShadowCasting(enabled: boolean): void {
    if (this.shadowCasting === enabled) return;
    this.shadowCasting = enabled;
    this.applyShadowCasting();
  }

  private applyShadowCasting(): void {
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        if (obj.name === 'FacePlate' || obj === this.flashCone) return;
        (obj as THREE.Mesh).castShadow = this.shadowCasting;
      }
    });
  }

  private disposeSprite(sprite: THREE.Sprite | null) {
    if (!sprite) return;
    this.root.remove(sprite);
    const mat = sprite.material as THREE.SpriteMaterial;
    mat.map?.dispose();
    mat.dispose();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.disposeSprite(this.nameSprite);
    this.nameSprite = null;
    this.disposeSprite(this.chatSprite);
    this.chatSprite = null;
    this.faceRenderer.dispose();
    for (const m of this.ownedMaterials) {
      m.dispose();
    }
    this.ownedMaterials.length = 0;
    this.matSlots = {};
  }

  private updateNameTag() {
    this.disposeSprite(this.nameSprite);
    this.nameSprite = null;
    const prefix = this.config.umbrellaMode ? '🌂 ' : '';
    const roleTag = this.config.roleTitle ? `${this.config.roleTitle} • ` : '';
    const ageSpec = AVATAR_AGE_CATALOG.find((a) => a.id === (this.config.age || 'teen')) || AVATAR_AGE_CATALOG[2];
    this.nameSprite = this.createTextSprite(
      `${prefix}${roleTag}${this.config.name || 'PikoKaşif'}`,
      '#27304d',
      'rgba(255,255,255,0.92)',
      24
    );
    this.nameSprite.position.set(0, ageSpec.nametagY, 0);
    this.nameSprite.visible = !this.photoHidden && this.lodNameVisible;
    this.root.add(this.nameSprite);
  }

  public showChat(text: string) {
    if (!text) return;
    this.disposeSprite(this.chatSprite);
    this.chatSprite = null;
    const ageSpec = AVATAR_AGE_CATALOG.find((a) => a.id === (this.config.age || 'teen')) || AVATAR_AGE_CATALOG[2];
    this.chatSprite = this.createTextSprite(text, '#1f2b4d', 'rgba(255, 251, 224, 0.96)', 26);
    this.chatSprite.position.set(0, ageSpec.chatY, 0);
    this.chatSprite.visible = !this.photoHidden;
    this.root.add(this.chatSprite);
    this.chatHideAt = performance.now() + 4500;
  }

  public update(dt: number, isMoving: boolean, isJumping: boolean, inCar = false) {
    this.animTime += dt;
    const now = performance.now();

    if (this.chatSprite && now > this.chatHideAt) {
      this.disposeSprite(this.chatSprite);
      this.chatSprite = null;
    }

    if (this.currentEmote !== 'none' && now > this.emoteEndAt) {
      this.currentEmote = 'none';
    }

    // Umbrella prank bounce
    if (this.config.umbrellaMode) {
      this.umbrellaGroup.position.y = isMoving ? Math.abs(Math.sin(this.animTime * 11)) * 0.22 : Math.sin(this.animTime * 3) * 0.04;
      this.umbrellaGroup.rotation.z = isMoving ? Math.sin(this.animTime * 11) * 0.14 : 0;
      return;
    }

    if (!this.glbReady || !this.pelvisNode) return;

    // 1. Live Emotional & Auto-Blinking Anime-Chibi Face!
    const baseEmotion = this.config.faceEmotion || 'normal';
    const emotionMeta = FACE_EMOTION_CATALOG.find((e) => e.id === baseEmotion);
    let targetExpr: FaceExpression = baseEmotion;
    if (this.currentEmote === 'dance' || this.currentEmote === 'wave') targetExpr = 'happy';
    else if (this.currentEmote === 'cheer' || this.currentEmote === 'backflip') targetExpr = 'star';
    else if (this.currentEmote === 'heart') targetExpr = 'heart';
    else if (!emotionMeta?.pauseAutoBlink) {
      if (now >= this.nextBlinkAt) {
        this.blinkEndAt = now + 125;
        this.nextBlinkAt = now + 2600 + Math.random() * 2600;
      }
      if (now < this.blinkEndAt) targetExpr = 'blink';
    }
    this.faceRenderer.draw(targetExpr);

    // 2. Bubblegum playful inflate/deflate!
    if (this.bubbleMesh && this.bubbleMesh.visible) {
      const s = 0.65 + (Math.sin(this.animTime * 2.6) * 0.5 + 0.5) * 0.72;
      this.bubbleMesh.scale.setScalar(s);
    }

    // 3. Secondary Wing Flap
    const flapSpeed = isJumping ? 15 : 5.5;
    const flapAmp = isJumping ? 0.26 : 0.10;
    for (const wn of [this.wingsAngelNode, this.wingsBatNode]) {
      if (wn && wn.visible) {
        wn.scale.x = 1 + Math.sin(this.animTime * flapSpeed) * flapAmp;
      }
    }

    // Base rest transforms
    this.pelvisNode.position.y = 0.54;
    this.pelvisNode.rotation.set(0, 0, 0);
    this.pelvisNode.scale.set(1, 1, 1);
    if (this.torsoNode) this.torsoNode.rotation.set(0, 0, 0);
    if (this.headNode) this.headNode.rotation.set(0, 0, Math.sin(this.animTime * 1.9) * 0.045);

    // Sitting inside a Brookhaven Vehicle
    if (inCar) {
      this.pelvisNode.position.y = 0.56;
      if (this.legLNode) this.legLNode.rotation.x = -1.35;
      if (this.legRNode) this.legRNode.rotation.x = -1.35;
      if (this.armLNode) { this.armLNode.rotation.x = -1.05; this.armLNode.rotation.z = 0.15; }
      if (this.armRNode) { this.armRNode.rotation.x = -1.05; this.armRNode.rotation.z = -0.15; }
      return;
    }

    // 4. Emote Animations
    if (this.currentEmote === 'backflip') {
      const remain = Math.max(0, (this.emoteEndAt - now) / 1200);
      this.pelvisNode.position.y = 0.54 + Math.sin(remain * Math.PI) * 1.45;
      this.pelvisNode.rotation.x = -remain * Math.PI * 2;
      if (this.armLNode) this.armLNode.rotation.z = 2.1;
      if (this.armRNode) this.armRNode.rotation.z = -2.1;
      return;
    }

    if (this.currentEmote === 'dance') {
      this.pelvisNode.position.y = 0.54 + Math.abs(Math.sin(this.animTime * 8.5)) * 0.16;
      this.pelvisNode.rotation.z = Math.sin(this.animTime * 6) * 0.12;
      if (this.armLNode) { this.armLNode.rotation.z = 1.6 + Math.sin(this.animTime * 8.5) * 0.55; this.armLNode.rotation.x = 0; }
      if (this.armRNode) { this.armRNode.rotation.z = -1.6 + Math.cos(this.animTime * 8.5) * 0.55; this.armRNode.rotation.x = 0; }
      if (this.legLNode) this.legLNode.rotation.x = Math.sin(this.animTime * 8.5) * 0.35;
      if (this.legRNode) this.legRNode.rotation.x = -Math.sin(this.animTime * 8.5) * 0.35;
      return;
    }

    if (this.currentEmote === 'wave') {
      if (this.armRNode) { this.armRNode.rotation.z = -2.45 + Math.sin(this.animTime * 13) * 0.35; this.armRNode.rotation.x = 0; }
      if (this.armLNode) { this.armLNode.rotation.z = 0.22; this.armLNode.rotation.x = 0; }
    } else if (this.currentEmote === 'cheer' || this.currentEmote === 'heart') {
      this.pelvisNode.position.y = 0.54 + Math.abs(Math.sin(this.animTime * 10)) * 0.22;
      if (this.armLNode) { this.armLNode.rotation.z = 2.4; this.armLNode.rotation.x = 0; }
      if (this.armRNode) { this.armRNode.rotation.z = -2.4; this.armRNode.rotation.x = 0; }
    } else if (isJumping) {
      this.pelvisNode.scale.set(0.94, 1.09, 0.94);
      if (this.armLNode) { this.armLNode.rotation.z = 1.75; this.armLNode.rotation.x = 0; }
      if (this.armRNode) { this.armRNode.rotation.z = -1.75; this.armRNode.rotation.x = 0; }
      if (this.legLNode) this.legLNode.rotation.x = 0.38;
      if (this.legRNode) this.legRNode.rotation.x = -0.26;
    } else if (isMoving) {
      const swing = Math.sin(this.animTime * 11.5) * 0.72;
      if (this.legLNode) this.legLNode.rotation.x = swing;
      if (this.legRNode) this.legRNode.rotation.x = -swing;
      if (this.armLNode) { this.armLNode.rotation.x = -swing * 0.75; this.armLNode.rotation.z = 0.22; }
      if (this.armRNode) { this.armRNode.rotation.x = swing * 0.75; this.armRNode.rotation.z = -0.22; }
      if (this.torsoNode) this.torsoNode.rotation.y = swing * 0.14;
      this.pelvisNode.position.y = 0.54 + Math.abs(Math.sin(this.animTime * 11.5)) * 0.09;
    } else {
      // Pixar-style soft squash-and-stretch breathing idle!
      const breath = Math.sin(this.animTime * 2.5);
      this.pelvisNode.scale.set(1 - breath * 0.014, 1 + breath * 0.025, 1 - breath * 0.014);
      if (this.legLNode) this.legLNode.rotation.x *= 0.82;
      if (this.legRNode) this.legRNode.rotation.x *= 0.82;
      if (this.armLNode) { this.armLNode.rotation.x *= 0.82; this.armLNode.rotation.z = 0.22; }
      if (this.armRNode) { this.armRNode.rotation.x *= 0.82; this.armRNode.rotation.z = -0.22; }
    }

    // 5. Skateboard Kickflip & Elevation
    if (this.skateboardMesh) {
      if (this.kickflipSpin > 0) {
        const step = Math.min(this.kickflipSpin, dt * 11);
        this.kickflipSpin -= step;
        this.skateboardMesh.rotation.z = this.kickflipSpin;
      } else {
        this.skateboardMesh.rotation.z = 0;
      }
      this.pelvisNode.position.y += 0.16;
    }

    // 6. Raise Arms cleanly when holding interactive RP items or pushing Baby Stroller!
    const held = this.config.heldItem || 'none';
    if (
      this.currentEmote === 'none' &&
      (held === 'flashlight' ||
        held === 'pizza' ||
        held === 'icecream' ||
        held === 'whistle' ||
        held === 'guitar' ||
        held === 'diamond' ||
        held === 'stroller' ||
        held === 'baby' ||
        held === 'food_tray' ||
        held === 'wand' ||
        held === 'syringe' ||
        held === 'money_bag' ||
        held === 'cctv_tablet')
    ) {
      if (this.armRNode) {
        this.armRNode.rotation.x = held === 'money_bag' ? -0.55 : held === 'guitar' ? -0.95 : -1.18;
        this.armRNode.rotation.z = -0.15;
      }
      if (
        (held === 'pizza' || held === 'guitar' || held === 'stroller' || held === 'baby' || held === 'food_tray' || held === 'cctv_tablet') &&
        this.armLNode
      ) {
        this.armLNode.rotation.x = -1.12;
        this.armLNode.rotation.z = 0.15;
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
    drawRoundedRect(ctx, 4, 4, width - 8, height - 8, r);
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
    const scale = 0.0068;
    sprite.scale.set(width * scale, height * scale, 1);
    return sprite;
  }

  public getConfig(): AvatarConfig {
    return this.config;
  }
}
