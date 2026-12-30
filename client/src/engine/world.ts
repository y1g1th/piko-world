import * as THREE from 'three';
import { AvatarMesh } from './avatar';
import type { AvatarConfig } from '../../../shared/types';

export interface FountainPad {
  pos: THREE.Vector3;
  radius: number;
  noteIndex: number;
  mesh: THREE.Mesh;
  cooldown: number;
}

export interface CollectibleStar {
  mesh: THREE.Mesh;
  baseY: number;
  active: boolean;
  respawnAt: number;
}

export interface NpcNeighbor {
  avatar: AvatarMesh;
  homePos: THREE.Vector3;
  targetPos: THREE.Vector3;
  waitTimer: number;
  chatTimer: number;
}

export const HOME_CENTER = new THREE.Vector3(-22, 0, -4);
export const PORTAL_CENTER = new THREE.Vector3(21, 0, -4);
export const PET_PARK_CENTER = new THREE.Vector3(0, 0, 22);
export const STAGE_CENTER = new THREE.Vector3(0, 0, -24);

export class PlazaWorld {
  public readonly group = new THREE.Group();
  public readonly fountainPads: FountainPad[] = [];
  public readonly stars: CollectibleStar[] = [];
  public readonly npcs: NpcNeighbor[] = [];
  public readonly clouds: THREE.Group[] = [];
  public portalRing: THREE.Mesh | null = null;
  public trophyMesh: THREE.Mesh | null = null;
  public fountainWater: THREE.Mesh | null = null;

  private animTime = 0;

  constructor() {
    this.buildTerrain();
    this.buildMusicalFountain();
    this.buildHomeZone();
    this.buildPortalBoulevard();
    this.buildPetPark();
    this.buildCreatorStage();
    this.buildTreesAndDecor();
    this.buildClouds();
    this.buildPlazaStars();
    this.buildFriendlyNpcs();
  }

