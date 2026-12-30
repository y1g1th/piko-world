import * as THREE from 'three';
import type { FurnitureId, HouseData, HouseItem } from '../../../shared/types';
import { HOME_CENTER } from './world';
import { PARTY_HOUSE, STARTER_HOUSE } from '../data/presets';

const STORAGE_KEY = 'piko_world_house_v2';

export class HouseSystem {
  public static readonly MAX_ITEMS = 60;
  public readonly group = new THREE.Group();
  public data: HouseData;
  private itemMeshes = new Map<string, THREE.Group>();
  private undoStack: HouseItem[][] = [];

  // Editor helpers
  private gridHelper: THREE.GridHelper;
  private editPlane: THREE.Mesh;
  private ghostGroup = new THREE.Group();

  public selectedAsset: FurnitureId = 'sofa';
  public selectedColor = '#FF6B9D';
  public previewRotY = 0;
  public deleteMode = false;

  constructor() {
    this.data = this.load();

    // Grid overlay shown only in edit mode (sits flush on Blender luxury villa hardwood floor!)
    this.gridHelper = new THREE.GridHelper(9.5, 19, '#3b82f6', '#93c5fd');
    this.gridHelper.position.set(HOME_CENTER.x - 1.5, 0.48, HOME_CENTER.z + 1.2);
    this.gridHelper.visible = false;
    this.group.add(this.gridHelper);

    // Invisible raycast floor plane for placement
    this.editPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(9.5, 9.5),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.editPlane.rotation.x = -Math.PI / 2;
    this.editPlane.position.set(HOME_CENTER.x - 1.5, 0.46, HOME_CENTER.z + 1.2);
    this.group.add(this.editPlane);

    this.ghostGroup.visible = false;
    this.group.add(this.ghostGroup);
    this.rebuildGhost();
    this.renderAllItems();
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
      const p = hits[0].point;
      const localX = Math.round((p.x - (HOME_CENTER.x - 1.5)) * 2) / 2;
      const localZ = Math.round((p.z - (HOME_CENTER.z + 1.2)) * 2) / 2;
      const clampedX = Math.max(-4.2, Math.min(4.2, localX));
      const clampedZ = Math.max(-4.2, Math.min(4.2, localZ));
      this.ghostGroup.position.set(HOME_CENTER.x - 1.5 + clampedX, 0.46, HOME_CENTER.z + 1.2 + clampedZ);
      this.ghostGroup.visible = true;
    } else {
      this.ghostGroup.visible = false;
    }
  }

  public handleClick(raycaster: THREE.Raycaster, forceDelete: boolean): 'placed' | 'deleted' | 'limit' | 'none' {
    if (forceDelete || this.deleteMode) {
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
          return 'deleted';
        }
      }
      return 'none';
    }

    const hits = raycaster.intersectObject(this.editPlane);
    if (hits.length > 0) {
      if (this.data.items.length >= HouseSystem.MAX_ITEMS) return 'limit';
      this.pushUndo();
      const p = hits[0].point;
      const localX = Math.max(-4.2, Math.min(4.2, Math.round((p.x - (HOME_CENTER.x - 1.5)) * 2) / 2));
      const localZ = Math.max(-4.2, Math.min(4.2, Math.round((p.z - (HOME_CENTER.z + 1.2)) * 2) / 2));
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
    return this.data.items
      .filter((i) => i.assetId === 'trampoline')
      .map((i) => new THREE.Vector3(HOME_CENTER.x - 1.5 + i.pos[0], 0.46 + i.pos[1], HOME_CENTER.z + 1.2 + i.pos[2]));
  }

  private renderAllItems() {
    for (const mesh of this.itemMeshes.values()) {
      this.group.remove(mesh);
    }
    this.itemMeshes.clear();

    for (const item of this.data.items) {
      const mesh = this.createFurnitureMesh(item.assetId, item.color, false);
      mesh.position.set(HOME_CENTER.x - 1.5 + item.pos[0], 0.46 + item.pos[1], HOME_CENTER.z + 1.2 + item.pos[2]);
      mesh.rotation.y = item.rotY;
      mesh.userData.houseItemId = item.id;
      this.group.add(mesh);
      this.itemMeshes.set(item.id, mesh);
    }
  }

  private createFurnitureMesh(type: FurnitureId, color: string, isGhost: boolean): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.5,
      transparent: isGhost,
      opacity: isGhost ? 0.55 : 1
    });
    const whiteMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.45,
      transparent: isGhost,
      opacity: isGhost ? 0.55 : 1
    });
    const woodMat = new THREE.MeshStandardMaterial({
      color: '#d4a373',
      roughness: 0.7,
      transparent: isGhost,
      opacity: isGhost ? 0.55 : 1
    });

    if (type === 'sofa') {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.5, 0.95), mat);
      seat.position.y = 0.35;
      seat.castShadow = !isGhost;
      g.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.65, 0.28), mat);
      back.position.set(0, 0.78, -0.34);
      back.castShadow = !isGhost;
      g.add(back);
      for (const side of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.55, 0.95), mat);
        arm.position.set(side * 0.95, 0.55, 0);
        g.add(arm);
      }
    } else if (type === 'table') {
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 1.0), mat);
      top.position.y = 0.65;
      top.castShadow = !isGhost;
      g.add(top);
      for (const x of [-0.6, 0.6]) {
        for (const z of [-0.35, 0.35]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.62, 8), woodMat);
          leg.position.set(x, 0.31, z);
          g.add(leg);
        }
      }
    } else if (type === 'bed') {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.38, 2.3), woodMat);
      frame.position.y = 0.22;
      frame.castShadow = !isGhost;
      g.add(frame);
      const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.28, 1.75), mat);
      blanket.position.set(0, 0.48, 0.22);
      g.add(blanket);
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.22, 0.45), whiteMat);
      pillow.position.set(0, 0.52, -0.82);
      g.add(pillow);
    } else if (type === 'chair') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 0.12, 12), whiteMat);
      base.position.y = 0.08;
      g.add(base);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.16, 0.72), mat);
      seat.position.y = 0.48;
      seat.castShadow = !isGhost;
      g.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.9, 0.16), mat);
      back.position.set(0, 0.96, -0.28);
      back.castShadow = !isGhost;
      g.add(back);
    } else if (type === 'lamp') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.8, 8), woodMat);
      pole.position.y = 0.9;
      g.add(pole);
      const shade = new THREE.Mesh(
        new THREE.ConeGeometry(0.42, 0.55, 14),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, transparent: isGhost, opacity: isGhost ? 0.55 : 1 })
      );
      shade.position.y = 1.85;
      g.add(shade);
    } else if (type === 'plant') {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.48, 12), woodMat);
      pot.position.y = 0.24;
      g.add(pot);
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 12), mat);
      bush.position.y = 0.78;
      bush.castShadow = !isGhost;
      g.add(bush);
    } else if (type === 'rug') {
      const rug = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.05, 24), mat);
      rug.position.y = 0.03;
      g.add(rug);
    } else if (type === 'trampoline') {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.12, 10, 20), mat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.32;
      g.add(rim);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.1, 18), whiteMat);
      pad.position.y = 0.32;
      g.add(pad);
    } else if (type === 'star_lamp') {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.5, 10), whiteMat);
      stand.position.y = 0.25;
      g.add(stand);
      const star = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.45, 0),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45, transparent: isGhost, opacity: isGhost ? 0.55 : 1 })
      );
      star.position.y = 1.05;
      g.add(star);
    }

    return g;
  }
}
