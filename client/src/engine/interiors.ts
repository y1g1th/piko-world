import * as THREE from 'three';
import { getTownTextures } from './textures';
import {
  addAreaRug,
  addHangingStringLights,
  addInteriorWainscoting,
  addPennantBunting,
  addPottedMonstera,
  addWallPoster
} from './interiorDecor';

export interface WallAABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
}

export interface InteractableStation {
  id: string;
  buildingId: 'hospital' | 'police' | 'pizza' | 'school' | 'market';
  pos: THREE.Vector3;
  radius: number;
  icon: string;
  label: string;
  ringMesh: THREE.Mesh;
}

export interface EnterableBuilding {
  id: 'hospital' | 'police' | 'pizza' | 'school' | 'market';
  name: string;
  interiorMinX: number;
  interiorMaxX: number;
  interiorMinZ: number;
  interiorMaxZ: number;
  walls: WallAABB[];
  doorPos: THREE.Vector3;
  doorLeft: THREE.Mesh;
  doorRight: THREE.Mesh;
  doorBaseLeftX: number;
  doorBaseRightX: number;
  openT: number;
  isInside: boolean;
  roofGroup: THREE.Group;
  interiorLight: THREE.PointLight;
}

export class InteriorSystem {
  public readonly group = new THREE.Group();
  public readonly buildings: EnterableBuilding[] = [];
  public readonly interactables: InteractableStation[] = [];
  public readonly exteriorWalls: WallAABB[] = [];
  public readonly exteriorCircles: CircleCollider[] = [];
  public activeBuildingId: EnterableBuilding['id'] | null = null;
  public activeBuildingName = '';

  // Dynamic interactive refs
  private jailGateMesh: THREE.Mesh | null = null;
  public jailGateOpen = false;
  private jailGateBaseX = 0;
  public jailTrampolinePos: THREE.Vector3 | null = null;

  private policeSirenRed: THREE.Mesh | null = null;
  private policeSirenBlue: THREE.Mesh | null = null;
  private policeSirenBoostUntil = 0;

  private hospAlarmMesh: THREE.Mesh | null = null;
  private hospAlarmUntil = 0;

  private xrayBeamMesh: THREE.Mesh | null = null;
  private xrayUntil = 0;

  private pizzaFireMesh: THREE.Mesh | null = null;

  // School & Mini Market interactive refs
  private schoolBoardCanvas: HTMLCanvasElement | null = null;
  private schoolBoardCtx: CanvasRenderingContext2D | null = null;
  private schoolBoardTex: THREE.CanvasTexture | null = null;
  public schoolLessonIdx = 0;
  private schoolBellMesh: THREE.Object3D | null = null;
  private schoolBellUntil = 0;
  private schoolPrankMesh: THREE.Mesh | null = null;
  private schoolPrankUntil = 0;

  private marketRegisterMesh: THREE.Mesh | null = null;
  private marketRegisterUntil = 0;
  private marketOvenGlowMesh: THREE.Mesh | null = null;
  private marketOvenUntil = 0;

  // Upgraded architectural exterior & animated rooftop landmark refs
  private sconceGlowMat = new THREE.MeshStandardMaterial({ color: '#fff4cc', emissive: '#ffb347', emissiveIntensity: 0.4 });
  private sconceHaloMat = new THREE.MeshBasicMaterial({
    color: '#ffbe6b',
    transparent: true,
    opacity: 0.08,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  private hospRoofBeaconMesh: THREE.Mesh | null = null;
  private policeRadarGroup: THREE.Group | null = null;
  private pizzaSignGroup: THREE.Group | null = null;
  private pizzaSmokePuffs: THREE.Mesh[] = [];
  private schoolClockHand: THREE.Mesh | null = null;
  private schoolRoofBellMesh: THREE.Mesh | null = null;
  private marketDonutGroup: THREE.Group | null = null;

  private animTime = 0;

  constructor() {
    this.buildHospital(-28, -28);
    this.buildPoliceStation(28, -28);
    this.buildPizzaCafe(28, 28);
    this.buildSchool(0, -32);
    this.buildMiniMarket(-28, 28);
  }

  private createStationBeacon(x: number, z: number, color: string): THREE.Mesh {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.92, 24),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.24, z);
    this.group.add(ring);
    return ring;
  }