  private buildTerrain() {
    // Lush pastel rounded island
    const island = new THREE.Mesh(
      new THREE.CylinderGeometry(48, 42, 6, 48),
      new THREE.MeshStandardMaterial({ color: '#8be08b', roughness: 0.85 })
    );
    island.position.y = -3;
    island.receiveShadow = true;
    this.group.add(island);

    // Sparkling ocean water plane around island
    const ocean = new THREE.Mesh(
      new THREE.CircleGeometry(220, 48),
      new THREE.MeshStandardMaterial({ color: '#64c8f5', roughness: 0.25, metalness: 0.08 })
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -2.2;
    this.group.add(ocean);

    // Central warm cream mosaic plaza
    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(13.5, 13.8, 0.14, 36),
      new THREE.MeshStandardMaterial({ color: '#fff5e4', roughness: 0.7 })
    );
    plaza.position.y = 0.02;
    plaza.receiveShadow = true;
    this.group.add(plaza);

    // 4 Pastel Pathways ("Flower Petal" layout)
    const pathMat = new THREE.MeshStandardMaterial({ color: '#ffe5d9', roughness: 0.75 });
    const pathNS = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.12, 48), pathMat);
    pathNS.position.y = 0.01;
    pathNS.receiveShadow = true;
    this.group.add(pathNS);

    const pathEW = new THREE.Mesh(new THREE.BoxGeometry(46, 0.12, 5.5), pathMat);
    pathEW.position.y = 0.01;
    pathEW.receiveShadow = true;
    this.group.add(pathEW);
  }

  private buildMusicalFountain() {
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45 });
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 0.75, 24), stoneMat);
    basin.position.y = 0.38;
    basin.castShadow = true;
    basin.receiveShadow = true;
    this.group.add(basin);

    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(3.0, 3.0, 0.18, 24),
      new THREE.MeshStandardMaterial({ color: '#48cae4', emissive: '#00b4d8', emissiveIntensity: 0.2, roughness: 0.15 })
    );
    water.position.y = 0.72;
    this.group.add(water);

    const spout = new THREE.Mesh(
      new THREE.ConeGeometry(0.9, 2.2, 16),
      new THREE.MeshStandardMaterial({ color: '#90e0ef', transparent: true, opacity: 0.85 })
    );
    spout.position.y = 1.85;
    this.fountainWater = spout;
    this.group.add(spout);

    // 6 Musical Stepping Pads around Fountain
    const colors = ['#ff5d9e', '#ff8c42', '#ffd23f', '#4cd97b', '#4d96ff', '#9b6bff'];
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const x = Math.cos(angle) * 5.6;
      const z = Math.sin(angle) * 5.6;
      const padMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 1.05, 0.2, 18),
        new THREE.MeshStandardMaterial({ color: colors[i], roughness: 0.35 })
      );
      padMesh.position.set(x, 0.12, z);
      padMesh.receiveShadow = true;
      this.group.add(padMesh);
      this.fountainPads.push({
        pos: new THREE.Vector3(x, 0, z),
        radius: 1.25,
        noteIndex: i,
        mesh: padMesh,
        cooldown: 0
      });
    }
  }

  private buildHomeZone() {
    // Cozy pastel house foundation floor (10m x 10m open patio for easy 3D decorating!)
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 0.22, 10.5),
      new THREE.MeshStandardMaterial({ color: '#ffe8c2', roughness: 0.65 })
    );
    floor.position.set(HOME_CENTER.x, 0.11, HOME_CENTER.z);
    floor.receiveShadow = true;
    this.group.add(floor);

    // Cute open-front pastel back walls so camera always sees inside cleanly!
    const wallMat = new THREE.MeshStandardMaterial({ color: '#fff8f0', roughness: 0.6 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#ff7aa2', roughness: 0.45 });

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(10.5, 4.4, 0.4), wallMat);
    backWall.position.set(HOME_CENTER.x, 2.3, HOME_CENTER.z - 5.1);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    this.group.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.4, 10.5), wallMat);
    leftWall.position.set(HOME_CENTER.x - 5.1, 2.3, HOME_CENTER.z);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    this.group.add(leftWall);

    // Pastel roof overhang on back wall
    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.55, 2.2), trimMat);
    roofTrim.position.set(HOME_CENTER.x, 4.65, HOME_CENTER.z - 4.4);
    roofTrim.castShadow = true;
    this.group.add(roofTrim);

    // Cute Signpost ("BENİM EVİM")
    const sign = this.createSignMesh('🏠 BENİM EVİM', '#ff5d9e');
    sign.position.set(HOME_CENTER.x + 4.8, 2.1, HOME_CENTER.z + 4.8);
    this.group.add(sign);

    // Neighbor decorative pastel houses nearby
    this.addMiniHouse(-28, -20, '#a0c4ff', '#ffadad');
    this.addMiniHouse(-18, -24, '#caffbf', '#ffd6a5');
  }

  private addMiniHouse(x: number, z: number, wallColor: string, roofColor: string) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(5.5, 4, 5.5),
      new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.65 })
    );
    base.position.y = 2;
    base.castShadow = true;
    g.add(base);

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(4.4, 2.6, 4),
      new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.55 })
    );
    roof.position.y = 5.3;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    g.add(roof);

    const door = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 2.2, 0.2),
      new THREE.MeshStandardMaterial({ color: '#7f5539', roughness: 0.7 })
    );
    door.position.set(0, 1.1, 2.75);
    g.add(door);

    g.position.set(x, 0, z);
    this.group.add(g);
  }

  private buildPortalBoulevard() {
    // Glowing Rainbow UGC Parkour Portal Arch
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2, 4.6, 0.35, 24),
      new THREE.MeshStandardMaterial({ color: '#f3e8ff', roughness: 0.5 })
    );
    base.position.set(PORTAL_CENTER.x, 0.18, PORTAL_CENTER.z);
    base.receiveShadow = true;
    this.group.add(base);

    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(3.0, 0.42, 16, 32, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#9b6bff', emissive: '#6930c3', emissiveIntensity: 0.25, roughness: 0.3 })
    );
    arch.position.set(PORTAL_CENTER.x, 0.35, PORTAL_CENTER.z);
    arch.rotation.y = Math.PI / 2;
    arch.castShadow = true;
    this.group.add(arch);

    const swirl = new THREE.Mesh(
      new THREE.CircleGeometry(2.55, 24),
      new THREE.MeshBasicMaterial({ color: '#48cae4', transparent: true, opacity: 0.65, side: THREE.DoubleSide })
    );
    swirl.position.set(PORTAL_CENTER.x, 2.0, PORTAL_CENTER.z);
    swirl.rotation.y = Math.PI / 2;
    this.portalRing = swirl;
    this.group.add(swirl);

    const sign = this.createSignMesh('🌈 PARKUR & UGC PORTALI', '#7545db');
    sign.position.set(PORTAL_CENTER.x - 2.6, 2.3, PORTAL_CENTER.z + 4.2);
    this.group.add(sign);
  }

  private buildPetPark() {
    // Pet Park / Pati Vadisi
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 7.6, 0.18, 28),
      new THREE.MeshStandardMaterial({ color: '#b7f0a5', roughness: 0.8 })
    );
    pad.position.set(PET_PARK_CENTER.x, 0.09, PET_PARK_CENTER.z);
    pad.receiveShadow = true;
    this.group.add(pad);

    // Cute Giant Golden Pet Egg Pedestal
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.8, 0.9, 16),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 })
    );
    pedestal.position.set(PET_PARK_CENTER.x, 0.45, PET_PARK_CENTER.z);
    this.group.add(pedestal);

    const egg = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 18, 18),
      new THREE.MeshStandardMaterial({ color: '#ffd6e5', roughness: 0.35 })
    );
    egg.scale.set(0.85, 1.2, 0.85);
    egg.position.set(PET_PARK_CENTER.x, 1.9, PET_PARK_CENTER.z);
    egg.castShadow = true;
    this.group.add(egg);

    const sign = this.createSignMesh('🐾 PATİ PARKI', '#2db35b');
    sign.position.set(PET_PARK_CENTER.x - 5.2, 2.1, PET_PARK_CENTER.z - 2.5);
    this.group.add(sign);
  }

  private buildCreatorStage() {
    // Creator Spotlight Amphitheater Stage
    const stage = new THREE.Mesh(
      new THREE.CylinderGeometry(6.8, 7.4, 0.8, 28),
      new THREE.MeshStandardMaterial({ color: '#fff0f6', roughness: 0.45 })
    );
    stage.position.set(STAGE_CENTER.x, 0.4, STAGE_CENTER.z);
    stage.receiveShadow = true;
    this.group.add(stage);

    // Golden Star Trophy
    const trophy = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.15, 0),
      new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#f4a261', emissiveIntensity: 0.25, metalness: 0.4, roughness: 0.2 })
    );
    trophy.position.set(STAGE_CENTER.x, 2.5, STAGE_CENTER.z);
    trophy.castShadow = true;
    this.trophyMesh = trophy;
    this.group.add(trophy);

    const sign = this.createSignMesh('🏆 GÜNÜN ÜRETİCİSİ SAHNESİ', '#e0a800');
    sign.position.set(STAGE_CENTER.x + 5.8, 2.3, STAGE_CENTER.z + 3.6);
    this.group.add(sign);
  }

  private buildTreesAndDecor() {
    const spots: [number, number][] = [
      [-14, 14], [14, 14], [-15, -14], [15, -14],
      [-32, 8], [32, 8], [-30, -10], [30, -12],
      [-10, 32], [12, 32], [-12, -34], [14, -34],
      [26, 20], [-26, 22]
    ];
    const leafColors = ['#52c46c', '#74d680', '#ff99c8', '#a9def9'];

    spots.forEach(([x, z], idx) => {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.45, 2.4, 10),
        new THREE.MeshStandardMaterial({ color: '#9c6644', roughness: 0.8 })
      );
      trunk.position.y = 1.2;
      trunk.castShadow = true;
      tree.add(trunk);

      const leafMat = new THREE.MeshStandardMaterial({ color: leafColors[idx % leafColors.length], roughness: 0.65 });
      const crown1 = new THREE.Mesh(new THREE.SphereGeometry(1.55, 14, 14), leafMat);
      crown1.position.y = 3.2;
      crown1.castShadow = true;
      tree.add(crown1);

      const crown2 = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 12), leafMat);
      crown2.position.set(0.65, 3.8, 0.3);
      tree.add(crown2);

      tree.position.set(x, 0, z);
      this.group.add(tree);
    });
  }

  private buildClouds() {
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
    for (let i = 0; i < 8; i++) {
      const cloud = new THREE.Group();
      for (let j = 0; j < 3; j++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(2.2 + (j === 1 ? 0.8 : 0), 12, 12), cloudMat);
        puff.position.set((j - 1) * 2.1, j === 1 ? 0.5 : 0, 0);
        cloud.add(puff);
      }
      cloud.position.set((Math.random() - 0.5) * 90, 22 + Math.random() * 10, (Math.random() - 0.5) * 90);
      this.clouds.push(cloud);
      this.group.add(cloud);
    }
  }

  private buildPlazaStars() {
    const starPositions: [number, number][] = [
      [8, 8], [-8, 8], [10, -10], [-10, -10],
      [0, 14], [14, 0], [-14, 0], [0, -14]
    ];
    const starMat = new THREE.MeshStandardMaterial({
      color: '#ffd23f',
      emissive: '#ffb703',
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.25
    });

    for (const [x, z] of starPositions) {
      const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), starMat);
      mesh.position.set(x, 1.15, z);
      mesh.castShadow = true;
      this.group.add(mesh);
      this.stars.push({ mesh, baseY: 1.15, active: true, respawnAt: 0 });
    }
  }

  private buildFriendlyNpcs() {
    const presets: { cfg: AvatarConfig; home: [number, number] }[] = [
      {
        cfg: { name: 'Mina 🌟', skinColor: '#FFE0C8', shirtColor: '#9B6BFF', pantsColor: '#FFD23F', hairColor: '#3B2820', hat: 'crown', back: 'wings' },
        home: [6, 7]
      },
      {
        cfg: { name: 'Kaan 🚀', skinColor: '#F1B88E', shirtColor: '#4D96FF', pantsColor: '#2B3A67', hairColor: '#1E1E24', hat: 'cap', back: 'jetpack' },
        home: [-7, 9]
      },
      {
        cfg: { name: 'Lina 🐾', skinColor: '#FFD5B4', shirtColor: '#4CD97B', pantsColor: '#FF6B9D', hairColor: '#8D5524', hat: 'cat_ears', back: 'backpack' },
        home: [8, -8]
      }
    ];

    for (const p of presets) {
      const avatar = new AvatarMesh(p.cfg);
      avatar.root.position.set(p.home[0], 0, p.home[1]);
      this.group.add(avatar.root);
      this.npcs.push({
        avatar,
        homePos: new THREE.Vector3(p.home[0], 0, p.home[1]),
        targetPos: new THREE.Vector3(p.home[0], 0, p.home[1]),
        waitTimer: 1 + Math.random() * 3,
        chatTimer: 4 + Math.random() * 8
      });
    }
  }

  private createSignMesh(label: string, accent: string): THREE.Group {
    const g = new THREE.Group();
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.14, 2.2, 8),
      new THREE.MeshStandardMaterial({ color: '#8d5524' })
    );
    post.position.y = -1.1;
    g.add(post);

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(8, 8, 496, 112, 34);
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 34px Fredoka, Nunito, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 256, 66);

    const tex = new THREE.CanvasTexture(canvas);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.88, 0.16),
      new THREE.MeshStandardMaterial({ map: tex })
    );
    g.add(board);
    return g;
  }

  public update(dt: number) {
    this.animTime += dt;

    // Gentle cloud drift
    for (const c of this.clouds) {
      c.position.x += dt * 0.7;
      if (c.position.x > 55) c.position.x = -55;
    }

    // Portal pulse
    if (this.portalRing) {
      this.portalRing.scale.setScalar(1 + Math.sin(this.animTime * 3.5) * 0.05);
    }

    // Trophy spin
    if (this.trophyMesh) {
      this.trophyMesh.rotation.y += dt * 1.4;
      this.trophyMesh.position.y = 2.5 + Math.sin(this.animTime * 2.5) * 0.25;
    }

    // Fountain water bounce
    if (this.fountainWater) {
      this.fountainWater.scale.y = 1 + Math.sin(this.animTime * 6) * 0.12;
    }

    // Fountain pad cooldowns
    for (const pad of this.fountainPads) {
      if (pad.cooldown > 0) pad.cooldown -= dt;
    }

    // Plaza collectible stars
    const now = performance.now();
    for (const s of this.stars) {
      if (!s.active && now > s.respawnAt) {
        s.active = true;
        s.mesh.visible = true;
      }
      if (s.active) {
        s.mesh.rotation.y += dt * 2.4;
        s.mesh.position.y = s.baseY + Math.sin(this.animTime * 3.5 + s.mesh.position.x) * 0.22;
      }
    }

    // Friendly NPC stroll & safe greetings
    const npcLines = [
      '👋 Piko Meydanına hoş geldin!',
      '🌈 Parkur portalını denedin mi?',
      '🏠 Evini istediğin gibi süsle!',
      '🐾 Pati Parkında petini sev!',
      '🎵 Çeşme taşlarına zıpla!'
    ];
    for (const npc of this.npcs) {
      npc.waitTimer -= dt;
      npc.chatTimer -= dt;
      if (npc.chatTimer <= 0) {
        npc.chatTimer = 9 + Math.random() * 10;
        npc.avatar.showChat(npcLines[Math.floor(Math.random() * npcLines.length)]);
        npc.avatar.playEmote('wave', 1.8);
      }

      const diff = npc.targetPos.clone().sub(npc.avatar.root.position);
      const dist = Math.hypot(diff.x, diff.z);
      if (dist > 0.3) {
        const move = Math.min(dist, dt * 2.6);
        npc.avatar.root.position.x += (diff.x / dist) * move;
        npc.avatar.root.position.z += (diff.z / dist) * move;
        npc.avatar.root.rotation.y = Math.atan2(diff.x, diff.z);
        npc.avatar.update(dt, true, false);
      } else {
        npc.avatar.update(dt, false, false);
        if (npc.waitTimer <= 0) {
          npc.waitTimer = 2.5 + Math.random() * 4;
          npc.targetPos.set(
            npc.homePos.x + (Math.random() - 0.5) * 9,
            0,
            npc.homePos.z + (Math.random() - 0.5) * 9
          );
        }
      }
    }
  }
}
