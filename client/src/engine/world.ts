import * as THREE from 'three';
import { AvatarMesh } from './avatar';
import { InteriorSystem } from './interiors';
import { BlenderHouseManager, type VillaStyleId } from './houses';
import { getTownTextures } from './textures';
import type { StreetLampRef } from './atmosphere';
import {
  TOWN_PLOTS,
  type AvatarConfig,
  type PlotSnapshot,
  type TownPlotDef,
  type ValidPlotId
} from '../../../shared/types';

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

interface PlotVisualRef {
  plotId: ValidPlotId;
  code: string;
  signPos: THREE.Vector3;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  finialMat: THREE.MeshStandardMaterial;
  borderMat: THREE.MeshStandardMaterial;
  partyGroup: THREE.Group;
  balloons: { obj: THREE.Object3D; baseY: number; phase: number }[];
  spotlightPivot: THREE.Group;
  lastSignKey: string;
}

// Brookhaven-style realistic town landmarks
export const TOWN_CENTER = new THREE.Vector3(0, 0, 0);
export const HOME_CENTER = new THREE.Vector3(-32, 0, 0);
export const PORTAL_CENTER = new THREE.Vector3(31, 0, 0);
export const PET_PARK_CENTER = new THREE.Vector3(43, 0, 0);
export const HOSPITAL_POS = new THREE.Vector3(-28, 0, -28);
export const POLICE_POS = new THREE.Vector3(28, 0, -28);
export const SCHOOL_POS = new THREE.Vector3(0, 0, -32);
export const PIZZA_POS = new THREE.Vector3(28, 0, 28);
export const BANK_POS = new THREE.Vector3(-28, 0, 28);

export class PlazaWorld {
  public readonly group = new THREE.Group();
  public readonly interiors = new InteriorSystem();
  public readonly houses = new BlenderHouseManager(HOME_CENTER);
  public readonly fountainPads: FountainPad[] = [];
  public readonly stars: CollectibleStar[] = [];
  public readonly npcs: NpcNeighbor[] = [];
  public readonly clouds: THREE.Group[] = [];
  public readonly streetLamps: StreetLampRef[] = [];
  private readonly trafficLights: TrafficLightRef[] = [];

  public portalRing: THREE.Mesh | null = null;
  public fountainWater: THREE.Mesh | null = null;
  private fountainGlowMat: THREE.MeshStandardMaterial | null = null;
  private fountainRipple: THREE.Mesh | null = null;
  private fountainDroplets: THREE.InstancedMesh | null = null;
  private fountainCurves: THREE.QuadraticBezierCurve3[] = [];
  private patioGlowMat: THREE.MeshStandardMaterial | null = null;
  private plotVisuals = new Map<ValidPlotId, PlotVisualRef>();
  private partyAnimTime = 0;
  private fireSirenBeacon: THREE.Mesh | null = null;
  private fireSirenHalo: THREE.Mesh | null = null;
  private cloudInst: THREE.InstancedMesh | null = null;
  private cloudData: { x: number; y: number; z: number; speed: number; puffs: [number, number, number, number, number, number][] }[] = [];
  private tmpDummy = new THREE.Object3D();
  private tmpVec = new THREE.Vector3();

  private animTime = 0;

  constructor() {
    this.group.add(this.interiors.group);
    this.group.add(this.houses.group);
    this.buildBrookhavenTerrainAndRoads();
    this.buildTownSquareFountain();
    this.buildOuterTownBuildings();
    this.buildSuburbanVillaZone();
    this.buildParkAndUgcPortal();
    this.buildRealisticStreetDetails();
    this.buildPizzaCafePatio();
    this.buildEastParkPergola();
    this.buildStreetPlanters();
    this.buildClouds();
    this.buildPlazaStars();
    this.buildFriendlyNpcs();
  }

