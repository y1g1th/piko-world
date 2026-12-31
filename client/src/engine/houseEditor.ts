import * as THREE from 'three';
import {
  getTownPlot,
  type FurnitureId,
  type HouseData,
  type HouseItem,
  type HousePresetId,
  type ValidPlotId,
  type VillaStyleId
} from '../../../shared/types';
import { HOUSE_PRESETS, PARTY_HOUSE, STARTER_HOUSE } from '../data/presets';

const STORAGE_KEY = 'piko_world_house_v2';

function createFivePointStarGeo(outerR: number, innerR: number, depth: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2 });
  geo.center();
  return geo;
}

export class HouseSystem {
  public static readonly MAX_ITEMS = 60;
  public readonly group = new THREE.Group();
  public data: HouseData;
  private itemMeshes = new Map<string, THREE.Group>();
  private undoStack: HouseItem[][] = [];

  // Live animation refs for placed furniture (60 FPS lightweight!)
  private animStars: THREE.Object3D[] = [];
  private animFish: { obj: THREE.Object3D; baseY: number; ampX: number; speed: number; phase: number }[] = [];
  private animDiscoTiles: THREE.MeshStandardMaterial[] = [];
  private animRgbStrips: THREE.MeshStandardMaterial[] = [];
  private animTime = 0;

  // Editor helpers & active villa style bounds
  private editorRoot = new THREE.Group();
  private gridHelper: THREE.GridHelper;
  private editPlane: THREE.Mesh;
  private ghostGroup = new THREE.Group();
  private currentStyle: VillaStyleId = 'gold';
  private floorY = 0.46;
  private clampMinX = -3.8;
  private clampMaxX = 3.8;
  private clampMinZ = -3.8;
  private clampMaxZ = 3.8;

  public selectedAsset: FurnitureId = 'sofa';
  public selectedColor = '#FF6B9D';
  public previewRotY = 0;
  public deleteMode = false;

  constructor() {
    this.data = this.load();

    // Local editor root offset (0, 0, 1.2) inside this.group preserves 100% compatibility
    // with PARTY_HOUSE, KROMI_HOUSE, PRINCESS_HOUSE & saved localStorage coordinates across all 8 rotated plots!
    this.editorRoot.position.set(0, 0, 1.2);
    this.group.add(this.editorRoot);

    // Grid overlay shown only in edit mode (7.6m base matches ±3.8m safe bounds, synced per villa style!)
    this.gridHelper = new THREE.GridHelper(7.6, 16, '#3b82f6', '#93c5fd');
    this.gridHelper.position.set(0, this.floorY + 0.02, 0);
    this.gridHelper.visible = false;
    this.editorRoot.add(this.gridHelper);

    // Invisible raycast floor plane wide enough to cover all villa footprints
    this.editPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.editPlane.rotation.x = -Math.PI / 2;
    this.editPlane.position.set(0, this.floorY + 0.02, 0);
    this.editorRoot.add(this.editPlane);

    this.ghostGroup.position.set(0, this.floorY, 0);
    this.ghostGroup.visible = false;
    this.editorRoot.add(this.ghostGroup);

    this.setActivePlot(1);
    this.rebuildGhost();
    this.renderAllItems();
  }

  public setActivePlot(plotId: ValidPlotId): void {
    const def = getTownPlot(plotId);
    this.group.position.set(def.origin[0], 0, def.origin[2]);
    this.group.rotation.y = def.rotY - Math.PI / 2;
    this.group.updateMatrixWorld(true);
  }

  public getEditFocusWorldPos(): THREE.Vector3 {
    this.editorRoot.updateWorldMatrix(true, false);
    return new THREE.Vector3(0, this.floorY + 0.05, 0).applyMatrix4(this.editorRoot.matrixWorld);
  }

