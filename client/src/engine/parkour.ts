import * as THREE from 'three';
import type { ParkourBlock, ParkourBlockType, ParkourData } from '../../../shared/types';
import { LAVA_PARKOUR, STARTER_PARKOUR } from '../data/presets';

const STORAGE_KEY = 'piko_world_parkour_v1';
const BEST_STORAGE_KEY = 'piko_world_parkour_best_v1';
export const PARKOUR_ORIGIN = new THREE.Vector3(0, 48, 0);

interface RuntimeBlock {
  data: ParkourBlock;
  mesh: THREE.Group;
  basePos: THREE.Vector3;
  currentPos: THREE.Vector3;
  deltaX: number;
  collected?: boolean;
}

export class ParkourSystem {
  public static readonly MAX_BLOCKS = 120;
  public readonly group = new THREE.Group();
  public data: ParkourData;
  private runtimeBlocks: RuntimeBlock[] = [];
  private undoStack: ParkourBlock[][] = [];
  public bestTimes: Partial<Record<'rainbow' | 'lava', number>> = {};

  // Play state
  public spawnPos = new THREE.Vector3(0, 49.4, 0);
  public checkpointPos = new THREE.Vector3(0, 49.4, 0);
  public startTime = 0;
  public finished = false;
  public elapsedSec = 0;

  // UGC Builder helpers
  private gridHelper: THREE.GridHelper;
  private buildPlane: THREE.Mesh;
  private ghostGroup = new THREE.Group();
  public buildY = 0;
  public selectedType: ParkourBlockType = 'platform';
  public selectedColor = '#4D96FF';
  public deleteMode = false;
  public activeTheme: 'rainbow' | 'lava' = 'rainbow';
  private lavaFloor: THREE.Mesh;

  private animTime = 0;