  private buildBrookhavenTerrainAndRoads() {
    const tex = getTownTextures();

    // Lush Multi-Tone Textured Suburban Grass Terrain (wide enough to sit seamlessly under pushed-out valley foothills)
    const ground = new THREE.Mesh(new THREE.BoxGeometry(240, 4, 240), tex.grass);
    ground.position.y = -2;
    ground.receiveShadow = true;
    this.group.add(ground);

    // Layered Valley Hills: Inner lush green rolling foothills + Outer atmospheric alpine peaks (2 InstancedMesh draw calls!)
    const innerHillGeo = new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const innerHillMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.94 });
    const innerHills = new THREE.InstancedMesh(innerHillGeo, innerHillMat, 18);
    const innerGreens = [new THREE.Color('#4fa350'), new THREE.Color('#45944c'), new THREE.Color('#58ae54'), new THREE.Color('#3e8749')];
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const dist = 104 + (i % 3) * 5;
      this.tmpDummy.position.set(Math.cos(ang) * dist, -2, Math.sin(ang) * dist);
      this.tmpDummy.rotation.set(0, ang, 0);
      this.tmpDummy.scale.set(25 + (i % 3) * 4, 15 + (i % 4) * 2.5, 24 + (i % 2) * 5);
      this.tmpDummy.updateMatrix();
      innerHills.setMatrixAt(i, this.tmpDummy.matrix);
      innerHills.setColorAt(i, innerGreens[i % innerGreens.length]);
    }
    this.group.add(innerHills);

    const outerPeakGeo = new THREE.ConeGeometry(1, 1, 7);
    const outerPeakMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.96 });
    const outerPeaks = new THREE.InstancedMesh(outerPeakGeo, outerPeakMat, 16);
    const alpineCols = [new THREE.Color('#699b8e'), new THREE.Color('#73a4a6'), new THREE.Color('#7da8b4')];
    for (let i = 0; i < 16; i++) {
      const ang = ((i + 0.5) / 16) * Math.PI * 2;
      const dist = 132 + (i % 3) * 8;
      this.tmpDummy.position.set(Math.cos(ang) * dist, 12, Math.sin(ang) * dist);
      this.tmpDummy.rotation.set(0, ang * 1.3, 0);
      this.tmpDummy.scale.set(30 + (i % 3) * 5, 30 + (i % 4) * 5, 30 + (i % 3) * 5);
      this.tmpDummy.updateMatrix();
      outerPeaks.setMatrixAt(i, this.tmpDummy.matrix);
      outerPeaks.setColorAt(i, alpineCols[i % alpineCols.length]);
    }
    this.group.add(outerPeaks);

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

    // Road extensions leading to the 8 magical Portal Gates at every road end!
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addRoadSegment(sx * 52.5, sz * 14, 7, 7.6, true);
        addRoadSegment(sx * 14, sz * 47.5, 7.6, 7, false);
      }
    }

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

    // 4 Main Intersection Crosswalks cleanly framing (±14, ±14)
    addCrosswalk(-14, -8.6, true);
    addCrosswalk(14, -8.6, true);
    addCrosswalk(-14, 8.6, true);
    addCrosswalk(14, 8.6, true);
    addCrosswalk(-8.6, -14, false);
    addCrosswalk(8.6, -14, false);
    addCrosswalk(-8.6, 14, false);
    addCrosswalk(8.6, 14, false);

    // Central Brookhaven Town Square Concrete Paving Plaza
    const townPlaza = new THREE.Mesh(new THREE.BoxGeometry(20.2, 0.16, 20.2), tex.sidewalk);
    townPlaza.position.set(0, 0.07, 0);
    townPlaza.receiveShadow = true;
    this.group.add(townPlaza);

    const innerTile = new THREE.Mesh(
      new THREE.CylinderGeometry(8.3, 8.5, 0.18, 32),
      tex.marble
    );
    innerTile.position.set(0, 0.09, 0);
    innerTile.receiveShadow = true;
    this.group.add(innerTile);

    const compassRing = new THREE.Mesh(
      new THREE.RingGeometry(8.05, 8.42, 32),
      new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.65, side: THREE.DoubleSide })
    );
    compassRing.rotation.x = -Math.PI / 2;
    compassRing.position.y = 0.186;
    this.group.add(compassRing);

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
    const tex = getTownTextures();
    const stoneMat = tex.marble;
    const waterMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.24,
      roughness: 0.12,
      metalness: 0.1
    });

    const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(4.25, 4.45, 0.24, 8), stoneMat);
    basePlinth.position.y = 0.22;
    basePlinth.receiveShadow = true;
    this.group.add(basePlinth);

    const outerRim = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 4.0, 0.75, 24), stoneMat);
    outerRim.position.y = 0.52;
    outerRim.castShadow = true;
    outerRim.receiveShadow = true;
    this.group.add(outerRim);

    const pool = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 0.16, 24), waterMat);
    pool.position.y = 0.84;
    this.group.add(pool);

    // Glowing underwater aqua tier rings
    this.fountainGlowMat = new THREE.MeshStandardMaterial({
      color: '#7dd3fc',
      emissive: '#38bdf8',
      emissiveIntensity: 0.45,
      roughness: 0.2
    });
    const lowRing = new THREE.Mesh(new THREE.TorusGeometry(3.22, 0.06, 8, 32), this.fountainGlowMat);
    lowRing.rotation.x = Math.PI / 2;
    lowRing.position.y = 0.84;
    const hiRing = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.05, 8, 24), this.fountainGlowMat);
    hiRing.rotation.x = Math.PI / 2;
    hiRing.position.y = 2.52;
    this.group.add(lowRing, hiRing);

    const tierPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.9, 1.8, 16), stoneMat);
    tierPillar.position.y = 1.64;
    tierPillar.castShadow = true;
    this.group.add(tierPillar);

    const upperBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 0.9, 0.45, 20), stoneMat);
    upperBowl.position.y = 2.38;
    this.group.add(upperBowl);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 12), stoneMat);
    finial.position.y = 2.86;
    this.group.add(finial);

    const spout = new THREE.Mesh(
      new THREE.ConeGeometry(0.68, 1.75, 16),
      new THREE.MeshStandardMaterial({ color: '#bae6fd', transparent: true, opacity: 0.78, roughness: 0.1 })
    );
    spout.position.y = 3.4;
    this.fountainWater = spout;
    this.group.add(spout);

    // 6 Animated Arched Water Jets + 36 Instanced Water Droplets + Ripple Ring!
    const mistMat = new THREE.MeshStandardMaterial({ color: '#bae6fd', transparent: true, opacity: 0.42, roughness: 0.1 });
    this.fountainCurves = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(Math.cos(a) * 3.12, 0.94, Math.sin(a) * 3.12),
        new THREE.Vector3(Math.cos(a) * 1.95, 3.08, Math.sin(a) * 1.95),
        new THREE.Vector3(Math.cos(a) * 1.05, 2.45, Math.sin(a) * 1.05)
      );
      this.fountainCurves.push(curve);
      const jet = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.05, 6, false), mistMat);
      this.group.add(jet);
    }
    this.fountainDroplets = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.085, 6, 6),
      new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.85 }),
      36
    );
    this.group.add(this.fountainDroplets);

    this.fountainRipple = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.25, 24),
      new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.5, side: THREE.DoubleSide })
    );
    this.fountainRipple.rotation.x = -Math.PI / 2;
    this.fountainRipple.position.y = 0.93;
    this.group.add(this.fountainRipple);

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

    // Cozy Slatted Cedar & Wrought-Iron Park Benches
    const cedarMat = new THREE.MeshStandardMaterial({ color: '#b97740', roughness: 0.65 });
    const metalMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.38, metalness: 0.35 });
    const benchCoords: [number, number, number][] = [
      [0, 8.2, Math.PI],
      [0, -8.2, 0],
      [8.2, 0, -Math.PI / 2],
      [-8.2, 0, Math.PI / 2]
    ];
    for (const [bx, bz, rot] of benchCoords) {
      const bench = new THREE.Group();
      for (const sz of [-0.2, 0.02, 0.24]) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.07, 0.17), cedarMat);
        slat.position.set(0, 0.5, sz);
        slat.castShadow = true;
        bench.add(slat);
      }
      for (const [by, bsz] of [
        [0.78, -0.28],
        [1.02, -0.33]
      ]) {
        const bSlat = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.16, 0.07), cedarMat);
        bSlat.position.set(0, by, bsz);
        bSlat.rotation.x = -0.18;
        bench.add(bSlat);
      }
      for (const lx of [-1.14, 1.14]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.52, 0.58), metalMat);
        leg.position.set(lx, 0.26, 0);
        bench.add(leg);
        const arm = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 6, 10, Math.PI), metalMat);
        arm.rotation.y = Math.PI / 2;
        arm.position.set(lx, 0.64, 0.02);
        bench.add(arm);
      }
      bench.position.set(bx, 0.14, bz);
      bench.rotation.y = rot;
      this.group.add(bench);
    }

    // Solid circular exterior collider for the Central Town Fountain
    this.interiors.addExteriorCircle({ x: 0, z: 0, radius: 4.5 });

    // Kid-Friendly Colorful Directional Wayfinding Signpost Totems at Town Square plaza corners
    this.buildTownWayfindingSignposts();
  }

  private createArrowSignBoard(
    label: string,
    bg: string,
    dx: number,
    dz: number
  ): THREE.Group {
    const g = new THREE.Group();
    const makeFaceTex = (arrowLeft: boolean) => {
      const c = document.createElement('canvas');
      c.width = 440;
      c.height = 96;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(4, 4, 432, 88, 16);
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 34px Fredoka, Nunito, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(arrowLeft ? `◀ ${label}` : `${label} ▶`, 220, 50);

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    const woodEdge = new THREE.MeshStandardMaterial({ color: bg, roughness: 0.55 });
    const frontMat = new THREE.MeshStandardMaterial({ map: makeFaceTex(false), roughness: 0.42 });
    const backMat = new THREE.MeshStandardMaterial({ map: makeFaceTex(true), roughness: 0.42 });

    // Plank extending toward local +X with front (+Z) & back (-Z) readable faces
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.38, 0.09),
      [woodEdge, woodEdge, woodEdge, woodEdge, frontMat, backMat]
    );
    plank.position.x = 0.72;
    plank.castShadow = true;
    g.add(plank);

    // Pointed triangular arrowhead tip at +X end
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.34, 3), woodEdge);
    tip.rotation.z = -Math.PI / 2;
    tip.scale.set(1, 1, 0.35);
    tip.position.x = 1.75;
    tip.castShadow = true;
    g.add(tip);

    // Orient local +X cleanly toward (dx, dz)
    g.rotation.y = Math.atan2(-dz, dx);
    return g;
  }

  private buildTownWayfindingSignposts() {
    const postWood = new THREE.MeshStandardMaterial({ color: '#8b5a2b', roughness: 0.78 });
    const baseStone = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.65 });
    const starGold = new THREE.MeshStandardMaterial({
      color: '#ffd23f',
      emissive: '#f59e0b',
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.35
    });

    const totems: {
      x: number;
      z: number;
      boards: { label: string; bg: string; targetX: number; targetZ: number; y: number }[];
    }[] = [
      {
        x: -8.8,
        z: -8.8,
        boards: [
          { label: '👑 Villalar', bg: '#f59e0b', targetX: HOME_CENTER.x, targetZ: HOME_CENTER.z, y: 3.42 },
          { label: '🏥 Hastane', bg: '#ef4444', targetX: HOSPITAL_POS.x, targetZ: HOSPITAL_POS.z, y: 2.98 },
          { label: '🏫 Okul', bg: '#eab308', targetX: SCHOOL_POS.x, targetZ: SCHOOL_POS.z, y: 2.54 },
          { label: '🚓 Polis', bg: '#2563eb', targetX: POLICE_POS.x, targetZ: POLICE_POS.z, y: 2.10 }
        ]
      },
      {
        x: 8.8,
        z: 8.8,
        boards: [
          { label: '🍕 Pizza', bg: '#ea580c', targetX: PIZZA_POS.x, targetZ: PIZZA_POS.z, y: 3.42 },
          { label: '🐾 Pati Parkı', bg: '#10b981', targetX: PET_PARK_CENTER.x, targetZ: PET_PARK_CENTER.z, y: 2.98 },
          { label: '🌀 8 Portal Dünyası', bg: '#8b5cf6', targetX: 52, targetZ: 14, y: 2.54 },
          { label: '👑 Villalar', bg: '#f59e0b', targetX: HOME_CENTER.x, targetZ: HOME_CENTER.z, y: 2.10 }
        ]
      }
    ];

    for (const t of totems) {
      const totem = new THREE.Group();
      totem.position.set(t.x, 0.14, t.z);

      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.36, 10), baseStone);
      plinth.position.y = 0.18;
      totem.add(plinth);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.85, 10), postWood);
      post.position.y = 1.95;
      post.castShadow = true;
      totem.add(post);

      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), starGold);
      cap.position.y = 4.02;
      totem.add(cap);

      for (const b of t.boards) {
        const board = this.createArrowSignBoard(b.label, b.bg, b.targetX - t.x, b.targetZ - t.z);
        board.position.y = b.y;
        totem.add(board);
      }

      this.group.add(totem);
    }
  }

  private buildOuterTownBuildings() {
    const tex = getTownTextures();

    // PİKO OKULU (0, -32) and MİNİ MARKET & FIRIN (-28, 28) are full WALK-IN enterable interiors in InteriorSystem!

    // 🚒 UPGRADED İTFAİYE (Arched Fire-Engine Bays, Hose-Drying Siren Tower & Pulsing Rooftop Beacon!)
    const g = new THREE.Group();
    g.position.set(0, 0, 31);
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.72 });
    const trimYellow = new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.4 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5 });
    const doorRed = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.42 });
    const roofRed = new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.65 });

    const pad = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.16, 14.2), tex.sidewalk);
    pad.position.y = 0.08;
    pad.receiveShadow = true;
    g.add(pad);

    const body = new THREE.Mesh(new THREE.BoxGeometry(16, 7.4, 11), tex.brickRed);
    body.position.y = 3.85;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Corner pilasters & center pier
    for (const px of [-8, 8]) {
      for (const pz of [-5.5, 5.5]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.76, 7.6, 0.76), stoneMat);
        pil.position.set(px, 3.95, pz);
        g.add(pil);
      }
    }
    const centerPier = new THREE.Mesh(new THREE.BoxGeometry(1.0, 7.6, 0.55), stoneMat);
    centerPier.position.set(0, 3.95, -5.45);
    g.add(centerPier);

    // Cornice + stepped front parapet
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(16.9, 0.42, 11.9), trimYellow);
    cornice.position.y = 7.75;
    cornice.castShadow = true;
    g.add(cornice);
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.1, 0.45), tex.brickRed);
    parapet.position.set(0, 8.45, -5.4);
    const parCap = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.18, 0.58), stoneMat);
    parCap.position.set(0, 9.05, -5.4);
    g.add(parapet, parCap);

    // Twin Crimson Arched Fire-Engine Garage Bays + 2nd-floor bunkhouse windows
    for (const bx of [-3.8, 3.8]) {
      const recess = new THREE.Mesh(new THREE.BoxGeometry(4.6, 3.4, 0.3), darkMat);
      recess.position.set(bx, 1.86, -5.48);
      const bayDoor = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.2, 0.16), doorRed);
      bayDoor.position.set(bx, 1.76, -5.56);
      g.add(recess, bayDoor);
      for (let i = 0; i < 4; i++) {
        const lite = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.54, 0.08), tex.windowMat);
        lite.position.set(bx - 1.35 + i * 0.9, 2.68, -5.65);
        g.add(lite);
      }
      const arch = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.24, 10, 20, Math.PI), stoneMat);
      arch.scale.set(1, 0.52, 1);
      arch.position.set(bx, 3.36, -5.6);
      const keystone = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.38), roofRed);
      keystone.position.set(bx, 4.48, -5.64);
      g.add(arch, keystone);

      // 2nd Floor window
      const wFrame = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.75, 0.18), stoneMat);
      wFrame.position.set(bx, 5.75, -5.56);
      const wPane = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.48, 0.14), tex.windowMat);
      wPane.position.set(bx, 5.75, -5.64);
      g.add(wFrame, wPane);
    }

    // Exterior warm wall sconces
    const sconceMat = new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: '#fbbf24', emissiveIntensity: 0.9 });
    for (const sx of [-6.5, 0, 6.5]) {
      const sc = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), sconceMat);
      sc.position.set(sx, 3.25, -5.78);
      g.add(sc);
    }

    const sign = this.createFlatBanner('🚒 İTFAİYE', '#b91c1c');
    sign.position.set(0, 7.6, -5.85);
    sign.rotation.y = Math.PI;
    g.add(sign);

    // Brick Hose-Drying & Siren Tower (back-right corner)
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3.4, 5.4, 3.4), tex.brickRed);
    tower.position.set(5.4, 10.65, 2.2);
    tower.castShadow = true;
    const tTrim = new THREE.Mesh(new THREE.BoxGeometry(3.75, 0.24, 3.75), stoneMat);
    tTrim.position.set(5.4, 13.3, 2.2);
    const tRoof = new THREE.Mesh(new THREE.ConeGeometry(2.45, 1.55, 4), roofRed);
    tRoof.rotation.y = Math.PI / 4;
    tRoof.position.set(5.4, 14.9, 2.2);
    const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.36, 0.75, 10), trimYellow);
    horn.rotation.x = Math.PI / 2;
    horn.position.set(5.4, 13.8, 0.45);
    g.add(tower, tTrim, tRoof, horn);

    this.fireSirenBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 12, 10),
      new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ff1e42', emissiveIntensity: 1.4 })
    );
    this.fireSirenBeacon.position.set(5.4, 15.85, 2.2);
    this.fireSirenHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.75, 10, 10),
      new THREE.MeshBasicMaterial({ color: '#ff2a4b', transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.fireSirenHalo.position.set(5.4, 15.85, 2.2);
    g.add(this.fireSirenBeacon, this.fireSirenHalo);

    this.group.add(g);

    // Solid exterior AABB collider for the Fire Station (x ∈ [-8, 8], z ∈ [25.5, 36.5])
    this.interiors.addExteriorWall({ minX: -8, maxX: 8, minZ: 25.5, maxZ: 36.5 });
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

    // 1. Concrete Driveways for ALL 8 Claimable Plots from TOWN_PLOTS!
    for (const plot of TOWN_PLOTS) {
      const [cx, cz, w, d] = plot.driveway;
      const drive = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), tex.sidewalk);
      drive.position.set(cx, 0.05, cz);
      drive.receiveShadow = true;
      g.add(drive);
    }

    // 2. 3 Short Flat Concrete Residential Estate Access Lanes connecting #06 (NW), #07 (NE), and #08 (SW)
    const estateLanes: [number, number, number, number, number][] = [
      // NW Lane (#06): x∈[-24.8,-17.8], z∈[-43.3,-39.7] + x∈[-24.8,-21.2], z∈[-60.5,-39.7]
      [-21.3, -41.5, 7.0, 3.6, 0.06],
      [-23.0, -50.1, 3.6, 20.8, 0.061],
      // NE Lane (#07): x∈[17.8,24.8], z∈[-43.3,-39.7] + x∈[21.2,24.8], z∈[-60.5,-39.7]
      [21.3, -41.5, 7.0, 3.6, 0.06],
      [23.0, -50.1, 3.6, 20.8, 0.061],
      // SW Lane (#08): x∈[-24.8,-17.8], z∈[39.7,43.3] + x∈[-24.8,-21.2], z∈[39.7,60.5]
      [-21.3, 41.5, 7.0, 3.6, 0.06],
      [-23.0, 50.1, 3.6, 20.8, 0.061]
    ];
    for (const [cx, cz, w, d, y] of estateLanes) {
      const lane = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), tex.sidewalk);
      lane.position.set(cx, y, cz);
      lane.receiveShadow = true;
      g.add(lane);
    }

    // 3. Dynamic Yard Signs, Subtle Grass Border Markers & Party Balloon/Spotlight FX for ALL 8 Plots!
    for (const plot of TOWN_PLOTS) {
      this.buildPlotVisuals(g, plot);
    }
    this.updateVillaSignStyle(this.houses.currentPlayerStyle);

    // White Suburban Picket Fence around Villa Yard (InstancedMesh — 3 draw calls!)
    const whiteFenceMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.55 });
    const picketCoords: [number, number, number][] = [];
    const postCoords: [number, number][] = [];
    // Front-North (x=-20.6, z -7.8..-3.4) — symmetric opening z ∈ [-3.4, +3.4]
    for (let z = -7.8; z <= -3.4 + 0.01; z += 0.36) picketCoords.push([-20.6, z, Math.PI / 2]);
    // Front-South (x=-20.6, z 3.4..7.8)
    for (let z = 3.4; z <= 7.8 + 0.01; z += 0.36) picketCoords.push([-20.6, z, Math.PI / 2]);
    // North & South runs extended west to x = -48.5 to neatly frame the backyard pool lot!
    for (let x = -48.5; x <= -20.6 + 0.01; x += 0.38) {
      picketCoords.push([x, -7.8, 0]);
      picketCoords.push([x, 7.8, 0]);
    }
    const picketInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.11, 0.94, 0.045), whiteFenceMat, picketCoords.length);
    picketCoords.forEach(([px, pz, ry], i) => {
      this.tmpDummy.position.set(px, 0.48, pz);
      this.tmpDummy.rotation.set(0, ry, 0);
      this.tmpDummy.scale.set(1, 1, 1);
      this.tmpDummy.updateMatrix();
      picketInst.setMatrixAt(i, this.tmpDummy.matrix);
    });
    g.add(picketInst);

    for (let x = -48.5; x <= -20.6 + 0.01; x += 4.65) {
      postCoords.push([x, -7.8], [x, 7.8]);
    }
    postCoords.push([-20.6, -5.6], [-20.6, -3.4], [-20.6, 3.4], [-20.6, 5.6]);
    const postInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 1.12, 0.18), whiteFenceMat, postCoords.length);
    postCoords.forEach(([px, pz], i) => {
      this.tmpDummy.position.set(px, 0.56, pz);
      this.tmpDummy.rotation.set(0, 0, 0);
      this.tmpDummy.scale.set(1, 1, 1);
      this.tmpDummy.updateMatrix();
      postInst.setMatrixAt(i, this.tmpDummy.matrix);
    });
    g.add(postInst);

    // Horizontal rails
    for (const ry of [0.34, 0.76]) {
      const rN = new THREE.Mesh(new THREE.BoxGeometry(27.9, 0.07, 0.06), whiteFenceMat);
      rN.position.set(-34.55, ry, -7.8);
      const rS = new THREE.Mesh(new THREE.BoxGeometry(27.9, 0.07, 0.06), whiteFenceMat);
      rS.position.set(-34.55, ry, 7.8);
      const rFN = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 4.4), whiteFenceMat);
      rFN.position.set(-20.6, ry, -5.6);
      const rFS = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 4.4), whiteFenceMat);
      rFS.position.set(-20.6, ry, 5.6);
      g.add(rN, rS, rFN, rFS);
    }

    // Classic Suburban Mailbox neatly beside Villa Driveway (-20.6, 0, -3.7)
    const mb = new THREE.Group();
    mb.position.set(-20.6, 0, -3.7);
    const mbPost = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.15, 0.12), whiteFenceMat);
    mbPost.position.y = 0.58;
    const navyMat = new THREE.MeshStandardMaterial({ color: '#1e3a8a', metalness: 0.45, roughness: 0.35 });
    const mbBox = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, 0.34), navyMat);
    mbBox.position.y = 1.22;
    const mbTop = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.48, 10, 1, false, 0, Math.PI), navyMat);
    mbTop.rotation.z = Math.PI / 2;
    mbTop.position.y = 1.33;
    const mbFlag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.09), new THREE.MeshStandardMaterial({ color: '#ef4444' }));
    mbFlag.position.set(0.04, 1.36, 0.19);
    mbFlag.rotation.z = -0.35;
    mb.add(mbPost, mbBox, mbTop, mbFlag);
    g.add(mb);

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

    // Pet Park Pad cleanly on the East open grass lawn (completely clear of roads!)
    const petPad = new THREE.Mesh(
      new THREE.CylinderGeometry(4.4, 4.6, 0.18, 24),
      new THREE.MeshStandardMaterial({ color: '#bbf7d0', roughness: 0.75 })
    );
    petPad.position.set(PET_PARK_CENTER.x, 0.09, PET_PARK_CENTER.z);
    petPad.receiveShadow = true;
    this.group.add(petPad);

    const petSign = this.createSignMesh('🐾 PATİ PARKI', '#10b981');
    petSign.position.set(PET_PARK_CENTER.x, 2.0, PET_PARK_CENTER.z - 4.2);
    this.group.add(petSign);

    const hoop = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.12, 10, 22),
      new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.35 })
    );
    hoop.position.set(PET_PARK_CENTER.x + 2.2, 1.35, PET_PARK_CENTER.z);
    hoop.rotation.y = Math.PI / 2;
    this.group.add(hoop);

    const egg = new THREE.Mesh(
      new THREE.SphereGeometry(0.82, 16, 16),
      new THREE.MeshStandardMaterial({ color: '#fbcfe8', roughness: 0.35 })
    );
    egg.scale.set(0.85, 1.2, 0.85);
    egg.position.set(PET_PARK_CENTER.x - 1.4, 1.2, PET_PARK_CENTER.z - 0.6);
    this.group.add(egg);
  }

  private buildRealisticStreetDetails() {
    // 1. 20 Street Lamps (12 downtown + 8 outer portal avenues) oriented so every arm overhangs its nearest asphalt lane!
    const poleMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 });
    // [x, z, rotY] where local arm +X rotates to (cos(rotY), -sin(rotY))
    const lampSpots: [number, number, number][] = [
      // 4 Inner Town Square corner lamps overhanging West/East avenues (x = ±14)
      [-9.5, 9.5, Math.PI], [9.5, 9.5, 0], [-9.5, -9.5, Math.PI], [9.5, -9.5, 0],
      // 8 Downtown Main Street lamps overhanging South/North main avenues (z = ±14)
      [-20, 9.5, -Math.PI / 2], [20, 9.5, -Math.PI / 2],
      [-20, -9.5, Math.PI / 2], [20, -9.5, Math.PI / 2],
      [-20, 18.8, Math.PI / 2], [20, 18.8, Math.PI / 2],
      [-20, -18.8, -Math.PI / 2], [20, -18.8, -Math.PI / 2],
      // 8 Outer Portal Avenue lamps welcoming players toward all 8 road-end portals at night
      [-36, -18.5, -Math.PI / 2], [-36, 18.5, Math.PI / 2],
      [36, -18.5, -Math.PI / 2], [36, 18.5, Math.PI / 2],
      [-18.5, -36, 0], [18.5, -36, Math.PI],
      [-18.5, 36, 0], [18.5, 36, Math.PI]
    ];

    for (const [lx, lz, rotY] of lampSpots) {
      const lamp = new THREE.Group();
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.25, 0.85, 8), poleMat);
      ped.position.y = 0.42;
      lamp.add(ped);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.04, 6, 10), poleMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 0.88;
      lamp.add(collar);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.13, 4.8, 8), poleMat);
      pole.position.y = 2.4;
      pole.castShadow = true;
      lamp.add(pole);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 0.1), poleMat);
      arm.position.set(0.35, 4.75, 0);
      lamp.add(arm);
      const scroll = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.032, 6, 10, Math.PI * 0.65), poleMat);
      scroll.position.set(0.34, 4.46, 0);
      lamp.add(scroll);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.26, 6), poleMat);
      cap.position.set(0.68, 4.86, 0);
      lamp.add(cap);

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
      lamp.rotation.y = rotY;
      this.group.add(lamp);

      this.streetLamps.push({
        pos: new THREE.Vector3(lx + Math.cos(rotY) * 0.68, 0, lz - Math.sin(rotY) * 0.68),
        bulbMat,
        cone,
        groundGlow
      });
    }

    // 2. 4 Working Synchronized Traffic Lights at Downtown Intersections (front +Z & rear -Z bulbs!)
    const trafficCoords: [number, number, number][] = [
      [-9.8, -18.5, 0],
      [9.8, -18.5, 1],
      [-9.8, 18.5, 1],
      [9.8, 18.5, 0]
    ];
    const trafficBulbGeo = new THREE.SphereGeometry(0.15, 8, 8);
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

      for (const sideZ of [0.22, -0.22]) {
        const rMesh = new THREE.Mesh(trafficBulbGeo, red);
        rMesh.position.set(0, 4.82, sideZ);
        const yMesh = new THREE.Mesh(trafficBulbGeo, yellow);
        yMesh.position.set(0, 4.4, sideZ);
        const gMesh = new THREE.Mesh(trafficBulbGeo, green);
        gMesh.position.set(0, 3.98, sideZ);
        g.add(rMesh, yMesh, gMesh);
      }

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

    // 4. Bus Stop Shelter on South Main Street (rotated to face the z = 14 road!)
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
    busStop.rotation.y = Math.PI;
    this.group.add(busStop);

    // 5. 18 Multi-Cluster Stylized Sunlit Trees + Blossoms (InstancedMesh — 4 Draw Calls Total!)
    // Relocated clear of all 8 claimable villa plots, pool decks, estate lanes, fountains, garages & building walls!
    const treeSpots: [number, number][] = [
      [22.8, -5.6], [36.8, -5.8], [38.5, 6.2], [49.2, -5.5], [49.2, 5.5],
      [47.8, 23.2], [47.5, 34.5], [52.5, 37.5],
      [-28.5, -38.0], [28.5, -38.0], [59.5, -24.5], [59.5, -38.5], [-59.5, -38.5],
      [-51.5, -6.5], [-51.5, 6.5], [-59.5, 38.5], [-28.5, 38.0], [53.5, 48.0]
    ];
    const trunkInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.22, 0.42, 2.7, 7),
      new THREE.MeshStandardMaterial({ color: '#73452a', roughness: 0.9 }),
      treeSpots.length
    );
    trunkInst.castShadow = true;

    const lowerCanopy = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1.32, 1),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.78 }),
      treeSpots.length * 3
    );
    lowerCanopy.castShadow = true;

    const upperCanopy = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1.18, 1),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72 }),
      treeSpots.length * 2
    );
    upperCanopy.castShadow = true;

    const blossomTrees = 6;
    const blossoms = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.24, 0),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 }),
      blossomTrees * 5
    );

    const lowShades = [new THREE.Color('#2f964e'), new THREE.Color('#359f54'), new THREE.Color('#3aa85a')];
    const hiShades = [new THREE.Color('#66d164'), new THREE.Color('#78db66'), new THREE.Color('#58c460')];
    const blShades = [new THREE.Color('#fda4af'), new THREE.Color('#fbcfe8'), new THREE.Color('#fde047')];

    let lowIdx = 0;
    let hiIdx = 0;
    let blIdx = 0;
    treeSpots.forEach(([tx, tz], i) => {
      const s = 0.92 + (i % 3) * 0.1;
      this.tmpDummy.position.set(tx, 1.35 * s, tz);
      this.tmpDummy.rotation.set(0, i * 0.9, 0);
      this.tmpDummy.scale.set(s, s, s);
      this.tmpDummy.updateMatrix();
      trunkInst.setMatrixAt(i, this.tmpDummy.matrix);

      const lowOffs: [number, number, number][] = [
        [-0.72, 2.95, 0.42],
        [0.78, 3.05, 0.34],
        [0.0, 2.9, -0.76]
      ];
      for (const [ox, oy, oz] of lowOffs) {
        this.tmpDummy.position.set(tx + ox * s, oy * s, tz + oz * s);
        this.tmpDummy.scale.set(1.1 * s, 0.85 * s, 1.05 * s);
        this.tmpDummy.updateMatrix();
        lowerCanopy.setMatrixAt(lowIdx, this.tmpDummy.matrix);
        lowerCanopy.setColorAt(lowIdx, lowShades[(i + lowIdx) % lowShades.length]);
        lowIdx++;
      }

      const hiOffs: [number, number, number][] = [
        [0.14, 3.88, 0.12],
        [-0.4, 3.55, -0.24]
      ];
      for (const [ox, oy, oz] of hiOffs) {
        this.tmpDummy.position.set(tx + ox * s, oy * s, tz + oz * s);
        this.tmpDummy.scale.set(s, 0.9 * s, s);
        this.tmpDummy.updateMatrix();
        upperCanopy.setMatrixAt(hiIdx, this.tmpDummy.matrix);
        upperCanopy.setColorAt(hiIdx, hiShades[(i + hiIdx) % hiShades.length]);
        hiIdx++;
      }

      if (i % 3 === 0 && blIdx < blossomTrees * 5) {
        for (let b = 0; b < 5; b++) {
          const ang = (b / 5) * Math.PI * 2 + i;
          this.tmpDummy.position.set(tx + Math.cos(ang) * 1.35 * s, (3.2 + (b % 2) * 0.55) * s, tz + Math.sin(ang) * 1.35 * s);
          this.tmpDummy.scale.setScalar(s);
          this.tmpDummy.updateMatrix();
          blossoms.setMatrixAt(blIdx, this.tmpDummy.matrix);
          blossoms.setColorAt(blIdx, blShades[(i + b) % blShades.length]);
          blIdx++;
        }
      }
    });
    this.group.add(trunkInst, lowerCanopy, upperCanopy, blossoms);
  }

  private buildPizzaCafePatio() {
    const tex = getTownTextures();
    const g = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.16, 10.0), tex.woodFloor);
    deck.position.set(41.0, 0.08, 28.0);
    deck.receiveShadow = true;
    g.add(deck);

    const makeStripedUmbrellaTex = (c1: string, c2: string) => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? c1 : c2;
        ctx.fillRect((i * 128) / 8, 0, 128 / 8, 128);
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.55 });
    };
    const redUmb = makeStripedUmbrellaTex('#ef4444', '#fffbeb');
    const blueUmb = makeStripedUmbrellaTex('#0ea5e9', '#fffbeb');
    const ironMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.4 });
    const chairWood = new THREE.MeshStandardMaterial({ color: '#b97740', roughness: 0.65 });

    const tables: [number, number, THREE.Material][] = [
      [39.6, 25.0, redUmb],
      [42.4, 28.2, blueUmb],
      [39.6, 31.2, redUmb]
    ];
    for (const [tx, tz, umbMat] of tables) {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.85, 8), ironMat);
      stem.position.set(tx, 0.54, tz);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.08, 16), tex.marble);
      top.position.set(tx, 0.98, tz);
      top.castShadow = true;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.55, 8), ironMat);
      pole.position.set(tx, 1.4, tz);
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.52, 8), umbMat);
      canopy.position.set(tx, 2.68, tz);
      canopy.castShadow = true;
      g.add(stem, top, pole, canopy);

      for (const side of [-1.02, 1.02]) {
        const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.07, 10), chairWood);
        seat.position.set(tx + side, 0.56, tz);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.46, 6), ironMat);
        leg.position.set(tx + side, 0.32, tz);
        g.add(seat, leg);
      }
    }

    // Glowing Edison corner posts synced to nightFactor
    this.patioGlowMat = new THREE.MeshStandardMaterial({ color: '#fde68a', emissive: '#fbbf24', emissiveIntensity: 0.35 });
    for (const pz of [23.4, 32.6]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.3, 0.16), chairWood);
      post.position.set(44.3, 1.25, pz);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), this.patioGlowMat);
      bulb.position.set(44.3, 2.48, pz);
      g.add(post, bulb);
    }
    this.group.add(g);
  }

  private buildEastParkPergola() {
    const tex = getTownTextures();
    const g = new THREE.Group();
    g.position.set(22.8, 0, 5.4);
    const cedar = new THREE.MeshStandardMaterial({ color: '#b97740', roughness: 0.68 });
    const pad = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.14, 2.4), tex.sidewalk);
    pad.position.y = 0.07;
    g.add(pad);
    for (const px of [-1.35, 1.35]) {
      for (const pz of [-0.95, 0.95]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.65, 0.18), cedar);
        col.position.set(px, 1.4, pz);
        col.castShadow = true;
        g.add(col);
      }
    }
    for (let i = -2; i <= 2; i++) {
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 2.65), cedar);
      rafter.position.set(i * 0.68, 2.75, 0);
      g.add(rafter);
    }
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.45, 1.8), cedar);
    bench.position.set(-0.55, 0.36, 0);
    g.add(bench);
    const vine = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 1), new THREE.MeshStandardMaterial({ color: '#4ade80', roughness: 0.78 }));
    vine.position.set(1.2, 2.85, -0.85);
    g.add(vine);
    this.group.add(g);
  }

  private buildStreetPlanters() {
    const spots: [number, number][] = [
      [-3.2, 9.5], [3.2, 9.5], [-3.2, -9.5], [3.2, -9.5],
      [23.2, 21.0], [32.8, 21.0], [-5.8, 24.6], [5.8, 24.6],
      [-5.6, -25.0], [5.6, -25.0], [24.8, -2.8], [24.8, 2.8]
    ];
    const potInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.54, 0.38, 0.6, 8),
      new THREE.MeshStandardMaterial({ color: '#c96a4b', roughness: 0.78 }),
      spots.length
    );
    const bushInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.5, 1),
      new THREE.MeshStandardMaterial({ color: '#3ca352', roughness: 0.8 }),
      spots.length
    );
    const bloomInst = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.13, 0),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45 }),
      spots.length * 5
    );
    const bCols = [new THREE.Color('#fb7185'), new THREE.Color('#facc15'), new THREE.Color('#c084fc'), new THREE.Color('#f97316'), new THREE.Color('#38bdf8')];

    let bi = 0;
    spots.forEach(([px, pz], i) => {
      this.tmpDummy.position.set(px, 0.42, pz);
      this.tmpDummy.rotation.set(0, i * 0.6, 0);
      this.tmpDummy.scale.set(1, 1, 1);
      this.tmpDummy.updateMatrix();
      potInst.setMatrixAt(i, this.tmpDummy.matrix);

      this.tmpDummy.position.set(px, 0.82, pz);
      this.tmpDummy.scale.set(1, 0.68, 1);
      this.tmpDummy.updateMatrix();
      bushInst.setMatrixAt(i, this.tmpDummy.matrix);

      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + i;
        this.tmpDummy.position.set(px + Math.cos(a) * 0.28, 1.06 + (k % 2) * 0.08, pz + Math.sin(a) * 0.28);
        this.tmpDummy.scale.setScalar(1);
        this.tmpDummy.updateMatrix();
        bloomInst.setMatrixAt(bi, this.tmpDummy.matrix);
        bloomInst.setColorAt(bi, bCols[(i + k) % bCols.length]);
        bi++;
      }
    });
    this.group.add(potInst, bushInst, bloomInst);
  }

  private buildClouds() {
    // 11 Fluffy Multi-Puff Clouds in 1 Single InstancedMesh Draw Call (66 puffs)!
    const count = 11;
    const puffsPerCloud = 6;
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 });
    this.cloudInst = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), cloudMat, count * puffsPerCloud);
    const white = new THREE.Color('#ffffff');
    const softBlue = new THREE.Color('#e6f0fa');

    const pattern: [number, number, number, number, number, number][] = [
      [0, 0, 0, 4.6, 1.9, 3.2],
      [-3.1, -0.25, 0.3, 3.0, 1.5, 2.5],
      [3.2, -0.2, -0.2, 3.1, 1.5, 2.6],
      [-1.5, 0.65, -0.6, 2.7, 1.6, 2.3],
      [1.6, 0.72, 0.4, 2.9, 1.7, 2.4],
      [0.1, 1.05, 0.0, 2.5, 1.5, 2.1]
    ];

    for (let i = 0; i < count; i++) {
      this.cloudData.push({
        x: -75 + (i / count) * 150,
        y: 30 + (i % 4) * 3.2,
        z: -62 + ((i * 37) % 124),
        speed: 0.45 + (i % 3) * 0.18,
        puffs: pattern
      });
      for (let j = 0; j < puffsPerCloud; j++) {
        this.cloudInst.setColorAt(i * puffsPerCloud + j, j <= 2 ? softBlue : white);
      }
    }
    this.group.add(this.cloudInst);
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
          hairColor: '#5C3D2E',
          hairStyle: 'space_buns',
          glasses: true,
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
          pantsColor: '#FF6B9D',
          hairColor: '#C8A2FF',
          hairStyle: 'space_buns',
          bubblegum: true,
          hat: 'cat_ears',
          back: 'wings',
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

  public resolveCollisions(pos: THREE.Vector3, radius = 0.52) {
    this.interiors.resolveExteriorCollisions(pos, radius);
  }

  public update(dt: number, playerPos: THREE.Vector3, nightFactor: number, houseEditMode = false, cctvVaultActive = false) {
    this.animTime += dt;

    // Update Enterable Buildings (doors, roof cutaway, interior lights, beacons)
    this.interiors.update(dt, playerPos, nightFactor);
    // Update Blender-Crafted 2-Story Luxury Houses (stairs, doors, cutaway, TV, secret vault, UFO)
    this.houses.update(dt, playerPos, nightFactor, houseEditMode, cctvVaultActive);

    // Deterministic Synchronized Traffic Lights (8s cycle)
    const phase = Math.floor(this.animTime / 5) % 3;
    for (const tl of this.trafficLights) {
      const p = (phase + tl.phaseOffset) % 3;
      tl.green.color.set(p === 0 ? '#22c55e' : '#0f2918');
      tl.yellow.color.set(p === 1 ? '#facc15' : '#2e260c');
      tl.red.color.set(p === 2 ? '#ef4444' : '#301010');
    }

    if (this.cloudInst) {
      let idx = 0;
      for (const c of this.cloudData) {
        c.x += dt * c.speed;
        if (c.x > 85) c.x = -85;
        for (const [ox, oy, oz, sx, sy, sz] of c.puffs) {
          this.tmpDummy.position.set(c.x + ox, c.y + oy, c.z + oz);
          this.tmpDummy.rotation.set(0, 0, 0);
          this.tmpDummy.scale.set(sx, sy, sz);
          this.tmpDummy.updateMatrix();
          this.cloudInst.setMatrixAt(idx++, this.tmpDummy.matrix);
        }
      }
      this.cloudInst.instanceMatrix.needsUpdate = true;
    }

    if (this.portalRing) {
      this.portalRing.scale.setScalar(1 + Math.sin(this.animTime * 3.5) * 0.05);
    }

    if (this.fountainWater) {
      this.fountainWater.scale.y = 1 + Math.sin(this.animTime * 6) * 0.12;
    }
    if (this.fountainGlowMat) {
      this.fountainGlowMat.emissiveIntensity = 0.38 + nightFactor * 1.1;
    }
    if (this.fountainRipple) {
      const rs = 1 + Math.sin(this.animTime * 3.8) * 0.18;
      this.fountainRipple.scale.set(rs, rs, 1);
    }
    if (this.fountainDroplets && this.fountainCurves.length === 6) {
      let di = 0;
      for (let j = 0; j < 6; j++) {
        const curve = this.fountainCurves[j];
        for (let k = 0; k < 6; k++) {
          const t = (this.animTime * 0.85 + k / 6 + j * 0.11) % 1;
          curve.getPoint(t, this.tmpVec);
          const sc = 0.75 + Math.sin(t * Math.PI) * 0.5;
          this.tmpDummy.position.copy(this.tmpVec);
          this.tmpDummy.rotation.set(0, 0, 0);
          this.tmpDummy.scale.setScalar(sc);
          this.tmpDummy.updateMatrix();
          this.fountainDroplets.setMatrixAt(di++, this.tmpDummy.matrix);
        }
      }
      this.fountainDroplets.instanceMatrix.needsUpdate = true;
    }
    if (this.patioGlowMat) {
      this.patioGlowMat.emissiveIntensity = 0.3 + nightFactor * 1.4;
    }
    for (const pv of this.plotVisuals.values()) {
      pv.finialMat.emissiveIntensity = 0.25 + nightFactor * 1.45;
    }
    if (this.fireSirenBeacon && this.fireSirenHalo) {
      const pulse = Math.sin(this.animTime * 6) > 0 ? 1 : 0.25;
      (this.fireSirenBeacon.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.5 + pulse * 1.5;
      (this.fireSirenHalo.material as THREE.MeshBasicMaterial).opacity = 0.08 + pulse * 0.26;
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

  private buildPlotVisuals(parent: THREE.Group, plot: TownPlotDef) {
    const sg = new THREE.Group();
    sg.position.set(plot.signPos[0], 0, plot.signPos[1]);
    sg.rotation.y = plot.signPos[2];

    const marbleMat = new THREE.MeshStandardMaterial({ color: '#fbf4e6', roughness: 0.38 });
    const goldMat = new THREE.MeshStandardMaterial({ color: '#f2c94c', metalness: 0.65, roughness: 0.26 });
    const finialMat = new THREE.MeshStandardMaterial({
      color: '#fff4d2',
      emissive: '#ffbe4f',
      emissiveIntensity: 0.3
    });

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.32, 0.42), marbleMat);
    plinth.position.y = 0.16;
    plinth.castShadow = true;
    sg.add(plinth);

    for (const sx of [-1.22, 1.22]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.88, 10), goldMat);
      post.position.set(sx, 1.12, 0);
      post.castShadow = true;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), finialMat);
      orb.position.set(sx, 2.12, 0);
      sg.add(post, orb);
    }

    const bezel = new THREE.Mesh(new THREE.BoxGeometry(2.76, 1.02, 0.14), goldMat);
    bezel.position.set(0, 1.54, 0);
    bezel.castShadow = true;
    sg.add(bezel);

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 192;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const plaque = new THREE.Mesh(
      new THREE.BoxGeometry(2.58, 0.86, 0.17),
      new THREE.MeshStandardMaterial({ map: texture, roughness: 0.35 })
    );
    plaque.position.set(0, 1.54, 0);
    sg.add(plaque);
    parent.add(sg);

    // Subtle grass lot border corner markers oriented around the plot origin
    const lotGroup = new THREE.Group();
    lotGroup.position.set(plot.origin[0], 0.05, plot.origin[2]);
    lotGroup.rotation.y = plot.rotY;
    const borderMat = new THREE.MeshStandardMaterial({
      color: '#34d399',
      emissive: '#10b981',
      emissiveIntensity: 0.25,
      roughness: 0.55
    });
    const halfW = 8.1;
    const halfD = 6.9;
    const armLen = 2.4;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const barX = new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.05, 0.18), borderMat);
        barX.position.set(sx * (halfW - armLen * 0.5), 0, sz * halfD);
        const barZ = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, armLen), borderMat);
        barZ.position.set(sx * halfW, 0, sz * (halfD - armLen * 0.5));
        lotGroup.add(barX, barZ);
      }
    }
    parent.add(lotGroup);

    // Party FX Group (2 bobbing colorful balloon clusters + sweeping pink-gold sky spotlight cone, hidden unless partyActive!)
    const partyGroup = new THREE.Group();
    partyGroup.position.set(plot.origin[0], 0, plot.origin[2]);
    partyGroup.rotation.y = plot.rotY;
    partyGroup.visible = false;

    const balloons: { obj: THREE.Object3D; baseY: number; phase: number }[] = [];
    const balloonPalette = ['#ff4fd8', '#ffd23f', '#38bdf8', '#a855f7', '#4cd97b', '#fb7185'];
    const stringMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
    const clusterOffsets: [number, number][] = [
      [-4.6, 7.2],
      [4.6, 7.2]
    ];
    clusterOffsets.forEach(([cx, cz], ci) => {
      const anchor = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.24, 10), goldMat);
      anchor.position.set(cx, 0.14, cz);
      partyGroup.add(anchor);

      const offsets: [number, number, number][] = [
        [0, 3.35, 0],
        [-0.42, 2.95, 0.24],
        [0.42, 3.02, -0.2],
        [0.06, 2.68, 0.36]
      ];
      offsets.forEach(([ox, oy, oz], bi) => {
        const bGroup = new THREE.Group();
        const col = balloonPalette[(ci * 3 + bi) % balloonPalette.length];
        const bMat = new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.28,
          roughness: 0.22
        });
        const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), bMat);
        sphere.scale.set(0.92, 1.12, 0.92);
        const knot = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.12, 6), bMat);
        knot.position.y = -0.4;
        const stringMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, oy - 0.4, 5), stringMat);
        stringMesh.position.y = -(oy - 0.4) * 0.5 - 0.38;
        bGroup.add(sphere, knot, stringMesh);
        bGroup.position.set(cx + ox, oy, cz + oz);
        partyGroup.add(bGroup);
        balloons.push({ obj: bGroup, baseY: oy, phase: plot.plotId * 1.1 + ci * 2.1 + bi * 0.85 });
      });
    });

    // Sweeping translucent pink-gold sky spotlight cone (AdditiveBlending, depthWrite: false)
    const spotlightPivot = new THREE.Group();
    spotlightPivot.position.set(0, 4.2, 0);
    const outerBeam = new THREE.Mesh(
      new THREE.ConeGeometry(5.6, 28, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#ff78d2',
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    outerBeam.rotation.x = Math.PI;
    outerBeam.position.y = 14;
    const innerBeam = new THREE.Mesh(
      new THREE.ConeGeometry(2.6, 26, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#fde047',
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    innerBeam.rotation.x = Math.PI;
    innerBeam.position.y = 13;
    spotlightPivot.add(outerBeam, innerBeam);
    partyGroup.add(spotlightPivot);
    parent.add(partyGroup);

    const visual: PlotVisualRef = {
      plotId: plot.plotId,
      code: plot.code,
      signPos: new THREE.Vector3(plot.signPos[0], 0, plot.signPos[1]),
      canvas,
      texture,
      finialMat,
      borderMat,
      partyGroup,
      balloons,
      spotlightPivot,
      lastSignKey: ''
    };
    this.plotVisuals.set(plot.plotId, visual);

    // Draw initial unclaimed sign for all plots (Plot #01 immediately updated by updateVillaSignStyle)
    this.updatePlotSign(
      {
        plotId: plot.plotId,
        ownerSessionId: '',
        ownerName: '',
        style: 'gold',
        locked: false,
        partyActive: false,
        partyTitle: ''
      },
      false
    );
  }

  public updatePlotSign(plot: PlotSnapshot, isLocalOwner: boolean): void {
    const entry = this.plotVisuals.get(plot.plotId);
    if (!entry) return;

    entry.partyGroup.visible = plot.partyActive;

    const key = `${plot.ownerSessionId}|${plot.ownerName}|${plot.style}|${plot.locked ? 1 : 0}|${plot.partyActive ? 1 : 0}|${plot.partyTitle}|${isLocalOwner ? 1 : 0}`;
    if (entry.lastSignKey === key) return;
    entry.lastSignKey = key;

    const ctx = entry.canvas.getContext('2d');
    if (!ctx) return;

    const styleLabels: Record<VillaStyleId, { name: string; bg1: string; bg2: string; border: string; fg: string; subFg: string }> = {
      gold: { name: 'Altın Malikâne', bg1: '#fffaf0', bg2: '#fef0c7', border: '#d99b18', fg: '#1e2554', subFg: '#9a6700' },
      modern: { name: 'Modern Villa', bg1: '#ffffff', bg2: '#e8f5ff', border: '#38bdf8', fg: '#0f172a', subFg: '#0284c7' },
      galakxy: { name: 'Galakxy Kromi', bg1: '#fdf2f8', bg2: '#f3e8ff', border: '#c084fc', fg: '#581c87', subFg: '#db2777' },
      craftsman: { name: 'Coquette Banliyö', bg1: '#fffbeb', bg2: '#ecfdf5', border: '#d97706', fg: '#451a03', subFg: '#047857' },
      mansion: { name: 'Kraliyet Malikânesi', bg1: '#fdfcf8', bg2: '#f5ebd6', border: '#ca8a04', fg: '#1e293b', subFg: '#92400e' }
    };

    const isClaimed = plot.ownerSessionId !== '';
    let bg1 = '#f0fdf4';
    let bg2 = '#dcfce7';
    let border = '#10b981';
    let fg = '#065f46';
    let subFg = '#047857';
    let title = `🏡 ARSA #${entry.code}`;
    let sub = 'BOŞ ARSA • SAHİPLEN';

    if (plot.partyActive) {
      bg1 = '#fff1f2';
      bg2 = '#fef08a';
      border = '#ec4899';
      fg = '#9d174d';
      subFg = '#be185d';
      const host = (plot.ownerName || (isLocalOwner ? 'Benim Villam' : 'Ev Sahibi')).slice(0, 14);
      title = `🎉 PARTİ! #${entry.code}`;
      sub = plot.partyTitle ? `${host} • ${plot.partyTitle.slice(0, 16)}` : `${host} • HEMEN KATIL!`;
      entry.borderMat.color.set('#ec4899');
      entry.borderMat.emissive.set('#f472b6');
      entry.borderMat.emissiveIntensity = 0.7;
    } else if (isClaimed) {
      const st = styleLabels[plot.style] || styleLabels.gold;
      bg1 = st.bg1;
      bg2 = st.bg2;
      border = st.border;
      fg = st.fg;
      subFg = st.subFg;
      const owner = (plot.ownerName || (isLocalOwner ? 'Benim Villam' : 'Komşu')).slice(0, 13);
      title = `👑 #${entry.code} • ${owner}`;
      sub = `${st.name}${plot.locked ? ' 🔒' : ''}`;
      entry.borderMat.color.set(isLocalOwner ? '#f59e0b' : '#a855f7');
      entry.borderMat.emissive.set(isLocalOwner ? '#fbbf24' : '#c084fc');
      entry.borderMat.emissiveIntensity = 0.35;
    } else {
      entry.borderMat.color.set('#34d399');
      entry.borderMat.emissive.set('#10b981');
      entry.borderMat.emissiveIntensity = 0.25;
    }

    const grad = ctx.createLinearGradient(0, 0, 0, 192);
    grad.addColorStop(0, bg1);
    grad.addColorStop(1, bg2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 192);

    ctx.strokeStyle = border;
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, 492, 172);
    ctx.lineWidth = 3;
    ctx.strokeRect(22, 22, 468, 148);

    ctx.fillStyle = fg;
    ctx.font = '800 36px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 94, 444);

    ctx.fillStyle = subFg;
    ctx.font = '700 24px Nunito, sans-serif';
    ctx.fillText(sub, 256, 144, 444);

    entry.texture.needsUpdate = true;
  }

  public getNearestPlotSign(playerPos: THREE.Vector3): { plotId: ValidPlotId; dist: number } | null {
    let bestPlotId: ValidPlotId | null = null;
    let bestDist = 3.6;
    for (const entry of this.plotVisuals.values()) {
      const dist = Math.hypot(playerPos.x - entry.signPos.x, playerPos.z - entry.signPos.z);
      if (dist <= bestDist) {
        bestDist = dist;
        bestPlotId = entry.plotId;
      }
    }
    return bestPlotId !== null ? { plotId: bestPlotId, dist: bestDist } : null;
  }

  public updatePartyFx(dt: number, plots: Iterable<PlotSnapshot>): void {
    this.partyAnimTime += dt;
    for (const plot of plots) {
      const entry = this.plotVisuals.get(plot.plotId);
      if (!entry) continue;
      entry.partyGroup.visible = plot.partyActive;
      if (!plot.partyActive) continue;

      for (const b of entry.balloons) {
        b.obj.position.y = b.baseY + Math.sin(this.partyAnimTime * 2.8 + b.phase) * 0.22;
        b.obj.rotation.z = Math.sin(this.partyAnimTime * 1.9 + b.phase) * 0.12;
      }
      entry.spotlightPivot.rotation.y = this.partyAnimTime * 0.65 + plot.plotId * 0.9;
      entry.spotlightPivot.rotation.z = 0.24 + Math.sin(this.partyAnimTime * 1.15 + plot.plotId) * 0.12;
    }
  }

  public updateVillaSignStyle(style: VillaStyleId) {
    this.updatePlotSign(
      {
        plotId: this.houses.localPlotId,
        ownerSessionId: 'local',
        ownerName: 'Benim Villam',
        style,
        locked: this.houses.frontDoorLocked,
        partyActive: false,
        partyTitle: ''
      },
      true
    );
  }
}
