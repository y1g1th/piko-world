import * as THREE from 'three';
import type { PetConfig } from '../../../shared/types';

export class PetCompanion {
  public readonly root = new THREE.Group();
  private visual = new THREE.Group();
  private halo: THREE.Mesh | null = null;
  private animTime = 0;
  private hopBoost = 0;

  constructor(private config: PetConfig) {
    this.root.add(this.visual);
    this.rebuild(config);
  }

  public rebuild(config: PetConfig) {
    this.config = { ...config };
    this.visual.clear();
    this.halo = null;

    const mainMat = new THREE.MeshStandardMaterial({ color: config.color, roughness: 0.55 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: '#fff7ea', roughness: 0.65 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#1f2438', roughness: 0.2 });

    // Evolution scale
    const scale = config.stage === 1 ? 0.78 : config.stage === 2 ? 0.96 : 1.15;
    this.visual.scale.setScalar(scale);

    // Chubby round body
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 16), mainMat);
    body.scale.set(1.0, 0.88, 1.2);
    body.position.y = 0.34;
    body.castShadow = true;
    this.visual.add(body);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), bellyMat);
    belly.position.set(0, 0.28, 0.12);
    this.visual.add(belly);

    // Head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 16), mainMat);
    head.position.set(0, 0.62, 0.22);
    head.castShadow = true;
    this.visual.add(head);

    // Eyes + Nose
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), eyeMat);
      eye.position.set(side * 0.11, 0.66, 0.46);
      this.visual.add(eye);
    }
    const nose = new THREE.Mesh(
      new THREE.SphereGeometry(0.035, 8, 8),
      new THREE.MeshStandardMaterial({ color: '#ff6b9d' })
    );
    nose.position.set(0, 0.6, 0.5);
    this.visual.add(nose);

    // Little paws
    for (const x of [-0.15, 0.15]) {
      for (const z of [-0.16, 0.18]) {
        const paw = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), bellyMat);
        paw.position.set(x, 0.08, z);
        this.visual.add(paw);
      }
    }

    // Species Ears / Wings / Tail
    if (config.species === 'cat') {
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 4), mainMat);
        ear.position.set(side * 0.16, 0.88, 0.2);
        ear.rotation.z = -side * 0.25;
        this.visual.add(ear);
      }
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.34, 6, 8), mainMat);
      tail.position.set(0, 0.48, -0.38);
      tail.rotation.x = -0.6;
      this.visual.add(tail);
    } else if (config.species === 'dog') {
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.26, 0.12), mainMat);
        ear.position.set(side * 0.26, 0.64, 0.2);
        ear.rotation.z = side * 0.25;
        this.visual.add(ear);
      }
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.22, 6, 8), mainMat);
      tail.position.set(0, 0.45, -0.36);
      tail.rotation.x = -0.9;
      this.visual.add(tail);
    } else if (config.species === 'bunny') {
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.34, 6, 10), mainMat);
        ear.position.set(side * 0.12, 1.0, 0.18);
        ear.rotation.z = -side * 0.12;
        this.visual.add(ear);
      }
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), bellyMat);
      puff.position.set(0, 0.32, -0.38);
      this.visual.add(puff);
    } else if (config.species === 'dragon') {
      const wingMat = new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: 0.4 });
      for (const side of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 6), wingMat);
        horn.position.set(side * 0.13, 0.88, 0.16);
        this.visual.add(horn);

        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.04), wingMat);
        wing.position.set(side * 0.36, 0.5, -0.02);
        wing.rotation.z = side * 0.35;
        this.visual.add(wing);
      }
    }

    // Stage 3 Star Halo Evolution Glow!
    if (config.stage >= 3) {
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.035, 8, 20),
        new THREE.MeshBasicMaterial({ color: '#ffe169' })
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.set(0, 1.15, 0.2);
      this.halo = halo;
      this.visual.add(halo);
    }
  }

  public celebrateHop() {
    this.hopBoost = 0.7;
  }

  public update(dt: number, targetPos: THREE.Vector3) {
    this.animTime += dt;

    // Desired spot slightly behind & beside player
    const desired = new THREE.Vector3(targetPos.x + 1.5, targetPos.y, targetPos.z + 1.2);
    const diff = desired.clone().sub(this.root.position);
    const horizDist = Math.hypot(diff.x, diff.z);

    if (horizDist > 12) {
      // Teleport if player warped to another zone
      this.root.position.copy(desired);
    } else if (horizDist > 0.35) {
      const speed = Math.min(1, dt * 4.5);
      this.root.position.x += diff.x * speed;
      this.root.position.z += diff.z * speed;
      this.root.position.y += (desired.y - this.root.position.y) * Math.min(1, dt * 7);

      const targetRot = Math.atan2(diff.x, diff.z);
      this.root.rotation.y = targetRot;
      this.visual.position.y = Math.abs(Math.sin(this.animTime * 11)) * 0.22 + this.hopBoost;
    } else {
      this.root.position.y += (desired.y - this.root.position.y) * Math.min(1, dt * 7);
      this.visual.position.y = Math.sin(this.animTime * 3.2) * 0.05 + this.hopBoost;
    }

    if (this.hopBoost > 0) {
      this.hopBoost = Math.max(0, this.hopBoost - dt * 1.8);
    }

    if (this.halo) {
      this.halo.rotation.z += dt * 2.5;
    }
  }
}
