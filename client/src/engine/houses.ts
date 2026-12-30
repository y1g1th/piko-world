import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type VillaStyleId = 'modern' | 'craftsman' | 'mansion';

export const VILLA_STYLE_CATALOG: { id: VillaStyleId; label: string; icon: string; url: string }[] = [
  { id: 'modern', label: 'Modern Lüks Villa', icon: '🏢', url: '/models/brookhaven_modern_villa.glb' },
  { id: 'craftsman', label: 'Amerikan Banliyö Evi', icon: '🏡', url: '/models/brookhaven_suburban_craftsman.glb' },
  { id: 'mansion', label: 'Teraslı Malikâne', icon: '🏛️', url: '/models/brookhaven_luxury_mansion.glb' }
];

const STYLE_STORAGE_KEY = 'piko_world_villa_style_v1';

interface LoadedInstance {
  root: THREE.Group;
  cutawayNodes: THREE.Object3D[];
  glowMats: THREE.MeshStandardMaterial[];
}

export class BlenderHouseManager {
  public readonly group = new THREE.Group();
  private loader = new GLTFLoader();
  private templates = new Map<VillaStyleId, THREE.Group>();

  public currentPlayerStyle: VillaStyleId;
  private playerLotPos: THREE.Vector3;
  private playerInstance: LoadedInstance | null = null;
  private neighborInstances: LoadedInstance[] = [];
  private isCutaway = false;

  constructor(playerLotPos: THREE.Vector3) {
    this.playerLotPos = playerLotPos.clone();
    this.currentPlayerStyle = this.loadSavedStyle();
    this.preloadAll();
  }

  private loadSavedStyle(): VillaStyleId {
    try {
      const saved = localStorage.getItem(STYLE_STORAGE_KEY);
      if (saved === 'modern' || saved === 'craftsman' || saved === 'mansion') return saved;
    } catch {
      // ignore
    }
    return 'modern';
  }

  private async preloadAll() {
    await Promise.all(
      VILLA_STYLE_CATALOG.map(async (entry) => {
        try {
          const gltf = await this.loader.loadAsync(entry.url);
          this.prepareTemplate(gltf.scene);
          this.templates.set(entry.id, gltf.scene);
        } catch (err) {
          console.error(`[BlenderHouseManager] Failed loading ${entry.url}:`, err);
        }
      })
    );

    // Mount Player's chosen Brookhaven Villa at HOME_CENTER facing +X (West Avenue)
    this.mountPlayerVilla(this.currentPlayerStyle);

    // Mount 3 Distinct Luxury Neighbor Villas around the Brookhaven Residential West District!
    // 1. North-West Residential Lot facing South (+Z) onto North Main Street
    this.mountNeighbor('craftsman', new THREE.Vector3(-48, 0.02, -28), 0);
    // 2. South-West Residential Lot facing North (-Z) onto South Main Street
    this.mountNeighbor('mansion', new THREE.Vector3(-48, 0.02, 28), Math.PI);
    // 3. Far East Park-Side Luxury Estate facing West (-X)
    this.mountNeighbor('modern', new THREE.Vector3(50, 0.02, -16), -Math.PI / 2);
  }

  private prepareTemplate(root: THREE.Group) {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        // Enable clean transparency for glass panes & pool water
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat && mat.name && (mat.name.includes('Glass') || mat.name.includes('Pool'))) {
          mat.transparent = true;
          if (mat.name.includes('GlassRail') || mat.name.includes('ClearGlass')) {
            mat.opacity = 0.42;
          } else if (mat.name.includes('Glass')) {
            mat.opacity = 0.58;
          }
          mat.depthWrite = false;
        }
      }
    });
  }

  private instantiate(style: VillaStyleId): LoadedInstance | null {
    const tpl = this.templates.get(style);
    if (!tpl) return null;

    const clone = tpl.clone(true);
    const cutawayNodes: THREE.Object3D[] = [];
    const glowMats: THREE.MeshStandardMaterial[] = [];
    const seenMats = new Set<THREE.Material>();

    clone.traverse((obj) => {
      if (obj.name.startsWith('RoofCutaway_')) {
        cutawayNodes.push(obj);
      }
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        // Clone emissive glow materials so day/night modulation works per-instance cleanly
        const orig = mesh.material as THREE.MeshStandardMaterial;
        if (
          orig &&
          orig.name &&
          (orig.name.includes('Glow') || orig.name.includes('LED') || orig.name.includes('Lantern'))
        ) {
          if (!seenMats.has(orig)) {
            const clonedMat = orig.clone();
            seenMats.add(orig);
            glowMats.push(clonedMat);
            mesh.material = clonedMat;
          }
        }
      }
    });

    return { root: clone, cutawayNodes, glowMats };
  }

  public mountPlayerVilla(style: VillaStyleId) {
    this.currentPlayerStyle = style;
    try {
      localStorage.setItem(STYLE_STORAGE_KEY, style);
    } catch {
      // ignore
    }

    if (this.playerInstance) {
      this.group.remove(this.playerInstance.root);
      this.playerInstance = null;
    }

    const inst = this.instantiate(style);
    if (!inst) return;

    // Position flush at HOME_CENTER facing East (+X) onto West Avenue driveway!
    inst.root.position.set(this.playerLotPos.x - 1.5, 0.02, this.playerLotPos.z);
    inst.root.rotation.y = Math.PI / 2;
    this.group.add(inst.root);
    this.playerInstance = inst;
    this.setPlayerCutaway(this.isCutaway);
  }

  private mountNeighbor(style: VillaStyleId, pos: THREE.Vector3, rotY: number) {
    const inst = this.instantiate(style);
    if (!inst) return;
    inst.root.position.copy(pos);
    inst.root.rotation.y = rotY;
    this.group.add(inst.root);
    this.neighborInstances.push(inst);
  }

  public setPlayerCutaway(cutaway: boolean) {
    this.isCutaway = cutaway;
    if (!this.playerInstance) return;
    for (const node of this.playerInstance.cutawayNodes) {
      node.visible = !cutaway;
    }
  }

  public update(playerPos: THREE.Vector3, nightFactor: number, forceEditCutaway: boolean) {
    // Auto-cutaway player villa roof when decorating OR standing inside its living room footprint!
    const insidePlayerVilla =
      Math.abs(playerPos.x - this.playerLotPos.x) < 5.6 &&
      Math.abs(playerPos.z - this.playerLotPos.z) < 5.6;

    const shouldCut = forceEditCutaway || insidePlayerVilla;
    if (shouldCut !== this.isCutaway) {
      this.setPlayerCutaway(shouldCut);
    }

    // Dynamic architectural lighting: subtle daylight warmth -> rich glowing luxury windows & soffit LEDs at sunset/night!
    const glowStrength = 0.25 + nightFactor * 2.2;
    const all = this.playerInstance
      ? [this.playerInstance, ...this.neighborInstances]
      : this.neighborInstances;

    for (const inst of all) {
      for (const mat of inst.glowMats) {
        mat.emissiveIntensity = glowStrength;
      }
    }
  }
}
