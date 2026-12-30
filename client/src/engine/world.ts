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

// Brookhaven-style clean town landmarks
export const TOWN_CENTER = new THREE.Vector3(0, 0, 0);
export const HOME_CENTER = new THREE.Vector3(-32, 0, 0);
export const PORTAL_CENTER = new THREE.Vector3(31, 0, 0);
export const PET_PARK_CENTER = new THREE.Vector3(31, 0, 22);
export const HOSPITAL_POS = new THREE.Vector3(-22, 0, -28);
export const POLICE_POS = new THREE.Vector3(22, 0, -28);
export const SCHOOL_POS = new THREE.Vector3(0, 0, -34);
export const PIZZA_POS = new THREE.Vector3(22, 0, 26);
export const BANK_POS = new THREE.Vector3(-22, 0, 26);

export class PlazaWorld {
  public readonly group = new THREE.Group();
  public readonly fountainPads: FountainPad[] = [];
  public readonly stars: CollectibleStar[] = [];
  public readonly npcs: NpcNeighbor[] = [];
  public readonly clouds: THREE.Group[] = [];
  public portalRing: THREE.Mesh | null = null;
  public fountainWater: THREE.Mesh | null = null;

  private animTime = 0;

  constructor() {
    this.buildBrookhavenTerrainAndRoads();
    this.buildTownSquareFountain();
    this.buildDowntownBuildings();
    this.buildSuburbanVillaZone();
    this.buildParkAndUgcPortal();
    this.buildStreetFurnitureAndTrees();
    this.buildClouds();
    this.buildPlazaStars();
    this.buildFriendlyNpcs();
  }

  private buildBrookhavenTerrainAndRoads() {
    // Crisp bright Brookhaven suburban green lawn (clean flat town base)
    const ground = new THREE.Mesh(
      new THREE.BoxGeometry(170, 4, 170),
      new THREE.MeshStandardMaterial({ color: '#6fd168', roughness: 0.9 })
    );
    ground.position.y = -2;
    ground.receiveShadow = true;
    this.group.add(ground);

    // Distant scenic green valley hills around Brookhaven town perimeter
    const hillMat = new THREE.MeshStandardMaterial({ color: '#58b957', roughness: 0.95 });
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const dist = 84 + (i % 3) * 8;
      const hill = new THREE.Mesh(new THREE.ConeGeometry(22 + (i % 3) * 6, 18 + (i % 4) * 5, 6), hillMat);
      hill.position.set(Math.cos(ang) * dist, 7, Math.sin(ang) * dist);
      this.group.add(hill);
    }

