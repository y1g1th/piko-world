import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { PetConfig, PetHatId, PetSpecies, PetTrickId } from '../../../shared/types';

const PET_HAT_ANCHORS: Record<PetSpecies, { top: [number, number, number]; eyes: [number, number, number]; scale: number }> = {
  cat: { top: [0, 0.94, 0.22], eyes: [0, 0.72, 0.44], scale: 1.0 },
  dog: { top: [0, 0.94, 0.24], eyes: [0, 0.72, 0.46], scale: 1.02 },
  bunny: { top: [0, 0.96, 0.2], eyes: [0, 0.73, 0.43], scale: 0.95 },
  dragon: { top: [0, 0.98, 0.24], eyes: [0, 0.75, 0.46], scale: 1.02 }
};

// Singleton GLB cache so local player + multiplayer friends share Blender-sculpted pet geometry
let sharedPetsTemplate: THREE.Group | null = null;
let loadPetsPromise: Promise<THREE.Group | null> | null = null;

function loadPetsTemplate(): Promise<THREE.Group | null> {
  if (sharedPetsTemplate) return Promise.resolve(sharedPetsTemplate);
  if (!loadPetsPromise) {
    const loader = new GLTFLoader();
    loadPetsPromise = loader
      .loadAsync('/models/piko_pets.glb')
      .then((gltf) => {
        gltf.scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.castShadow = true;
            m.receiveShadow = true;
          }
        });
        sharedPetsTemplate = gltf.scene;
        return sharedPetsTemplate;
      })
      .catch((err) => {
        console.error('[PetCompanion] Failed to load /models/piko_pets.glb:', err);
        return null;
      });
  }
  return loadPetsPromise;
}

export class PetCompanion {
  public readonly root = new THREE.Group();
  private visual = new THREE.Group();
  private glbModel: THREE.Group | null = null;
  private speciesGroups: Partial<Record<PetSpecies, THREE.Object3D>> = {};
  private bodyMats: THREE.MeshStandardMaterial[] = [];

  // Animated rig pivots from Blender GLB
  private catTailPivot: THREE.Object3D | null = null;
  private dogTailPivot: THREE.Object3D | null = null;
  private dragTailPivot: THREE.Object3D | null = null;
  private dragWingL: THREE.Object3D | null = null;
  private dragWingR: THREE.Object3D | null = null;
  private bunnyEarL: THREE.Object3D | null = null;
  private bunnyEarR: THREE.Object3D | null = null;
  private bunnyEarLBaseRotZ = 0;
  private bunnyEarRBaseRotZ = 0;

  private halo: THREE.Mesh | null = null;
  private hatGroup: THREE.Group | null = null;
  private activeTrick: PetTrickId | null = null;
  private trickTimer = 0;
  private trickDuration = 0;
  private animTime = Math.random() * 6;
  private hopBoost = 0;
  private glbReady = false;
  private shadowCasting = true;

  constructor(private config: PetConfig) {
    this.root.add(this.visual);
    this.initFromTemplate();
  }

