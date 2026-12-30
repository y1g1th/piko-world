import * as THREE from 'three';
import { AvatarMesh } from './avatar';
import { InteriorSystem } from './interiors';
import { getTownTextures } from './textures';
import type { StreetLampRef } from './atmosphere';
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

interface TrafficLightRef {
  red: THREE.MeshBasicMaterial;
  yellow: THREE.MeshBasicMaterial;
  green: THREE.MeshBasicMaterial;
  phaseOffset: number;
}

// Brookhaven-style realistic town landmarks
export const TOWN_CENTER = new THREE.Vector3(0, 0, 0);
export const HOME_CENTER = new THREE.Vector3(-32, 0, 0);
export const PORTAL_CENTER = new THREE.Vector3(31, 0, 0);
export const PET_PARK_CENTER = new THREE.Vector3(31, 0, 18);
export const HOSPITAL_POS = new THREE.Vector3(-28, 0, -28);
export const POLICE_POS = new THREE.Vector3(28, 0, -28);
export const SCHOOL_POS = new THREE.Vector3(0, 0, -32);
export const PIZZA_POS = new THREE.Vector3(28, 0, 28);
export const BANK_POS = new THREE.Vector3(-28, 0, 28);

export class PlazaWorld {
  public readonly group = new THREE.Group();
  public readonly interiors = new InteriorSystem();
  public readonly fountainPads: FountainPad[] = [];
  public readonly stars: CollectibleStar[] = [];
  public readonly npcs: NpcNeighbor[] = [];
  public readonly clouds: THREE.Group[] = [];
  public readonly streetLamps: StreetLampRef[] = [];
  private readonly trafficLights: TrafficLightRef[] = [];

  public portalRing: THREE.Mesh | null = null;
  public fountainWater: THREE.Mesh | null = null;

  private animTime = 0;

  constructor() {
    this.group.add(this.interiors.group);
    this.buildBrookhavenTerrainAndRoads();
    this.buildTownSquareFountain();
    this.buildOuterTownBuildings();
    this.buildSuburbanVillaZone();
    this.buildParkAndUgcPortal();
    this.buildRealisticStreetDetails();
    this.buildClouds();
    this.buildPlazaStars();
    this.buildFriendlyNpcs();
  }

  private buildBrookhavenTerrainAndRoads() {
    const tex = getTownTextures();

    // Lush Multi-Tone Textured Suburban Grass Terrain
    const ground = new THREE.Mesh(new THREE.BoxGeometry(180, 4, 180), tex.grass);
    ground.position.y = -2;
    ground.receiveShadow = true;
    this.group.add(ground);

    // Scenic Valley Mountains encircling the Brookhaven valley
    const hillMat = new THREE.MeshStandardMaterial({ color: '#4d9c4b', roughness: 0.95 });
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const dist = 88 + (i % 3) * 9;
      const hill = new THREE.Mesh(new THREE.ConeGeometry(24 + (i % 3) * 6, 20 + (i % 4) * 5, 7), hillMat);
      hill.position.set(Math.cos(ang) * dist, 7, Math.sin(ang) * dist);
      this.group.add(hill);
    }

