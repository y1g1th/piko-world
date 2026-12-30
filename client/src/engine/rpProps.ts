import * as THREE from 'three';

/**
 * 7 High-Charm Stylized 3D RP Props inspired by @kubranisayoutube Brookhaven RP:
 * stroller, baby, food_tray, wand, syringe, money_bag, cctv_tablet
 */
export function buildStrollerMesh(): THREE.Group {
  const g = new THREE.Group();
  const mGold = new THREE.MeshStandardMaterial({ color: '#f5c233', metalness: 0.78, roughness: 0.22 });
  const mPink = new THREE.MeshStandardMaterial({ color: '#ff6ba8', roughness: 0.4 });
  const mPastel = new THREE.MeshStandardMaterial({ color: '#ffc2e0', roughness: 0.5 });
  const mWhite = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.38 });
  const mDark = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6 });
  const mSkin = new THREE.MeshStandardMaterial({ color: '#ffd5b4', roughness: 0.48 });
  const mBlue = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.3 });

  for (const wx of [-0.25, 0.25]) {
    for (const wz of [-0.26, 0.28]) {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.055, 16), mDark);
      tire.rotation.z = Math.PI / 2;
      tire.position.set(wx, 0.11, wz);
      g.add(tire);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.062, 12), mGold);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(wx, 0.11, wz);
      g.add(hub);
    }
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.65, 8), mGold);
    rail.position.set(wx, 0.44, -0.18);
    rail.rotation.x = -0.45;
    g.add(rail);
  }

  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.52, 12), mPink);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 0.88, -0.38);
  g.add(bar);

  const basket = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.4), mWhite);
  basket.position.set(0, 0.24, 0.02);
  g.add(basket);

  const tub = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.62), mPastel);
  tub.position.set(0, 0.54, 0.06);
  tub.castShadow = true;
  g.add(tub);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.045, 0.65), mGold);
  trim.position.set(0, 0.66, 0.06);
  g.add(trim);

  const blanket = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.36), mPink);
  blanket.position.set(0, 0.62, 0.15);
  g.add(blanket);

  const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.46, 14, 1, false, 0, Math.PI), mPink);
  canopy.rotation.z = Math.PI / 2;
  canopy.position.set(0, 0.68, -0.12);
  g.add(canopy);

  // Cute peeking swaddled baby inside stroller!
  const bHead = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), mSkin);
  bHead.position.set(0, 0.74, -0.02);
  g.add(bHead);
  const bCap = new THREE.Mesh(new THREE.SphereGeometry(0.114, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), mPastel);
  bCap.position.set(0, 0.75, -0.03);
  g.add(bCap);
  for (const sx of [-0.038, 0.038]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), mDark);
    eye.position.set(sx, 0.75, 0.082);
    g.add(eye);
  }
  const pac = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 10), mBlue);
  pac.position.set(0, 0.715, 0.095);
  g.add(pac);

  g.position.set(0, 0, 0.94);
  return g;
}

export function buildSwaddledBabyMesh(): THREE.Group {
  const g = new THREE.Group();
  const mPastel = new THREE.MeshStandardMaterial({ color: '#ffc2e0', roughness: 0.52 });
  const mPink = new THREE.MeshStandardMaterial({ color: '#ff6ba8', roughness: 0.44 });
  const mSkin = new THREE.MeshStandardMaterial({ color: '#ffd5b4', roughness: 0.48 });
  const mDark = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.25 });
  const mBlue = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.28 });

  const cocoon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 12), mPastel);
  cocoon.scale.set(0.95, 1.48, 0.84);
  cocoon.position.set(0, -0.04, 0);
  g.add(cocoon);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 12), mSkin);
  head.position.set(0, 0.16, 0);
  g.add(head);

  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.118, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), mPink);
  cap.position.set(0, 0.17, -0.01);
  g.add(cap);

  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), mPink);
    ear.position.set(sx * 0.078, 0.26, -0.01);
    g.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 10), mDark);
    eye.position.set(sx * 0.038, 0.168, 0.102);
    g.add(eye);
  }
  const pac = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 10), mBlue);
  pac.position.set(0, 0.128, 0.112);
  g.add(pac);

  g.position.set(-0.2, 0.08, 0.2);
  g.rotation.set(0.25, 0.15, 0.95);
  return g;
}

export function buildFoodTrayMesh(): THREE.Group {
  const g = new THREE.Group();
  const mRed = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.35 });
  const mWhite = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45 });
  const mBun = new THREE.MeshStandardMaterial({ color: '#e29642', roughness: 0.58 });
  const mPatty = new THREE.MeshStandardMaterial({ color: '#5c2d16', roughness: 0.72 });
  const mCheese = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.42 });
  const mLettuce = new THREE.MeshStandardMaterial({ color: '#4ade80', roughness: 0.52 });
  const mBlue = new THREE.MeshStandardMaterial({ color: '#22a6ff', roughness: 0.26 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.026, 0.34), mRed);
  g.add(base);
  const paper = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.008, 0.28), mWhite);
  paper.position.y = 0.016;
  g.add(paper);

  // Burger
  const bx = -0.1;
  const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.026, 14), mBun);
  bot.position.set(bx, 0.032, 0.01);
  const pat = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.022, 14), mPatty);
  pat.position.set(bx, 0.054, 0.01);
  const ch = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.01, 0.125), mCheese);
  ch.position.set(bx, 0.068, 0.01);
  ch.rotation.y = 0.42;
  const letM = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.084, 0.014, 12), mLettuce);
  letM.position.set(bx, 0.078, 0.01);
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.078, 14, 10), mBun);
  top.scale.set(1, 0.58, 1);
  top.position.set(bx, 0.095, 0.01);
  g.add(bot, pat, ch, letM, top);

  // Fries
  const fBox = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.105, 0.055), mRed);
  fBox.position.set(0.09, 0.07, -0.055);
  g.add(fBox);
  for (let i = 0; i < 5; i++) {
    const fry = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.085, 0.013), mCheese);
    fry.position.set(0.06 + i * 0.015, 0.135, -0.055);
    g.add(fry);
  }

  // Blue Soda Cup + Straw
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.038, 0.145, 14), mBlue);
  cup.position.set(0.13, 0.088, 0.07);
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.016, 14), mWhite);
  lid.position.set(0.13, 0.165, 0.07);
  const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.09, 8), mRed);
  straw.position.set(0.138, 0.205, 0.07);
  straw.rotation.z = -0.18;
  g.add(cup, lid, straw);

  g.position.set(-0.2, 0.05, 0.24);
  return g;
}