  private initFromTemplate() {
    loadPetsTemplate().then((tpl) => {
      if (!tpl) {
        this.buildFallback();
        return;
      }
      const clone = tpl.clone(true);
      this.glbModel = clone;
      this.bodyMats = [];
      this.speciesGroups = {};

      // Clone Mat_PetBody per instance so each pet tints independently
      const clonedBodyMat = new THREE.MeshStandardMaterial({
        color: this.config.color || '#FFB84C',
        roughness: 0.42,
        metalness: 0.04
      });
      this.bodyMats.push(clonedBodyMat);

      clone.traverse((obj) => {
        if (obj.name === 'Pet_cat') this.speciesGroups.cat = obj;
        else if (obj.name === 'Pet_dog') this.speciesGroups.dog = obj;
        else if (obj.name === 'Pet_bunny') this.speciesGroups.bunny = obj;
        else if (obj.name === 'Pet_dragon') this.speciesGroups.dragon = obj;
        else if (obj.name === 'Cat_TailPivot') this.catTailPivot = obj;
        else if (obj.name === 'Dog_TailPivot') this.dogTailPivot = obj;
        else if (obj.name === 'Drag_TailPivot') this.dragTailPivot = obj;
        else if (obj.name === 'Drag_WingPivot_L') this.dragWingL = obj;
        else if (obj.name === 'Drag_WingPivot_R') this.dragWingR = obj;
        else if (obj.name === 'Bunny_Ear_L') {
          this.bunnyEarL = obj;
          this.bunnyEarLBaseRotZ = obj.rotation.z;
        } else if (obj.name === 'Bunny_Ear_R') {
          this.bunnyEarR = obj;
          this.bunnyEarRBaseRotZ = obj.rotation.z;
        }

        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const mat = mesh.material;
          if (Array.isArray(mat)) {
            mesh.material = mat.map((m) => (m.name === 'Mat_PetBody' ? clonedBodyMat : m));
          } else if (mat && mat.name === 'Mat_PetBody') {
            mesh.material = clonedBodyMat;
          }
        }
      });

      this.visual.clear();
      this.visual.add(clone);
      this.glbReady = true;
      this.applyConfig();
    });
  }

  private buildFallback() {
    this.visual.clear();
    const mat = new THREE.MeshStandardMaterial({ color: this.config.color, roughness: 0.45 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 16), mat);
    body.position.y = 0.34;
    this.visual.add(body);
    if (!this.shadowCasting) this.applyShadowCasting();
  }

  public setShadowCasting(enabled: boolean): void {
    if (this.shadowCasting === enabled) return;
    this.shadowCasting = enabled;
    this.applyShadowCasting();
  }

  private applyShadowCasting(): void {
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        if (obj === this.halo) return;
        (obj as THREE.Mesh).castShadow = this.shadowCasting;
      }
    });
  }

  public rebuild(config: PetConfig) {
    this.config = { ...config };
    if (this.glbReady) {
      this.applyConfig();
    }
  }

  private applyConfig() {
    if (!this.glbModel) return;

    // Strictly show ONLY the selected species root group
    const activeSpecies: PetSpecies = this.config.species || 'cat';
    const allSpecies: PetSpecies[] = ['cat', 'dog', 'bunny', 'dragon'];
    for (const sp of allSpecies) {
      const grp = this.speciesGroups[sp];
      if (grp) {
        grp.visible = sp === activeSpecies;
      }
    }

    // Apply body color tint
    const tint = new THREE.Color(this.config.color || '#FFB84C');
    for (const m of this.bodyMats) {
      m.color.copy(tint);
    }

    // Evolution scale
    const scale = this.config.stage === 1 ? 0.92 : this.config.stage === 2 ? 1.08 : 1.24;
    this.visual.scale.setScalar(scale);

    // Stage 3 Star Halo Evolution Glow
    if (this.halo) {
      this.visual.remove(this.halo);
      this.halo = null;
    }
    if (this.config.stage >= 3) {
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.26, 0.036, 10, 24),
        new THREE.MeshBasicMaterial({ color: '#ffe169' })
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.set(0, activeSpecies === 'bunny' ? 1.38 : 1.18, 0.2);
      this.halo = halo;
      this.visual.add(halo);
    }

    // Cute Pet Mini-Hat (Crown / Pink Bow / Shades)
    if (this.hatGroup) {
      this.visual.remove(this.hatGroup);
      this.hatGroup = null;
    }
    const hatId: PetHatId = this.config.hat || 'none';
    const builtHat = this.buildPetHat(hatId);
    if (builtHat) {
      const anchor = PET_HAT_ANCHORS[activeSpecies];
      const pos = hatId === 'shades' ? anchor.eyes : anchor.top;
      builtHat.position.set(pos[0], pos[1], pos[2]);
      builtHat.scale.setScalar(anchor.scale);
      this.hatGroup = builtHat;
      this.visual.add(builtHat);
    }
    if (!this.shadowCasting) this.applyShadowCasting();
  }

  private buildPetHat(hat: PetHatId): THREE.Group | null {
    if (hat === 'none') return null;
    const g = new THREE.Group();
    if (hat === 'crown') {
      const goldMat = new THREE.MeshStandardMaterial({ color: '#ffd23f', metalness: 0.65, roughness: 0.22 });
      const gemMat = new THREE.MeshStandardMaterial({ color: '#ff5d9e', emissive: '#ff5d9e', emissiveIntensity: 0.35, roughness: 0.2 });
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.125, 0.09, 14), goldMat);
      ring.position.y = 0.045;
      ring.castShadow = true;
      g.add(ring);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.12, 6), goldMat);
        tip.position.set(Math.cos(a) * 0.11, 0.13, Math.sin(a) * 0.11);
        g.add(tip);
      }
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), gemMat);
      gem.position.set(0, 0.07, 0.135);
      g.add(gem);
    } else if (hat === 'bow') {
      const bowMat = new THREE.MeshStandardMaterial({ color: '#ff5d9e', roughness: 0.35 });
      const knotMat = new THREE.MeshStandardMaterial({ color: '#ff85b3', roughness: 0.3 });
      for (const sx of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), bowMat);
        wing.scale.set(1.25, 0.82, 0.58);
        wing.position.set(sx * 0.115, 0.05, 0);
        wing.rotation.z = sx * -0.22;
        wing.castShadow = true;
        g.add(wing);
      }
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 10), knotMat);
      knot.position.set(0, 0.05, 0.02);
      g.add(knot);
    } else if (hat === 'shades') {
      const lensMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.12, metalness: 0.65 });
      const frameMat = new THREE.MeshStandardMaterial({ color: '#ffd23f', metalness: 0.7, roughness: 0.25 });
      for (const sx of [-1, 1]) {
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.082, 0.032), lensMat);
        lens.position.set(sx * 0.095, 0, 0);
        g.add(lens);
        const rim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.095, 0.022), frameMat);
        rim.position.set(sx * 0.095, 0, -0.008);
        g.add(rim);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.024, 0.24), frameMat);
        arm.position.set(sx * 0.165, 0.015, -0.12);
        g.add(arm);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.024, 0.026), frameMat);
      bridge.position.set(0, 0.012, 0);
      g.add(bridge);
    }
    return g;
  }

  public performTrick(trick: PetTrickId) {
    this.activeTrick = trick;
    this.trickDuration = trick === 'jump' ? 0.95 : trick === 'spin' ? 1.1 : 1.35;
    this.trickTimer = this.trickDuration;
    this.hopBoost = trick === 'jump' ? 0.45 : 0.25;
  }

  public celebrateHop() {
    this.hopBoost = 0.72;
  }

  public update(dt: number, targetPos: THREE.Vector3) {
    this.animTime += dt;
    const t = this.animTime;
    const isDragon = this.config.species === 'dragon';

    // Desired spot slightly beside & behind player
    const desired = new THREE.Vector3(targetPos.x + 1.45, targetPos.y, targetPos.z + 1.15);
    const diff = desired.clone().sub(this.root.position);
    const horizDist = Math.hypot(diff.x, diff.z);

    let moving = false;
    if (horizDist > 12) {
      this.root.position.copy(desired);
    } else if (horizDist > 0.35) {
      moving = true;
      const speed = Math.min(1, dt * 4.8);
      this.root.position.x += diff.x * speed;
      this.root.position.z += diff.z * speed;
      this.root.position.y += (desired.y - this.root.position.y) * Math.min(1, dt * 7);

      const targetRot = Math.atan2(diff.x, diff.z);
      // Smooth angular turn
      let dRot = targetRot - this.root.rotation.y;
      while (dRot > Math.PI) dRot -= Math.PI * 2;
      while (dRot < -Math.PI) dRot += Math.PI * 2;
      this.root.rotation.y += dRot * Math.min(1, dt * 10);
    } else {
      this.root.position.y += (desired.y - this.root.position.y) * Math.min(1, dt * 7);
    }

    // Vertical bounce / dragon flight hover
    if (isDragon) {
      this.visual.position.y = 0.28 + Math.sin(t * 4.4) * 0.1 + this.hopBoost;
    } else if (moving) {
      const bounceFreq = this.config.species === 'bunny' ? 9.5 : 11.5;
      const bounceAmp = this.config.species === 'bunny' ? 0.32 : 0.2;
      this.visual.position.y = Math.abs(Math.sin(t * bounceFreq)) * bounceAmp + this.hopBoost;
    } else {
      this.visual.position.y = Math.abs(Math.sin(t * 2.8)) * 0.04 + this.hopBoost;
    }

    // Species-specific secondary animations!
    if (this.catTailPivot && this.config.species === 'cat') {
      this.catTailPivot.rotation.y = Math.sin(t * 4.2) * 0.38;
    }
    if (this.dogTailPivot && this.config.species === 'dog') {
      // Excited fast puppy wag!
      this.dogTailPivot.rotation.y = Math.sin(t * 14.0) * 0.65;
    }
    if (this.dragTailPivot && isDragon) {
      this.dragTailPivot.rotation.y = Math.sin(t * 5.2) * 0.42;
    }
    if (this.dragWingL && this.dragWingR && isDragon) {
      const flap = Math.sin(t * 10.5) * 0.52;
      this.dragWingL.rotation.z = 0.18 + flap;
      this.dragWingR.rotation.z = -0.18 - flap;
    }
    if (this.bunnyEarL && this.bunnyEarR && this.config.species === 'bunny') {
      const earBob = Math.sin(t * (moving ? 9.5 : 3.2)) * 0.09;
      this.bunnyEarL.rotation.z = this.bunnyEarLBaseRotZ + earBob;
      this.bunnyEarR.rotation.z = this.bunnyEarRBaseRotZ - earBob;
    }

    // Subtle squash-and-stretch on hop + playful tricks!
    const baseScale = this.config.stage === 1 ? 0.92 : this.config.stage === 2 ? 1.08 : 1.24;
    if (this.activeTrick && this.trickTimer > 0) {
      this.trickTimer = Math.max(0, this.trickTimer - dt);
      const p = 1 - this.trickTimer / this.trickDuration;
      if (this.activeTrick === 'jump') {
        const arc = Math.sin(p * Math.PI);
        this.visual.position.y += arc * 1.35;
        this.visual.rotation.set(Math.sin(p * Math.PI * 2) * 0.25, 0, 0);
        const st = 1 + arc * 0.22;
        const sq = 1 / Math.sqrt(st);
        this.visual.scale.set(baseScale * sq, baseScale * st, baseScale * sq);
      } else if (this.activeTrick === 'spin') {
        this.visual.position.y += Math.sin(p * Math.PI) * 0.95;
        this.visual.rotation.set(Math.sin(p * Math.PI) * Math.PI * 2, p * Math.PI * 4, 0);
        this.visual.scale.setScalar(baseScale);
      } else if (this.activeTrick === 'find_star') {
        if (p < 0.55) {
          this.visual.rotation.set(0.42, Math.sin(t * 28) * 0.35, 0);
        } else {
          const p2 = (p - 0.55) / 0.45;
          this.visual.position.y += Math.sin(p2 * Math.PI) * 0.9;
          this.visual.rotation.set(0, p2 * Math.PI * 2, 0);
        }
        this.visual.scale.setScalar(baseScale);
      }
      if (this.trickTimer <= 0) {
        this.activeTrick = null;
        this.visual.rotation.set(0, 0, 0);
      }
    } else if (this.hopBoost > 0.01) {
      this.visual.rotation.set(0, 0, 0);
      const stretch = 1 + this.hopBoost * 0.24;
      const squash = 1 / Math.sqrt(stretch);
      this.visual.scale.set(baseScale * squash, baseScale * stretch, baseScale * squash);
      this.hopBoost = Math.max(0, this.hopBoost - dt * 1.9);
    } else {
      this.visual.rotation.set(0, 0, 0);
      this.visual.scale.setScalar(baseScale);
    }

    if (this.halo) {
      this.halo.rotation.z += dt * 2.5;
    }
  }
}