    const curbMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.85 });
    const yellowLineMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
    const whiteLineMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });

    const addRoadSegment = (x: number, z: number, w: number, l: number, horizontal: boolean) => {
      // Textured Concrete Sidewalks with subtle curb edges
      const sw = new THREE.Mesh(
        new THREE.BoxGeometry(w + (horizontal ? 0 : 4.4), 0.14, l + (horizontal ? 4.4 : 0)),
        tex.sidewalk
      );
      sw.position.set(x, 0.05, z);
      sw.receiveShadow = true;
      this.group.add(sw);

      // Textured Weathered Asphalt Road
      const road = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, l), tex.asphalt);
      road.position.set(x, 0.07, z);
      road.receiveShadow = true;
      this.group.add(road);

      // Curb strips along edges
      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(
          new THREE.BoxGeometry(horizontal ? w : 0.2, 0.19, horizontal ? 0.2 : l),
          curbMat
        );
        curb.position.set(horizontal ? x : x + side * (w / 2 + 0.08), 0.08, horizontal ? z + side * (l / 2 + 0.08) : z);
        this.group.add(curb);
      }

      // Dashed Yellow Center Stripes
      const span = horizontal ? w : l;
      const count = Math.floor(span / 4.2);
      for (let i = 0; i < count; i++) {
        const offset = -span / 2 + 2.1 + i * 4.2;
        const dash = new THREE.Mesh(
          new THREE.BoxGeometry(horizontal ? 2.1 : 0.22, 0.02, horizontal ? 0.22 : 2.1),
          yellowLineMat
        );
        dash.position.set(horizontal ? x + offset : x, 0.166, horizontal ? z : z + offset);
        this.group.add(dash);
      }
    };

    // Downtown Brookhaven Grid Loop
    addRoadSegment(0, 14, 98, 7.6, true);
    addRoadSegment(0, -14, 98, 7.6, true);
    addRoadSegment(-14, 0, 7.6, 88, false);
    addRoadSegment(14, 0, 7.6, 88, false);

    // Crisp White Zebra Crosswalks
    const addCrosswalk = (x: number, z: number, verticalStripes: boolean) => {
      for (let i = -2; i <= 2; i++) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(verticalStripes ? 0.65 : 2.7, 0.025, verticalStripes ? 2.7 : 0.65),
          whiteLineMat
        );
        stripe.position.set(
          verticalStripes ? x + i * 1.18 : x,
          0.172,
          verticalStripes ? z : z + i * 1.18
        );
        this.group.add(stripe);
      }
    };
    addCrosswalk(0, 14, true);
    addCrosswalk(0, -14, true);
    addCrosswalk(-14, 0, false);
    addCrosswalk(14, 0, false);

    // Central Brookhaven Town Square Concrete Paving Plaza
    const townPlaza = new THREE.Mesh(new THREE.BoxGeometry(20.2, 0.16, 20.2), tex.sidewalk);
    townPlaza.position.set(0, 0.07, 0);
    townPlaza.receiveShadow = true;
    this.group.add(townPlaza);

    const innerTile = new THREE.Mesh(
      new THREE.CylinderGeometry(8.3, 8.5, 0.18, 32),
      new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.62 })
    );
    innerTile.position.set(0, 0.09, 0);
    innerTile.receiveShadow = true;
    this.group.add(innerTile);

    // 4 Manicured Square Flower Beds at Town Square corners
    const hedgeMat = new THREE.MeshStandardMaterial({ color: '#3b8c47', roughness: 0.85 });
    const flowerColors = ['#ff5d9e', '#ffd23f', '#a855f7', '#fb7185'];
    for (const [fx, fz] of [[-7.2, -7.2], [7.2, -7.2], [-7.2, 7.2], [7.2, 7.2]]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 3.2), curbMat);
      box.position.set(fx, 0.3, fz);
      this.group.add(box);
      const bush = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.55, 2.7), hedgeMat);
      bush.position.set(fx, 0.6, fz);
      this.group.add(bush);
      for (let k = 0; k < 5; k++) {
        const fl = new THREE.Mesh(
          new THREE.SphereGeometry(0.18, 8, 8),
          new THREE.MeshStandardMaterial({ color: flowerColors[(k + Math.abs(fx)) % flowerColors.length] })
        );
        fl.position.set(fx + (Math.random() - 0.5) * 2.0, 0.96, fz + (Math.random() - 0.5) * 2.0);
        this.group.add(fl);
      }
    }
  }

  private buildTownSquareFountain() {
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.42 });
    const waterMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.22,
      roughness: 0.14
    });

    const outerRim = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 4.0, 0.75, 24), stoneMat);
    outerRim.position.y = 0.46;
    outerRim.castShadow = true;
    outerRim.receiveShadow = true;
    this.group.add(outerRim);

    const pool = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 0.16, 24), waterMat);
    pool.position.y = 0.8;
    this.group.add(pool);

    const tierPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.9, 1.8, 16), stoneMat);
    tierPillar.position.y = 1.6;
    tierPillar.castShadow = true;
    this.group.add(tierPillar);

    const upperBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 0.9, 0.45, 20), stoneMat);
    upperBowl.position.y = 2.35;
    this.group.add(upperBowl);

    const spout = new THREE.Mesh(
      new THREE.ConeGeometry(0.75, 1.8, 16),
      new THREE.MeshStandardMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.85 })
    );
    spout.position.y = 3.3;
    this.fountainWater = spout;
    this.group.add(spout);

    // 6 Musical Stepping Pads around Fountain
    const colors = ['#ff5d9e', '#ff8c42', '#ffd23f', '#4cd97b', '#3b82f6', '#9b6bff'];
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const x = Math.cos(angle) * 5.6;
      const z = Math.sin(angle) * 5.6;
      const padMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.85, 0.95, 0.18, 18),
        new THREE.MeshStandardMaterial({ color: colors[i], roughness: 0.35 })
      );
      padMesh.position.set(x, 0.2, z);
      padMesh.receiveShadow = true;
      this.group.add(padMesh);
      this.fountainPads.push({
        pos: new THREE.Vector3(x, 0, z),
        radius: 1.2,
        noteIndex: i,
        mesh: padMesh,
        cooldown: 0
      });
    }

    // Wooden & Iron Park Benches
    const woodMat = new THREE.MeshStandardMaterial({ color: '#9a5b25', roughness: 0.75 });
    const metalMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 });
    const benchCoords: [number, number, number][] = [
      [0, 8.2, Math.PI],
      [0, -8.2, 0],
      [8.2, 0, -Math.PI / 2],
      [-8.2, 0, Math.PI / 2]
    ];
    for (const [bx, bz, rot] of benchCoords) {
      const bench = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.65), woodMat);
      seat.position.y = 0.52;
      bench.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.55, 0.12), woodMat);
      back.position.set(0, 0.85, -0.28);
      bench.add(back);
      for (const lx of [-1.05, 1.05]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.52, 0.55), metalMat);
        leg.position.set(lx, 0.26, 0);
        bench.add(leg);
      }
      bench.position.set(bx, 0.14, bz);
      bench.rotation.y = rot;
      this.group.add(bench);
    }
  }

  private buildOuterTownBuildings() {
    const tex = getTownTextures();

    // 1. PİKO OKULU (School with Clock Tower & Stucco/Brick trim)
    this.buildFacadeBuilding({
      x: 0,
      z: -31,
      w: 18,
      h: 8.2,
      d: 11,
      wallMat: tex.stuccoCream,
      trimColor: '#d97706',
      label: '🏫 PİKO OKULU',
      labelBg: '#d97706',
      facingZ: 1,
      extra: (g) => {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.6, 4.2), tex.brickRed);
        tower.position.set(0, 9.9, 1.8);
        const clock = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.16, 20), new THREE.MeshStandardMaterial({ color: '#ffffff' }));
        clock.rotation.x = Math.PI / 2;
        clock.position.set(0, 10.1, 3.95);
        g.add(tower, clock);
      }
    });

    // 2. ŞEHİR BANKASI (Bank with Marble Columns)
    this.buildFacadeBuilding({
      x: -28,
      z: 28,
      w: 15,
      h: 8.0,
      d: 11,
      wallMat: tex.stuccoSlate,
      trimColor: '#0f766e',
      label: '🏦 ŞEHİR BANKASI',
      labelBg: '#0f766e',
      facingZ: -1,
      extra: (g) => {
        const colMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
        for (const cx of [-4.8, -2.2, 2.2, 4.8]) {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 7.2, 12), colMat);
          col.position.set(cx, 3.6, -5.85);
          g.add(col);
        }
      }
    });

    // 3. İTFAİYE (Red Brick Fire Station)
    this.buildFacadeBuilding({
      x: 0,
      z: 31,
      w: 16,
      h: 7.4,
      d: 11,
      wallMat: tex.brickRed,
      trimColor: '#fbbf24',
      label: '🚒 İTFAİYE',
      labelBg: '#b91c1c',
      facingZ: -1,
      extra: (g) => {
        const bayMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.5 });
        for (const bx of [-3.6, 3.6]) {
          const door = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.8, 0.22), bayMat);
          door.position.set(bx, 1.9, -5.58);
          g.add(door);
        }
      }
    });
  }

  private buildFacadeBuilding(opts: {
    x: number;
    z: number;
    w: number;
    h: number;
    d: number;
    wallMat: THREE.Material;
    trimColor: string;
    label: string;
    labelBg: string;
    facingZ: 1 | -1;
    extra?: (g: THREE.Group) => void;
  }) {
    const tex = getTownTextures();
    const g = new THREE.Group();
    const trimMat = new THREE.MeshStandardMaterial({ color: opts.trimColor, roughness: 0.45 });

    const pad = new THREE.Mesh(new THREE.BoxGeometry(opts.w + 3.2, 0.16, opts.d + 3.2), tex.sidewalk);
    pad.position.y = 0.08;
    pad.receiveShadow = true;
    g.add(pad);

    const body = new THREE.Mesh(new THREE.BoxGeometry(opts.w, opts.h, opts.d), opts.wallMat);
    body.position.y = opts.h / 2 + 0.15;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(opts.w + 0.9, 0.65, opts.d + 0.9), trimMat);
    roofTrim.position.y = opts.h + 0.35;
    roofTrim.castShadow = true;
    g.add(roofTrim);

    const faceZ = opts.facingZ * (opts.d / 2 + 0.08);
    const door = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.0, 0.15), tex.windowMat);
    door.position.set(0, 1.65, faceZ);
    g.add(door);

    for (const wx of [-opts.w * 0.32, opts.w * 0.32]) {
      const win1 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 0.14), tex.windowMat);
      win1.position.set(wx, 2.4, faceZ);
      g.add(win1);
      if (opts.h > 7) {
        const win2 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.0, 0.14), tex.windowMat);
        win2.position.set(wx, 5.6, faceZ);
        g.add(win2);
      }
    }

    const sign = this.createFlatBanner(opts.label, opts.labelBg);
    sign.position.set(0, opts.h - 0.6, opts.facingZ * (opts.d / 2 + 0.25));
    if (opts.facingZ === -1) sign.rotation.y = Math.PI;
    g.add(sign);

    opts.extra?.(g);

    g.position.set(opts.x, 0, opts.z);
    this.group.add(g);
  }

  private buildSuburbanVillaZone() {
    const tex = getTownTextures();
    const g = new THREE.Group();

    const driveway = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.12, 4.6), tex.sidewalk);
    driveway.position.set(HOME_CENTER.x + 9.6, 0.05, HOME_CENTER.z);
    driveway.receiveShadow = true;
    g.add(driveway);

    // Textured Hardwood Modern Living Room Floor
    const floor = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.22, 10.5), tex.woodFloor);
    floor.position.set(HOME_CENTER.x, 0.12, HOME_CENTER.z);
    floor.receiveShadow = true;
    g.add(floor);

    const darkTrim = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45 });
    const woodSlat = new THREE.MeshStandardMaterial({ color: '#b47849', roughness: 0.65 });

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(10.6, 4.6, 0.42), tex.stuccoWhite);
    backWall.position.set(HOME_CENTER.x, 2.4, HOME_CENTER.z - 5.15);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    g.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.6, 10.6), tex.stuccoWhite);
    leftWall.position.set(HOME_CENTER.x - 5.15, 2.4, HOME_CENTER.z);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    g.add(leftWall);

    const accent = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.4, 0.48), woodSlat);
    accent.position.set(HOME_CENTER.x - 3.3, 2.4, HOME_CENTER.z - 5.15);
    g.add(accent);

    const windowGlass = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.6, 0.48), tex.windowMat);
    windowGlass.position.set(HOME_CENTER.x + 1.8, 2.5, HOME_CENTER.z - 5.15);
    g.add(windowGlass);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.55, 2.8), darkTrim);
    roof.position.set(HOME_CENTER.x, 4.85, HOME_CENTER.z - 4.1);
    roof.castShadow = true;
    g.add(roof);

    // Backyard Turquoise Pool
    const poolDeck = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.18, 4.6), tex.sidewalk);
    poolDeck.position.set(HOME_CENTER.x, 0.09, HOME_CENTER.z + 8.4);
    g.add(poolDeck);

    const poolWater = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.2, 3.4),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0ea5e9', emissiveIntensity: 0.28, roughness: 0.12 })
    );
    poolWater.position.set(HOME_CENTER.x, 0.11, HOME_CENTER.z + 8.4);
    g.add(poolWater);

    const sign = this.createSignMesh('🏠 BENİM VİLLAM', '#3b82f6');
    sign.position.set(HOME_CENTER.x + 6.2, 2.0, HOME_CENTER.z + 4.4);
    g.add(sign);

    this.addModernNeighborVilla(-50, -16, tex.stuccoWhite, '#334155');
    this.addModernNeighborVilla(-50, 16, tex.stuccoCream, '#475569');

    this.group.add(g);
  }

  private addModernNeighborVilla(x: number, z: number, wallMat: THREE.Material, accentColor: string) {
    const tex = getTownTextures();
    const g = new THREE.Group();
    const accMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.45 });

    const floor1 = new THREE.Mesh(new THREE.BoxGeometry(9, 4.2, 8), wallMat);
    floor1.position.y = 2.1;
    floor1.castShadow = true;
    g.add(floor1);

    const floor2 = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.8, 7.2), wallMat);
    floor2.position.set(-0.8, 6.0, 0);
    floor2.castShadow = true;
    g.add(floor2);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.4, 8), accMat);
    roof.position.set(-0.8, 8.1, 0);
    g.add(roof);

    const garage = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.6, 3.2), new THREE.MeshStandardMaterial({ color: '#cbd5e1' }));
    garage.position.set(4.55, 1.3, 1.8);
    g.add(garage);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 3.6), tex.windowMat);
    glass.position.set(2.65, 6.0, 0);
    g.add(glass);

    g.position.set(x, 0, z);
    this.group.add(g);
  }

  private buildParkAndUgcPortal() {
    const tex = getTownTextures();
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.6, 0.24, 28), tex.sidewalk);
    plaza.position.set(PORTAL_CENTER.x, 0.12, PORTAL_CENTER.z);
    plaza.receiveShadow = true;
    this.group.add(plaza);

    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(3.1, 0.42, 16, 32, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#8b5cf6', emissive: '#6d28d9', emissiveIntensity: 0.3, roughness: 0.3 })
    );
    arch.position.set(PORTAL_CENTER.x, 0.35, PORTAL_CENTER.z);
    arch.rotation.y = Math.PI / 2;
    arch.castShadow = true;
    this.group.add(arch);

    const swirl = new THREE.Mesh(
      new THREE.CircleGeometry(2.65, 24),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.65, side: THREE.DoubleSide })
    );
    swirl.position.set(PORTAL_CENTER.x, 2.0, PORTAL_CENTER.z);
    swirl.rotation.y = Math.PI / 2;
    this.portalRing = swirl;
    this.group.add(swirl);

    const sign = this.createSignMesh('🌈 PARKUR & UGC PORTALI', '#7c3aed');
    sign.position.set(PORTAL_CENTER.x - 3.6, 2.2, PORTAL_CENTER.z + 4.4);
    this.group.add(sign);

    // Pet Park Pad nearby
    const petPad = new THREE.Mesh(
      new THREE.CylinderGeometry(4.4, 4.6, 0.18, 24),
      new THREE.MeshStandardMaterial({ color: '#bbf7d0', roughness: 0.75 })
    );
    petPad.position.set(PET_PARK_CENTER.x, 0.09, PET_PARK_CENTER.z);
    this.group.add(petPad);

    const egg = new THREE.Mesh(
      new THREE.SphereGeometry(0.82, 16, 16),
      new THREE.MeshStandardMaterial({ color: '#fbcfe8', roughness: 0.35 })
    );
    egg.scale.set(0.85, 1.2, 0.85);
    egg.position.set(PET_PARK_CENTER.x, 1.2, PET_PARK_CENTER.z);
    this.group.add(egg);
  }

  private buildRealisticStreetDetails() {
    // 1. 12 Street Lamps wired into Night Cycle (with glowing bulb + volumetric cone + warm ground halo!)
    const poleMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 });
    const lampSpots: [number, number][] = [
      [-9.5, 9.5], [9.5, 9.5], [-9.5, -9.5], [9.5, -9.5],
      [-20, 9.5], [20, 9.5], [-20, -9.5], [20, -9.5],
      [-20, 18.8], [20, 18.8], [-20, -18.8], [20, -18.8]
    ];

    for (const [lx, lz] of lampSpots) {
      const lamp = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 4.8, 8), poleMat);
      pole.position.y = 2.4;
      pole.castShadow = true;
      lamp.add(pole);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 0.1), poleMat);
      arm.position.set(0.35, 4.75, 0);
      lamp.add(arm);

      const bulbMat = new THREE.MeshStandardMaterial({
        color: '#fff7d6',
        emissive: '#ffbe6b',
        emissiveIntensity: 0
      });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), bulbMat);
      bulb.position.set(0.68, 4.6, 0);
      lamp.add(bulb);

      // Additive Volumetric Light Cone (Zero GPU light cost!)
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(2.5, 4.5, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: '#ffbe6b',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide
        })
      );
      cone.position.set(0.68, 2.35, 0);
      cone.visible = false;
      lamp.add(cone);

      // Warm Soft Ground Glow Pool
      const groundGlow = new THREE.Mesh(
        new THREE.CircleGeometry(2.9, 20),
        new THREE.MeshBasicMaterial({
          color: '#ffbe6b',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      groundGlow.rotation.x = -Math.PI / 2;
      groundGlow.position.set(0.68, 0.19, 0);
      groundGlow.visible = false;
      lamp.add(groundGlow);

      lamp.position.set(lx, 0, lz);
      this.group.add(lamp);

      this.streetLamps.push({
        pos: new THREE.Vector3(lx + 0.68, 0, lz),
        bulbMat,
        cone,
        groundGlow
      });
    }

    // 2. 4 Working Synchronized Traffic Lights at Downtown Intersections!
    const trafficCoords: [number, number, number][] = [
      [-9.8, -18.5, 0],
      [9.8, -18.5, 1],
      [-9.8, 18.5, 1],
      [9.8, 18.5, 0]
    ];
    for (const [tx, tz, phaseOffset] of trafficCoords) {
      const g = new THREE.Group();
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 4.8, 8), poleMat);
      post.position.y = 2.4;
      g.add(post);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.45, 0.45), poleMat);
      box.position.set(0, 4.4, 0);
      g.add(box);

      const red = new THREE.MeshBasicMaterial({ color: '#331111' });
      const yellow = new THREE.MeshBasicMaterial({ color: '#332b11' });
      const green = new THREE.MeshBasicMaterial({ color: '#11331a' });

      const rMesh = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), red);
      rMesh.position.set(0, 4.82, 0.22);
      const yMesh = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), yellow);
      yMesh.position.set(0, 4.4, 0.22);
      const gMesh = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), green);
      gMesh.position.set(0, 3.98, 0.22);
      g.add(rMesh, yMesh, gMesh);

      g.position.set(tx, 0, tz);
      this.group.add(g);
      this.trafficLights.push({ red, yellow, green, phaseOffset });
    }

    // 3. Fire Hydrants & Park Trash Bins (Urban Realism!)
    const hydrantMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.4 });
    for (const [hx, hz] of [[-18.8, -10.2], [18.8, 10.2], [-18.8, 10.2]]) {
      const hyd = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.78, 10), hydrantMat);
      hyd.position.set(hx, 0.5, hz);
      hyd.castShadow = true;
      this.group.add(hyd);
    }

    const binMat = new THREE.MeshStandardMaterial({ color: '#2563eb', roughness: 0.5 });
    for (const [bx, bz] of [[-6.5, 9.6], [6.5, -9.6]]) {
      const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.85, 10), binMat);
      bin.position.set(bx, 0.52, bz);
      this.group.add(bin);
    }

    // 4. Bus Stop Shelter on South Main Street
    const busStop = new THREE.Group();
    const glassMat = new THREE.MeshStandardMaterial({ color: '#bae6fd', transparent: true, opacity: 0.55 });
    const shelterRoof = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.18, 2.0), poleMat);
    shelterRoof.position.y = 2.65;
    busStop.add(shelterRoof);
    const shelterBack = new THREE.Mesh(new THREE.BoxGeometry(4.1, 2.4, 0.12), glassMat);
    shelterBack.position.set(0, 1.35, -0.85);
    busStop.add(shelterBack);
    const busBench = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.14, 0.55), new THREE.MeshStandardMaterial({ color: '#f59e0b' }));
    busBench.position.set(0, 0.55, -0.35);
    busStop.add(busBench);
    busStop.position.set(-7.5, 0.1, 19.2);
    this.group.add(busStop);

    // 5. Lush Rounded Town Trees
    const treeSpots: [number, number][] = [
      [24, -7], [38, -9], [38, 10], [-38, -10],
      [-38, 11], [-16, -36], [16, -36], [42, 26], [-42, 26]
    ];
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#7c4a2d', roughness: 0.85 });
    const leafMat1 = new THREE.MeshStandardMaterial({ color: '#3eb85f', roughness: 0.72 });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: '#52cc72', roughness: 0.72 });

    treeSpots.forEach(([x, z], idx) => {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 2.5, 8), trunkMat);
      trunk.position.y = 1.25;
      trunk.castShadow = true;
      tree.add(trunk);

      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.65, 1), idx % 2 === 0 ? leafMat1 : leafMat2);
      crown.position.y = 3.5;
      crown.castShadow = true;
      tree.add(crown);

      tree.position.set(x, 0, z);
      this.group.add(tree);
    });
  }

  private buildClouds() {
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
    for (let i = 0; i < 9; i++) {
      const cloud = new THREE.Group();
      for (let j = 0; j < 3; j++) {
        const puff = new THREE.Mesh(new THREE.BoxGeometry(4.5, 1.8 + (j === 1 ? 0.9 : 0), 3.4), cloudMat);
        puff.position.set((j - 1) * 3.2, j === 1 ? 0.5 : 0, 0);
        cloud.add(puff);
      }
      cloud.position.set((Math.random() - 0.5) * 120, 28 + Math.random() * 10, (Math.random() - 0.5) * 120);
      this.clouds.push(cloud);
      this.group.add(cloud);
    }
  }

  private buildPlazaStars() {
    const starPositions: [number, number][] = [
      [0, 14], [0, -14], [14, 0], [-14, 0],
      [20, 14], [-20, 14], [20, -14], [-20, -14]
    ];
    const starMat = new THREE.MeshStandardMaterial({
      color: '#ffd23f',
      emissive: '#f59e0b',
      emissiveIntensity: 0.4,
      roughness: 0.25,
      metalness: 0.25
    });

    for (const [x, z] of starPositions) {
      const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), starMat);
      mesh.position.set(x, 1.2, z);
      mesh.castShadow = true;
      this.group.add(mesh);
      this.stars.push({ mesh, baseY: 1.2, active: true, respawnAt: 0 });
    }
  }

  private buildFriendlyNpcs() {
    const presets: { cfg: AvatarConfig; home: [number, number] }[] = [
      {
        cfg: {
          name: 'Memur Kaan 🚓',
          skinColor: '#F1B88E',
          shirtColor: '#1d4ed8',
          pantsColor: '#1e293b',
          hairColor: '#1E1E24',
          hat: 'cap',
          back: 'none',
          heldItem: 'whistle'
        },
        home: [22, -19]
      },
      {
        cfg: {
          name: 'Doktor Mina 🏥',
          skinColor: '#FFE0C8',
          shirtColor: '#ffffff',
          pantsColor: '#38bdf8',
          hairColor: '#3B2820',
          hat: 'none',
          back: 'backpack',
          heldItem: 'medkit'
        },
        home: [-22, -19]
      },
      {
        cfg: {
          name: 'Şef Lina 🍕',
          skinColor: '#FFD5B4',
          shirtColor: '#ef4444',
          pantsColor: '#27304d',
          hairColor: '#8D5524',
          hat: 'cat_ears',
          back: 'none',
          heldItem: 'pizza'
        },
        home: [22, 19]
      }
    ];

    for (const p of presets) {
      const avatar = new AvatarMesh(p.cfg);
      avatar.root.position.set(p.home[0], 0.14, p.home[1]);
      this.group.add(avatar.root);
      this.npcs.push({
        avatar,
        homePos: new THREE.Vector3(p.home[0], 0.14, p.home[1]),
        targetPos: new THREE.Vector3(p.home[0], 0.14, p.home[1]),
        waitTimer: 1 + Math.random() * 3,
        chatTimer: 4 + Math.random() * 8
      });
    }
  }

  public reactNpcs(origin: THREE.Vector3, kind: 'guitar' | 'whistle' | 'medkit') {
    for (const npc of this.npcs) {
      if (npc.avatar.root.position.distanceTo(origin) < 12) {
        if (kind === 'guitar') {
          npc.avatar.playEmote('dance', 3.2);
          npc.avatar.showChat('🎵 Harika müzik! Dans edelim!');
        } else if (kind === 'whistle') {
          npc.avatar.playEmote('cheer', 2.0);
          npc.avatar.showChat('✋ Tamam memur bey, durdum!');
        } else if (kind === 'medkit') {
          npc.avatar.playEmote('heart', 2.4);
          npc.avatar.showChat('💚 Teşekkürler doktor!');
        }
      }
    }
  }

  private createFlatBanner(label: string, bg: string): THREE.Mesh {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 112;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(6, 6, 500, 100, 22);
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 40px Fredoka, Nunito, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 256, 58);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 1.25, 0.18),
      new THREE.MeshStandardMaterial({ map: tex })
    );
  }

  private createSignMesh(label: string, accent: string): THREE.Group {
    const g = new THREE.Group();
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.13, 2.2, 8),
      new THREE.MeshStandardMaterial({ color: '#334155' })
    );
    post.position.y = -1.1;
    g.add(post);

    const board = this.createFlatBanner(label, accent);
    board.scale.set(0.66, 0.68, 1);
    g.add(board);
    return g;
  }

  public update(dt: number, playerPos: THREE.Vector3, nightFactor: number) {
    this.animTime += dt;

    // Update Enterable Buildings (doors, roof cutaway, interior lights, beacons)
    this.interiors.update(dt, playerPos, nightFactor);

    // Deterministic Synchronized Traffic Lights (8s cycle)
    const phase = Math.floor(this.animTime / 5) % 3;
    for (const tl of this.trafficLights) {
      const p = (phase + tl.phaseOffset) % 3;
      tl.green.color.set(p === 0 ? '#22c55e' : '#0f2918');
      tl.yellow.color.set(p === 1 ? '#facc15' : '#2e260c');
      tl.red.color.set(p === 2 ? '#ef4444' : '#301010');
    }

    for (const c of this.clouds) {
      c.position.x += dt * 0.55;
      if (c.position.x > 75) c.position.x = -75;
    }

    if (this.portalRing) {
      this.portalRing.scale.setScalar(1 + Math.sin(this.animTime * 3.5) * 0.05);
    }

    if (this.fountainWater) {
      this.fountainWater.scale.y = 1 + Math.sin(this.animTime * 6) * 0.12;
    }

    for (const pad of this.fountainPads) {
      if (pad.cooldown > 0) pad.cooldown -= dt;
    }

    const now = performance.now();
    for (const s of this.stars) {
      if (!s.active && now > s.respawnAt) {
        s.active = true;
        s.mesh.visible = true;
      }
      if (s.active) {
        s.mesh.rotation.y += dt * 2.4;
        s.mesh.position.y = s.baseY + Math.sin(this.animTime * 3.5 + s.mesh.position.x) * 0.2;
      }
    }

    const npcLines = [
      '🏥 Hastane kapısı açık, içeri gir!',
      '🚓 Polis Merkezinde sabıka fotoğrafı çek!',
      '🍕 Fırında sıcacık pizza pişirebilirsin!',
      '🌙 Gece modunda fenerini ve farları dene!',
      '🎸 Çantandan gitar çıkarıp çal!'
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
        const move = Math.min(dist, dt * 2.4);
        npc.avatar.root.position.x += (diff.x / dist) * move;
        npc.avatar.root.position.z += (diff.z / dist) * move;
        npc.avatar.root.rotation.y = Math.atan2(diff.x, diff.z);
        npc.avatar.update(dt, true, false);
      } else {
        npc.avatar.update(dt, false, false);
        if (npc.waitTimer <= 0) {
          npc.waitTimer = 2.5 + Math.random() * 4;
          npc.targetPos.set(
            npc.homePos.x + (Math.random() - 0.5) * 6,
            0.14,
            npc.homePos.z + (Math.random() - 0.5) * 6
          );
        }
      }
    }
  }
}