export function buildMagicWandMesh(): THREE.Group {
  const g = new THREE.Group();
  const mGold = new THREE.MeshStandardMaterial({ color: '#f5c233', metalness: 0.72, roughness: 0.22 });
  const mPastel = new THREE.MeshStandardMaterial({ color: '#ffc2e0', roughness: 0.4 });
  const mGlow = new THREE.MeshStandardMaterial({
    color: '#ffe169',
    emissive: '#ffd23f',
    emissiveIntensity: 1.35,
    roughness: 0.18
  });
  const mPink = new THREE.MeshStandardMaterial({ color: '#ff5da2', emissive: '#ff5da2', emissiveIntensity: 0.45 });

  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.52, 10), mPastel);
  rod.position.y = 0.16;
  g.add(rod);

  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 10), mGold);
  pom.position.y = -0.11;
  g.add(pom);

  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), mGlow);
  star.position.y = 0.46;
  star.scale.set(1.05, 1.05, 0.45);
  g.add(star);

  const gem = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), mPink);
  gem.position.y = 0.46;
  g.add(gem);

  g.position.set(0, 0.06, 0.12);
  g.rotation.x = 0.35;
  return g;
}

export function buildSyringeMesh(): THREE.Group {
  const g = new THREE.Group();
  const mGlass = new THREE.MeshStandardMaterial({ color: '#d8f3ff', transparent: true, opacity: 0.48, roughness: 0.1 });
  const mPotion = new THREE.MeshStandardMaterial({
    color: '#38f0c8',
    emissive: '#22d3ee',
    emissiveIntensity: 1.1,
    roughness: 0.2
  });
  const mWhite = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
  const mRed = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.38 });
  const mSilver = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.78, roughness: 0.22 });

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.22, 14), mGlass);
  barrel.rotation.x = Math.PI / 2;
  g.add(barrel);

  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 12), mPotion);
  pot.rotation.x = Math.PI / 2;
  pot.position.z = 0.02;
  g.add(pot);

  const flange = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.055, 0.016), mWhite);
  flange.position.z = -0.1;
  g.add(flange);

  const plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.12, 10), mRed);
  plunger.rotation.x = Math.PI / 2;
  plunger.position.z = -0.15;
  g.add(plunger);

  const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.12, 10), mSilver);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.z = 0.17;
  g.add(nozzle);

  g.position.set(0, 0.02, 0.12);
  return g;
}

export function buildMoneyBagMesh(): THREE.Group {
  const g = new THREE.Group();
  const mCanvas = new THREE.MeshStandardMaterial({ color: '#ead08a', roughness: 0.65 });
  const mRed = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.4 });
  const mGold = new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.8, roughness: 0.2 });
  const mEmerald = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.35 });

  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), mCanvas);
  sack.scale.set(1.02, 1.05, 0.88);
  sack.position.y = -0.18;
  g.add(sack);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.055, 0.09, 14), mCanvas);
  collar.position.y = 0.04;
  g.add(collar);

  const rope = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.016, 8, 16), mRed);
  rope.rotation.x = Math.PI / 2;
  g.add(rope);

  const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.014, 12), mGold);
  coin.position.set(0.02, 0.088, 0);
  coin.rotation.z = 0.35;
  g.add(coin);

  for (const sz of [-0.14, 0.14]) {
    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.014, 14), mEmerald);
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0, -0.18, sz);
    g.add(badge);
  }

  g.position.set(0, -0.02, 0.08);
  return g;
}

export function buildCctvTabletMesh(): THREE.Group {
  const g = new THREE.Group();
  const mDark = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45 });
  const mGold = new THREE.MeshStandardMaterial({ color: '#f5c233', metalness: 0.78, roughness: 0.22 });
  const mScreen = new THREE.MeshStandardMaterial({
    color: '#0e3a32',
    emissive: '#22c55e',
    emissiveIntensity: 0.95,
    roughness: 0.18
  });
  const mLed = new THREE.MeshBasicMaterial({ color: '#ff2638' });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.032), mDark);
  body.position.y = 0.13;
  g.add(body);

  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.008), mScreen);
  screen.position.set(0, 0.13, -0.017);
  g.add(screen);

  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.07, 8), mGold);
  ant.position.set(0.14, 0.29, 0);
  g.add(ant);

  const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), mLed);
  led.position.set(0.14, 0.22, -0.018);
  g.add(led);

  g.position.set(-0.16, 0.08, 0.22);
  g.rotation.x = -0.25;
  return g;
}
