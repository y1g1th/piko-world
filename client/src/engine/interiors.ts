import * as THREE from 'three';
import { getTownTextures } from './textures';

export interface WallAABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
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
  roofGroup: THREE.Group;
  interiorLight: THREE.PointLight;
}

export class InteriorSystem {
  public readonly group = new THREE.Group();
  public readonly buildings: EnterableBuilding[] = [];
  public readonly interactables: InteractableStation[] = [];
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
  }): { root: THREE.Group; building: EnterableBuilding } {
    const tex = getTownTextures();
    const root = new THREE.Group();
    root.position.set(opts.cx, 0, opts.cz);
    this.group.add(root);

    const hw = opts.w / 2;
    const hd = opts.d / 2;
    const wallT = 0.45;
    const doorHalf = 1.75; // Wide 3.5m welcoming sliding double doors!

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

    // Back Wall (opposite entrance)
    const backZ = -opts.facingZ * hd;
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

    // Front Wall split left & right around the automatic sliding doorway!
    const frontZ = opts.facingZ * hd;
    const sideSpan = hw - doorHalf;
    const frontLeft = new THREE.Mesh(new THREE.BoxGeometry(sideSpan, opts.h, wallT), opts.wallMat);
    frontLeft.position.set(-doorHalf - sideSpan / 2, opts.h / 2 + 0.15, frontZ);
    frontLeft.castShadow = true;
    frontLeft.receiveShadow = true;
    root.add(frontLeft);

    const frontRight = new THREE.Mesh(new THREE.BoxGeometry(sideSpan, opts.h, wallT), opts.wallMat);
    frontRight.position.set(doorHalf + sideSpan / 2, opts.h / 2 + 0.15, frontZ);
    frontRight.castShadow = true;
    frontRight.receiveShadow = true;
    root.add(frontRight);

    // Corner Architectural Pilasters (breaks flat box silhouette!)
    for (const px of [-hw, hw]) {
      for (const pz of [-hd, hd]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.68, opts.h + 0.2, 0.68), pilasterMat);
        pil.position.set(px, opts.h / 2 + 0.15, pz);
        root.add(pil);
      }
    }

    // Large Glowing Mullioned Windows on Front Side Panels
    const winZ = frontZ + opts.facingZ * 0.26;
    for (const side of [-1, 1]) {
      const wx = side * (doorHalf + sideSpan / 2);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(sideSpan * 0.72 + 0.24, 2.5, 0.12), pilasterMat);
      frame.position.set(wx, 2.6, winZ - opts.facingZ * 0.04);
      root.add(frame);

      const glass = new THREE.Mesh(new THREE.BoxGeometry(sideSpan * 0.72, 2.25, 0.12), tex.windowMat);
      glass.position.set(wx, 2.6, winZ);
      root.add(glass);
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

    // Roof + Upper Door Header + Overhanging Eave Trim (grouped in roofGroup for instant smooth cutaway!)
    const roofGroup = new THREE.Group();
    const headerH = opts.h - 3.3;
    if (headerH > 0.2) {
      const header = new THREE.Mesh(new THREE.BoxGeometry(doorHalf * 2 + 0.2, headerH, wallT), opts.wallMat);
      header.position.set(0, 3.3 + headerH / 2 + 0.15, frontZ);
      roofGroup.add(header);
    }

    const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(opts.w + 0.6, 0.4, opts.d + 0.6), opts.wallMat);
    roofSlab.position.y = opts.h + 0.3;
    roofSlab.castShadow = true;
    roofGroup.add(roofSlab);

    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(opts.w + 1.1, 0.55, opts.d + 1.1), trimMat);
    roofTrim.position.y = opts.h + 0.65;
    roofTrim.castShadow = true;
    roofGroup.add(roofTrim);

    const banner = this.createSignBanner(opts.label, opts.labelBg);
    banner.position.set(0, opts.h - 0.25, frontZ + opts.facingZ * 0.35);
    if (opts.facingZ === -1) banner.rotation.y = Math.PI;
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
      lightColor: '#e8f6ff'
    });

    // Red Cross Roof Emblem & Emergency Entrance Canopy
    const redMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 0.25 });
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2.1, 0.2), redMat);
    vBar.position.set(0, 7.2, 6.2);
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.7, 0.2), redMat);
    hBar.position.set(0, 7.2, 6.2);
    building.roofGroup.add(vBar, hBar);

    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.3, 2.8),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.5 })
    );
    canopy.position.set(0, 3.6, 7.4);
    building.roofGroup.add(canopy);

    // --- HOSPITAL INTERIOR FURNISHINGS ---
    // 1. Reception Desk (front-left) + Glowing Monitor + Emergency Bell
    const deskMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
    const mintMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.45 });
    const desk = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.1, 1.2), deskMat);
    desk.position.set(-4.5, 0.65, 2.5);
    desk.castShadow = true;
    root.add(desk);

    const monitor = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.65, 0.12),
      new THREE.MeshStandardMaterial({ color: '#0ea5e9', emissive: '#0284c7', emissiveIntensity: 0.5 })
    );
    monitor.position.set(-4.5, 1.55, 2.3);
    root.add(monitor);

    this.hospAlarmMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 12, 12),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.3 })
    );
    this.hospAlarmMesh.position.set(-3.1, 1.4, 2.5);
    root.add(this.hospAlarmMesh);

    this.interactables.push({
      id: 'hosp_bell',
      buildingId: 'hospital',
      pos: new THREE.Vector3(cx - 3.1, 0.2, cz + 3.8),
      radius: 2.3,
      icon: '🚨',
      label: 'Acil Doktor Zili!',
      ringMesh: this.createStationBeacon(cx - 3.1, cz + 3.8, '#38bdf8')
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
      pos: new THREE.Vector3(cx + 4.0, 0.2, cz - 1.2),
      radius: 2.6,
      icon: '🛏️',
      label: 'Yat & İyileş (+5 ⭐)',
      ringMesh: this.createStationBeacon(cx + 4.0, cz - 1.2, '#4cd97b')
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
      radius: 2.4,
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
      lightColor: '#dce9ff'
    });

    // Rooftop Red & Blue Siren Beacons
    this.policeSirenRed = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.55, 0.65),
      new THREE.MeshBasicMaterial({ color: '#ff2a4b' })
    );
    this.policeSirenRed.position.set(-1.2, 6.95, 5.5);
    this.policeSirenBlue = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.55, 0.65),
      new THREE.MeshBasicMaterial({ color: '#2563eb' })
    );
    this.policeSirenBlue.position.set(1.2, 6.95, 5.5);
    building.roofGroup.add(this.policeSirenRed, this.policeSirenBlue);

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

    // 3. Iron-Bar Jail Cell (back-right) with interactive sliding gate + Secret Escape Trampoline!
    const barMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.5, roughness: 0.35 });
    // Fixed divider wall between cells & lobby
    for (let i = 0; i < 6; i++) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.6, 8), barMat);
      bar.position.set(1.2, 2.0, -5.4 + i * 0.65);
      root.add(bar);
    }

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
      lightColor: '#ffcf87'
    });

    // Classic Red & White Striped Cafe Awning on Entrance
    for (let i = -3; i <= 3; i++) {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 0.22, 2.3),
        new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? '#ef4444' : '#ffffff', roughness: 0.6 })
      );
      stripe.position.set(i * 1.5, 3.6, -6.9);
      stripe.rotation.x = 0.24;
      building.roofGroup.add(stripe);
    }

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

    // Cozy Diner Tables & Booths inside
    const tableMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45 });
    const seatMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.55 });
    for (const tx of [-4.2, 4.2]) {
      const tbl = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.12, 16), tableMat);
      tbl.position.set(tx, 0.82, -2.5);
      root.add(tbl);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.8, 8), seatMat);
      leg.position.set(tx, 0.4, -2.5);
      root.add(leg);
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
      lightColor: '#fff6d6'
    });

    // Rooftop Brick Clock Tower + Golden School Bell (attached to roofGroup for clean cutaway!)
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3.8, 3.0, 3.8), tex.brickRed);
    tower.position.set(0, 8.2, 2.2);
    building.roofGroup.add(tower);
    const clock = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 0.16, 18),
      new THREE.MeshStandardMaterial({ color: '#ffffff' })
    );
    clock.rotation.x = Math.PI / 2;
    clock.position.set(0, 8.4, 4.15);
    building.roofGroup.add(clock);
    const roofBell = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 0.65, 14),
      new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.6, roughness: 0.25 })
    );
    roofBell.position.set(0, 10.0, 2.2);
    building.roofGroup.add(roofBell);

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
      lightColor: '#fff3d6'
    });

    // Striped Mint/White Awning + Giant Frosted Rooftop Donut!
    for (let i = 0; i < 7; i++) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, 0.14, 1.8),
        new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? '#10b981' : '#ffffff' })
      );
      strip.position.set(-6.3 + i * 2.1, 3.6, -6.9);
      strip.rotation.x = 0.24;
      building.roofGroup.add(strip);
    }
    const donutBase = new THREE.Mesh(
      new THREE.TorusGeometry(1.1, 0.44, 14, 24),
      new THREE.MeshStandardMaterial({ color: '#e6a15c', roughness: 0.65 })
    );
    donutBase.position.set(4.2, 7.1, -4.8);
    const donutIcing = new THREE.Mesh(
      new THREE.TorusGeometry(1.12, 0.34, 12, 22),
      new THREE.MeshStandardMaterial({ color: '#ff5d9e', roughness: 0.32 })
    );
    donutIcing.position.set(4.2, 7.22, -4.8);
    building.roofGroup.add(donutBase, donutIcing);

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
        pos: new THREE.Vector3(cx - 3.4, 0.2, cz - 2.6),
        radius: 2.3,
        icon: '💳',
        label: 'Süpermarket Kasası & Ödeme (+5 ⭐)',
        ringMesh: this.createStationBeacon(cx - 3.4, cz - 2.6, '#10b981')
      },
      {
        id: 'mkt_bakery',
        buildingId: 'market',
        pos: new THREE.Vector3(cx + 4.6, 0.2, cz + 0.2),
        radius: 2.4,
        icon: '🍩',
        label: 'Çılgın Fırıncı Donut Fırını (+5 ⭐)',
        ringMesh: this.createStationBeacon(cx + 4.6, cz + 0.2, '#ff5d9e')
      },
      {
        id: 'mkt_shelf',
        buildingId: 'market',
        pos: new THREE.Vector3(cx - 4.4, 0.2, cz + 2.2),
        radius: 2.3,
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

      const isInside =
        playerPos.x > b.interiorMinX &&
        playerPos.x < b.interiorMaxX &&
        playerPos.z > b.interiorMinZ &&
        playerPos.z < b.interiorMaxZ;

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
