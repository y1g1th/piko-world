import * as THREE from 'three';

/**
 * Kübra Nisa's Iconic 2-Story Gold Luxury Mansion (Altın Malikâne 2K)
 * Built in Blender local coords (bx, by, bz) mapped to glTF/Three.js (gx=bx, gy=bz, gz=-by)
 * so 100% of houses.ts walls, walkable stairs, cutaway prefixes, and 12 interactive stations match!
 */
export function buildGoldMansionTemplate(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'GoldMansionRoot';

  const makeMat = (
    name: string,
    color: string,
    rough = 0.4,
    metal = 0.0,
    emissive?: string,
    emissiveIntensity = 0,
    alpha = 1
  ) => {
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness: rough,
      metalness: metal,
      transparent: alpha < 1,
      opacity: alpha,
      depthWrite: alpha >= 1
    });
    m.name = name;
    if (emissive) {
      m.emissive = new THREE.Color(emissive);
      m.emissiveIntensity = emissiveIntensity;
    }
    return m;
  };

  const mCream = makeMat('Mat_CreamMarble', '#fff9f0', 0.30);
  const mGold = makeMat('Mat_GoldMetal', '#ffd24c', 0.24, 0.42, '#f59e0b', 0.22);
  const mGoldLt = makeMat('Mat_GoldSatin', '#ffe484', 0.28, 0.30, '#fbbf24', 0.16);
  const mCarpet = makeMat('Mat_RoyalRed', '#d61f3a', 0.68);
  const mWood = makeMat('Mat_Parquet', '#d8ae76', 0.48);
  const mMahog = makeMat('Mat_Mahogany', '#63301b', 0.52);
  const mPink = makeMat('Mat_PastelPink', '#ffb8dc', 0.52);
  const mHotPink = makeMat('Mat_HotPink', '#ff5da2', 0.38);
  const mWhite = makeMat('Mat_WhiteGloss', '#fafcff', 0.28);
  const mDark = makeMat('Mat_DarkSlate', '#222838', 0.42);
  const mGlass = makeMat('Mat_GlassRail_Gold', '#bfeaff', 0.08, 0.1, undefined, 0, 0.38);
  const mWinGlass = makeMat('Mat_WindowGlass_Sky', '#7dd3fc', 0.06, 0.15, '#bae6fd', 0.32, 0.88);
  const mPool = makeMat('Mat_Pool_Aqua', '#2fd2fa', 0.1, 0.05, '#147294', 0.35, 0.82);
  const mGlow = makeMat('Mat_Glow_Warm', '#ffeaad', 0.25, 0, '#ffd873', 1.2);
  const mFire = makeMat('Mat_Glow_Fire', '#ff7a14', 0.3, 0, '#ff6d0a', 2.0);
  const mRgb = makeMat('Mat_LED_RGBStrip', '#b833ff', 0.2, 0, '#c040ff', 1.8);
  const mDiamond = makeMat('Mat_Glow_Diamond', '#38f0ff', 0.08, 0.2, '#22d3ee', 1.5);
  const mCyan = makeMat('Mat_SlideAqua', '#24c8f2', 0.22);
  const mLedRed = makeMat('Mat_LED_CCTVRed', '#ff2638', 0.2, 0, '#ff2638', 2.2);
  const mNavy = makeMat('Mat_NavyEnamel', '#1a2556', 0.28);
  const rainCols = ['#ff4073', '#ffbf26', '#38eb8c', '#33c7ff', '#b85cff'];
  const mRain = rainCols.map((c, i) => makeMat(`Mat_LED_Rain${i}`, c, 0.25, 0, c, 1.15));

  // Blender (bx, by, bz) -> Three.js local (bx, bz, -by)
  const bPos = (bx: number, by: number, bz: number): [number, number, number] => [bx, bz, -by];

  const addBox = (
    name: string,
    bx: number,
    by: number,
    bz: number,
    sx: number,
    sy: number,
    sz: number,
    mat: THREE.Material,
    parent: THREE.Object3D = root,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sz, sy), mat);
    m.name = name;
    m.position.set(...bPos(bx, by, bz));
    m.rotation.set(rx, rz, -ry);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  const addCyl = (
    name: string,
    bx: number,
    by: number,
    bz: number,
    r: number,
    h: number,
    mat: THREE.Material,
    seg = 12,
    parent: THREE.Object3D = root
  ) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
    m.name = name;
    m.position.set(...bPos(bx, by, bz));
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  const addSph = (
    name: string,
    bx: number,
    by: number,
    bz: number,
    r: number,
    mat: THREE.Material,
    scale: [number, number, number] = [1, 1, 1],
    parent: THREE.Object3D = root
  ) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat);
    m.name = name;
    m.position.set(...bPos(bx, by, bz));
    m.scale.set(scale[0], scale[2], scale[1]);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  // Reusable Gold Mansion Interior Decor Helpers!
  const addChandelier = (prefix: string, bx: number, by: number, ceilBz: number, scale = 1.0) => {
    const cg = new THREE.Group();
    cg.name = `${prefix}Group`;
    cg.position.set(...bPos(bx, by, ceilBz));
    cg.scale.setScalar(scale);
    const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.28, 0.08, 12), mGold);
    canopy.position.y = -0.04;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.62, 8), mGold);
    stem.position.y = -0.35;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), mGoldLt);
    orb.position.y = -0.72;
    cg.add(canopy, stem, orb);

    for (const [ry, rad, count] of [
      [-0.66, 0.68, 8],
      [-0.42, 0.42, 4]
    ] as [number, number, number][]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.04, 8, 20), mGold);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = ry;
      cg.add(ring);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), mGlow);
        bulb.position.set(Math.cos(a) * rad, ry + 0.08, Math.sin(a) * rad);
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), mGlass);
        crystal.position.set(Math.cos(a) * rad, ry - 0.12, Math.sin(a) * rad);
        cg.add(bulb, crystal);
      }
    }
    root.add(cg);
  };

  const addGildedPainting = (
    name: string,
    bx: number,
    by: number,
    bz: number,
    w: number,
    h: number,
    rotY: number,
    drawFn: (ctx: CanvasRenderingContext2D, cw: number, ch: number) => void
  ) => {
    const pg = new THREE.Group();
    pg.name = name;
    pg.position.set(...bPos(bx, by, bz));
    pg.rotation.y = rotY;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.22, h + 0.22, 0.08), mGold);
    pg.add(frame);
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 192;
    drawFn(c.getContext('2d')!, 256, 192);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const art = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 }));
    art.position.z = 0.045;
    pg.add(art);
    root.add(pg);
  };

  const addPlushCurtainPair = (prefix: string, winBx: number, innerBy: number, winBz: number, winW: number, winH: number) => {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, winW + 0.92, 8), mGold);
    rod.name = `${prefix}Rod`;
    rod.rotation.z = Math.PI / 2;
    rod.position.set(...bPos(winBx, innerBy + 0.1, winBz + winH / 2 + 0.16));
    root.add(rod);
    for (const side of [-1, 1]) {
      addBox(`${prefix}Drape_${side}`, winBx + side * (winW / 2 + 0.15), innerBy + 0.12, winBz, 0.4, 0.14, winH + 0.52, mPink);
      addBox(`${prefix}Tie_${side}`, winBx + side * (winW / 2 + 0.15), innerBy + 0.19, winBz - 0.18, 0.44, 0.06, 0.12, mGold);
    }
    addBox(`${prefix}Valance`, winBx, innerBy + 0.14, winBz + winH / 2 + 0.12, winW + 0.72, 0.12, 0.24, mHotPink);
  };

  const addGoldPlant = (name: string, bx: number, by: number, bz: number) => {
    const pg = new THREE.Group();
    pg.name = name;
    pg.position.set(...bPos(bx, by, bz));
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.42, 10), mGold);
    pot.position.y = 0.21;
    pg.add(pot);
    const leafMat = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.65 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), leafMat);
      leaf.scale.set(1, 0.14, 1.35);
      leaf.position.set(Math.cos(a) * 0.22, 0.58 + (i % 2) * 0.14, Math.sin(a) * 0.22);
      leaf.rotation.set(0.55, a, 0);
      pg.add(leaf);
    }
    root.add(pg);
  };

  const addGoldBarPyramid = (prefix: string, cx: number, cy: number, baseBz: number) => {
    addBox(`${prefix}Pallet`, cx, cy, baseBz + 0.06, 1.35, 0.95, 0.12, mMahog);
    let idx = 0;
    for (let tier = 0; tier < 3; tier++) {
      const n = 3 - tier;
      for (let ix = 0; ix < n; ix++) {
        for (let iy = 0; iy < 2; iy++) {
          const bx = cx + (ix - (n - 1) / 2) * 0.4;
          const by = cy + (iy - 0.5) * 0.3;
          const bz = baseBz + 0.19 + tier * 0.14;
          addBox(`${prefix}Bar_${idx++}`, bx, by, bz, 0.36, 0.22, 0.13, idx % 2 === 0 ? mGold : mGoldLt);
        }
      }
    }
  };

  // ==========================================================
  // A. FLOOR 1 STRUCTURE, RED CARPET STEPS, COLUMNS, FOUNTAIN, #09 SIGN
  // ==========================================================
  addBox('F1_Slab', 0, 0, 0.2, 15.1, 11.1, 0.4, mCream);
  addBox('F1_Parquet', 0, 0, 0.405, 14.4, 10.4, 0.02, mWood);
  addBox('F1_WallW', -7.4, 0, 2.13, 0.4, 11.2, 3.46, mCream);
  addBox('F1_WallE', 7.4, 0, 2.13, 0.4, 11.2, 3.46, mCream);
  addBox('F1_WallFL', -4.45, -5.4, 2.13, 6.3, 0.4, 3.46, mCream);
  addBox('F1_WallFR', 4.45, -5.4, 2.13, 6.3, 0.4, 3.46, mCream);
  addBox('F1_DoorHeader', 0, -5.4, 3.46, 2.7, 0.42, 0.8, mGold);

  const addLuxuryWindow = (prefix: string, bx: number, by: number, bz: number, w: number, h: number) => {
    addBox(`${prefix}Frame`, bx, by, bz, w + 0.32, 0.14, h + 0.32, mGold);
    addBox(`${prefix}Sash`, bx, by - 0.02, bz, w + 0.14, 0.15, h + 0.14, mWhite);
    addBox(`${prefix}Glass`, bx, by - 0.05, bz, w, 0.08, h, mWinGlass);
    addBox(`${prefix}MullV`, bx, by - 0.08, bz, 0.07, 0.1, h, mWhite);
    addBox(`${prefix}MullH`, bx, by - 0.08, bz, w, 0.1, 0.07, mWhite);
    addBox(`${prefix}TopGlow`, bx, by - 0.03, bz + h / 2 - 0.1, w - 0.2, 0.06, 0.1, mGlow);
  };

  for (const wx of [-4.4, 4.4]) {
    addLuxuryWindow(`F1_Win_${wx}_`, wx, -5.62, 2.1, 2.8, 1.8);
  }

  addBox('F1_WallBL', -4.45, 5.4, 2.13, 6.3, 0.4, 3.46, mCream);
  addBox('F1_WallBR', 4.45, 5.4, 2.13, 6.3, 0.4, 3.46, mCream);
  addBox('F1_BackHeader', 0, 5.4, 3.46, 2.7, 0.42, 0.8, mGold);

  // Red Carpet Grand Entrance Steps + Velvet Stanchions
  [
    [-6.75, 0.09],
    [-6.25, 0.22],
    [-5.75, 0.34]
  ].forEach(([by, bz], i) => {
    addBox(`Steps_Marble_${i}`, 0, by, bz, 4.0, 0.55, 0.14, mCream);
    addBox(`Steps_Carpet_${i}`, 0, by, bz + 0.075, 2.4, 0.56, 0.025, mCarpet);
  });
  addBox('Foyer_RedCarpet', 0, -3.6, 0.42, 2.3, 3.6, 0.015, mCarpet);
  for (const sx of [-1.75, 1.75]) {
    for (const sy of [-6.85, -5.75]) {
      addCyl(`Stanchion_${sx}_${sy}`, sx, sy, 0.55, 0.045, 0.9, mGold, 10);
      addSph(`StanchionTop_${sx}_${sy}`, sx, sy, 1.02, 0.07, mGold);
    }
  }

  // 4 Lower Fluted Gold Neoclassical Columns
  for (const cx of [-6.2, -2.4, 2.4, 6.2]) {
    addBox(`Col1_Plinth_${cx}`, cx, -6.65, 0.25, 0.85, 0.85, 0.5, mCream);
    addCyl(`Col1_Shaft_${cx}`, cx, -6.65, 2.05, 0.27, 3.2, mGold, 12);
    addBox(`Col1_Cap_${cx}`, cx, -6.65, 3.72, 0.82, 0.82, 0.28, mGoldLt);
  }

  // Golden Courtyard Water Fountain (-5.2, -8.6)
  const fx = -5.2;
  const fy = -8.6;
  addCyl('Fountain_Basin', fx, fy, 0.26, 1.55, 0.52, mCream, 8);
  addCyl('Fountain_Rim', fx, fy, 0.54, 1.62, 0.08, mGold, 8);
  addCyl('Fountain_Water', fx, fy, 0.45, 1.4, 0.06, mPool, 16);
  addCyl('Fountain_Stem', fx, fy, 1.25, 0.22, 1.65, mGold, 12);
  const bowl1 = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.28, 0.28, 14), mGoldLt);
  bowl1.position.set(...bPos(fx, fy, 1.25));
  root.add(bowl1);
  const bowl2 = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.18, 0.22, 14), mGold);
  bowl2.position.set(...bPos(fx, fy, 1.92));
  root.add(bowl2);
  addSph('Fountain_Finial', fx, fy, 2.38, 0.2, mGlow);

  // Plot #09 Sign (+5.0, -8.2) with crisp CanvasTexture
  const pCanvas = document.createElement('canvas');
  pCanvas.width = 256;
  pCanvas.height = 192;
  const pctx = pCanvas.getContext('2d')!;
  pctx.fillStyle = '#1a2556';
  pctx.fillRect(0, 0, 256, 192);
  pctx.strokeStyle = '#f5c233';
  pctx.lineWidth = 14;
  pctx.strokeRect(10, 10, 236, 172);
  pctx.fillStyle = '#fde047';
  pctx.font = '700 88px Fredoka, sans-serif';
  pctx.textAlign = 'center';
  pctx.fillText('#09', 128, 118);
  pctx.fillStyle = '#ffffff';
  pctx.font = '700 24px Fredoka, sans-serif';
  pctx.fillText('👑 ALTIN MALİKÂNE', 128, 160);
  const pTex = new THREE.CanvasTexture(pCanvas);
  pTex.colorSpace = THREE.SRGBColorSpace;
  addBox('Plot09_Base', 5.0, -8.2, 0.35, 1.05, 0.38, 0.7, mCream);
  addBox('Plot09_Frame', 5.0, -8.2, 1.22, 1.48, 0.2, 1.12, mGold);
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.96, 0.24), new THREE.MeshStandardMaterial({ map: pTex }));
  plaque.position.set(...bPos(5.0, -8.2, 1.22));
  root.add(plaque);

  // Exterior Mounted CCTV Camera (-2.55, -5.68, 3.48)
  addBox('Exterior_CCTV_Mount', -2.55, -5.65, 3.48, 0.18, 0.32, 0.18, mWhite);
  const camBody = addCyl('Exterior_CCTV_Body', -2.55, -5.92, 3.38, 0.12, 0.38, mWhite, 12);
  camBody.rotation.x = 1.25;
  addSph('Exterior_CCTV_Lens', -2.52, -6.08, 3.31, 0.09, mDark);
  addSph('Exterior_CCTV_LED', -2.46, -6.02, 3.44, 0.038, mLedRed);

  // Interactive Front Double Doors (exact hinge pivots)
  const doorL = new THREE.Group();
  doorL.name = 'Interactive_FrontDoorL';
  doorL.position.set(...bPos(-1.3, -5.4, 0.4));
  root.add(doorL);
  addBox('FrontDoorL_Leaf', 0.64, 0, 1.32, 1.26, 0.14, 2.62, mGold, doorL);
  addBox('FrontDoorL_Glass', 0.64, 0, 1.45, 0.85, 0.17, 1.75, mGlass, doorL);

  const doorR = new THREE.Group();
  doorR.name = 'Interactive_FrontDoorR';
  doorR.position.set(...bPos(1.3, -5.4, 0.4));
  root.add(doorR);
  addBox('FrontDoorR_Leaf', -0.64, 0, 1.32, 1.26, 0.14, 2.62, mGold, doorR);
  addBox('FrontDoorR_Glass', -0.64, 0, 1.45, 0.85, 0.17, 1.75, mGlass, doorR);

  // ==========================================================
  // B. WALKABLE MARBLE & GOLD STAIRCASE (bx 5.85 -> 0.65, by 3.25..5.20)
  // ==========================================================
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const sx = 5.85 - t * 5.2;
    const sz = 0.52 + t * 3.32;
    addBox(`Stair_Tread_${i}`, sx, 4.22, sz, 0.46, 1.92, 0.14, mCream);
    addBox(`Stair_GoldTrim_${i}`, sx - 0.21, 4.22, sz + 0.04, 0.05, 1.94, 0.08, mGold);
  }
  const stGuard = addBox('Stair_GlassGuard', 3.25, 3.24, 2.45, 5.4, 0.08, 1.05, mGlass);
  stGuard.rotation.z = -0.58;

  // ==========================================================
  // C. FLOOR 1 INTERIOR: SMART TV, FIREPLACE, KITCHEN, RAINBOW BOWLING
  // ==========================================================
  addBox('F1_TVFrame', -7.08, 0.15, 1.95, 0.14, 2.45, 1.32, mGold);
  const tvScreen = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1), mWhite);
  tvScreen.name = 'Interactive_TVScreen';
  tvScreen.position.set(...bPos(-6.96, 0.15, 1.95));
  tvScreen.rotation.y = Math.PI / 2;
  root.add(tvScreen);

  addBox('F1_Fireplace', -6.85, -1.85, 0.88, 0.72, 1.55, 0.96, mCream);
  addBox('F1_FireTrim', -6.48, -1.85, 0.88, 0.08, 1.62, 1.02, mGold);
  addBox('F1_FireBox', -6.72, -1.85, 0.72, 0.55, 1.05, 0.56, mDark);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 8), mFire);
  flame.name = 'Interactive_FireFlame';
  flame.position.set(...bPos(-6.72, -1.85, 0.76));
  root.add(flame);

  addBox('F1_SofaBase', -3.25, -0.2, 0.68, 1.1, 3.2, 0.52, mCream);
  addBox('F1_SofaBack', -2.78, -0.2, 1.12, 0.28, 3.2, 0.65, mPink);
  addBox('F1_CoffeeTable', -4.6, -0.2, 0.65, 0.95, 1.85, 0.12, mGlass);
  addBox('F1_CoffeeFrame', -4.6, -0.2, 0.52, 0.9, 1.8, 0.22, mGold);

  // Luxury Kitchen + Hinged Surprise Fridge
  addBox('F1_FridgeBody', 6.58, -4.2, 1.48, 0.95, 1.0, 2.15, mWhite);
  const fridgeDoor = new THREE.Group();
  fridgeDoor.name = 'Interactive_FridgeDoor';
  fridgeDoor.position.set(...bPos(6.1, -3.75, 0.4));
  root.add(fridgeDoor);
  addBox('FridgeDoor_Panel', 0, -0.45, 1.06, 0.1, 0.92, 2.1, mWhite, fridgeDoor);
  addBox('FridgeDoor_Handle', -0.08, -0.82, 1.15, 0.06, 0.06, 0.85, mGold, fridgeDoor);
  addBox('F1_KitchenCounter', 6.55, -1.85, 0.86, 0.95, 3.1, 0.92, mCream);
  addBox('F1_KitchenTop', 6.55, -1.85, 1.34, 1.02, 3.18, 0.08, mGoldLt);
  addBox('F1_Island', 3.9, -2.35, 0.86, 1.25, 2.65, 0.92, mCream);
  addBox('F1_IslandTop', 3.9, -2.35, 1.34, 1.35, 2.75, 0.08, mGold);

  // 1F RAINBOW BOWLING LANE CORNER (bx -6.8..-2.1, by +2.4..+4.9)
  addBox('Bowling_Lane', -4.5, 3.78, 0.43, 4.6, 1.35, 0.05, mWood);
  mRain.forEach((rm, i) => {
    addBox(`Bowling_NeonL_${i}`, -6.35 + i * 0.92, 3.05, 0.48, 0.88, 0.1, 0.1, rm);
    addBox(`Bowling_NeonR_${i}`, -6.35 + i * 0.92, 4.5, 0.48, 0.88, 0.1, 0.1, rm);
  });
  addBox('Bowling_PinHood', -6.78, 3.78, 1.1, 0.55, 1.65, 1.35, mHotPink);
  addBox('Bowling_NeonArch', -6.5, 3.78, 1.82, 0.16, 1.75, 0.22, mGlow);
  const pinRows: [number, number[]][] = [
    [-6.1, [3.78]],
    [-6.28, [3.62, 3.94]],
    [-6.46, [3.48, 3.78, 4.08]],
    [-6.62, [3.34, 3.63, 3.93, 4.22]]
  ];
  pinRows.forEach(([rx, ys]) => {
    ys.forEach((pyi) => addCyl(`Bowling_Pin_${rx}_${pyi}`, rx, pyi, 0.64, 0.045, 0.36, mWhite, 8));
  });
  addBox('Bowling_Rack', -2.2, 2.65, 0.72, 0.52, 0.92, 0.62, mDark);
  [
    [mHotPink, 2.4],
    [mCyan, 2.65],
    [mGold, 2.9]
  ].forEach(([cm, byb], idx) => {
    addSph(`Bowling_Ball_${idx}`, -2.2, byb as number, 1.12, 0.11, cm as THREE.Material);
  });

  // 1F STORYBOOK LUXURY DECOR: Chandelier, Gilded Paintings, Plush Pink Curtains, Luxury Rug & Gold Plants!
  addChandelier('Floor2Cutaway_F1_Chandelier_', -0.35, -0.35, 3.58, 0.92);
  addBox('F1_LivingRug', -4.35, -0.2, 0.422, 3.5, 4.2, 0.016, mPink);
  addBox('F1_LivingRugBorder', -4.35, -0.2, 0.42, 3.72, 4.42, 0.012, mGoldLt);
  addPlushCurtainPair('F1_CurtainL_', -4.4, -5.2, 2.1, 2.8, 1.8);
  addPlushCurtainPair('F1_CurtainR_', 4.4, -5.2, 2.1, 2.8, 1.8);
  addGoldPlant('F1_Plant_1', -6.45, -4.55, 0.415);
  addGoldPlant('F1_Plant_2', 2.35, -4.7, 0.415);
  addGoldPlant('F1_Plant_3', 6.55, 1.75, 0.415);
  addGildedPainting('F1_Painting_Crown', -7.14, -1.85, 2.28, 1.55, 1.15, Math.PI / 2, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#fdf2f8');
    g.addColorStop(1, '#fce7f3');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f59e0b';
    ctx.font = '700 72px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('👑', w / 2, h * 0.56);
    ctx.fillStyle = '#9d174d';
    ctx.font = '700 22px Fredoka, sans-serif';
    ctx.fillText('ALTIN SARAY', w / 2, h * 0.84);
  });
  addGildedPainting('F1_Painting_Garden', 7.14, 1.25, 2.15, 2.0, 1.3, -Math.PI / 2, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#bae6fd');
    g.addColorStop(0.65, '#bbf7d0');
    g.addColorStop(1, '#4ade80');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(200, 44, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff5d9e';
    for (const fx of [48, 96, 152, 206]) {
      ctx.beginPath();
      ctx.arc(fx, 148, 12, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // ==========================================================
  // D. BACKYARD DECK & INFINITY POOL
  // ==========================================================
  addBox('Backyard_Deck', 0, 11.25, 0.17, 15.1, 6.9, 0.34, mCream);
  addBox('Backyard_PoolWater', 0.4, 11.4, 0.2, 7.8, 3.8, 0.12, mPool);
  addBox('Backyard_PoolCopingN', 0.4, 9.45, 0.36, 8.2, 0.25, 0.08, mGoldLt);
  addBox('Backyard_PoolCopingS', 0.4, 13.35, 0.36, 8.2, 0.25, 0.08, mGoldLt);
  for (const ly of [10.5, 12.2]) {
    addBox(`Lounger_${ly}`, -5.5, ly, 0.5, 1.75, 0.78, 0.24, mPink);
  }

  // ==========================================================
  // E. FLOOR 2 (ALL PREFIXED Floor2Cutaway_)
  // ==========================================================
  addBox('Floor2Cutaway_SlabMain', -3.45, 0, 3.74, 8.1, 11.0, 0.24, mCream);
  addBox('Floor2Cutaway_SlabEastFront', 4.0, -1.15, 3.74, 6.9, 8.7, 0.24, mCream);
  addBox('Floor2Cutaway_SlabEastStrip', 6.72, 4.25, 3.74, 1.45, 2.3, 0.24, mCream);
  addBox('Floor2Cutaway_StairRail', 3.9, 3.12, 4.42, 6.6, 0.08, 1.08, mGlass);

  addBox('Floor2Cutaway_WallW', -7.4, 0, 5.6, 0.4, 11.2, 3.48, mCream);
  addBox('Floor2Cutaway_WallE', 7.4, 0, 5.6, 0.4, 11.2, 3.48, mCream);
  addBox('Floor2Cutaway_WallF', 0, -5.4, 5.6, 15.1, 0.4, 3.48, mCream);
  for (const wx of [-4.4, 0, 4.4]) {
    addLuxuryWindow(`Floor2Cutaway_FWin_${wx}_`, wx, -5.62, 5.65, 2.6, 1.75);
  }
  addBox('Floor2Cutaway_WallBL', -4.7, 5.4, 5.6, 5.8, 0.4, 3.48, mCream);
  addBox('Floor2Cutaway_WallBR', 4.2, 5.4, 5.6, 6.8, 0.4, 3.48, mCream);

  // Front Gold Balcony + 4 Upper Gold Columns
  addBox('Floor2Cutaway_FrontBalc', 0, -6.35, 3.74, 15.2, 2.1, 0.24, mCream);
  addBox('Floor2Cutaway_FrontRail', 0, -7.32, 4.38, 15.0, 0.12, 1.02, mGoldLt);
  for (const cx of [-6.2, -2.4, 2.4, 6.2]) {
    addCyl(`Floor2Cutaway_Col2_${cx}`, cx, -6.65, 5.6, 0.26, 3.48, mGold, 12);
  }

  // Rear Poolside Balcony (leaving Water Slide gate X:[+1.15..+2.55] open!)
  addBox('Floor2Cutaway_RearBalc', -0.8, 6.85, 3.74, 9.4, 3.1, 0.24, mCream);
  addBox('Floor2Cutaway_RailW', -5.45, 6.85, 4.4, 0.1, 3.1, 1.05, mGlass);
  addBox('Floor2Cutaway_RailE', 3.85, 6.85, 4.4, 0.1, 3.1, 1.05, mGlass);
  addBox('Floor2Cutaway_RailSL', -2.15, 8.35, 4.4, 6.6, 0.1, 1.05, mGlass);
  addBox('Floor2Cutaway_RailSR', 3.22, 8.35, 4.4, 1.35, 0.1, 1.05, mGlass);

  // 2F White & Gold Grand Piano
  addBox('Floor2Cutaway_PianoBody', -4.4, -3.6, 4.55, 1.55, 1.25, 0.42, mWhite);
  addBox('Floor2Cutaway_PianoLid', -4.55, -3.6, 5.02, 1.45, 1.15, 0.08, mGold, root, 0, -0.35, 0);
  addBox('Floor2Cutaway_PianoKeys', -3.62, -3.6, 4.62, 0.28, 1.18, 0.12, mGlow);
  addBox('Floor2Cutaway_PianoBench', -3.1, -3.6, 4.24, 0.45, 0.95, 0.48, mPink);

  // 2F PASTEL-PINK NURSERY BEDROOM WITH SCALLOPED BABY CRIB!
  addCyl('Floor2Cutaway_NurseryRug', -0.2, -3.5, 3.88, 1.35, 0.03, mPink, 20);
  addBox('Floor2Cutaway_CribMattress', -0.25, -4.45, 4.35, 1.55, 0.95, 0.24, mWhite);
  addBox('Floor2Cutaway_CribQuilt', -0.05, -4.45, 4.49, 1.05, 0.88, 0.08, mPink);
  addBox('Floor2Cutaway_CribHeadL', -1.04, -4.45, 4.62, 0.1, 1.02, 1.2, mPink);
  addBox('Floor2Cutaway_CribHeadR', 0.54, -4.45, 4.62, 0.1, 1.02, 1.2, mPink);
  for (let i = 0; i < 6; i++) {
    addCyl(`Floor2Cutaway_CribBar_${i}`, -0.85 + i * 0.24, -3.98, 4.65, 0.025, 0.72, mGold, 8);
  }
  addCyl('Floor2Cutaway_MobileArm', -0.25, -4.92, 5.2, 0.025, 0.85, mGold, 8);
  addSph('Floor2Cutaway_MobileStar1', -0.42, -4.45, 5.42, 0.09, mGlow);
  addSph('Floor2Cutaway_MobileStar2', -0.08, -4.45, 5.38, 0.08, mHotPink);
  addBox('Floor2Cutaway_NurseryDresser', 0.98, -4.65, 4.38, 0.85, 0.65, 1.02, mPink);

  // 2F RGB Gamer Desk + Sculpted 5-Spoke Pink & Cream Cat-Ear Pro Gaming Chair!
  addBox('Floor2Cutaway_GamerDesk', -6.45, 1.6, 4.68, 0.95, 2.25, 0.12, mWhite);
  addBox('Floor2Cutaway_GamerMon1', -6.78, 1.15, 5.18, 0.1, 0.88, 0.52, mDark);
  addBox('Floor2Cutaway_GamerMon2', -6.78, 2.05, 5.18, 0.1, 0.88, 0.52, mDark);
  addBox('Floor2Cutaway_Interactive_RGBStrip', -6.86, 1.6, 4.78, 0.12, 2.28, 0.1, mRgb);
  addCyl('Floor2Cutaway_GChairStem', -5.45, 1.6, 4.08, 0.055, 0.36, mGold, 10);
  addCyl('Floor2Cutaway_GChairBase', -5.45, 1.6, 3.92, 0.32, 0.07, mGold, 12);
  addBox('Floor2Cutaway_GChairSeat', -5.45, 1.6, 4.3, 0.62, 0.64, 0.14, mPink);
  addBox('Floor2Cutaway_GChairBack', -5.18, 1.6, 4.78, 0.16, 0.62, 0.86, mHotPink);
  addBox('Floor2Cutaway_GChairQuilt', -5.22, 1.6, 4.78, 0.1, 0.38, 0.68, mCream);
  addBox('Floor2Cutaway_GChairPillow', -5.28, 1.6, 5.06, 0.12, 0.36, 0.18, mWhite);
  addBox('Floor2Cutaway_GChairArmL', -5.45, 1.26, 4.54, 0.44, 0.09, 0.07, mGold);
  addBox('Floor2Cutaway_GChairArmR', -5.45, 1.94, 4.54, 0.44, 0.09, 0.07, mGold);

  // 2F Spa Jacuzzi with Marble Entry Steps + Glowing Aqua LED Rim + Waterfall Spout!
  addBox('Floor2Cutaway_JacuzziTub', -5.65, 4.15, 4.26, 2.35, 1.8, 0.82, mCream);
  addBox('Floor2Cutaway_JacuzziRim', -5.65, 4.15, 4.68, 2.45, 1.88, 0.08, mGold);
  addBox('Floor2Cutaway_JacuzziLED', -5.65, 4.15, 4.62, 2.18, 1.62, 0.06, mDiamond);
  addBox('Floor2Cutaway_JacuzziWater', -5.65, 4.15, 4.58, 2.05, 1.5, 0.1, mPool);
  addBox('Floor2Cutaway_JacStep1', -4.22, 4.15, 3.98, 0.36, 1.15, 0.22, mCream);
  addBox('Floor2Cutaway_JacStep2', -4.42, 4.15, 4.22, 0.28, 1.15, 0.24, mGoldLt);
  addBox('Floor2Cutaway_JacSpout', -6.75, 4.15, 4.82, 0.28, 0.36, 0.16, mGold);
  for (const [bxb, byb] of [
    [-6.1, 3.8],
    [-5.2, 4.4],
    [-5.6, 4.1],
    [-6.0, 4.5]
  ]) {
    addSph(`Floor2Cutaway_Bubble_${bxb}_${byb}`, bxb, byb, 4.68, 0.16, mWhite);
  }

  // 2F SECRET SPY VAULT DIVIDER + SLIDING BOOKSHELF + ROOT SIBLING RED BOOK
  addBox('Floor2Cutaway_VaultWallN', 2.25, -3.25, 5.56, 0.28, 4.22, 3.38, mCream);
  addBox('Floor2Cutaway_VaultWallS', 2.25, 2.14, 5.56, 0.28, 2.02, 3.38, mCream);
  addBox('Floor2Cutaway_Interactive_SecretBookshelf', 1.96, 0.0, 5.4, 0.34, 2.24, 3.06, mMahog);
  addBox('Floor2Cutaway_SecretBook_Red', 1.72, 0.0, 5.15, 0.18, 0.24, 0.34, mCarpet, root, 0, -0.35, 0);

  // Inside Spy Vault: Giant Golden Safe + Spinning Secret Diamond
  addBox('Floor2Cutaway_GoldSafe', 6.25, -0.8, 5.12, 1.35, 1.85, 2.45, mGold);
  const wheel = addCyl('Floor2Cutaway_SafeWheel', 5.52, -0.8, 5.12, 0.42, 0.12, mGoldLt, 12);
  wheel.rotation.z = Math.PI / 2;
  addBox('Floor2Cutaway_DiamondPedestal', 4.8, -0.8, 4.3, 0.72, 0.72, 0.88, mCarpet);
  const dia = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), mDiamond);
  dia.name = 'Floor2Cutaway_Interactive_Diamond';
  dia.scale.set(0.85, 1.3, 0.85);
  dia.position.set(...bPos(4.8, -0.8, 5.12));
  root.add(dia);

  // 2F STORYBOOK LUXURY DECOR (ALL PREFIXED Floor2Cutaway_!): Chandeliers, Curtains, Nursery Mural/Clouds, Vault Gold Bars!
  addChandelier('TopRoofCutaway_Chandelier2F_', -2.25, -0.85, 7.30, 1.0);
  addChandelier('TopRoofCutaway_ChandelierVault_', 4.65, -0.8, 7.30, 0.65);
  addPlushCurtainPair('Floor2Cutaway_CurtainL_', -4.4, -5.2, 5.65, 2.6, 1.75);
  addPlushCurtainPair('Floor2Cutaway_CurtainC_', 0.0, -5.2, 5.65, 2.6, 1.75);
  addPlushCurtainPair('Floor2Cutaway_CurtainR_', 4.4, -5.2, 5.65, 2.6, 1.75);
  addGoldPlant('Floor2Cutaway_Plant_2F', -6.55, -4.55, 3.86);
  addBox('Floor2Cutaway_VaultRug', 4.2, -0.5, 3.875, 3.2, 2.0, 0.016, mCarpet);
  addGoldBarPyramid('Floor2Cutaway_VaultGold1_', 5.95, -3.65, 3.86);
  addGoldBarPyramid('Floor2Cutaway_VaultGold2_', 6.05, 1.75, 3.86);

  // Pastel Nursery Wall Mural + 3D Puffy Wall Clouds & Glowing Stars!
  addGildedPainting('Floor2Cutaway_NurseryMural', 2.08, -4.32, 5.78, 1.45, 1.25, -Math.PI / 2, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#fbcfe8');
    g.addColorStop(1, '#e0f2fe');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.font = '700 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🌙✨🌈', w / 2, h * 0.52);
    ctx.fillStyle = '#9d174d';
    ctx.font = '700 22px Fredoka, sans-serif';
    ctx.fillText('TATLI RÜYALAR', w / 2, h * 0.84);
  });
  for (const [cx, cy, cz] of [
    [-1.15, -5.12, 6.82],
    [1.05, -5.12, 6.76]
  ]) {
    addSph(`Floor2Cutaway_NurseryCloudA_${cx}`, cx, cy, cz, 0.24, mWhite, [1.5, 0.35, 0.9]);
    addSph(`Floor2Cutaway_NurseryCloudB_${cx}`, cx - 0.26, cy, cz - 0.04, 0.18, mWhite, [1.2, 0.35, 0.85]);
    addSph(`Floor2Cutaway_NurseryCloudC_${cx}`, cx + 0.26, cy, cz - 0.04, 0.18, mWhite, [1.2, 0.35, 0.85]);
  }
  for (const [sx, sy, sz] of [
    [-0.45, -5.12, 6.95],
    [0.42, -5.12, 6.88],
    [-1.55, -5.12, 6.52],
    [1.52, -5.12, 6.55]
  ]) {
    addSph(`Floor2Cutaway_NurseryStar_${sx}`, sx, sy, sz, 0.09, mGlow);
  }
  addGildedPainting('Floor2Cutaway_Painting_Piano', -7.14, -3.45, 5.75, 1.85, 1.3, Math.PI / 2, (ctx, w, h) => {
    ctx.fillStyle = '#1e1b4b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fde047';
    ctx.font = '700 58px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🎹✨🎵', w / 2, h * 0.56);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 20px Fredoka, sans-serif';
    ctx.fillText('YILDIZLI KONSER', w / 2, h * 0.84);
  });

  // 2F Balcony Telescope & Curved Gold-Rimmed Water Slide!
  addCyl('Floor2Cutaway_TelescopeTripod', -3.6, 7.4, 4.45, 0.07, 1.15, mGold, 8);
  const tube = addCyl('Floor2Cutaway_TelescopeTube', -3.6, 7.55, 5.15, 0.14, 1.25, mWhite, 12);
  tube.rotation.x = 0.95;
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const sy = 8.15 + t * 4.2;
    const sz = 3.92 * Math.pow(1 - t, 1.25) + 0.32;
    const tilt = 0.68 * (1 - t * 0.5);
    addBox(`Floor2Cutaway_PoolSlide_${i}`, 1.85, sy, sz, 1.15, 0.65, 0.16, mCyan, root, tilt, 0, 0);
    addBox(`Floor2Cutaway_SlideRimL_${i}`, 1.26, sy, sz + 0.14, 0.08, 0.66, 0.24, mGold, root, tilt, 0, 0);
    addBox(`Floor2Cutaway_SlideRimR_${i}`, 2.44, sy, sz + 0.14, 0.08, 0.66, 0.24, mGold, root, tilt, 0, 0);
  }

  // ==========================================================
  // F. NEOCLASSICAL GOLD CROWN ROOF (ALL PREFIXED TopRoofCutaway_)
  // ==========================================================
  addBox('TopRoofCutaway_Slab', 0, 0, 7.48, 15.6, 11.6, 0.32, mCream);
  addBox('TopRoofCutaway_Cornice', 0, -0.5, 7.72, 16.1, 13.8, 0.26, mGold);
  addBox('TopRoofCutaway_ParapetF', 0, -7.25, 8.05, 15.8, 0.26, 0.6, mCream);
  addBox('TopRoofCutaway_ParapetB', 0, 5.68, 8.05, 15.8, 0.26, 0.6, mCream);
  const ped = new THREE.Mesh(new THREE.ConeGeometry(4.6, 1.65, 4), mGoldLt);
  ped.name = 'TopRoofCutaway_Pediment';
  ped.position.set(...bPos(0, -6.65, 8.45));
  ped.rotation.y = Math.PI / 4;
  root.add(ped);
  addSph('TopRoofCutaway_CrownGem', 0, -7.2, 8.55, 0.38, mGlow);
  addSph('TopRoofCutaway_Skylight', 0, 0.2, 7.65, 2.15, mGlass, [1.15, 0.95, 0.55]);

  return root;
}