  public setVillaStyle(style: VillaStyleId): void {
    this.currentStyle = style;
    this.floorY = style === 'craftsman' ? 0.60 : 0.46;

    // Convert Blender safe interior bounds into HouseSystem local (px = -by, pz = -1.2 - bx)
    if (style === 'craftsman') {
      // bx ∈ [-6.2, +2.6] -> pz ∈ [-3.8, +5.0]; by ∈ [-3.3, +4.2] -> px ∈ [-4.2, +3.3]
      this.clampMinX = -4.2;
      this.clampMaxX = 3.3;
      this.clampMinZ = -3.8;
      this.clampMaxZ = 5.0;
    } else {
      this.clampMinX = -3.8;
      this.clampMaxX = 3.8;
      this.clampMinZ = -3.8;
      this.clampMaxZ = 3.8;
    }

    const centerPx = (this.clampMinX + this.clampMaxX) * 0.5;
    const centerPz = (this.clampMinZ + this.clampMaxZ) * 0.5;
    const spanX = this.clampMaxX - this.clampMinX;
    const spanZ = this.clampMaxZ - this.clampMinZ;

    this.gridHelper.position.set(centerPx, this.floorY + 0.02, centerPz);
    this.gridHelper.scale.set(spanX / 7.6, 1, spanZ / 7.6);
    this.editPlane.position.set(centerPx, this.floorY + 0.02, centerPz);
    this.ghostGroup.position.y = this.floorY;

    // Reposition existing placed furniture Y to match the active villa floor height
    for (const item of this.data.items) {
      const mesh = this.itemMeshes.get(item.id);
      if (mesh) {
        mesh.position.y = this.floorY + item.pos[1];
      }
    }
  }