  constructor() {
    this.data = this.load();
    this.bestTimes = this.loadBestTimes();

    this.gridHelper = new THREE.GridHelper(64, 32, '#ffd23f', '#ffffff');
    this.gridHelper.position.set(PARKOUR_ORIGIN.x, PARKOUR_ORIGIN.y + 0.05, PARKOUR_ORIGIN.z - 22);
    this.gridHelper.visible = false;
    this.group.add(this.gridHelper);

    this.buildPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(72, 72),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.buildPlane.rotation.x = -Math.PI / 2;
    this.buildPlane.position.set(PARKOUR_ORIGIN.x, PARKOUR_ORIGIN.y, PARKOUR_ORIGIN.z - 22);
    this.group.add(this.buildPlane);

    this.ghostGroup.visible = false;
    this.group.add(this.ghostGroup);

    // Glowing Yellow-Magenta Neon Lava Floor (shown when Galakxy Lava Parkour is active!)
    const lavaCanvas = document.createElement('canvas');
    lavaCanvas.width = 256;
    lavaCanvas.height = 256;
    const lctx = lavaCanvas.getContext('2d')!;
    const grad = lctx.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0, '#facc15');
    grad.addColorStop(0.5, '#ec4899');
    grad.addColorStop(1, '#f97316');
    lctx.fillStyle = grad;
    lctx.fillRect(0, 0, 256, 256);
    const lavaTex = new THREE.CanvasTexture(lavaCanvas);
    lavaTex.wrapS = THREE.RepeatWrapping;
    lavaTex.wrapT = THREE.RepeatWrapping;
    lavaTex.repeat.set(6, 8);
    this.lavaFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(54, 74),
      new THREE.MeshBasicMaterial({ map: lavaTex, transparent: true, opacity: 0.88 })
    );
    this.lavaFloor.rotation.x = -Math.PI / 2;
    this.lavaFloor.position.set(PARKOUR_ORIGIN.x, PARKOUR_ORIGIN.y - 3.6, PARKOUR_ORIGIN.z - 25);
    this.lavaFloor.visible = false;
    this.group.add(this.lavaFloor);

    this.rebuildGhost();
    this.rebuildCourse();
  }

  private load(): ParkourData {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ParkourData;
        if (parsed && parsed.schemaVersion === 1 && Array.isArray(parsed.blocks) && parsed.blocks.length > 0) {
          return parsed;
        }
      }
    } catch {
      // fallback
    }
    return structuredClone(STARTER_PARKOUR);
  }

  public save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // ignore
    }
  }

  private loadBestTimes(): Partial<Record<'rainbow' | 'lava', number>> {
    try {
      const raw = localStorage.getItem(BEST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const out: Partial<Record<'rainbow' | 'lava', number>> = {};
        if (typeof parsed?.rainbow === 'number' && Number.isFinite(parsed.rainbow) && parsed.rainbow > 0) {
          out.rainbow = parsed.rainbow;
        }
        if (typeof parsed?.lava === 'number' && Number.isFinite(parsed.lava) && parsed.lava > 0) {
          out.lava = parsed.lava;
        }
        return out;
      }
    } catch {
      // ignore
    }
    return {};
  }

  public get currentBestSec(): number | null {
    return this.bestTimes[this.activeTheme] ?? null;
  }

  public recordFinishTime(timeSec: number): { isNewRecord: boolean; bestSec: number } {
    const prev = this.bestTimes[this.activeTheme];
    const isNewRecord = prev === undefined || timeSec < prev;
    if (isNewRecord) {
      this.bestTimes[this.activeTheme] = Number(timeSec.toFixed(2));
      try {
        localStorage.setItem(BEST_STORAGE_KEY, JSON.stringify(this.bestTimes));
      } catch {
        // ignore
      }
    }
    return { isNewRecord, bestSec: this.bestTimes[this.activeTheme] ?? timeSec };
  }

  public get blockCount(): number {
    return this.data.blocks.length;
  }

  public get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  private pushUndo() {
    this.undoStack.push(structuredClone(this.data.blocks));
    if (this.undoStack.length > 25) this.undoStack.shift();
  }

  public undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.data.blocks = prev;
    this.save();
    this.rebuildCourse();
    return true;
  }

  public resetToStarter() {
    this.pushUndo();
    this.activeTheme = 'rainbow';
    this.lavaFloor.visible = false;
    this.data = structuredClone(STARTER_PARKOUR);
    this.save();
    this.rebuildCourse();
  }

  public loadLavaPreset() {
    this.pushUndo();
    this.activeTheme = 'lava';
    this.lavaFloor.visible = true;
    this.data = structuredClone(LAVA_PARKOUR);
    this.save();
    this.rebuildCourse();
  }

  public exportShareCode(): string {
    const json = JSON.stringify(this.data);
    return btoa(unescape(encodeURIComponent(json)));
  }

  public importShareCode(code: string): boolean {
    try {
      const json = decodeURIComponent(escape(atob(code.trim())));
      const parsed = JSON.parse(json) as ParkourData;
      if (parsed && parsed.schemaVersion === 1 && Array.isArray(parsed.blocks) && parsed.blocks.length > 0 && parsed.blocks.length <= 120) {
        this.pushUndo();
        this.data = parsed;
        this.save();
        this.rebuildCourse();
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  public setBuildMode(enabled: boolean) {
    this.gridHelper.visible = enabled;
    this.ghostGroup.visible = enabled && !this.deleteMode;
    this.lavaFloor.visible = !enabled && this.activeTheme === 'lava';
    this.updateBuildHeight(this.buildY);
  }

  public updateBuildHeight(y: number) {
    this.buildY = Math.max(0, Math.min(24, y));
    this.gridHelper.position.y = PARKOUR_ORIGIN.y + this.buildY + 0.05;
    this.buildPlane.position.y = PARKOUR_ORIGIN.y + this.buildY;
  }

  public setTool(type: ParkourBlockType, color: string, deleteMode: boolean) {
    this.selectedType = type;
    this.selectedColor = color;
    this.deleteMode = deleteMode;
    this.rebuildGhost();
  }

  private rebuildGhost() {
    this.ghostGroup.clear();
    this.ghostGroup.add(this.createBlockMesh(this.selectedType, this.selectedColor, true));
  }

  public updateGhostFromRay(raycaster: THREE.Raycaster, active: boolean) {
    if (!active || this.deleteMode) {
      this.ghostGroup.visible = false;
      return;
    }
    const hits = raycaster.intersectObject(this.buildPlane);
    if (hits.length > 0) {
      const p = hits[0].point;
      const gx = Math.round((p.x - PARKOUR_ORIGIN.x) / 2) * 2;
      const gz = Math.round((p.z - PARKOUR_ORIGIN.z) / 2) * 2;
      this.ghostGroup.position.set(PARKOUR_ORIGIN.x + gx, PARKOUR_ORIGIN.y + this.buildY, PARKOUR_ORIGIN.z + gz);
      this.ghostGroup.visible = true;
    } else {
      this.ghostGroup.visible = false;
    }
  }

  public handleBuildClick(raycaster: THREE.Raycaster, forceDelete: boolean): 'placed' | 'deleted' | 'limit' | 'none' {
    if (forceDelete || this.deleteMode) {
      const targets = this.runtimeBlocks.map((b) => b.mesh);
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.userData.parkourBlockId) {
          obj = obj.parent;
        }
        if (obj?.userData.parkourBlockId && this.data.blocks.length > 1) {
          this.pushUndo();
          const id = obj.userData.parkourBlockId as string;
          this.data.blocks = this.data.blocks.filter((b) => b.id !== id);
          this.save();
          this.rebuildCourse();
          return 'deleted';
        }
      }
      return 'none';
    }

    const hits = raycaster.intersectObject(this.buildPlane);
    if (hits.length > 0) {
      if (this.data.blocks.length >= ParkourSystem.MAX_BLOCKS) return 'limit';
      this.pushUndo();
      const p = hits[0].point;
      const gx = Math.round((p.x - PARKOUR_ORIGIN.x) / 2) * 2;
      const gz = Math.round((p.z - PARKOUR_ORIGIN.z) / 2) * 2;
      const block: ParkourBlock = {
        id: 'pb_' + Math.random().toString(36).slice(2, 8),
        type: this.selectedType,
        pos: [gx, this.buildY, gz],
        color: this.selectedColor
      };
      this.data.blocks.push(block);
      this.save();
      this.rebuildCourse();
      return 'placed';
    }
    return 'none';
  }

  public startRun() {
    this.finished = false;
    this.startTime = performance.now();
    this.elapsedSec = 0;

    // Pick first solid platform as spawn
    const first = this.runtimeBlocks.find((b) => b.data.type === 'platform') || this.runtimeBlocks[0];
    if (first) {
      this.spawnPos.set(first.basePos.x, first.basePos.y + 1.2, first.basePos.z);
    } else {
      this.spawnPos.set(PARKOUR_ORIGIN.x, PARKOUR_ORIGIN.y + 1.2, PARKOUR_ORIGIN.z);
    }
    this.checkpointPos.copy(this.spawnPos);

    for (const b of this.runtimeBlocks) {
      if (b.data.type === 'star') {
        b.collected = false;
        b.mesh.visible = true;
      }
    }
  }

  public rebuildCourse() {
    for (const b of this.runtimeBlocks) {
      this.group.remove(b.mesh);
    }
    this.runtimeBlocks = [];

    for (const block of this.data.blocks) {
      const mesh = this.createBlockMesh(block.type, block.color, false);
      const basePos = new THREE.Vector3(
        PARKOUR_ORIGIN.x + block.pos[0],
        PARKOUR_ORIGIN.y + block.pos[1],
        PARKOUR_ORIGIN.z + block.pos[2]
      );
      mesh.position.copy(basePos);
      mesh.userData.parkourBlockId = block.id;
      this.group.add(mesh);
      this.runtimeBlocks.push({
        data: block,
        mesh,
        basePos,
        currentPos: basePos.clone(),
        deltaX: 0,
        collected: false
      });
    }
  }

  public update(dt: number) {
    this.animTime += dt;
    if (!this.finished && this.startTime > 0) {
      this.elapsedSec = (performance.now() - this.startTime) / 1000;
    }

    for (const b of this.runtimeBlocks) {
      if (b.data.type === 'moving') {
        const prevX = b.currentPos.x;
        const offsetX = Math.sin(this.animTime * 1.8 + b.basePos.z * 0.25) * 3.2;
        b.currentPos.set(b.basePos.x + offsetX, b.basePos.y, b.basePos.z);
        b.deltaX = b.currentPos.x - prevX;
        b.mesh.position.copy(b.currentPos);
      } else if (b.data.type === 'star' && !b.collected) {
        b.mesh.rotation.y += dt * 2.8;
        b.mesh.position.y = b.basePos.y + Math.sin(this.animTime * 4) * 0.25;
      }
    }
  }

  public resolvePhysics(
    playerPos: THREE.Vector3,
    velY: number,
    callbacks: {
      onTrampoline: () => void;
      onCheckpoint: (pos: THREE.Vector3) => void;
      onStar: () => void;
      onFinish: (timeSec: number) => void;
      onFall: () => void;
    }
  ): { groundY: number | null; carryDeltaX: number } {
    let groundY: number | null = null;
    let carryDeltaX = 0;

    for (const b of this.runtimeBlocks) {
      const dx = Math.abs(playerPos.x - b.currentPos.x);
      const dz = Math.abs(playerPos.z - b.currentPos.z);

      if (b.data.type === 'platform' || b.data.type === 'moving' || b.data.type === 'trampoline') {
        const half = 1.65;
        const topY = b.currentPos.y + 0.4;
        if (dx < half && dz < half && playerPos.y >= topY - 0.85 && playerPos.y <= topY + 0.5 && velY <= 0.5) {
          if (groundY === null || topY > groundY) {
            groundY = topY;
            carryDeltaX = b.data.type === 'moving' ? b.deltaX : 0;
          }
          if (b.data.type === 'trampoline' && playerPos.y <= topY + 0.2) {
            callbacks.onTrampoline();
          }
        }
      } else if (b.data.type === 'checkpoint') {
        if (dx < 1.5 && dz < 1.5 && Math.abs(playerPos.y - b.currentPos.y) < 2.2) {
          const newCp = new THREE.Vector3(b.currentPos.x, b.currentPos.y + 0.7, b.currentPos.z);
          if (this.checkpointPos.distanceTo(newCp) > 0.6) {
            this.checkpointPos.copy(newCp);
            callbacks.onCheckpoint(newCp);
          }
        }
      } else if (b.data.type === 'star' && !b.collected) {
        if (playerPos.distanceTo(new THREE.Vector3(b.currentPos.x, b.currentPos.y - 0.7, b.currentPos.z)) < 1.6) {
          b.collected = true;
          b.mesh.visible = false;
          callbacks.onStar();
        }
      } else if (b.data.type === 'finish' && !this.finished) {
        if (dx < 1.9 && dz < 1.9 && Math.abs(playerPos.y - b.currentPos.y) < 2.6) {
          this.finished = true;
          callbacks.onFinish(this.elapsedSec);
        }
      }
    }

    // Fell below parkour sky floor or touched the glowing Neon Lava surface!
    const fallLimitY = this.activeTheme === 'lava' ? PARKOUR_ORIGIN.y - 3.3 : PARKOUR_ORIGIN.y - 10;
    if (playerPos.y < fallLimitY) {
      callbacks.onFall();
    }

    return { groundY, carryDeltaX };
  }

  private createBlockMesh(type: ParkourBlockType, color: string, isGhost: boolean): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.42,
      transparent: isGhost,
      opacity: isGhost ? 0.55 : 1
    });

    if (type === 'platform' || type === 'moving') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.75, 2.8), mat);
      box.castShadow = !isGhost;
      box.receiveShadow = !isGhost;
      g.add(box);
      const topTrim = new THREE.Mesh(
        new THREE.BoxGeometry(2.5, 0.1, 2.5),
        new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, transparent: isGhost, opacity: isGhost ? 0.5 : 0.9 })
      );
      topTrim.position.y = 0.38;
      g.add(topTrim);
    } else if (type === 'trampoline') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.55, 0.75, 20), mat);
      base.castShadow = !isGhost;
      g.add(base);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.15, 0.15, 10, 20),
        new THREE.MeshStandardMaterial({ color: '#ffe169', emissive: '#ffd23f', emissiveIntensity: 0.25 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.4;
      g.add(ring);
    } else if (type === 'checkpoint') {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 2.2, 8),
        new THREE.MeshStandardMaterial({ color: '#ffffff' })
      );
      pole.position.y = 1.1;
      g.add(pole);
      const flag = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.65, 0.12), mat);
      flag.position.set(0.55, 1.85, 0);
      g.add(flag);
    } else if (type === 'star') {
      const star = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.55, 0),
        new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffb703', emissiveIntensity: 0.45 })
      );
      g.add(star);
    } else if (type === 'finish') {
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(1.75, 0.24, 12, 28, Math.PI),
        new THREE.MeshStandardMaterial({ color: '#ff5d9e', emissive: '#ff5d9e', emissiveIntensity: 0.35 })
      );
      arch.position.y = 0.2;
      g.add(arch);
      const crown = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.45, 0),
        new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffd23f', emissiveIntensity: 0.5 })
      );
      crown.position.y = 2.2;
      g.add(crown);
    }

    return g;
  }
}