    // Concrete Sidewalks (Kaldırımlar) under streets
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: '#d7dde6', roughness: 0.8 });
    const asphaltMat = new THREE.MeshStandardMaterial({ color: '#3b414c', roughness: 0.85 });
    const yellowLineMat = new THREE.MeshBasicMaterial({ color: '#ffd23f' });
    const whiteLineMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });

    // Main East-West Avenue (z = 14 and z = -14 loop around Town Square)
    const addRoadSegment = (x: number, z: number, w: number, l: number, horizontal: boolean) => {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(w + (horizontal ? 0 : 4.2), 0.14, l + (horizontal ? 4.2 : 0)), sidewalkMat);
      sw.position.set(x, 0.05, z);
      sw.receiveShadow = true;
      this.group.add(sw);

      const road = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, l), asphaltMat);
      road.position.set(x, 0.07, z);
      road.receiveShadow = true;
      this.group.add(road);

      // Dashed yellow center lines
      const span = horizontal ? w : l;
      const count = Math.floor(span / 4.2);
      for (let i = 0; i < count; i++) {
        const offset = -span / 2 + 2.1 + i * 4.2;
        const dash = new THREE.Mesh(
          new THREE.BoxGeometry(horizontal ? 2.0 : 0.22, 0.02, horizontal ? 0.22 : 2.0),
          yellowLineMat
        );
        dash.position.set(horizontal ? x + offset : x, 0.165, horizontal ? z : z + offset);
        this.group.add(dash);
      }
    };

    // Brookhaven Downtown Loop around Central Town Square
    addRoadSegment(0, 14, 96, 7.6, true);   // South Main Street
    addRoadSegment(0, -14, 96, 7.6, true);  // North Main Street
    addRoadSegment(-14, 0, 7.6, 86, false); // West Avenue (leads to Houses & Hospital/Bank)
    addRoadSegment(14, 0, 7.6, 86, false);  // East Avenue (leads to Police/Pizza & Park)

    // Crisp White Crosswalks (Yaya Geçitleri) at all 4 Town Square entrances
    const addCrosswalk = (x: number, z: number, verticalStripes: boolean) => {
      for (let i = -2; i <= 2; i++) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(verticalStripes ? 0.65 : 2.6, 0.025, verticalStripes ? 2.6 : 0.65),
          whiteLineMat
        );
        stripe.position.set(
          verticalStripes ? x + i * 1.15 : x,
          0.17,
          verticalStripes ? z : z + i * 1.15
        );
        this.group.add(stripe);
      }
    };
    addCrosswalk(0, 14, true);
    addCrosswalk(0, -14, true);
    addCrosswalk(-14, 0, false);
    addCrosswalk(14, 0, false);

    // Central Brookhaven Town Square Concrete Plaza Slab (between roads)
    const townPlaza = new THREE.Mesh(
      new THREE.BoxGeometry(20.4, 0.16, 20.4),
      new THREE.MeshStandardMaterial({ color: '#e6ebf2', roughness: 0.72 })
    );
    townPlaza.position.set(0, 0.07, 0);
    townPlaza.receiveShadow = true;
    this.group.add(townPlaza);

    // Inner stone tile circle around fountain
    const innerTile = new THREE.Mesh(
      new THREE.CylinderGeometry(8.2, 8.4, 0.18, 32),
      new THREE.MeshStandardMaterial({ color: '#f4f7fb', roughness: 0.65 })
    );
    innerTile.position.set(0, 0.09, 0);
    innerTile.receiveShadow = true;
    this.group.add(innerTile);
  }

  private buildTownSquareFountain() {
    // Classic Brookhaven Multi-Tier White Stone Fountain
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
    const waterMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.18,
      roughness: 0.15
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

    // 6 Interactive Musical Stepping Stones around the Brookhaven Fountain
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

    // 4 Brookhaven Town Square Park Benches
    const woodMat = new THREE.MeshStandardMaterial({ color: '#a16207', roughness: 0.75 });
    const metalMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4 });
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

  private buildDowntownBuildings() {
    // 1. HASTANE (Hospital — crisp white + red cross + emergency canopy)
    this.buildTownBuilding({
      x: -28,
      z: -28,
      w: 16,
      h: 9.5,
      d: 12,
      wallColor: '#f8fafc',
      trimColor: '#ef4444',
      label: '🏥 HASTANE',
      labelBg: '#ef4444',
      facingZ: 1,
      extra: (g) => {
        // Red Cross Emblem
        const redMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 0.2 });
        const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.8, 0.2), redMat);
        vBar.position.set(0, 7.2, 6.12);
        const hBar = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.9, 0.2), redMat);
        hBar.position.set(0, 7.2, 6.12);
        g.add(vBar, hBar);
        // Emergency Canopy
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(6, 0.35, 3.2), new THREE.MeshStandardMaterial({ color: '#e2e8f0' }));
        canopy.position.set(0, 3.3, 7.5);
        g.add(canopy);
      }
    });

    // 2. POLİS MERKEZİ (Police Station — slate blue + light bar)
    this.buildTownBuilding({
      x: 28,
      z: -28,
      w: 16,
      h: 8.5,
      d: 12,
      wallColor: '#e2e8f0',
      trimColor: '#1d4ed8',
      label: '🚓 POLİS MERKEZİ',
      labelBg: '#1d4ed8',
      facingZ: 1,
      extra: (g) => {
        const redL = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.5, 0.6), new THREE.MeshBasicMaterial({ color: '#ff2a4b' }));
        redL.position.set(-1.1, 9.0, 5.4);
        const blueL = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.5, 0.6), new THREE.MeshBasicMaterial({ color: '#2563eb' }));
        blueL.position.set(1.1, 9.0, 5.4);
        g.add(redL, blueL);
      }
    });

    // 3. PİKO OKULU (School — classic warm Brookhaven school with clock tower)
    this.buildTownBuilding({
      x: 0,
      z: -31,
      w: 18,
      h: 8.2,
      d: 11,
      wallColor: '#fef3c7',
      trimColor: '#d97706',
      label: '🏫 PİKO OKULU',
      labelBg: '#d97706',
      facingZ: 1,
      extra: (g) => {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.5, 4.2), new THREE.MeshStandardMaterial({ color: '#fde68a' }));
        tower.position.set(0, 9.9, 1.8);
        const clock = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.16, 20), new THREE.MeshStandardMaterial({ color: '#ffffff' }));
        clock.rotation.x = Math.PI / 2;
        clock.position.set(0, 10.1, 3.95);
        g.add(tower, clock);
      }
    });

    // 4. PİZZA & DONDURMA KAFESİ (Pizza & Ice Cream Shop — striped awning + patio!)
    this.buildTownBuilding({
      x: 28,
      z: 28,
      w: 14,
      h: 6.8,
      d: 11,
      wallColor: '#fff7ed',
      trimColor: '#ea580c',
      label: '🍕 PİZZA & KAFE',
      labelBg: '#ea580c',
      facingZ: -1,
      extra: (g) => {
        for (let i = -3; i <= 3; i++) {
          const stripe = new THREE.Mesh(
            new THREE.BoxGeometry(1.5, 0.25, 2.4),
            new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? '#ef4444' : '#ffffff' })
          );
          stripe.position.set(i * 1.5, 3.4, -6.5);
          stripe.rotation.x = 0.22;
          g.add(stripe);
        }
      }
    });

    // 5. ŞEHİR BANKASI (Bank — modern marble columns + gold accent)
    this.buildTownBuilding({
      x: -28,
      z: 28,
      w: 15,
      h: 8.0,
      d: 11,
      wallColor: '#e5e7eb',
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

    // 6. İTFAİYE (Fire Station — bright red modern bay)
    this.buildTownBuilding({
      x: 0,
      z: 31,
      w: 16,
      h: 7.4,
      d: 11,
      wallColor: '#dc2626',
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

  private buildTownBuilding(opts: {
    x: number;
    z: number;
    w: number;
    h: number;
    d: number;
    wallColor: string;
    trimColor: string;
    label: string;
    labelBg: string;
    facingZ: 1 | -1;
    extra?: (g: THREE.Group) => void;
  }) {
    const g = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({ color: opts.wallColor, roughness: 0.55 });
    const trimMat = new THREE.MeshStandardMaterial({ color: opts.trimColor, roughness: 0.45 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#7dd3fc', roughness: 0.15, metalness: 0.25 });

    // Concrete lot pad
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(opts.w + 3.2, 0.16, opts.d + 3.2),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.8 })
    );
    pad.position.y = 0.08;
    pad.receiveShadow = true;
    g.add(pad);

    // Main blocky-modern building volume
    const body = new THREE.Mesh(new THREE.BoxGeometry(opts.w, opts.h, opts.d), wallMat);
    body.position.y = opts.h / 2 + 0.15;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Clean roof overhang trim
    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(opts.w + 0.7, 0.65, opts.d + 0.7), trimMat);
    roofTrim.position.y = opts.h + 0.35;
    roofTrim.castShadow = true;
    g.add(roofTrim);

    // Large Brookhaven Glass Windows + Entrance Door
    const faceZ = opts.facingZ * (opts.d / 2 + 0.06);
    const door = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.0, 0.15), glassMat);
    door.position.set(0, 1.65, faceZ);
    g.add(door);

    for (const wx of [-opts.w * 0.32, opts.w * 0.32]) {
      const win1 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 0.14), glassMat);
      win1.position.set(wx, 2.4, faceZ);
      g.add(win1);

      if (opts.h > 7) {
        const win2 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.0, 0.14), glassMat);
        win2.position.set(wx, 5.6, faceZ);
        g.add(win2);
      }
    }

    // Crisp Building Signboard
    const sign = this.createFlatBanner(opts.label, opts.labelBg);
    sign.position.set(0, opts.h - 0.6, opts.facingZ * (opts.d / 2 + 0.25));
    if (opts.facingZ === -1) sign.rotation.y = Math.PI;
    g.add(sign);

    opts.extra?.(g);

    g.position.set(opts.x, 0, opts.z);
    this.group.add(g);
  }

  private buildSuburbanVillaZone() {
    // Player's Brookhaven Modern Suburban Villa Plot at HOME_CENTER (-32, 0, 0)
    const g = new THREE.Group();

    // Concrete Driveway connecting cleanly up to West Avenue sidewalk (no z-fighting)
    const driveway = new THREE.Mesh(
      new THREE.BoxGeometry(8.6, 0.12, 4.6),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.78 })
    );
    driveway.position.set(HOME_CENTER.x + 9.6, 0.05, HOME_CENTER.z);
    driveway.receiveShadow = true;
    g.add(driveway);

    // Modern Hardwood Living Room Floor (10.5m x 10.5m — House Editor Area)
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 0.22, 10.5),
      new THREE.MeshStandardMaterial({ color: '#f3e5d0', roughness: 0.6 })
    );
    floor.position.set(HOME_CENTER.x, 0.12, HOME_CENTER.z);
    floor.receiveShadow = true;
    g.add(floor);

    // Sleek Brookhaven Modern Villa Walls (White Stucco + Dark Gray Trim + Panoramic Glass!)
    const whiteWall = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 });
    const darkTrim = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45 });
    const woodSlat = new THREE.MeshStandardMaterial({ color: '#c08457', roughness: 0.65 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.62, roughness: 0.1 });

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(10.6, 4.6, 0.42), whiteWall);
    backWall.position.set(HOME_CENTER.x, 2.4, HOME_CENTER.z - 5.15);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    g.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.6, 10.6), whiteWall);
    leftWall.position.set(HOME_CENTER.x - 5.15, 2.4, HOME_CENTER.z);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    g.add(leftWall);

    // Modern wood accent panel & wide glass window on back wall
    const accent = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.4, 0.48), woodSlat);
    accent.position.set(HOME_CENTER.x - 3.3, 2.4, HOME_CENTER.z - 5.15);
    g.add(accent);

    const windowGlass = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.6, 0.48), glassMat);
    windowGlass.position.set(HOME_CENTER.x + 1.8, 2.5, HOME_CENTER.z - 5.15);
    g.add(windowGlass);

    // Modern Flat Cantilever Roof Overhang
    const roof = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.55, 2.8), darkTrim);
    roof.position.set(HOME_CENTER.x, 4.85, HOME_CENTER.z - 4.1);
    roof.castShadow = true;
    g.add(roof);

    // Backyard Turquoise Swimming Pool right next to the villa!
    const poolDeck = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.18, 4.6),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.7 })
    );
    poolDeck.position.set(HOME_CENTER.x, 0.09, HOME_CENTER.z + 8.4);
    g.add(poolDeck);

    const poolWater = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.2, 3.4),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0ea5e9', emissiveIntensity: 0.22, roughness: 0.15 })
    );
    poolWater.position.set(HOME_CENTER.x, 0.11, HOME_CENTER.z + 8.4);
    g.add(poolWater);

    // Brookhaven House Mailbox & Sign
    const sign = this.createSignMesh('🏠 BENİM VİLLAM', '#3b82f6');
    sign.position.set(HOME_CENTER.x + 6.2, 2.0, HOME_CENTER.z + 4.4);
    g.add(sign);

    // Neighbor Modern Brookhaven Suburban Villas across the west block
    this.addModernNeighborVilla(-50, -16, '#f8fafc', '#475569');
    this.addModernNeighborVilla(-50, 16, '#fef9c3', '#334155');

    this.group.add(g);
  }

  private addModernNeighborVilla(x: number, z: number, wallColor: string, accentColor: string) {
    const g = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.55 });
    const accMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.45 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#7dd3fc', roughness: 0.15 });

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

    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 3.6), glassMat);
    glass.position.set(2.65, 6.0, 0);
    g.add(glass);

    g.position.set(x, 0, z);
    this.group.add(g);
  }

  private buildParkAndUgcPortal() {
    // Brookhaven East Park + Rainbow Sky Parkour Portal
    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(5.2, 5.6, 0.24, 28),
      new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.55 })
    );
    plaza.position.set(PORTAL_CENTER.x, 0.12, PORTAL_CENTER.z);
    plaza.receiveShadow = true;
    this.group.add(plaza);

    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(3.1, 0.42, 16, 32, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#8b5cf6', emissive: '#6d28d9', emissiveIntensity: 0.25, roughness: 0.3 })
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

    // Pet Park Corner nearby
    const petPad = new THREE.Mesh(
      new THREE.CylinderGeometry(4.6, 4.8, 0.18, 24),
      new THREE.MeshStandardMaterial({ color: '#bbf7d0', roughness: 0.75 })
    );
    petPad.position.set(PET_PARK_CENTER.x, 0.09, PET_PARK_CENTER.z);
    this.group.add(petPad);

    const egg = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 16, 16),
      new THREE.MeshStandardMaterial({ color: '#fbcfe8', roughness: 0.35 })
    );
    egg.scale.set(0.85, 1.2, 0.85);
    egg.position.set(PET_PARK_CENTER.x, 1.2, PET_PARK_CENTER.z);
    this.group.add(egg);
  }

  private buildStreetFurnitureAndTrees() {
    // Classic Brookhaven Street Lamps along the main sidewalks
    const poleMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });
    const lampSpots: [number, number][] = [
      [-9.5, 9.5], [9.5, 9.5], [-9.5, -9.5], [9.5, -9.5],
      [-20, 9.5], [20, 9.5], [-20, -9.5], [20, -9.5]
    ];
    for (const [lx, lz] of lampSpots) {
      const lamp = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 4.6, 8), poleMat);
      pole.position.y = 2.3;
      pole.castShadow = true;
      lamp.add(pole);
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), bulbMat);
      top.position.y = 4.75;
      lamp.add(top);
      lamp.position.set(lx, 0, lz);
      this.group.add(lamp);
    }

    // Crisp Rounded Brookhaven Park Trees
    const treeSpots: [number, number][] = [
      [-8, 8], [8, 8], [-8, -8], [8, -8],
      [24, -7], [38, -9], [38, 10], [-38, -10],
      [-38, 11], [-18, -36], [18, -36], [38, 28], [-38, 28]
    ];
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#7c4a2d', roughness: 0.85 });
    const leafMat1 = new THREE.MeshStandardMaterial({ color: '#3eb85f', roughness: 0.7 });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: '#52cc72', roughness: 0.7 });

    treeSpots.forEach(([x, z], idx) => {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 2.5, 8), trunkMat);
      trunk.position.y = 1.25;
      trunk.castShadow = true;
      tree.add(trunk);

      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.55, 1), idx % 2 === 0 ? leafMat1 : leafMat2);
      crown.position.y = 3.4;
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
      cloud.position.set((Math.random() - 0.5) * 120, 26 + Math.random() * 10, (Math.random() - 0.5) * 120);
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
      emissiveIntensity: 0.35,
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
        cfg: { name: 'Memur Kaan 🚓', skinColor: '#F1B88E', shirtColor: '#1d4ed8', pantsColor: '#1e293b', hairColor: '#1E1E24', hat: 'cap', back: 'none' },
        home: [18, -18]
      },
      {
        cfg: { name: 'Doktor Mina 🏥', skinColor: '#FFE0C8', shirtColor: '#ffffff', pantsColor: '#38bdf8', hairColor: '#3B2820', hat: 'none', back: 'backpack' },
        home: [-18, -18]
      },
      {
        cfg: { name: 'Şef Lina 🍕', skinColor: '#FFD5B4', shirtColor: '#ef4444', pantsColor: '#27304d', hairColor: '#8D5524', hat: 'cat_ears', back: 'none' },
        home: [18, 18]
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

  public update(dt: number) {
    this.animTime += dt;

    for (const c of this.clouds) {
      c.position.x += dt * 0.6;
      if (c.position.x > 70) c.position.x = -70;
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
      '🚓 Kasaba güvende, iyi eğlenceler!',
      '🚗 Sağ menüden arabanı çağır!',
      '🏠 Villanı süslemeyi unutma!',
      '🍕 Pizza Kafeye bekleriz!',
      '🌈 Parkur portalı doğu parkında!'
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
            npc.homePos.x + (Math.random() - 0.5) * 8,
            0.14,
            npc.homePos.z + (Math.random() - 0.5) * 8
          );
        }
      }
    }
  }
}