  private load(): HouseData {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as HouseData;
        if (parsed && parsed.schemaVersion === 1 && Array.isArray(parsed.items)) {
          return parsed;
        }
      }
    } catch {
      // Fallback to starter
    }
    return structuredClone(STARTER_HOUSE);
  }

  public save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // ignore quota errors
    }
  }

  public get itemCount(): number {
    return this.data.items.length;
  }

  public get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  private pushUndo() {
    this.undoStack.push(structuredClone(this.data.items));
    if (this.undoStack.length > 25) this.undoStack.shift();
  }

  public undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.data.items = prev;
    this.save();
    this.renderAllItems();
    return true;
  }

  public resetToStarter() {
    this.pushUndo();
    this.data = structuredClone(STARTER_HOUSE);
    this.save();
    this.renderAllItems();
  }

  public loadPreset(presetId: HousePresetId) {
    this.pushUndo();
    this.data = structuredClone(HOUSE_PRESETS[presetId].data);
    this.save();
    this.renderAllItems();
  }

  public loadPartyPreset() {
    this.pushUndo();
    this.data = structuredClone(PARTY_HOUSE);
    this.save();
    this.renderAllItems();
  }

  public setEditMode(enabled: boolean) {
    this.gridHelper.visible = enabled;
    this.ghostGroup.visible = enabled && !this.deleteMode;
  }

  public setTool(asset: FurnitureId, color: string, deleteMode: boolean) {
    this.selectedAsset = asset;
    this.selectedColor = color;
    this.deleteMode = deleteMode;
    this.rebuildGhost();
  }

  public rotatePreview() {
    this.previewRotY = (this.previewRotY + Math.PI / 2) % (Math.PI * 2);
    this.ghostGroup.rotation.y = this.previewRotY;
  }

  private rebuildGhost() {
    this.ghostGroup.clear();
    const preview = this.createFurnitureMesh(this.selectedAsset, this.selectedColor, true);
    this.ghostGroup.add(preview);
    this.ghostGroup.rotation.y = this.previewRotY;
  }

  public updateGhostFromRay(raycaster: THREE.Raycaster, active: boolean) {
    if (!active || this.deleteMode) {
      this.ghostGroup.visible = false;
      return;
    }
    const hits = raycaster.intersectObject(this.editPlane);
    if (hits.length > 0) {
      this.editorRoot.updateWorldMatrix(true, false);
      const localP = this.editorRoot.worldToLocal(hits[0].point.clone());
      const localX = Math.round(localP.x * 2) / 2;
      const localZ = Math.round(localP.z * 2) / 2;
      const clampedX = Math.max(this.clampMinX, Math.min(this.clampMaxX, localX));
      const clampedZ = Math.max(this.clampMinZ, Math.min(this.clampMaxZ, localZ));
      this.ghostGroup.position.set(clampedX, this.floorY, clampedZ);
      this.ghostGroup.visible = true;
    } else {
      this.ghostGroup.visible = false;
    }
  }

  public setGhostAtFloorCenter(visible: boolean): void {
    if (!visible || this.deleteMode) {
      this.ghostGroup.visible = false;
      return;
    }
    const centerPx = Math.round(((this.clampMinX + this.clampMaxX) * 0.5) * 2) / 2;
    const centerPz = Math.round(((this.clampMinZ + this.clampMaxZ) * 0.5) * 2) / 2;
    this.ghostGroup.position.set(centerPx, this.floorY, centerPz);
    this.ghostGroup.rotation.y = this.previewRotY;
    this.ghostGroup.visible = true;
  }

  public deleteItemFromRay(raycaster: THREE.Raycaster): boolean {
    const targets = Array.from(this.itemMeshes.values());
    const hits = raycaster.intersectObjects(targets, true);
    if (hits.length > 0) {
      let obj: THREE.Object3D | null = hits[0].object;
      while (obj && !obj.userData.houseItemId) {
        obj = obj.parent;
      }
      if (obj?.userData.houseItemId) {
        this.pushUndo();
        const id = obj.userData.houseItemId as string;
        this.data.items = this.data.items.filter((i) => i.id !== id);
        this.save();
        this.renderAllItems();
        return true;
      }
    }

    // Touch-friendly fallback: intersect floor plane and delete closest item within 0.95m (local villa space)
    const planeHits = raycaster.intersectObject(this.editPlane);
    if (planeHits.length > 0 && this.data.items.length > 0) {
      this.editorRoot.updateWorldMatrix(true, false);
      const localP = this.editorRoot.worldToLocal(planeHits[0].point.clone());
      let bestItem: HouseItem | null = null;
      let bestDist = 0.95;
      for (const item of this.data.items) {
        const d = Math.hypot(item.pos[0] - localP.x, item.pos[2] - localP.z);
        if (d <= bestDist) {
          bestDist = d;
          bestItem = item;
        }
      }
      if (bestItem) {
        this.pushUndo();
        const id = bestItem.id;
        this.data.items = this.data.items.filter((i) => i.id !== id);
        this.save();
        this.renderAllItems();
        return true;
      }
    }

    return false;
  }

  public handleClick(raycaster: THREE.Raycaster, forceDelete: boolean): 'placed' | 'deleted' | 'limit' | 'none' {
    if (forceDelete || this.deleteMode) {
      return this.deleteItemFromRay(raycaster) ? 'deleted' : 'none';
    }

    const hits = raycaster.intersectObject(this.editPlane);
    if (hits.length > 0) {
      if (this.data.items.length >= HouseSystem.MAX_ITEMS) return 'limit';
      this.pushUndo();
      this.editorRoot.updateWorldMatrix(true, false);
      const localP = this.editorRoot.worldToLocal(hits[0].point.clone());
      const localX = Math.max(
        this.clampMinX,
        Math.min(this.clampMaxX, Math.round(localP.x * 2) / 2)
      );
      const localZ = Math.max(
        this.clampMinZ,
        Math.min(this.clampMaxZ, Math.round(localP.z * 2) / 2)
      );
      const newItem: HouseItem = {
        id: 'hi_' + Math.random().toString(36).slice(2, 8),
        assetId: this.selectedAsset,
        pos: [localX, 0, localZ],
        rotY: this.previewRotY,
        color: this.selectedColor
      };
      this.data.items.push(newItem);
      this.save();
      this.renderAllItems();
      return 'placed';
    }
    return 'none';
  }

  public getTrampolinePositions(): THREE.Vector3[] {
    this.editorRoot.updateWorldMatrix(true, false);
    return this.data.items
      .filter((i) => i.assetId === 'trampoline')
      .map((i) =>
        new THREE.Vector3(i.pos[0], this.floorY + i.pos[1], i.pos[2]).applyMatrix4(this.editorRoot.matrixWorld)
      );
  }

  public update(dt: number) {
    this.animTime += dt;
    for (const s of this.animStars) {
      s.rotation.y += dt * 1.3;
      s.position.y = 1.08 + Math.sin(this.animTime * 2.6) * 0.04;
    }
    for (const f of this.animFish) {
      const s = Math.sin(this.animTime * f.speed + f.phase);
      const c = Math.cos(this.animTime * f.speed + f.phase);
      f.obj.position.x = s * f.ampX;
      f.obj.position.y = f.baseY + Math.sin(this.animTime * 2.2 + f.phase) * 0.04;
      f.obj.rotation.y = c >= 0 ? 0 : Math.PI;
    }
    if (this.animDiscoTiles.length > 0) {
      const step = Math.floor(this.animTime * 3.5);
      for (let i = 0; i < this.animDiscoTiles.length; i++) {
        const hue = ((step + i) * 0.14) % 1;
        this.animDiscoTiles[i].emissive.setHSL(hue, 0.92, 0.56);
        this.animDiscoTiles[i].color.setHSL(hue, 0.88, 0.62);
      }
    }
    if (this.animRgbStrips.length > 0) {
      const hue = (this.animTime * 0.25) % 1;
      for (const m of this.animRgbStrips) {
        m.emissive.setHSL(hue, 0.95, 0.55);
      }
    }
  }

  private renderAllItems() {
    for (const mesh of this.itemMeshes.values()) {
      this.editorRoot.remove(mesh);
    }
    this.itemMeshes.clear();
    this.animStars = [];
    this.animFish = [];
    this.animDiscoTiles = [];
    this.animRgbStrips = [];

    for (const item of this.data.items) {
      const mesh = this.createFurnitureMesh(item.assetId, item.color, false);
      mesh.position.set(item.pos[0], this.floorY + item.pos[1], item.pos[2]);
      mesh.rotation.y = item.rotY;
      mesh.userData.houseItemId = item.id;
      this.editorRoot.add(mesh);
      this.itemMeshes.set(item.id, mesh);
    }
  }

  private createFurnitureMesh(type: FurnitureId, color: string, isGhost: boolean): THREE.Group {
    const g = new THREE.Group();
    const mk = (hex: string, rough = 0.46, metal = 0, emissive?: string, emissiveIntensity = 0, alpha = 1) =>
      new THREE.MeshStandardMaterial({
        color: hex,
        roughness: rough,
        metalness: metal,
        emissive: emissive ? new THREE.Color(emissive) : undefined,
        emissiveIntensity,
        transparent: isGhost || alpha < 1,
        opacity: isGhost ? 0.55 : alpha
      });

    const mat = mk(color, 0.45);
    const whiteMat = mk('#fffaf5', 0.36);
    const woodMat = mk('#d4a373', 0.62);
    const goldMat = mk('#ffd24c', 0.25, 0.55);
    const darkMat = mk('#1e293b', 0.42);
    const pinkAccent = mk('#ff85b3', 0.45);
    const pastelYellow = mk('#fde68a', 0.42);

    if (type === 'sofa') {
      // Plush Rounded Tufted Sofa with 4 Tapered Wooden Legs & 2 Contrasting Throw Pillows!
      for (const lx of [-0.88, 0.88]) {
        for (const lz of [-0.34, 0.34]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.032, 0.16, 8), woodMat);
          leg.position.set(lx, 0.08, lz);
          g.add(leg);
        }
      }
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.22, 0.88), mat);
      base.position.y = 0.26;
      base.castShadow = !isGhost;
      g.add(base);
      for (const cx of [-0.46, 0.46]) {
        const cush = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.2, 0.82), mat);
        cush.position.set(cx, 0.45, 0.04);
        cush.castShadow = !isGhost;
        const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.86, 10), mat);
        roll.rotation.z = Math.PI / 2;
        roll.position.set(cx, 0.45, 0.44);
        g.add(cush, roll);
      }
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.58, 0.24), mat);
      back.position.set(0, 0.72, -0.34);
      back.castShadow = !isGhost;
      const topRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.96, 10), mat);
      topRoll.rotation.z = Math.PI / 2;
      topRoll.position.set(0, 1.0, -0.34);
      g.add(back, topRoll);
      for (const sx of [-0.94, 0.94]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.44, 0.88), mat);
        arm.position.set(sx, 0.52, 0);
        const armTop = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.88, 10), mat);
        armTop.rotation.x = Math.PI / 2;
        armTop.position.set(sx, 0.74, 0);
        g.add(arm, armTop);
      }
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.14), whiteMat);
      p1.position.set(-0.62, 0.68, -0.14);
      p1.rotation.set(-0.2, 0.25, 0.15);
      const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.32, 0.14), pastelYellow);
      p2.position.set(0.62, 0.68, -0.14);
      p2.rotation.set(-0.2, -0.25, -0.15);
      g.add(p1, p2);
    } else if (type === 'table') {
      // Cute Cafe Table with Tapered Legs, Table Runner, Mini Vase & Pink Cupcakes!
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.72, 0.1, 20), mat);
      top.position.y = 0.66;
      top.castShadow = !isGhost;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.035, 8, 24), goldMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.66;
      const runner = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.015, 1.32), whiteMat);
      runner.position.y = 0.715;
      g.add(top, rim, runner);
      for (const a of [0.78, 2.35, 3.92, 5.5]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 0.64, 8), woodMat);
        leg.position.set(Math.cos(a) * 0.52, 0.32, Math.sin(a) * 0.52);
        g.add(leg);
      }
      // Mini Flower Vase + Frosted Cupcake Plate
      const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.2, 10), whiteMat);
      vase.position.set(-0.22, 0.81, -0.1);
      const flw = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), pinkAccent);
      flw.position.set(-0.22, 0.96, -0.1);
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.03, 14), whiteMat);
      plate.position.set(0.22, 0.73, 0.12);
      const cupBase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.1, 10), pastelYellow);
      cupBase.position.set(0.22, 0.79, 0.12);
      const frosting = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), pinkAccent);
      frosting.position.set(0.22, 0.87, 0.12);
      g.add(vase, flw, plate, cupBase, frosting);
    } else if (type === 'bed') {
      // Dreamy Princess / Kuromi 4-Poster Canopy Bed with Fluffy Duvet, Pillows & Mini Plushie!
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.34, 2.15), whiteMat);
      frame.position.y = 0.24;
      frame.castShadow = !isGhost;
      const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.22, 2.02), whiteMat);
      mattress.position.y = 0.46;
      const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.22, 1.48), mat);
      blanket.position.set(0, 0.5, 0.24);
      blanket.castShadow = !isGhost;
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.86, 0.14), mat);
      head.position.set(0, 0.82, -1.0);
      g.add(frame, mattress, blanket, head);
      for (const px of [-0.36, 0.36]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.18, 0.38), whiteMat);
        pil.position.set(px, 0.64, -0.72);
        pil.rotation.x = 0.18;
        g.add(pil);
      }
      // Cute Mini Plushie sitting on pillow
      const plush = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), pinkAccent);
      plush.position.set(0, 0.72, -0.42);
      const pHead = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), pinkAccent);
      pHead.position.set(0, 0.89, -0.42);
      g.add(plush, pHead);
      // 4 Slender Gold Canopy Posts + Draped Top Canopy!
      for (const cx of [-0.74, 0.74]) {
        for (const cz of [-1.02, 1.02]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 2.15, 8), goldMat);
          post.position.set(cx, 1.12, cz);
          const fin = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), goldMat);
          fin.position.set(cx, 2.24, cz);
          g.add(post, fin);
        }
      }
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.14, 2.2), mk(color, 0.4, 0, color, 0.12, 0.84));
      canopy.position.set(0, 2.16, 0);
      g.add(canopy);
    } else if (type === 'chair') {
      // Pro RGB Streamer Gaming Chair on 5-Spoke Caster Base + Headrest Pillow + Glowing RGB Trim!
      const rgbMat = mk('#c084fc', 0.2, 0, '#c084fc', 1.45);
      if (!isGhost) this.animRgbStrips.push(rgbMat);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.36, 10), darkMat);
      hub.position.y = 0.24;
      g.add(hub);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.38), darkMat);
        spoke.position.set(Math.sin(a) * 0.18, 0.08, Math.cos(a) * 0.18);
        spoke.rotation.y = a;
        const wheel = new THREE.Mesh(new THREE.SphereGeometry(0.045, 7, 6), darkMat);
        wheel.position.set(Math.sin(a) * 0.34, 0.045, Math.cos(a) * 0.34);
        g.add(spoke, wheel);
      }
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.64), mat);
      seat.position.y = 0.46;
      seat.castShadow = !isGhost;
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.88, 0.14), mat);
      back.position.set(0, 0.94, -0.26);
      back.castShadow = !isGhost;
      const insert = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.72, 0.155), whiteMat);
      insert.position.set(0, 0.94, -0.25);
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.1), pinkAccent);
      pillow.position.set(0, 1.24, -0.16);
      g.add(seat, back, insert, pillow);
      for (const sx of [-0.34, 0.34]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.84, 0.16), rgbMat);
        wing.position.set(sx, 0.94, -0.24);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.42), darkMat);
        arm.position.set(sx, 0.68, 0);
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 6), darkMat);
        strut.position.set(sx, 0.56, 0);
        g.add(wing, arm, strut);
      }
    } else if (type === 'lamp') {
      // Aesthetic Arched Coquette Floor Lamp with Warm Glowing Orb & Fluted Shade!
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.08, 16), goldMat);
      base.position.y = 0.04;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.68, 10), goldMat);
      pole.position.y = 0.88;
      const arm = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.032, 8, 16, Math.PI * 0.75), goldMat);
      arm.position.set(0.34, 1.72, 0);
      const shade = new THREE.Mesh(
        new THREE.ConeGeometry(0.34, 0.36, 14, 1, true),
        mk(color, 0.35, 0, color, 0.45)
      );
      shade.material.side = THREE.DoubleSide;
      shade.position.set(0.58, 1.68, 0);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), mk('#fff8dc', 0.1, 0, '#ffd875', 1.55));
      bulb.position.set(0.58, 1.56, 0);
      g.add(base, pole, arm, shade, bulb);
    } else if (type === 'plant') {
      // Lush Multi-Leaf Potted Monstera in Gold-Trimmed Ceramic Pot!
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 0.48, 14), whiteMat);
      pot.position.y = 0.24;
      pot.castShadow = !isGhost;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.32, 0.07, 14), goldMat);
      band.position.y = 0.42;
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 12), mk('#5c3d2e', 0.9));
      soil.position.y = 0.47;
      g.add(pot, band, soil);
      const leafMat = mk('#16a34a', 0.58);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const h = 0.72 + (i % 3) * 0.22;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, h - 0.35, 6), leafMat);
        stem.position.set(Math.cos(a) * 0.12, 0.45 + (h - 0.35) * 0.45, Math.sin(a) * 0.12);
        stem.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3);
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), i % 2 === 0 ? leafMat : mk('#22c55e', 0.55));
        leaf.scale.set(1.05, 0.12, 1.38);
        leaf.position.set(Math.cos(a) * 0.28, h, Math.sin(a) * 0.28);
        leaf.rotation.set(0.45, a, 0);
        leaf.castShadow = !isGhost;
        g.add(stem, leaf);
      }
    } else if (type === 'rug') {
      // Fluffy Layered Patterned Star Rug with Gold Trim!
      const outer = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.54, 0.036, 28), mat);
      outer.position.y = 0.018;
      const border = new THREE.Mesh(new THREE.TorusGeometry(1.44, 0.035, 8, 28), whiteMat);
      border.rotation.x = Math.PI / 2;
      border.position.y = 0.032;
      const inner = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.04, 24), whiteMat);
      inner.position.y = 0.024;
      const starMotif = new THREE.Mesh(createFivePointStarGeo(0.72, 0.34, 0.022), mat);
      starMotif.rotation.x = Math.PI / 2;
      starMotif.position.y = 0.048;
      g.add(outer, border, inner, starMotif);
    } else if (type === 'trampoline') {
      // Realistic 6-Leg Mini Indoor Safety Trampoline with Spring Pad & Safety Posts!
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 8), darkMat);
        leg.position.set(Math.cos(a) * 0.82, 0.17, Math.sin(a) * 0.82);
        g.add(leg);
      }
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.12, 10, 24), mat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.36;
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.08, 20), darkMat);
      pad.position.y = 0.36;
      const centerStar = new THREE.Mesh(createFivePointStarGeo(0.32, 0.15, 0.02), goldMat);
      centerStar.rotation.x = Math.PI / 2;
      centerStar.position.y = 0.41;
      g.add(rim, pad, centerStar);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.65, 8), mat);
        post.position.set(Math.cos(a) * 0.92, 0.65, Math.sin(a) * 0.92);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), goldMat);
        cap.position.set(Math.cos(a) * 0.92, 0.98, Math.sin(a) * 0.92);
        g.add(post, cap);
      }
    } else if (type === 'star_lamp') {
      // Genuine Sculpted Glowing 5-Point 3D Star Lamp (NOT an octahedron!)
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.12, 14), whiteMat);
      base.position.y = 0.06;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.56, 10), goldMat);
      stem.position.y = 0.38;
      const starMesh = new THREE.Mesh(
        createFivePointStarGeo(0.46, 0.21, 0.14),
        mk(color, 0.18, 0.1, color, 0.95)
      );
      starMesh.position.y = 1.08;
      if (!isGhost) this.animStars.push(starMesh);
      g.add(base, stem, starMesh);
    } else if (type === 'vanity') {
      // Hollywood Light-Bulb Vanity Mirror + Stool + Perfume Bottles!
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.1, 0.58), whiteMat);
      top.position.y = 0.74;
      top.castShadow = !isGhost;
      const drawer = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.2, 0.5), mat);
      drawer.position.y = 0.6;
      g.add(top, drawer);
      for (const lx of [-0.58, 0.58]) {
        for (const lz of [-0.2, 0.2]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.025, 0.7, 8), goldMat);
          leg.position.set(lx, 0.35, lz);
          g.add(leg);
        }
      }
      const mFrame = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.92, 0.08), mat);
      mFrame.position.set(0, 1.28, -0.22);
      const mGlass = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.76, 0.09), mk('#dbeafe', 0.06, 0.55));
      mGlass.position.set(0, 1.28, -0.21);
      g.add(mFrame, mGlass);
      const bulbMat = mk('#fffbeb', 0.15, 0, '#ffd875', 1.45);
      for (const [ux, uy] of [
        [-0.5, 0.94], [-0.5, 1.24], [-0.5, 1.54], [-0.25, 1.68], [0, 1.68], [0.25, 1.68], [0.5, 1.54], [0.5, 1.24], [0.5, 0.94]
      ]) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.04, 7, 6), bulbMat);
        b.position.set(ux, uy, -0.16);
        g.add(b);
      }
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.16, 14), mat);
      stool.position.set(0, 0.44, 0.56);
      const sPed = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.16, 0.36, 10), goldMat);
      sPed.position.set(0, 0.18, 0.56);
      g.add(stool, sPed);
    } else if (type === 'aquarium') {
      // Glowing Cyan Aquarium Cabinet with Coral & 3 Animated Swimming Fish!
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.62, 0.56), whiteMat);
      cab.position.y = 0.31;
      cab.castShadow = !isGhost;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.6), mat);
      trim.position.y = 0.64;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.6), mat);
      lid.position.y = 1.58;
      const tank = new THREE.Mesh(
        new THREE.BoxGeometry(1.48, 0.88, 0.5),
        mk('#38bdf8', 0.1, 0, '#0284c7', 0.68, 0.46)
      );
      tank.position.y = 1.1;
      const sand = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.1, 0.44), pastelYellow);
      sand.position.y = 0.72;
      const coral1 = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), pinkAccent);
      coral1.position.set(-0.42, 0.84, 0);
      const coral2 = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.28, 7), mk('#4ade80', 0.5));
      coral2.position.set(0.45, 0.88, 0);
      g.add(cab, trim, lid, tank, sand, coral1, coral2);
      const fCols = ['#ff6b00', '#facc15', '#ff5d9e'];
      fCols.forEach((fc, i) => {
        const fish = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), mk(fc, 0.3));
        fish.scale.set(1.5, 0.85, 0.5);
        const by = 0.96 + i * 0.18;
        fish.position.set(0, by, (i - 1) * 0.08);
        g.add(fish);
        if (!isGhost) {
          this.animFish.push({ obj: fish, baseY: by, ampX: 0.48, speed: 0.9 + i * 0.25, phase: i * 2.1 });
        }
      });
    } else if (type === 'boba_bar') {
      // Pastel Boba & Donut Snack Bar with Striped Canopy, Boba Cups & Frosted Donuts!
      const counter = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.92, 0.72), whiteMat);
      counter.position.y = 0.46;
      counter.castShadow = !isGhost;
      const frontPanel = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.7, 0.75), mat);
      frontPanel.position.y = 0.44;
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.08, 0.8), mat);
      top.position.y = 0.95;
      g.add(counter, frontPanel, top);
      for (const px of [-0.76, 0.76]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.15, 8), goldMat);
        post.position.set(px, 1.5, -0.26);
        g.add(post);
      }
      const awning = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.14, 0.76), mat);
      awning.position.set(0, 2.08, 0.02);
      awning.rotation.x = 0.22;
      g.add(awning);
      // 3 Boba Cups & 2 Pink Donuts on Counter
      [-0.48, -0.22, 0.04].forEach((bx, i) => {
        const cup = new THREE.Mesh(
          new THREE.CylinderGeometry(0.075, 0.058, 0.22, 10),
          mk(['#c084fc', '#ff7eb6', '#86efac'][i], 0.2)
        );
        cup.position.set(bx, 1.1, 0.08);
        const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 6), darkMat);
        straw.position.set(bx, 1.25, 0.08);
        g.add(cup, straw);
      });
      for (const dx of [0.38, 0.62]) {
        const donut = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.042, 8, 14), pinkAccent);
        donut.rotation.x = Math.PI / 2;
        donut.position.set(dx, 1.04, 0.08);
        g.add(donut);
      }
    } else if (type === 'plushie_beanbag') {
      // Oversized Squishy Beanbag + Adorable 3D Teddy Bear Plushie!
      const bag = new THREE.Mesh(new THREE.SphereGeometry(0.66, 16, 12), mat);
      bag.scale.set(1.08, 0.62, 1.08);
      bag.position.y = 0.36;
      bag.castShadow = !isGhost;
      const backPuff = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), mat);
      backPuff.position.set(0, 0.56, -0.28);
      g.add(bag, backPuff);
      // Cute Teddy Bear sitting snugly on beanbag!
      const bearMat = mk('#d99b66', 0.68);
      const snoutMat = mk('#fef3c7', 0.6);
      const bBody = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), bearMat);
      bBody.position.set(0.06, 0.68, 0.06);
      const bHead = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), bearMat);
      bHead.position.set(0.06, 0.96, 0.08);
      const snout = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), snoutMat);
      snout.position.set(0.06, 0.92, 0.23);
      for (const sx of [-0.13, 0.13]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), bearMat);
        ear.position.set(0.06 + sx, 1.1, 0.06);
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), darkMat);
        eye.position.set(0.06 + sx * 0.52, 0.99, 0.23);
        g.add(ear, eye);
      }
      g.add(bBody, bHead, snout);
    } else if (type === 'disco_floor') {
      // Glowing 3x3 Rainbow Neon Dance Floor Pad!
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.08, 2.38), darkMat);
      frame.position.y = 0.04;
      g.add(frame);
      const palette = ['#ff4fd8', '#38bdf8', '#fde047', '#4ade80', '#c084fc', '#fb923c'];
      for (let rx = -1; rx <= 1; rx++) {
        for (let rz = -1; rz <= 1; rz++) {
          const idx = (rx + 1) * 3 + (rz + 1);
          const col = palette[idx % palette.length];
          const tMat = mk(col, 0.18, 0.1, col, 0.95);
          if (!isGhost) this.animDiscoTiles.push(tMat);
          const tile = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.7), tMat);
          tile.position.set(rx * 0.74, 0.07, rz * 0.74);
          g.add(tile);
        }
      }
    }

    return g;
  }
}