  private createSignBanner(label: string, bg: string): THREE.Mesh {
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
      new THREE.BoxGeometry(6.0, 1.3, 0.18),
      new THREE.MeshStandardMaterial({ map: tex })
    );
  }

  private buildShell(opts: {
    id: 'hospital' | 'police' | 'pizza' | 'school' | 'market';
    name: string;
    cx: number;
    cz: number;
    w: number;
    d: number;
    h: number;
    facingZ: 1 | -1;
    wallMat: THREE.Material;
    trimColor: string;
    floorMat: THREE.Material;
    label: string;
    labelBg: string;
    lightColor: string;
    porticoStyle?: 'modern_flat' | 'arched_pediment' | 'striped_awning';
    awningStripeColor?: string;
    shutterColor?: string;
    hasFlowerBoxes?: boolean;
    plinthColor?: string;
  }): { root: THREE.Group; building: EnterableBuilding } {
    const tex = getTownTextures();
    const root = new THREE.Group();
    root.position.set(opts.cx, 0, opts.cz);
    this.group.add(root);

    const hw = opts.w / 2;
    const hd = opts.d / 2;
    const wallT = 0.45;
    const doorHalf = 1.75; // Wide 3.5m welcoming sliding double doors!
    const f = opts.facingZ;

    // Sidewalk apron around building
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(opts.w + 3.0, 0.16, opts.d + 3.0),
      tex.sidewalk
    );
    apron.position.y = 0.08;
    apron.receiveShadow = true;
    root.add(apron);

    // Interior Tiled Floor
    const floor = new THREE.Mesh(new THREE.BoxGeometry(opts.w - 0.3, 0.2, opts.d - 0.3), opts.floorMat);
    floor.position.y = 0.11;
    floor.receiveShadow = true;
    root.add(floor);

    const trimMat = new THREE.MeshStandardMaterial({ color: opts.trimColor, roughness: 0.45 });
    const pilasterMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 });
    const plinthMat = new THREE.MeshStandardMaterial({ color: opts.plinthColor ?? '#cbd5e1', roughness: 0.78 });
    const plinthCapMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.68 });
    const darkIronMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.35 });

    // Back Wall (opposite entrance)
    const backZ = -f * hd;
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(opts.w, opts.h, wallT), opts.wallMat);
    backWall.position.set(0, opts.h / 2 + 0.15, backZ);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    root.add(backWall);

    // Left & Right Side Walls
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, opts.h, opts.d), opts.wallMat);
    leftWall.position.set(-hw, opts.h / 2 + 0.15, 0);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    root.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, opts.h, opts.d), opts.wallMat);
    rightWall.position.set(hw, opts.h / 2 + 0.15, 0);
    rightWall.castShadow = true;
    rightWall.receiveShadow = true;
    root.add(rightWall);

    // Roof + Upper Front Cutaway Group (hides cleanly when player enters for clear reception sightlines!)
    const roofGroup = new THREE.Group();

    // Front Wall split left & right around the automatic sliding doorway AND split vertically at y = 2.4m
    // so standing near reception never puts a 6m solid wall between camera and player!
    const frontZ = f * hd;
    const sideSpan = hw - doorHalf;
    const cutY = 2.4;
    const frontLowH = cutY - 0.15;
    const frontHighH = Math.max(0.1, opts.h - frontLowH);

    const frontLeft = new THREE.Mesh(new THREE.BoxGeometry(sideSpan, frontLowH, wallT), opts.wallMat);
    frontLeft.position.set(-doorHalf - sideSpan / 2, 0.15 + frontLowH / 2, frontZ);
    frontLeft.castShadow = true;
    frontLeft.receiveShadow = true;
    root.add(frontLeft);

    const frontLeftUpper = new THREE.Mesh(new THREE.BoxGeometry(sideSpan, frontHighH, wallT), opts.wallMat);
    frontLeftUpper.position.set(-doorHalf - sideSpan / 2, cutY + frontHighH / 2, frontZ);
    frontLeftUpper.castShadow = true;
    frontLeftUpper.receiveShadow = true;
    roofGroup.add(frontLeftUpper);

    const frontRight = new THREE.Mesh(new THREE.BoxGeometry(sideSpan, frontLowH, wallT), opts.wallMat);
    frontRight.position.set(doorHalf + sideSpan / 2, 0.15 + frontLowH / 2, frontZ);
    frontRight.castShadow = true;
    frontRight.receiveShadow = true;
    root.add(frontRight);

    const frontRightUpper = new THREE.Mesh(new THREE.BoxGeometry(sideSpan, frontHighH, wallT), opts.wallMat);
    frontRightUpper.position.set(doorHalf + sideSpan / 2, cutY + frontHighH / 2, frontZ);
    frontRightUpper.castShadow = true;
    frontRightUpper.receiveShadow = true;
    roofGroup.add(frontRightUpper);

    // Base Stone Plinth & Foundation Molding (breaks box base!)
    const backPlinth = new THREE.Mesh(new THREE.BoxGeometry(opts.w + 0.24, 0.62, 0.18), plinthMat);
    backPlinth.position.set(0, 0.47, backZ - f * 0.24);
    const leftPlinth = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, opts.d + 0.24), plinthMat);
    leftPlinth.position.set(-(hw + 0.24), 0.47, 0);
    const rightPlinth = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, opts.d + 0.24), plinthMat);
    rightPlinth.position.set(hw + 0.24, 0.47, 0);
    root.add(backPlinth, leftPlinth, rightPlinth);

    for (const side of [-1, 1]) {
      const fx = side * (doorHalf + sideSpan / 2);
      const fp = new THREE.Mesh(new THREE.BoxGeometry(sideSpan - 0.04, 0.62, 0.18), plinthMat);
      fp.position.set(fx, 0.47, frontZ + f * 0.24);
      const fc = new THREE.Mesh(new THREE.BoxGeometry(sideSpan + 0.04, 0.1, 0.22), plinthCapMat);
      fc.position.set(fx, 0.83, frontZ + f * 0.25);
      root.add(fp, fc);
    }

    // Welcome Threshold Mat + Brass Door Sill
    const matMesh = new THREE.Mesh(
      new THREE.BoxGeometry(doorHalf * 2 + 0.4, 0.04, 1.3),
      new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.9 })
    );
    matMesh.position.set(0, 0.18, frontZ + f * 0.55);
    const sill = new THREE.Mesh(
      new THREE.BoxGeometry(doorHalf * 2, 0.05, 0.14),
      new THREE.MeshStandardMaterial({ color: '#f59e0b', metalness: 0.6, roughness: 0.3 })
    );
    sill.position.set(0, 0.185, frontZ);
    root.add(matMesh, sill);

    // Corner Architectural Pilasters with Pedestals & Capitals (front pilasters split at y = 2.4m for cutaway!)
    for (const px of [-hw, hw]) {
      for (const pz of [-hd, hd]) {
        const ped = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.72, 0.84), plinthMat);
        ped.position.set(px, 0.52, pz);
        root.add(ped);
        if (pz === frontZ) {
          const pilLow = new THREE.Mesh(new THREE.BoxGeometry(0.68, frontLowH, 0.68), pilasterMat);
          pilLow.position.set(px, 0.15 + frontLowH / 2, pz);
          const pilHigh = new THREE.Mesh(new THREE.BoxGeometry(0.68, frontHighH + 0.2, 0.68), pilasterMat);
          pilHigh.position.set(px, cutY + (frontHighH + 0.2) / 2, pz);
          const cap = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.26, 0.84), pilasterMat);
          cap.position.set(px, opts.h + 0.04, pz);
          root.add(pilLow);
          roofGroup.add(pilHigh, cap);
        } else {
          const pil = new THREE.Mesh(new THREE.BoxGeometry(0.68, opts.h + 0.2, 0.68), pilasterMat);
          pil.position.set(px, opts.h / 2 + 0.15, pz);
          const cap = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.26, 0.84), pilasterMat);
          cap.position.set(px, opts.h + 0.04, pz);
          root.add(pil, cap);
        }
      }
    }

    // Recessed 3D Front Window Boxes with Lintel Cornices, Sills, Shutters & Flower Ledges (in roofGroup so upper front trims hide cleanly with cutaway!)
    const winW = sideSpan * 0.54;
    const winH = 2.15;
    const wy = 2.55;
    for (const side of [-1, 1]) {
      const wx = side * (doorHalf + sideSpan * 0.52);
      const backplate = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.08, winH + 0.08, 0.06), darkIronMat);
      backplate.position.set(wx, wy, frontZ + f * 0.23);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(winW - 0.14, winH - 0.14, 0.06), tex.windowMat);
      glass.position.set(wx, wy, frontZ + f * 0.26);
      const header = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.28, 0.18, 0.22), pilasterMat);
      header.position.set(wx, wy + winH / 2 + 0.07, frontZ + f * 0.31);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.44, 0.14, 0.3), trimMat);
      lintel.position.set(wx, wy + winH / 2 + 0.21, frontZ + f * 0.35);
      const wSill = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.42, 0.14, 0.36), plinthCapMat);
      wSill.position.set(wx, wy - winH / 2 - 0.07, frontZ + f * 0.38);
      roofGroup.add(backplate, glass, header, lintel, wSill);

      for (const js of [-1, 1]) {
        const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.16, winH + 0.1, 0.2), pilasterMat);
        jamb.position.set(wx + js * (winW / 2 + 0.06), wy, frontZ + f * 0.3);
        roofGroup.add(jamb);
        if (opts.shutterColor) {
          const shut = new THREE.Mesh(
            new THREE.BoxGeometry(0.46, winH, 0.08),
            new THREE.MeshStandardMaterial({ color: opts.shutterColor, roughness: 0.55 })
          );
          shut.position.set(wx + js * (winW / 2 + 0.35), wy, frontZ + f * 0.27);
          shut.rotation.y = -js * f * 0.12;
          roofGroup.add(shut);
        }
      }

      if (opts.hasFlowerBoxes) {
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(winW * 0.78, 0.28, 0.32),
          new THREE.MeshStandardMaterial({ color: '#9a5b25', roughness: 0.7 })
        );
        box.position.set(wx, wy - winH / 2 + 0.13, frontZ + f * 0.44);
        const green = new THREE.Mesh(
          new THREE.BoxGeometry(winW * 0.72, 0.18, 0.22),
          new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.8 })
        );
        green.position.set(wx, wy - winH / 2 + 0.28, frontZ + f * 0.44);
        roofGroup.add(box, green);
        const flCols = ['#ff5d9e', '#facc15', '#a855f7', '#fb7185', '#38bdf8'];
        for (let k = 0; k < 5; k++) {
          const fl = new THREE.Mesh(
            new THREE.SphereGeometry(0.105, 6, 6),
            new THREE.MeshStandardMaterial({ color: flCols[k % flCols.length] })
          );
          fl.position.set(wx - winW * 0.28 + (k / 4) * winW * 0.56, wy - winH / 2 + 0.4, frontZ + f * 0.44);
          roofGroup.add(fl);
        }
      }
    }

    // Exterior Side-Wall Recessed Windows (2 per side wall!)
    for (const sx of [-1, 1]) {
      for (const sz of [-2.8, 2.8]) {
        const sf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.05, 2.55), pilasterMat);
        sf.position.set(sx * (hw + 0.23), 2.6, sz);
        const sg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.85, 2.3), tex.windowMat);
        sg.position.set(sx * (hw + 0.26), 2.6, sz);
        const ss = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 2.75), plinthCapMat);
        ss.position.set(sx * (hw + 0.3), 1.56, sz);
        root.add(sf, sg, ss);
      }
    }

    // Warm Glowing Exterior Entrance Wall Sconces flanking the doorway (mounted on upper front wall in roofGroup!)
    for (const sx of [-(doorHalf + 0.42), doorHalf + 0.42]) {
      const bp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.4, 0.08), darkIronMat);
      bp.position.set(sx, 2.68, frontZ + f * 0.24);
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.16, 6), darkIronMat);
      hood.position.set(sx, 2.84, frontZ + f * 0.38);
      const globe = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.26, 8), this.sconceGlowMat);
      globe.position.set(sx, 2.62, frontZ + f * 0.38);
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 8), this.sconceHaloMat);
      halo.position.set(sx, 2.62, frontZ + f * 0.38);
      roofGroup.add(bp, hood, globe, halo);
    }

    // Automatic Sliding Glass Double Doors
    const doorGlassMat = new THREE.MeshStandardMaterial({
      color: '#a5e6ff',
      transparent: true,
      opacity: 0.58,
      roughness: 0.1,
      metalness: 0.2
    });
    const doorBaseLeftX = -doorHalf / 2;
    const doorBaseRightX = doorHalf / 2;

    const doorLeft = new THREE.Mesh(new THREE.BoxGeometry(doorHalf - 0.06, 3.3, 0.14), doorGlassMat);
    doorLeft.position.set(doorBaseLeftX, 1.82, frontZ);
    root.add(doorLeft);

    const doorRight = new THREE.Mesh(new THREE.BoxGeometry(doorHalf - 0.06, 3.3, 0.14), doorGlassMat);
    doorRight.position.set(doorBaseRightX, 1.82, frontZ);
    root.add(doorRight);

    // Roof + Stepped Parapet + Cornice + Entrance Portico Canopy (grouped in roofGroup for instant smooth cutaway!)
    const headerH = opts.h - 3.3;
    if (headerH > 0.2) {
      const header = new THREE.Mesh(new THREE.BoxGeometry(doorHalf * 2 + 0.2, headerH, wallT), opts.wallMat);
      header.position.set(0, 3.3 + headerH / 2 + 0.15, frontZ);
      roofGroup.add(header);
    }

    const roofSlab = new THREE.Mesh(
      new THREE.BoxGeometry(opts.w - 0.1, 0.16, opts.d - 0.1),
      new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.88 })
    );
    roofSlab.position.y = opts.h + 0.7;
    const frieze = new THREE.Mesh(new THREE.BoxGeometry(opts.w + 0.66, 0.28, opts.d + 0.66), pilasterMat);
    frieze.position.y = opts.h + 0.28;
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(opts.w + 1.24, 0.24, opts.d + 1.24), trimMat);
    cornice.position.y = opts.h + 0.54;
    cornice.castShadow = true;
    roofGroup.add(roofSlab, frieze, cornice);

    // Stepped Center Front Pediment & Corner Parapet Piers
    const parF = new THREE.Mesh(new THREE.BoxGeometry(opts.w + 0.84, 0.6, 0.34), opts.wallMat);
    parF.position.set(0, opts.h + 0.96, frontZ + f * 0.18);
    const parB = new THREE.Mesh(new THREE.BoxGeometry(opts.w + 0.84, 0.5, 0.34), opts.wallMat);
    parB.position.set(0, opts.h + 0.91, backZ - f * 0.18);
    const parL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, opts.d + 0.84), opts.wallMat);
    parL.position.set(-(hw + 0.18), opts.h + 0.91, 0);
    const parR = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, opts.d + 0.84), opts.wallMat);
    parR.position.set(hw + 0.18, opts.h + 0.91, 0);
    const ped = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.48, 0.42), opts.wallMat);
    ped.position.set(0, opts.h + 1.42, frontZ + f * 0.2);
    const pedCap = new THREE.Mesh(new THREE.BoxGeometry(7.1, 0.14, 0.54), pilasterMat);
    pedCap.position.set(0, opts.h + 1.71, frontZ + f * 0.2);
    roofGroup.add(parF, parB, parL, parR, ped, pedCap);

    for (const px of [-(hw + 0.14), hw + 0.14]) {
      for (const pz of [-(hd + 0.14), hd + 0.14]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.76, 0.84), opts.wallMat);
        pier.position.set(px, opts.h + 1.04, pz);
        const pCap = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.96), trimMat);
        pCap.position.set(px, opts.h + 1.48, pz);
        roofGroup.add(pier, pCap);
      }
    }

    // Entrance Portico Columns stay in root so they don't vanish on entry; Canopy stays in roofGroup!
    const pStyle = opts.porticoStyle ?? 'modern_flat';
    for (const cx of [-2.45, 2.45]) {
      const cBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.48, 0.46), plinthMat);
      cBase.position.set(cx, 0.4, frontZ + f * 1.85);
      const cShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 2.85, 10), pilasterMat);
      cShaft.position.set(cx, 2.05, frontZ + f * 1.85);
      cShaft.castShadow = true;
      const cCap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.22, 0.44), pilasterMat);
      cCap.position.set(cx, 3.55, frontZ + f * 1.85);
      root.add(cBase, cShaft, cCap);
    }

    if (pStyle === 'modern_flat') {
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(5.8, 0.26, 2.2),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.45 })
      );
      slab.position.set(0, 3.74, frontZ + f * 1.15);
      const band = new THREE.Mesh(new THREE.BoxGeometry(5.92, 0.12, 2.3), trimMat);
      band.position.set(0, 3.92, frontZ + f * 1.15);
      roofGroup.add(slab, band);
    } else if (pStyle === 'arched_pediment') {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.24, 2.15), pilasterMat);
      beam.position.set(0, 3.72, frontZ + f * 1.15);
      const eaveL = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.16, 2.28), trimMat);
      eaveL.position.set(-1.42, 4.08, frontZ + f * 1.15);
      eaveL.rotation.z = 0.26;
      const eaveR = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.16, 2.28), trimMat);
      eaveR.position.set(1.42, 4.08, frontZ + f * 1.15);
      eaveR.rotation.z = -0.26;
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.1, 8, 16, Math.PI), pilasterMat);
      arch.position.set(0, 3.84, frontZ + f * 2.18);
      roofGroup.add(beam, eaveL, eaveR, arch);
    } else if (pStyle === 'striped_awning') {
      const stripeCol = opts.awningStripeColor ?? opts.trimColor;
      const matA = new THREE.MeshStandardMaterial({ color: stripeCol, roughness: 0.55 });
      const matB = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55 });
      for (let i = -3; i <= 3; i++) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.14, 2.25), Math.abs(i) % 2 === 0 ? matA : matB);
        stripe.position.set(i * 0.78, 3.82, frontZ + f * 1.18);
        stripe.rotation.x = f * 0.26; // Downward slope away from building wall!
        roofGroup.add(stripe);
      }
      // Matching mini striped awnings over both front windows
      for (const side of [-1, 1]) {
        const wx = side * (doorHalf + sideSpan * 0.52);
        for (let k = -2; k <= 2; k++) {
          const sw = winW / 5;
          const ms = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.1, 0.92), Math.abs(k) % 2 === 0 ? matA : matB);
          ms.position.set(wx + k * sw, 3.78, frontZ + f * 0.65);
          ms.rotation.x = f * 0.3;
          roofGroup.add(ms);
        }
      }
    }

    const banner = this.createSignBanner(opts.label, opts.labelBg);
    banner.position.set(0, opts.h - 0.12, frontZ + f * 0.44);
    if (f === -1) banner.rotation.y = Math.PI;
    roofGroup.add(banner);

    root.add(roofGroup);

    // Dedicated Interior PointLight (only turns ON when player enters — keeps 60 FPS!)
    const interiorLight = new THREE.PointLight(opts.lightColor, 0, 22, 1.4);
    interiorLight.position.set(opts.cx, opts.h - 1.2, opts.cz);
    this.group.add(interiorLight);

    // Build World-Space AABB Wall Colliders (leaving the doorway open!)
    const walls: WallAABB[] = [
      // Back wall
      { minX: opts.cx - hw - 0.3, maxX: opts.cx + hw + 0.3, minZ: opts.cz + backZ - 0.35, maxZ: opts.cz + backZ + 0.35 },
      // Left wall
      { minX: opts.cx - hw - 0.35, maxX: opts.cx - hw + 0.35, minZ: opts.cz - hd - 0.3, maxZ: opts.cz + hd + 0.3 },
      // Right wall
      { minX: opts.cx + hw - 0.35, maxX: opts.cx + hw + 0.35, minZ: opts.cz - hd - 0.3, maxZ: opts.cz + hd + 0.3 },
      // Front-left wall
      { minX: opts.cx - hw - 0.3, maxX: opts.cx - doorHalf, minZ: opts.cz + frontZ - 0.35, maxZ: opts.cz + frontZ + 0.35 },
      // Front-right wall
      { minX: opts.cx + doorHalf, maxX: opts.cx + hw + 0.3, minZ: opts.cz + frontZ - 0.35, maxZ: opts.cz + frontZ + 0.35 }
    ];

    const building: EnterableBuilding = {
      id: opts.id,
      name: opts.name,
      interiorMinX: opts.cx - hw + 0.25,
      interiorMaxX: opts.cx + hw - 0.25,
      interiorMinZ: opts.cz - hd + 0.25,
      interiorMaxZ: opts.cz + hd - 0.25,
      walls,
      doorPos: new THREE.Vector3(opts.cx, 0, opts.cz + frontZ),
      doorLeft,
      doorRight,
      doorBaseLeftX,
      doorBaseRightX,
      openT: 0,
      isInside: false,
      roofGroup,
      interiorLight
    };

    this.buildings.push(building);
    return { root, building };
  }

  private buildHospital(cx: number, cz: number) {
    const tex = getTownTextures();
    const { root, building } = this.buildShell({
      id: 'hospital',
      name: '🏥 Piko Hastane',
      cx,
      cz,
      w: 16,
      d: 12,
      h: 5.8,
      facingZ: 1,
      wallMat: tex.stuccoWhite,
      trimColor: '#ef4444',
      floorMat: tex.hospitalTile,
      label: '🏥 HASTANE (GİR)',
      labelBg: '#ef4444',
      lightColor: '#e8f6ff',
      porticoStyle: 'modern_flat',
      shutterColor: '#cbd5e1',
      hasFlowerBoxes: true,
      plinthColor: '#cbd5e1'
    });

    // ROOFTOP LANDMARKS: Painted Helipad 'H' + Strobe Pods + Windsock + 3D Red Cross Lightbox + Beacon + HVAC!
    const heliCanvas = document.createElement('canvas');
    heliCanvas.width = 256;
    heliCanvas.height = 256;
    const hctx = heliCanvas.getContext('2d')!;
    hctx.fillStyle = '#334155';
    hctx.fillRect(0, 0, 256, 256);
    hctx.strokeStyle = '#facc15';
    hctx.lineWidth = 14;
    hctx.beginPath();
    hctx.arc(128, 128, 108, 0, Math.PI * 2);
    hctx.stroke();
    hctx.fillStyle = '#facc15';
    hctx.font = '900 130px Fredoka, sans-serif';
    hctx.textAlign = 'center';
    hctx.textBaseline = 'middle';
    hctx.fillText('H', 128, 134);
    const heliTex = new THREE.CanvasTexture(heliCanvas);
    heliTex.colorSpace = THREE.SRGBColorSpace;
    const heliPad = new THREE.Mesh(
      new THREE.CylinderGeometry(4.1, 4.3, 0.2, 24),
      [
        new THREE.MeshStandardMaterial({ color: '#334155' }),
        new THREE.MeshStandardMaterial({ map: heliTex, roughness: 0.75 }),
        new THREE.MeshStandardMaterial({ color: '#334155' })
      ]
    );
    heliPad.position.set(0, 6.72, -0.4);
    building.roofGroup.add(heliPad);

    const strobeMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 1.2 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const pod = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), strobeMat);
      pod.position.set(Math.cos(a) * 4.1, 6.88, -0.4 + Math.sin(a) * 4.1);
      building.roofGroup.add(pod);
    }

    const redMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 0.55 });
    const crossBox = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 0.44), new THREE.MeshStandardMaterial({ color: '#f8fafc' }));
    crossBox.position.set(0, 8.35, 6.18);
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 2.0, 0.54), redMat);
    vBar.position.set(0, 8.35, 6.2);
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.68, 0.54), redMat);
    hBar.position.set(0, 8.35, 6.2);
    this.hospRoofBeaconMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 12, 10),
      new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ff1e42', emissiveIntensity: 1.2 })
    );
    this.hospRoofBeaconMesh.position.set(0, 9.92, 6.18);
    building.roofGroup.add(crossBox, vBar, hBar, this.hospRoofBeaconMesh);

    const hvac = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.0, 1.7), new THREE.MeshStandardMaterial({ color: '#94a3b8' }));
    hvac.position.set(5.2, 7.1, -3.6);
    building.roofGroup.add(hvac);

    // STORYBOOK HOSPITAL INTERIOR DECOR
    addInteriorWainscoting(root, 16, 12, 1, '#d8f1f8', '#ffffff', 1.24);
    addAreaRug(root, 5.0, 3.35, 4.2, 3.4, { base: '#e0f2fe', border: '#38bdf8', pattern: 'dots' });
    addAreaRug(root, 0, 3.9, 2.6, 1.6, { base: '#f0f9ff', border: '#ef4444', pattern: 'stripes' });
    addPottedMonstera(root, -7.05, 5.05, 0.95, '#ffffff');
    addPottedMonstera(root, -2.35, -5.1, 0.85, '#38bdf8');
    addPottedMonstera(root, 7.15, 0.55, 0.9, '#ffffff');
    addWallPoster(root, {
      lx: -0.85, ly: 2.65, lz: -5.7, w: 1.35, h: 1.75, rotY: 0, frameColor: '#0284c7', cw: 256, ch: 320,
      draw: (ctx, w, h) => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#0284c7';
        ctx.font = '700 22px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('👁️ GÖZ TESTİ', w / 2, 38);
        ctx.fillStyle = '#0f172a';
        const rows = [['E', 66, 108], ['F  P', 44, 160], ['T O Z', 32, 206], ['L P E D', 24, 246], ['P E C F D', 18, 282]] as [string, number, number][];
        rows.forEach(([txt, sz, y]) => {
          ctx.font = `900 ${sz}px monospace`;
          ctx.fillText(txt, w / 2, y);
        });
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(28, 218, w - 56, 6);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(28, 256, w - 56, 6);
      }
    });
    addWallPoster(root, {
      lx: 4.05, ly: 2.75, lz: -5.7, w: 2.2, h: 1.25, rotY: 0, frameColor: '#1e293b', emissiveIntensity: 0.45,
      draw: (ctx, w, h) => {
        ctx.fillStyle = '#0b192c';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(16, h * 0.55);
        ctx.lineTo(110, h * 0.55);
        ctx.lineTo(140, h * 0.2);
        ctx.lineTo(170, h * 0.85);
        ctx.lineTo(205, h * 0.45);
        ctx.lineTo(w - 16, h * 0.55);
        ctx.stroke();
        ctx.fillStyle = '#4ade80';
        ctx.font = '700 28px Fredoka, sans-serif';
        ctx.fillText('❤️ 78 BPM • %99 SAĞLIKLI', 24, 46);
      }
    });
    // Waiting Room Blue Sofas + Magazine Table + Medicine Cabinet + Privacy Curtain Divider
    const sofaA = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.46, 2.8), new THREE.MeshStandardMaterial({ color: '#38bdf8' }));
    sofaA.position.set(6.95, 0.44, 3.15);
    const sofaABack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.72, 2.8), new THREE.MeshStandardMaterial({ color: '#0284c7' }));
    sofaABack.position.set(7.36, 0.8, 3.15);
    const sofaB = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.46, 1.05), new THREE.MeshStandardMaterial({ color: '#38bdf8' }));
    sofaB.position.set(4.55, 0.44, 5.05);
    const magTbl = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.48, 1.0), new THREE.MeshStandardMaterial({ color: '#ffffff' }));
    magTbl.position.set(4.85, 0.45, 3.15);
    const medCab = new THREE.Mesh(new THREE.BoxGeometry(0.52, 2.05, 1.65), new THREE.MeshStandardMaterial({ color: '#ffffff' }));
    medCab.position.set(-7.45, 1.24, 0.15);
    const medGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 1.65, 1.45),
      new THREE.MeshStandardMaterial({ color: '#bae6fd', transparent: true, opacity: 0.42 })
    );
    medGlass.position.set(-7.17, 1.24, 0.15);
    const curtain = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 2.1, 2.5),
      new THREE.MeshStandardMaterial({ color: '#99f6e4', roughness: 0.8 })
    );
    curtain.position.set(4.05, 1.52, -3.65);
    root.add(sofaA, sofaABack, sofaB, magTbl, medCab, medGlass, curtain);

    // --- HOSPITAL INTERIOR FURNISHINGS ---
    // 1. Reception Desk (front-left) + Glowing Monitor + Emergency Bell
    const deskMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
    const mintMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.45 });
    const desk = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.1, 1.2), deskMat);
    desk.position.set(-4.2, 0.65, 1.9);
    desk.castShadow = true;
    root.add(desk);

    const monitor = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.65, 0.12),
      new THREE.MeshStandardMaterial({ color: '#0ea5e9', emissive: '#0284c7', emissiveIntensity: 0.5 })
    );
    monitor.position.set(-4.2, 1.55, 1.7);
    root.add(monitor);

    this.hospAlarmMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 12, 12),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.3 })
    );
    this.hospAlarmMesh.position.set(-2.45, 1.4, 2.1);
    root.add(this.hospAlarmMesh);

    this.interactables.push({
      id: 'hosp_bell',
      buildingId: 'hospital',
      pos: new THREE.Vector3(cx - 1.8, 0.2, cz + 3.4),
      radius: 2.7,
      icon: '🚨',
      label: 'Acil Doktor Zili!',
      ringMesh: this.createStationBeacon(cx - 1.8, cz + 3.4, '#38bdf8')
    });

    // 2. Two Hospital Exam Beds (back-right)
    const addBed = (lx: number, lz: number) => {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.55, 2.8), deskMat);
      frame.position.set(lx, 0.45, lz);
      frame.castShadow = true;
      root.add(frame);
      const sheet = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.22, 2.0), mintMat);
      sheet.position.set(lx, 0.78, lz + 0.3);
      root.add(sheet);
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.22, 0.55), deskMat);
      pillow.position.set(lx, 0.82, lz - 0.95);
      root.add(pillow);
    };
    addBed(2.5, -3.5);
    addBed(5.6, -3.5);

    this.interactables.push({
      id: 'hosp_bed',
      buildingId: 'hospital',
      pos: new THREE.Vector3(cx + 2.8, 0.2, cz - 1.1),
      radius: 3.0,
      icon: '🛏️',
      label: 'Yat & İyileş (+5 ⭐)',
      ringMesh: this.createStationBeacon(cx + 2.8, cz - 1.1, '#4cd97b')
    });

    // 3. Futuristic Glowing X-Ray Scanner Booth (back-left)
    const xrayFrame = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 3.2, 2.2),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.4 })
    );
    xrayFrame.position.set(-4.8, 1.7, -4.0);
    root.add(xrayFrame);

    const xrayScreen = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 2.3, 0.14),
      new THREE.MeshStandardMaterial({ color: '#22d3ee', emissive: '#06b6d4', emissiveIntensity: 0.65 })
    );
    xrayScreen.position.set(-4.8, 1.85, -2.85);
    root.add(xrayScreen);

    this.xrayBeamMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.2, 1.2, 2.8, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#22d3ee',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    this.xrayBeamMesh.position.set(-4.8, 1.5, -1.7);
    root.add(this.xrayBeamMesh);

    this.interactables.push({
      id: 'hosp_xray',
      buildingId: 'hospital',
      pos: new THREE.Vector3(cx - 4.8, 0.2, cz - 1.7),
      radius: 2.8,
      icon: '🦴',
      label: 'Röntgen Çek!',
      ringMesh: this.createStationBeacon(cx - 4.8, cz - 1.7, '#22d3ee')
    });
  }

  private buildPoliceStation(cx: number, cz: number) {
    const tex = getTownTextures();
    const { root, building } = this.buildShell({
      id: 'police',
      name: '🚓 Polis Merkezi',
      cx,
      cz,
      w: 16,
      d: 12,
      h: 5.8,
      facingZ: 1,
      wallMat: tex.stuccoSlate,
      trimColor: '#1d4ed8',
      floorMat: tex.policeTile,
      label: '🚓 POLİS MERKEZİ (GİR)',
      labelBg: '#1d4ed8',
      lightColor: '#dce9ff',
      porticoStyle: 'modern_flat',
      shutterColor: '#334155',
      hasFlowerBoxes: false,
      plinthColor: '#94a3b8'
    });

    // ROOFTOP LANDMARKS: Lattice Radio Tower + Rotating Radar Dish + Twin Siren Bar + Gold Shield!
    const towerMat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.55, roughness: 0.35 });
    const rPad = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.42, 2.8), towerMat);
    rPad.position.set(0, 6.8, -1.8);
    building.roofGroup.add(rPad);
    for (const sx of [-0.7, 0.7]) {
      for (const sz of [-0.7, 0.7]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.3, 6), towerMat);
        strut.position.set(sx, 9.0, -1.8 + sz);
        building.roofGroup.add(strut);
      }
    }
    this.policeRadarGroup = new THREE.Group();
    this.policeRadarGroup.position.set(0, 11.35, -1.8);
    const dish = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', side: THREE.DoubleSide, metalness: 0.35, roughness: 0.25 })
    );
    dish.rotation.x = 1.15;
    const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), towerMat);
    feed.rotation.x = Math.PI / 2;
    feed.position.z = 0.55;
    this.policeRadarGroup.add(dish, feed);
    building.roofGroup.add(this.policeRadarGroup);

    const lightbarBase = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.24, 0.85), new THREE.MeshStandardMaterial({ color: '#1e293b' }));
    lightbarBase.position.set(0, 7.72, 6.1);
    this.policeSirenRed = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.52, 0.65), new THREE.MeshBasicMaterial({ color: '#ff2a4b' }));
    this.policeSirenRed.position.set(-1.45, 8.06, 6.1);
    this.policeSirenBlue = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.52, 0.65), new THREE.MeshBasicMaterial({ color: '#2563eb' }));
    this.policeSirenBlue.position.set(1.45, 8.06, 6.1);
    const shield = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.65, 0.14, 6),
      new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.65, roughness: 0.25 })
    );
    shield.rotation.x = Math.PI / 2;
    shield.position.set(0, 7.05, 6.48);
    building.roofGroup.add(lightbarBase, this.policeSirenRed, this.policeSirenBlue, shield);

    // STORYBOOK POLICE INTERIOR DECOR
    addInteriorWainscoting(root, 16, 12, 1, '#334155', '#cbd5e1', 1.24);
    addAreaRug(root, 0, 1.6, 3.2, 3.2, { base: '#1e3a8a', border: '#facc15', pattern: 'medallion', shape: 'round' });
    addPottedMonstera(root, -7.1, 5.05, 0.9, '#334155');
    addPottedMonstera(root, 6.95, 5.0, 0.95, '#1e3a8a');
    addWallPoster(root, {
      lx: -7.7, ly: 2.6, lz: -1.35, w: 2.5, h: 1.75, rotY: Math.PI / 2, frameColor: '#92400e',
      draw: (ctx, w, h) => {
        ctx.fillStyle = '#c4956a';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(16, 14, w - 32, 42);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 26px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🚨 ARANANLAR / WANTED', w / 2, 44);
        const cards = ['🐱 MİYAV', '🍩 DONUT', '🛸 UZAYLI'];
        cards.forEach((lbl, i) => {
          const cx = 24 + i * 116;
          ctx.fillStyle = '#fffbeb';
          ctx.fillRect(cx, 72, 102, 152);
          ctx.fillStyle = '#1e293b';
          ctx.font = '700 20px Fredoka, sans-serif';
          ctx.fillText(lbl, cx + 51, 145);
          ctx.fillStyle = '#ef4444';
          ctx.font = '700 16px Fredoka, sans-serif';
          ctx.fillText('500 ⭐', cx + 51, 198);
        });
      }
    });
    addWallPoster(root, {
      lx: -0.95, ly: 2.7, lz: -5.7, w: 2.7, h: 1.75, rotY: 0, frameColor: '#1e3a8a', emissiveIntensity: 0.35,
      draw: (ctx, w, h) => {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(w / 2, 44);
        ctx.lineTo(w / 2, h - 18);
        ctx.moveTo(24, h / 2 + 12);
        ctx.lineTo(w - 24, h / 2 + 12);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(56,189,248,0.45)';
        ctx.beginPath();
        ctx.arc(w / 2, h / 2 + 12, 68, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.font = '700 22px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('📡 PİKO KASABA TAKİP HARİTASI', w / 2, 32);
      }
    });
    // Coffee & Donut Break Desk + 4 Steel Evidence Lockers (100% clear of sliding jail gate!)
    const breakDesk = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.92, 0.95), new THREE.MeshStandardMaterial({ color: '#78350f' }));
    breakDesk.position.set(4.45, 0.67, 4.85);
    const dBox = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.14, 0.55), new THREE.MeshStandardMaterial({ color: '#fbcfe8' }));
    dBox.position.set(4.65, 1.22, 4.8);
    root.add(breakDesk, dBox);
    const lockerMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.35, roughness: 0.45 });
    for (let i = 0; i < 4; i++) {
      const bay = new THREE.Mesh(new THREE.BoxGeometry(0.62, 2.35, 0.68), lockerMat);
      bay.position.set(7.36, 1.38, 0.95 + i * 0.73);
      root.add(bay);
    }

    // --- POLICE INTERIOR FURNISHINGS ---
    // 1. Dispatch Desk + CCTV Screen (front-left)
    const desk = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 1.1, 1.3),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5 })
    );
    desk.position.set(-4.5, 0.65, 2.2);
    desk.castShadow = true;
    root.add(desk);

    const cctv = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.85, 0.14),
      new THREE.MeshStandardMaterial({ color: '#3b82f6', emissive: '#1d4ed8', emissiveIntensity: 0.55 })
    );
    cctv.position.set(-4.5, 1.65, 2.0);
    root.add(cctv);

    this.interactables.push({
      id: 'pol_siren',
      buildingId: 'police',
      pos: new THREE.Vector3(cx - 4.5, 0.2, cz + 3.6),
      radius: 2.3,
      icon: '🚨',
      label: 'Kasaba Sireni Çal!',
      ringMesh: this.createStationBeacon(cx - 4.5, cz + 3.6, '#2563eb')
    });

    // 2. Mugshot Height-Chart Wall & Camera (back-left)
    const mugCanvas = document.createElement('canvas');
    mugCanvas.width = 256;
    mugCanvas.height = 256;
    const mctx = mugCanvas.getContext('2d')!;
    mctx.fillStyle = '#f8fafc';
    mctx.fillRect(0, 0, 256, 256);
    mctx.strokeStyle = '#64748b';
    mctx.lineWidth = 3;
    for (let y = 24; y < 240; y += 24) {
      mctx.beginPath();
      mctx.moveTo(0, y);
      mctx.lineTo(256, y);
      mctx.stroke();
    }
    mctx.fillStyle = '#1e293b';
    mctx.font = '700 22px Fredoka, sans-serif';
    mctx.fillText('PİKO POLİS', 64, 34);

    const mugWall = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 3.0, 0.16),
      new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(mugCanvas) })
    );
    mugWall.position.set(-4.8, 1.75, -5.5);
    root.add(mugWall);

    this.interactables.push({
      id: 'pol_mugshot',
      buildingId: 'police',
      pos: new THREE.Vector3(cx - 4.8, 0.2, cz - 3.6),
      radius: 2.3,
      icon: '📸',
      label: 'Sabıka Fotoğrafı!',
      ringMesh: this.createStationBeacon(cx - 4.8, cz - 3.6, '#ffd23f')
    });

    // 3. Iron-Bar Jail Cell (back-right) with interactive sliding gate + Fixed Right Bars + Secret Escape Trampoline!
    const barMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.5, roughness: 0.35 });
    // Fixed divider wall between cells & lobby
    for (let i = 0; i < 6; i++) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.6, 8), barMat);
      bar.position.set(1.2, 2.0, -5.4 + i * 0.65);
      root.add(bar);
    }

    // Fixed right front iron bars closing the 3m gap (x = 4.8..7.8 at z = -1.8)
    const rightCellRail = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.18, 0.18), barMat);
    rightCellRail.position.set(6.4, 3.4, -1.8);
    root.add(rightCellRail);
    for (let x = 4.8; x <= 7.8 + 0.01; x += 0.5) {
      const fbar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.3, 8), barMat);
      fbar.position.set(x, 1.75, -1.8);
      root.add(fbar);
    }

    // Permanent AABB colliders for the Jail divider wall & fixed right cell front
    building.walls.push(
      { minX: cx + 1.2 - 0.18, maxX: cx + 1.2 + 0.18, minZ: cz - 5.6, maxZ: cz - 1.8 },
      { minX: cx + 4.8, maxX: cx + 8.0, minZ: cz - 1.8 - 0.2, maxZ: cz - 1.8 + 0.2 }
    );

    // Sliding Front Jail Gate
    const gateGroup = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 3.4, 0.16),
      new THREE.MeshStandardMaterial({ color: '#475569', wireframe: true })
    );
    // Build crisp iron bars inside gate
    const gateParent = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.18, 0.18), barMat);
    gateParent.position.set(3.2, 3.4, -1.8);
    for (let i = -3; i <= 3; i++) {
      const vbar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.3, 8), barMat);
      vbar.position.set(i * 0.45, -1.65, 0);
      gateParent.add(vbar);
    }
    this.jailGateMesh = gateParent;
    this.jailGateBaseX = 3.2;
    root.add(gateParent);
    void gateGroup;

    // Secret Green Escape Trampoline inside Jail Cell!
    const tramp = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.05, 0.25, 18),
      new THREE.MeshStandardMaterial({ color: '#4cd97b', emissive: '#22c55e', emissiveIntensity: 0.25 })
    );
    tramp.position.set(5.2, 0.3, -4.0);
    root.add(tramp);
    this.jailTrampolinePos = new THREE.Vector3(cx + 5.2, 0.3, cz - 4.0);

    this.interactables.push({
      id: 'pol_jail',
      buildingId: 'police',
      pos: new THREE.Vector3(cx + 3.2, 0.2, cz - 0.5),
      radius: 2.5,
      icon: '🔒',
      label: 'Hücre Kapısını Aç/Kapa',
      ringMesh: this.createStationBeacon(cx + 3.2, cz - 0.5, '#ff8c42')
    });
  }

  private buildPizzaCafe(cx: number, cz: number) {
    const tex = getTownTextures();
    const { root, building } = this.buildShell({
      id: 'pizza',
      name: '🍕 Pizza & Dondurma Kafesi',
      cx,
      cz,
      w: 15,
      d: 12,
      h: 5.5,
      facingZ: -1,
      wallMat: tex.stuccoCream,
      trimColor: '#ea580c',
      floorMat: tex.checkerFloor,
      label: '🍕 PİZZA & KAFE (GİR)',
      labelBg: '#ea580c',
      lightColor: '#ffcf87',
      porticoStyle: 'striped_awning',
      awningStripeColor: '#ef4444',
      shutterColor: '#16a34a',
      hasFlowerBoxes: true,
      plinthColor: '#d6c4a8'
    });

    // ROOFTOP LANDMARKS: Swaying 3D Neon Pizza Slice Sign + Brick Chimney with Rising Smoke Puffs!
    const signStrutL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.8, 0.14), new THREE.MeshStandardMaterial({ color: '#334155' }));
    signStrutL.position.set(-1.1, 7.5, -5.85);
    const signStrutR = signStrutL.clone();
    signStrutR.position.x = 1.1;
    building.roofGroup.add(signStrutL, signStrutR);

    this.pizzaSignGroup = new THREE.Group();
    this.pizzaSignGroup.position.set(0, 8.9, -5.85);
    const wedge = new THREE.Mesh(
      new THREE.CylinderGeometry(1.95, 1.95, 0.32, 3),
      new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#f59e0b', emissiveIntensity: 0.45, roughness: 0.35 })
    );
    wedge.rotation.set(Math.PI / 2, 0, Math.PI);
    const crust = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.26, 3.3, 12),
      new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.65 })
    );
    crust.rotation.z = Math.PI / 2;
    crust.position.y = 0.98;
    this.pizzaSignGroup.add(wedge, crust);
    const pepMat = new THREE.MeshStandardMaterial({ color: '#dc2626' });
    for (const [px, py] of [[-0.55, 0.35], [0.55, 0.35], [0, -0.2], [-0.35, -0.7], [0.35, -0.7]]) {
      const pep = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 10), pepMat);
      pep.rotation.x = Math.PI / 2;
      pep.position.set(px, py, -0.2);
      this.pizzaSignGroup.add(pep);
    }
    building.roofGroup.add(this.pizzaSignGroup);

    // Brick Chimney aligned above interior oven + 3 animated smoke puffs!
    const chim = new THREE.Mesh(new THREE.BoxGeometry(1.65, 2.8, 1.65), tex.brickRed);
    chim.position.set(-4.5, 7.68, 4.2);
    const chimCap = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.24, 1.95), new THREE.MeshStandardMaterial({ color: '#e2e8f0' }));
    chimCap.position.set(-4.5, 9.15, 4.2);
    building.roofGroup.add(chim, chimCap);
    for (let i = 0; i < 3; i++) {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 10, 8),
        new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.65 })
      );
      puff.position.set(-4.5, 9.8 + i * 0.9, 4.2);
      this.pizzaSmokePuffs.push(puff);
      building.roofGroup.add(puff);
    }

    // STORYBOOK PIZZA CAFE INTERIOR DECOR
    addInteriorWainscoting(root, 15, 12, -1, '#b45309', '#fef3c7', 1.2);
    addAreaRug(root, 0, -3.8, 2.8, 1.7, { base: '#fef3c7', border: '#dc2626', pattern: 'check' });
    addHangingStringLights(building.roofGroup, -7.0, 7.0, -3.6, 4.75, 0.5, 9);
    addHangingStringLights(building.roofGroup, -7.0, 7.0, 1.6, 4.75, 0.48, 9);
    addPottedMonstera(root, -6.5, -5.0, 0.92, '#c2410c');
    addPottedMonstera(root, 6.5, -5.0, 0.92, '#c2410c');
    addWallPoster(root, {
      lx: 0.2, ly: 2.9, lz: 5.7, w: 3.6, h: 1.95, rotY: Math.PI, frameColor: '#78350f', cw: 420, ch: 240,
      draw: (ctx, w, h) => {
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#16a34a';
        ctx.fillRect(0, 0, w / 3, 12);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(w / 3, 0, w / 3, 12);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect((2 * w) / 3, 0, w / 3, 12);
        ctx.fillStyle = '#fde047';
        ctx.font = '700 30px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🍕 PİKO TRATTORIA MENÜ', w / 2, 54);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 22px Nunito, sans-serif';
        ctx.fillText('• Margarita & Sucuklu Pizza — BEDAVA!', w / 2, 112);
        ctx.fillText('• Çilekli & Antep Fıstıklı Gelato 🍦', w / 2, 154);
        ctx.fillText('• Sıcacık Taş Fırın Lezzeti! ✨', w / 2, 196);
      }
    });
    // Pastry Glass Dome Cloche on Counter
    const cakeStand = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.14, 14), new THREE.MeshStandardMaterial({ color: '#d8ae76' }));
    cakeStand.position.set(1.45, 1.26, 2.75);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.4, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.4, roughness: 0.08 })
    );
    dome.position.set(1.45, 1.32, 2.75);
    root.add(cakeStand, dome);

    // --- PIZZA & ICE CREAM CAFE INTERIOR ---
    // 1. Brick Stone Pizza Oven (back-left, +Z is back since facingZ = -1)
    const ovenBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.8, 2.4), tex.brickRed);
    ovenBody.position.set(-4.5, 1.5, 4.2);
    ovenBody.castShadow = true;
    root.add(ovenBody);

    this.pizzaFireMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 1.0, 0.25),
      new THREE.MeshBasicMaterial({ color: '#ff7b00' })
    );
    this.pizzaFireMesh.position.set(-4.5, 1.25, 2.95);
    root.add(this.pizzaFireMesh);

    this.interactables.push({
      id: 'piz_oven',
      buildingId: 'pizza',
      pos: new THREE.Vector3(cx - 4.5, 0.2, cz + 1.6),
      radius: 2.5,
      icon: '🍕',
      label: 'Sıcak Pizza Pişir! (+5 ⭐)',
      ringMesh: this.createStationBeacon(cx - 4.5, cz + 1.6, '#ff8c42')
    });

    // 2. Service Counter + Brass Bell (center-back)
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 1.1, 1.2),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 })
    );
    counter.position.set(0.2, 0.65, 2.8);
    counter.castShadow = true;
    root.add(counter);

    const bell = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#ffd23f', metalness: 0.6, roughness: 0.2 })
    );
    bell.position.set(0.2, 1.22, 2.5);
    root.add(bell);

    this.interactables.push({
      id: 'piz_bell',
      buildingId: 'pizza',
      pos: new THREE.Vector3(cx + 0.2, 0.2, cz + 1.2),
      radius: 2.3,
      icon: '🔔',
      label: 'Servis Zili (Ding!)',
      ringMesh: this.createStationBeacon(cx + 0.2, cz + 1.2, '#ffd23f')
    });

    // 3. Ice Cream & Milkshake Pastel Bar (back-right)
    const iceCounter = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 1.15, 1.3),
      new THREE.MeshStandardMaterial({ color: '#ff8fab', roughness: 0.4 })
    );
    iceCounter.position.set(4.6, 0.68, 3.6);
    root.add(iceCounter);

    const scoopColors = ['#ff5d9e', '#80ed99', '#ffd23f', '#a5d8ff'];
    scoopColors.forEach((sc, i) => {
      const tub = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 10, 10),
        new THREE.MeshStandardMaterial({ color: sc, roughness: 0.35 })
      );
      tub.position.set(3.55 + i * 0.7, 1.35, 3.6);
      root.add(tub);
    });

    this.interactables.push({
      id: 'piz_icecream',
      buildingId: 'pizza',
      pos: new THREE.Vector3(cx + 4.6, 0.2, cz + 1.8),
      radius: 2.4,
      icon: '🍦',
      label: 'Dondurma / Milkshake Al!',
      ringMesh: this.createStationBeacon(cx + 4.6, cz + 1.8, '#ff5d9e')
    });

    // Cozy Diner Tables with Red Checkered Tablecloths & Stools
    const clothCanvas = document.createElement('canvas');
    clothCanvas.width = 128;
    clothCanvas.height = 128;
    const cctx = clothCanvas.getContext('2d')!;
    for (let x = 0; x < 4; x++) {
      for (let y = 0; y < 4; y++) {
        cctx.fillStyle = (x + y) % 2 === 0 ? '#ef4444' : '#ffffff';
        cctx.fillRect(x * 32, y * 32, 32, 32);
      }
    }
    const clothTex = new THREE.CanvasTexture(clothCanvas);
    clothTex.colorSpace = THREE.SRGBColorSpace;
    const clothMat = new THREE.MeshStandardMaterial({ map: clothTex, roughness: 0.65 });
    const seatMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.5 });
    for (const tx of [-4.2, 4.2]) {
      const tbl = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, 0.14, 16), clothMat);
      tbl.position.set(tx, 0.84, -2.5);
      root.add(tbl);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.8, 8), seatMat);
      leg.position.set(tx, 0.4, -2.5);
      root.add(leg);
      for (const sz of [-3.65, -1.35]) {
        const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.46, 12), seatMat);
        stool.position.set(tx, 0.44, sz);
        root.add(stool);
      }
    }
  }

  private drawSchoolBoard(idx: number) {
    if (!this.schoolBoardCtx || !this.schoolBoardTex) return;
    const ctx = this.schoolBoardCtx;
    const lessons = [
      { bg: '#14532d', title: '📚 HOŞ GELDİNİZ — PİKO OKULU!', sub: '2 + 2 = 4  •  ⭐ Yıldız Öğrenci Ol!' },
      { bg: '#1e3a8a', title: '🎨 SANAT & MODA DERSİ', sub: 'Bugün Prenses & Galakxy Kombini Çiziyoruz!' },
      { bg: '#581c87', title: '🧪 ÇILGIN BİLİM DENEYİ', sub: 'Dikkat! Sihirli İksir Köpürüyor! 🫧' },
      { bg: '#991b1b', title: '🔔 TENEFFÜS ZAMANI!!', sub: 'Herkes Bahçeye! (Yaramazlık Yok 😜)' }
    ];
    const l = lessons[idx % lessons.length];
    ctx.fillStyle = l.bg;
    ctx.fillRect(0, 0, 512, 224);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 208);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 28px Fredoka, Nunito, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(l.title, 256, 86);
    ctx.fillStyle = '#fde68a';
    ctx.font = '700 20px Nunito, sans-serif';
    ctx.fillText(l.sub, 256, 148);
    this.schoolBoardTex.needsUpdate = true;
  }

  private buildSchool(cx: number, cz: number) {
    const tex = getTownTextures();
    const { root, building } = this.buildShell({
      id: 'school',
      name: '🏫 Piko Okulu',
      cx,
      cz,
      w: 16,
      d: 12,
      h: 6.2,
      facingZ: 1,
      wallMat: tex.stuccoCream,
      trimColor: '#d97706',
      floorMat: tex.woodFloor,
      label: '🏫 PİKO OKULU (GİR)',
      labelBg: '#d97706',
      lightColor: '#fff6d6',
      porticoStyle: 'arched_pediment',
      shutterColor: '#1e3a8a',
      hasFlowerBoxes: true,
      plinthColor: '#d6cfc2'
    });

    // ROOFTOP LANDMARKS: Pitched Terracotta Hip Roof + Skylight + Ornate Belfry Clock Tower with Ticking Hands & Swinging Bell!
    const hipRoof = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 1.0, 2.15, 4),
      new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.78 })
    );
    hipRoof.rotation.y = Math.PI / 4;
    hipRoof.scale.set(16.8 / Math.SQRT2, 1, 12.8 / Math.SQRT2);
    hipRoof.position.set(0, 8.05, 0);
    building.roofGroup.add(hipRoof);

    const skyPaneL = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.12, 1.6), tex.windowMat);
    skyPaneL.position.set(0, 9.55, -2.15);
    skyPaneL.rotation.x = 0.42;
    const skyPaneR = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.12, 1.6), tex.windowMat);
    skyPaneR.position.set(0, 9.55, -0.85);
    skyPaneR.rotation.x = -0.42;
    building.roofGroup.add(skyPaneL, skyPaneR);

    const tower = new THREE.Mesh(new THREE.BoxGeometry(3.8, 3.1, 3.8), tex.brickRed);
    tower.position.set(0, 10.15, 2.2);
    building.roofGroup.add(tower);
    const clock = new THREE.Mesh(
      new THREE.CylinderGeometry(1.04, 1.04, 0.18, 20),
      new THREE.MeshStandardMaterial({ color: '#ffffff' })
    );
    clock.rotation.x = Math.PI / 2;
    clock.position.set(0, 10.35, 4.16);
    building.roofGroup.add(clock);
    this.schoolClockHand = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.78, 0.06),
      new THREE.MeshStandardMaterial({ color: '#1e293b' })
    );
    this.schoolClockHand.position.set(0, 10.35, 4.28);
    building.roofGroup.add(this.schoolClockHand);

    // Open columned belfry + Swinging Golden Bell + Spire!
    const belfryLedge = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.24, 4.2), new THREE.MeshStandardMaterial({ color: '#ffffff' }));
    belfryLedge.position.set(0, 11.82, 2.2);
    building.roofGroup.add(belfryLedge);
    for (const bx of [-1.35, 1.35]) {
      for (const bz of [-1.35, 1.35]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.45, 8), new THREE.MeshStandardMaterial({ color: '#ffffff' }));
        col.position.set(bx, 12.65, 2.2 + bz);
        building.roofGroup.add(col);
      }
    }
    this.schoolRoofBellMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 0.72, 14),
      new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.65, roughness: 0.25 })
    );
    this.schoolRoofBellMesh.position.set(0, 12.7, 2.2);
    const spire = new THREE.Mesh(
      new THREE.ConeGeometry(2.65, 2.15, 4),
      new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.55 })
    );
    spire.rotation.y = Math.PI / 4;
    spire.position.set(0, 14.38, 2.2);
    building.roofGroup.add(this.schoolRoofBellMesh, spire);

    // STORYBOOK SCHOOL INTERIOR DECOR
    addInteriorWainscoting(root, 16, 12, 1, '#fde68a', '#9a5b25', 1.2);
    addAreaRug(root, 0, 1.9, 3.1, 4.4, { base: '#fef3c7', border: '#f59e0b', pattern: 'stripes' });
    addPottedMonstera(root, -7.0, 5.05, 0.9, '#d97706');
    addPottedMonstera(root, 6.95, 5.05, 0.9, '#3b82f6');
    addWallPoster(root, {
      lx: -7.7, ly: 2.75, lz: 0.25, w: 2.5, h: 1.75, rotY: Math.PI / 2, frameColor: '#f59e0b',
      draw: (ctx, w, h) => {
        ctx.fillStyle = '#fffbeb';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#d97706';
        ctx.font = '700 28px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🔤 PİKO ALFABESİ', w / 2, 46);
        const letters = 'A B C Ç D E F G H I İ J K L M N O Ö P R S Ş T U Ü V Y Z'.split(' ');
        const cols = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#a855f7', '#ec4899'];
        letters.forEach((lt, i) => {
          ctx.fillStyle = cols[i % cols.length];
          ctx.font = '900 26px Fredoka, sans-serif';
          ctx.fillText(lt, 34 + (i % 7) * 52, 96 + Math.floor(i / 7) * 42);
        });
      }
    });
    addWallPoster(root, {
      lx: -7.7, ly: 2.75, lz: 3.35, w: 2.5, h: 1.75, rotY: Math.PI / 2, frameColor: '#1e3a8a', emissiveIntensity: 0.22,
      draw: (ctx, w, h) => {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#fde047';
        ctx.font = '700 24px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🪐 GÜNEŞ SİSTEMİ', w / 2, 38);
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(64, 148, 34, 0, Math.PI * 2);
        ctx.fill();
        const planets: [number, number, string][] = [[130, 12, '#94a3b8'], [172, 16, '#fb923c'], [220, 18, '#38bdf8'], [278, 24, '#f59e0b'], [338, 16, '#a855f7']];
        planets.forEach(([px, r, col]) => {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(px, 148, r, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    });
    // 6 Blue Student Lockers along East Wall + Teacher Bookshelf + Classroom Globe!
    const lockerCols = ['#3b82f6', '#60a5fa', '#38bdf8'];
    for (let i = 0; i < 6; i++) {
      const bay = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 2.22, 0.68),
        new THREE.MeshStandardMaterial({ color: lockerCols[i % 3], roughness: 0.45 })
      );
      bay.position.set(7.45, 1.32, i * 0.72);
      root.add(bay);
    }
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.85, 2.3, 0.56), new THREE.MeshStandardMaterial({ color: '#9a5b25' }));
    shelf.position.set(4.35, 1.36, -5.4);
    root.add(shelf);
    const bkCols = ['#ef4444', '#3b82f6', '#22c55e', '#facc15', '#ec4899', '#a855f7'];
    for (let row = 0; row < 3; row++) {
      for (let b = 0; b < 6; b++) {
        const bk = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.32), new THREE.MeshStandardMaterial({ color: bkCols[(row + b) % 6] }));
        bk.position.set(3.68 + b * 0.26, 0.8 + row * 0.58, -5.24);
        root.add(bk);
      }
    }
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.35 }));
    globe.position.set(-3.45, 1.32, -4.6);
    root.add(globe);

    // 1. Akıllı Tahta (Smart Chalkboard) + Teacher Desk
    const boardFrame = new THREE.Mesh(
      new THREE.BoxGeometry(6.2, 2.6, 0.16),
      new THREE.MeshStandardMaterial({ color: '#9a5b25', roughness: 0.6 })
    );
    boardFrame.position.set(0, 2.4, -5.68);
    root.add(boardFrame);

    this.schoolBoardCanvas = document.createElement('canvas');
    this.schoolBoardCanvas.width = 512;
    this.schoolBoardCanvas.height = 224;
    this.schoolBoardCtx = this.schoolBoardCanvas.getContext('2d')!;
    this.schoolBoardTex = new THREE.CanvasTexture(this.schoolBoardCanvas);
    this.schoolBoardTex.colorSpace = THREE.SRGBColorSpace;
    this.drawSchoolBoard(0);

    const boardFace = new THREE.Mesh(
      new THREE.BoxGeometry(5.8, 2.25, 0.18),
      new THREE.MeshStandardMaterial({ map: this.schoolBoardTex, roughness: 0.4 })
    );
    boardFace.position.set(0, 2.4, -5.60);
    root.add(boardFace);

    const tDesk = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 1.0, 0.9),
      new THREE.MeshStandardMaterial({ color: '#9a5b25', roughness: 0.55 })
    );
    tDesk.position.set(-2.8, 0.6, -4.6);
    root.add(tDesk);
    const apple = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), new THREE.MeshStandardMaterial({ color: '#ef4444' }));
    apple.position.set(-2.2, 1.22, -4.6);
    root.add(apple);

    // 4 Student Desks (2x2 with wide center aisle)
    const deskMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.5 });
    const chairMat = new THREE.MeshStandardMaterial({ color: '#3b82f6', roughness: 0.45 });
    for (const dx of [-4.2, 4.2]) {
      for (const dz of [0.8, 3.3]) {
        const dTop = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 0.85), deskMat);
        dTop.position.set(dx, 0.82, dz);
        root.add(dTop);
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.72, 0.55), new THREE.MeshStandardMaterial({ color: '#475569' }));
        leg.position.set(dx, 0.42, dz);
        root.add(leg);
        const chair = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.68, 0.55), chairMat);
        chair.position.set(dx, 0.46, dz + 0.72);
        root.add(chair);
      }
    }

    // 2. Wall School Bell (Left)
    const bellGroup = new THREE.Group();
    bellGroup.position.set(-7.5, 2.2, -3.4);
    const bellMount = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.65, 0.65), new THREE.MeshStandardMaterial({ color: '#1e293b' }));
    const bellDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 12, 12),
      new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#f59e0b', emissiveIntensity: 0.35, metalness: 0.65 })
    );
    bellDome.position.x = 0.18;
    bellGroup.add(bellMount, bellDome);
    this.schoolBellMesh = bellGroup;
    root.add(bellGroup);

    // 3. Yaramazlık Şakası Red Pedestal Button (Right)
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 1.0, 14), new THREE.MeshStandardMaterial({ color: '#1e293b' }));
    ped.position.set(6.4, 0.62, -4.4);
    root.add(ped);
    this.schoolPrankMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 14, 10),
      new THREE.MeshStandardMaterial({ color: '#ff2a6d', emissive: '#ff2a6d', emissiveIntensity: 0.45 })
    );
    this.schoolPrankMesh.scale.set(1, 0.65, 1);
    this.schoolPrankMesh.position.set(6.4, 1.18, -4.4);
    root.add(this.schoolPrankMesh);

    this.interactables.push(
      {
        id: 'sch_board',
        buildingId: 'school',
        pos: new THREE.Vector3(cx, 0.2, cz - 3.4),
        radius: 2.4,
        icon: '👩‍🏫',
        label: 'Akıllı Tahta & Ders Başlat (+5 ⭐)',
        ringMesh: this.createStationBeacon(cx, cz - 3.4, '#4cd97b')
      },
      {
        id: 'sch_bell',
        buildingId: 'school',
        pos: new THREE.Vector3(cx - 5.6, 0.2, cz - 3.4),
        radius: 2.3,
        icon: '🔔',
        label: 'Okul Zili & Teneffüs!',
        ringMesh: this.createStationBeacon(cx - 5.6, cz - 3.4, '#fbbf24')
      },
      {
        id: 'sch_prank',
        buildingId: 'school',
        pos: new THREE.Vector3(cx + 5.6, 0.2, cz - 3.4),
        radius: 2.3,
        icon: '🤡',
        label: 'Yaramazlık Şakası!',
        ringMesh: this.createStationBeacon(cx + 5.6, cz - 3.4, '#ff2a6d')
      }
    );
  }

  private buildMiniMarket(cx: number, cz: number) {
    const tex = getTownTextures();
    const { root, building } = this.buildShell({
      id: 'market',
      name: '🛒 Mini Market & Fırın',
      cx,
      cz,
      w: 16,
      d: 12,
      h: 5.6,
      facingZ: -1,
      wallMat: tex.stuccoWhite,
      trimColor: '#10b981',
      floorMat: tex.hospitalTile,
      label: '🛒 MİNİ MARKET & FIRIN (GİR)',
      labelBg: '#10b981',
      lightColor: '#fff3d6',
      porticoStyle: 'striped_awning',
      awningStripeColor: '#10b981',
      shutterColor: '#10b981',
      hasFlowerBoxes: true,
      plinthColor: '#cbd5e1'
    });

    // ROOFTOP LANDMARKS: Giant Rotating Sprinkled Donut + Festive Bunting Flags + Bakery Chimney!
    const dPed = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.6, 0.72, 16), new THREE.MeshStandardMaterial({ color: '#fef3c7' }));
    dPed.position.set(3.8, 6.76, -3.2);
    building.roofGroup.add(dPed);
    this.marketDonutGroup = new THREE.Group();
    this.marketDonutGroup.position.set(3.8, 8.5, -3.2);
    const donutBase = new THREE.Mesh(
      new THREE.TorusGeometry(1.32, 0.54, 14, 24),
      new THREE.MeshStandardMaterial({ color: '#e6a15c', roughness: 0.62 })
    );
    const donutIcingF = new THREE.Mesh(
      new THREE.TorusGeometry(1.34, 0.45, 12, 24),
      new THREE.MeshStandardMaterial({ color: '#ff5d9e', roughness: 0.22 })
    );
    donutIcingF.position.set(0, 0.06, -0.1);
    const donutIcingB = donutIcingF.clone();
    donutIcingB.position.z = 0.1;
    this.marketDonutGroup.add(donutBase, donutIcingF, donutIcingB);
    const spCols = ['#facc15', '#38bdf8', '#ffffff', '#4cd97b', '#a855f7'];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, 0.08), new THREE.MeshStandardMaterial({ color: spCols[i % 5] }));
      sp.position.set(Math.cos(a) * 1.34, Math.sin(a) * 1.34 + 0.06, i % 2 === 0 ? -0.52 : 0.52);
      sp.rotation.z = a + 0.6;
      this.marketDonutGroup.add(sp);
    }
    building.roofGroup.add(this.marketDonutGroup);

    // Festive Rooftop Bunting Pennants + Bakery Chimney
    addPennantBunting(building.roofGroup, -7.5, 7.5, -5.95, 8.45, 0.55, 14);
    const mChim = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.9, 1.25), tex.brickRed);
    mChim.position.set(4.8, 7.35, 4.3);
    building.roofGroup.add(mChim);

    // STORYBOOK MINI MARKET INTERIOR DECOR
    addInteriorWainscoting(root, 16, 12, -1, '#d1fae5', '#10b981', 1.15);
    addAreaRug(root, 0, -4.2, 2.9, 1.6, { base: '#ecfdf5', border: '#10b981', pattern: 'stripes' });
    addPennantBunting(building.roofGroup, -7.3, 7.3, -2.0, 4.75, 0.36, 12);
    addPottedMonstera(root, -7.05, -5.0, 0.9, '#10b981');
    addPottedMonstera(root, 2.35, 5.1, 0.9, '#10b981');
    addWallPoster(root, {
      lx: 0.25, ly: 3.25, lz: 5.7, w: 3.8, h: 1.45, rotY: Math.PI, frameColor: '#ef4444', cw: 420, ch: 180,
      draw: (ctx, w, h) => {
        ctx.fillStyle = '#facc15';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#dc2626';
        ctx.font = '900 38px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('💥 SÜPER İNDİRİM! %50 💥', w / 2, 74);
        ctx.fillStyle = '#1e293b';
        ctx.font = '700 22px Nunito, sans-serif';
        ctx.fillText('🍩 Taze Donut • 🥤 Soğuk İçecek • 🍔 Tepsi', w / 2, 134);
      }
    });
    // Stocked Multi-Tier Grocery Display Shelf flush against Back-Center Wall (opens wide welcoming central shopping aisle!)
    const gondola = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.75, 0.95), new THREE.MeshStandardMaterial({ color: '#10b981' }));
    gondola.position.set(-0.1, 1.08, 5.05);
    root.add(gondola);
    const gCols = ['#ef4444', '#facc15', '#38bdf8', '#ec4899', '#a855f7', '#fb923c'];
    for (let s = 0; s < 3; s++) {
      for (let k = 0; k < 6; k++) {
        const item = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.28, 0.22),
          new THREE.MeshStandardMaterial({ color: gCols[(s * 2 + k) % 6] })
        );
        item.position.set(-1.25 + k * 0.46, 0.65 + s * 0.48, 4.56);
        root.add(item);
      }
    }
    const cooler = new THREE.Mesh(new THREE.BoxGeometry(0.92, 2.45, 3.4), new THREE.MeshStandardMaterial({ color: '#ffffff' }));
    cooler.position.set(7.28, 1.44, -3.05);
    const coolGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 2.0, 3.05),
      new THREE.MeshStandardMaterial({ color: '#bae6fd', emissive: '#38bdf8', emissiveIntensity: 0.75 })
    );
    coolGlow.position.set(6.79, 1.44, -3.05);
    const coolGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 2.1, 3.1),
      new THREE.MeshStandardMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.32, roughness: 0.08 })
    );
    coolGlass.position.set(6.73, 1.44, -3.05);
    root.add(cooler, coolGlow, coolGlass);

    // 1. Süpermarket Kasası (Front-Left)
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.05, 3.4),
      new THREE.MeshStandardMaterial({ color: '#10b981', roughness: 0.4 })
    );
    counter.position.set(-5.2, 0.62, -2.6);
    root.add(counter);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.08, 2.2), new THREE.MeshStandardMaterial({ color: '#1e293b' }));
    belt.position.set(-5.2, 1.18, -3.0);
    root.add(belt);
    this.marketRegisterMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.48, 0.55),
      new THREE.MeshStandardMaterial({ color: '#34d399', emissive: '#10b981', emissiveIntensity: 0.4 })
    );
    this.marketRegisterMesh.position.set(-5.2, 1.42, -1.5);
    root.add(this.marketRegisterMesh);

    // 2. Çılgın Fırıncı Donut Fırını (Back-Right)
    const oven = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.7, 2.2), tex.brickRed);
    oven.position.set(4.8, 1.45, 4.3);
    root.add(oven);
    this.marketOvenGlowMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 0.95, 0.2),
      new THREE.MeshStandardMaterial({ color: '#ff8c42', emissive: '#ff5500', emissiveIntensity: 0.9 })
    );
    this.marketOvenGlowMesh.position.set(4.8, 1.35, 3.15);
    root.add(this.marketOvenGlowMesh);
    const display = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 1.05, 1.1),
      new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.45 })
    );
    display.position.set(4.8, 0.62, 1.8);
    root.add(display);
    const donutCols = ['#ff5d9e', '#38bdf8', '#facc15', '#a855f7'];
    donutCols.forEach((dc, i) => {
      const d = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.075, 8, 16), new THREE.MeshStandardMaterial({ color: dc }));
      d.rotation.x = Math.PI / 2;
      d.position.set(3.75 + i * 0.7, 1.24, 1.8);
      root.add(d);
    });

    // 3. Alışveriş Rafı & Fast-Food Tepsisi (Back-Left)
    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 2.4, 1.1),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 })
    );
    shelf.position.set(-4.4, 1.3, 4.9);
    root.add(shelf);
    const snackCols = ['#ef4444', '#facc15', '#38bdf8', '#4cd97b', '#ec4899', '#a855f7'];
    snackCols.forEach((sc, i) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.42), new THREE.MeshStandardMaterial({ color: sc }));
      box.position.set(-6.0 + i * 0.64, 1.85, 4.5);
      root.add(box);
    });
    const trayCounter = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.95, 1.0),
      new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.4 })
    );
    trayCounter.position.set(-4.4, 0.58, 3.6);
    root.add(trayCounter);

    this.interactables.push(
      {
        id: 'mkt_cashier',
        buildingId: 'market',
        pos: new THREE.Vector3(cx - 3.1, 0.2, cz - 2.6),
        radius: 2.6,
        icon: '💳',
        label: 'Süpermarket Kasası & Ödeme (+5 ⭐)',
        ringMesh: this.createStationBeacon(cx - 3.1, cz - 2.6, '#10b981')
      },
      {
        id: 'mkt_bakery',
        buildingId: 'market',
        pos: new THREE.Vector3(cx + 4.6, 0.2, cz + 0.2),
        radius: 2.6,
        icon: '🍩',
        label: 'Çılgın Fırıncı Donut Fırını (+5 ⭐)',
        ringMesh: this.createStationBeacon(cx + 4.6, cz + 0.2, '#ff5d9e')
      },
      {
        id: 'mkt_shelf',
        buildingId: 'market',
        pos: new THREE.Vector3(cx - 4.4, 0.2, cz + 2.2),
        radius: 2.5,
        icon: '🍔',
        label: 'Fast-Food Tepsisi & Atıştırmalık Al!',
        ringMesh: this.createStationBeacon(cx - 4.4, cz + 2.2, '#f59e0b')
      }
    );
  }

  public triggerSchoolLesson(): string {
    this.schoolLessonIdx = (this.schoolLessonIdx + 1) % 4;
    this.drawSchoolBoard(this.schoolLessonIdx);
    const names = ['Matematik & Hoş Geldiniz', 'Sanat & Moda Dersi', 'Çılgın Bilim Deneyi', 'Teneffüs Zamanı!'];
    return names[this.schoolLessonIdx];
  }

  public triggerSchoolBell() {
    this.schoolBellUntil = performance.now() + 3500;
  }

  public triggerSchoolPrank() {
    this.schoolPrankUntil = performance.now() + 3000;
  }

  public triggerMarketRegister() {
    this.marketRegisterUntil = performance.now() + 2500;
  }

  public triggerDonutOven() {
    this.marketOvenUntil = performance.now() + 3200;
  }

  public triggerXrayFx() {
    this.xrayUntil = performance.now() + 3000;
  }

  public triggerHospitalAlarm() {
    this.hospAlarmUntil = performance.now() + 4000;
  }

  public triggerPoliceSiren() {
    this.policeSirenBoostUntil = performance.now() + 5000;
  }

  public toggleJailGate(): boolean {
    this.jailGateOpen = !this.jailGateOpen;
    return this.jailGateOpen;
  }

  public addExteriorWall(box: WallAABB) {
    this.exteriorWalls.push(box);
  }

  public addExteriorCircle(circle: CircleCollider) {
    this.exteriorCircles.push(circle);
  }

  public resolveExteriorCollisions(pos: THREE.Vector3, radius = 0.52) {
    for (const w of this.exteriorWalls) {
      this.pushOutAABB(pos, w, radius);
    }
    for (const c of this.exteriorCircles) {
      this.pushOutCircle(pos, c, radius);
    }
  }

  // Axis-separated sliding circle-vs-AABB wall collision so player glides smoothly along walls!
  public resolveWallCollisions(pos: THREE.Vector3, radius = 0.52) {
    for (const b of this.buildings) {
      for (const w of b.walls) {
        this.pushOutAABB(pos, w, radius);
      }
      // If Police jail gate is CLOSED, block entering the cell through front gate
      if (b.id === 'police' && !this.jailGateOpen) {
        const gateBox: WallAABB = {
          minX: 28 + 1.3,
          maxX: 28 + 5.0,
          minZ: -28 - 2.05,
          maxZ: -28 - 1.55
        };
        this.pushOutAABB(pos, gateBox, radius);
      }
    }
    this.resolveExteriorCollisions(pos, radius);
  }

  private pushOutCircle(pos: THREE.Vector3, circle: CircleCollider, radius: number) {
    const dx = pos.x - circle.x;
    const dz = pos.z - circle.z;
    const minDist = circle.radius + radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const scale = minDist / dist;
        pos.x = circle.x + dx * scale;
        pos.z = circle.z + dz * scale;
      } else {
        pos.z = circle.z + minDist;
      }
    }
  }

  private pushOutAABB(pos: THREE.Vector3, box: WallAABB, radius: number) {
    const closestX = Math.max(box.minX, Math.min(pos.x, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(pos.z, box.maxZ));
    const dx = pos.x - closestX;
    const dz = pos.z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const overlap = radius - dist;
        pos.x += (dx / dist) * overlap;
        pos.z += (dz / dist) * overlap;
      } else {
        pos.z += radius;
      }
    }
  }

  public getNearestInteractable(playerPos: THREE.Vector3): InteractableStation | null {
    let best: InteractableStation | null = null;
    let bestDist = Infinity;
    for (const st of this.interactables) {
      const d = Math.hypot(playerPos.x - st.pos.x, playerPos.z - st.pos.z);
      if (d <= st.radius && d < bestDist) {
        best = st;
        bestDist = d;
      }
    }
    return best;
  }

  public update(dt: number, playerPos: THREE.Vector3, nightFactor: number) {
    this.animTime += dt;
    const now = performance.now();

    let inside: EnterableBuilding | null = null;

    for (const b of this.buildings) {
      // Automatic sliding glass doors when player approaches (< 3.8m)
      const doorDist = Math.hypot(playerPos.x - b.doorPos.x, playerPos.z - b.doorPos.z);
      const targetOpen = doorDist < 3.8 ? 1 : 0;
      b.openT += (targetOpen - b.openT) * Math.min(1, dt * 8);
      b.doorLeft.position.x = b.doorBaseLeftX - b.openT * 1.45;
      b.doorRight.position.x = b.doorBaseRightX + b.openT * 1.45;

      // 0.4m doorway hysteresis margin (matches houses.ts) prevents rapid roof cutaway flicker!
      const margin = b.isInside ? 0.25 : -0.15;
      const isInside =
        playerPos.x > b.interiorMinX - margin &&
        playerPos.x < b.interiorMaxX + margin &&
        playerPos.z > b.interiorMinZ - margin &&
        playerPos.z < b.interiorMaxZ + margin;
      b.isInside = isInside;

      if (isInside) inside = b;

      // Smooth Roof Cutaway!
      b.roofGroup.visible = !isInside;

      // Interior PointLight glows brightly when inside (or warm glimpse at night)
      const targetLight = isInside ? 2.6 : nightFactor * 0.7;
      b.interiorLight.intensity += (targetLight - b.interiorLight.intensity) * Math.min(1, dt * 8);
    }

    this.activeBuildingId = inside ? inside.id : null;
    this.activeBuildingName = inside ? inside.name : '';

    // Animate glowing ground beacons on all interactable stations
    for (const st of this.interactables) {
      const pulse = 1 + Math.sin(this.animTime * 4.2 + st.pos.x) * 0.1;
      st.ringMesh.scale.setScalar(pulse);
    }

    // Animate Jail Gate slide
    if (this.jailGateMesh) {
      const targetX = this.jailGateOpen ? this.jailGateBaseX + 2.8 : this.jailGateBaseX;
      this.jailGateMesh.position.x += (targetX - this.jailGateMesh.position.x) * Math.min(1, dt * 7);
    }

    // Animate Police Rooftop Siren Flash
    if (this.policeSirenRed && this.policeSirenBlue) {
      const speed = now < this.policeSirenBoostUntil ? 14 : 4;
      const flip = Math.floor(this.animTime * speed) % 2 === 0;
      (this.policeSirenRed.material as THREE.MeshBasicMaterial).color.set(flip ? '#ff1e42' : '#4a1220');
      (this.policeSirenBlue.material as THREE.MeshBasicMaterial).color.set(flip ? '#10214a' : '#2563eb');
    }

    // Animate Hospital Emergency Bell Flash
    if (this.hospAlarmMesh) {
      const active = now < this.hospAlarmUntil;
      const mat = this.hospAlarmMesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = active ? (Math.sin(this.animTime * 18) > 0 ? 1.8 : 0.2) : 0.3;
    }

    // Animate X-Ray Scan Beam
    if (this.xrayBeamMesh) {
      const active = now < this.xrayUntil;
      const mat = this.xrayBeamMesh.material as THREE.MeshBasicMaterial;
      mat.opacity = active ? 0.35 + Math.sin(this.animTime * 16) * 0.15 : 0;
      this.xrayBeamMesh.rotation.y += dt * 4;
    }

    // Flicker Pizza Oven Fire
    if (this.pizzaFireMesh) {
      const flick = Math.sin(this.animTime * 11) * 0.08;
      this.pizzaFireMesh.scale.set(1 + flick, 1 - flick, 1);
    }

    // Animate exterior sconces & animated rooftop storytelling landmarks!
    this.sconceGlowMat.emissiveIntensity = 0.35 + nightFactor * 1.45;
    this.sconceHaloMat.opacity = 0.05 + nightFactor * 0.24;

    if (this.hospRoofBeaconMesh) {
      const boost = now < this.hospAlarmUntil ? 12 : 3;
      const mat = this.hospRoofBeaconMesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = Math.sin(this.animTime * boost) > 0 ? 1.8 : 0.35;
    }
    if (this.policeRadarGroup) {
      this.policeRadarGroup.rotation.y += dt * 1.4;
    }
    if (this.pizzaSignGroup) {
      this.pizzaSignGroup.rotation.z = Math.sin(this.animTime * 1.6) * 0.045;
    }
    for (let i = 0; i < this.pizzaSmokePuffs.length; i++) {
      const puff = this.pizzaSmokePuffs[i];
      const phase = (this.animTime * 0.38 + i / 3) % 1;
      puff.position.y = 9.75 + phase * 2.8;
      puff.position.x = -4.5 + Math.sin(this.animTime * 1.4 + i) * 0.28 * phase;
      puff.scale.setScalar(0.65 + phase * 1.1);
      (puff.material as THREE.MeshBasicMaterial).opacity = (1 - phase) * 0.58;
    }
    if (this.schoolClockHand) {
      this.schoolClockHand.rotation.z -= dt * 0.25;
    }
    if (this.schoolRoofBellMesh) {
      this.schoolRoofBellMesh.rotation.z = now < this.schoolBellUntil ? Math.sin(this.animTime * 22) * 0.4 : 0;
    }
    if (this.marketDonutGroup) {
      this.marketDonutGroup.rotation.y += dt * 0.65;
    }

    // Animate School Bell & Prank Button
    if (this.schoolBellMesh) {
      this.schoolBellMesh.rotation.z = now < this.schoolBellUntil ? Math.sin(this.animTime * 28) * 0.35 : 0;
    }
    if (this.schoolPrankMesh) {
      const mat = this.schoolPrankMesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = now < this.schoolPrankUntil ? 1.8 : 0.45;
    }
    if (this.marketRegisterMesh) {
      const mat = this.marketRegisterMesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = now < this.marketRegisterUntil ? 1.9 : 0.4;
    }
    if (this.marketOvenGlowMesh) {
      const mat = this.marketOvenGlowMesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = now < this.marketOvenUntil ? 2.2 : 0.9 + Math.sin(this.animTime * 8) * 0.2;
    }
  }
}
