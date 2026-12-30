import * as THREE from 'three';
import type { AdventureWorld, AdventureWorldId } from './types';
import { buildPortalGate, type PortalGateHandle } from './portalGate';
import { CandyWorld } from './candyWorld';
import { SpaceWorld } from './spaceWorld';
import { KromiNightWorld } from './kromiNightWorld';
import { KartWorld } from './kartWorld';
import { IceWorld } from './iceWorld';
import { VolcanoWorld } from './volcanoWorld';
import { OceanWorld } from './oceanWorld';
import { UnicornWorld } from './unicornWorld';

/** Every portal world lives at this far-away shared origin (only the active one is visible). */
export const ADVENTURE_ORIGIN = new THREE.Vector3(0, 0, 2600);

export interface PortalSlot {
  id: AdventureWorldId;
  label: string;
  icon: string;
  tagline: string;
  accent: string;
  /** Gate center in town (world coords). */
  gatePos: THREE.Vector3;
  /** Gate rotation so its front faces the town. */
  gateRotY: number;
  /** Where the player lands when returning to town (a few meters toward town). */
  returnPos: THREE.Vector3;
  /** Player facing when returning (toward town). */
  returnRotY: number;
  /** Road-end label for the map. */
  roadLabel: string;
}

/** 8 road ends -> 8 worlds. (z negative = north) */
export const PORTAL_SLOTS: PortalSlot[] = [
  {
    id: 'unicorn', label: 'Peri Prenses Bahçesi', icon: '🦄', tagline: 'Kayıp peri tozlarını bul!', accent: '#c8a2ff',
    gatePos: new THREE.Vector3(-56, 0, -14), gateRotY: Math.PI / 2,
    returnPos: new THREE.Vector3(-50.5, 0.16, -14), returnRotY: Math.PI / 2, roadLabel: 'Batı-Kuzey Yolu'
  },
  {
    id: 'candy', label: 'Şeker Krallığı', icon: '🍭', tagline: '20 şekeri topla!', accent: '#ff8fc8',
    gatePos: new THREE.Vector3(-56, 0, 14), gateRotY: Math.PI / 2,
    returnPos: new THREE.Vector3(-50.5, 0.16, 14), returnRotY: Math.PI / 2, roadLabel: 'Batı-Güney Yolu'
  },
  {
    id: 'kromi_night', label: 'Kuromi Neon Gecesi', icon: '🖤', tagline: 'Neon karolarda dans et!', accent: '#ff4fd8',
    gatePos: new THREE.Vector3(56, 0, -14), gateRotY: -Math.PI / 2,
    returnPos: new THREE.Vector3(50.5, 0.16, -14), returnRotY: -Math.PI / 2, roadLabel: 'Doğu-Kuzey Yolu'
  },
  {
    id: 'kart', label: 'Turbo Kart Pisti', icon: '🏎️', tagline: '2 tur at, rekoru kır!', accent: '#ffd60a',
    gatePos: new THREE.Vector3(56, 0, 14), gateRotY: -Math.PI / 2,
    returnPos: new THREE.Vector3(50.5, 0.16, 14), returnRotY: -Math.PI / 2, roadLabel: 'Doğu-Güney Yolu'
  },
  {
    id: 'ice', label: 'Buz Diyarı', icon: '❄️', tagline: 'Kartoplarını kaleye it!', accent: '#5ab0e0',
    gatePos: new THREE.Vector3(-14, 0, -51), gateRotY: 0,
    returnPos: new THREE.Vector3(-14, 0.16, -45.5), returnRotY: 0, roadLabel: 'Kuzey-Batı Yolu'
  },
  {
    id: 'space', label: 'Ay Üssü', icon: '🚀', tagline: 'Süzül, halkalardan geç!', accent: '#6c63ff',
    gatePos: new THREE.Vector3(14, 0, -51), gateRotY: 0,
    returnPos: new THREE.Vector3(14, 0.16, -45.5), returnRotY: 0, roadLabel: 'Kuzey-Doğu Yolu'
  },
  {
    id: 'ocean', label: 'Deniz Kızı Resifi', icon: '🧜', tagline: '45 saniye dayan!', accent: '#00b4d8',
    gatePos: new THREE.Vector3(-14, 0, 51), gateRotY: Math.PI,
    returnPos: new THREE.Vector3(-14, 0.16, 45.5), returnRotY: Math.PI, roadLabel: 'Güney-Batı Yolu'
  },
  {
    id: 'volcano', label: 'Dino Lav Volkanı', icon: '🌋', tagline: 'Lava değme, tepeye çık!', accent: '#ff4500',
    gatePos: new THREE.Vector3(14, 0, 51), gateRotY: Math.PI,
    returnPos: new THREE.Vector3(14, 0.16, 45.5), returnRotY: Math.PI, roadLabel: 'Güney-Doğu Yolu'
  }
];

const FACTORIES: Record<AdventureWorldId, () => AdventureWorld> = {
  candy: () => new CandyWorld(),
  space: () => new SpaceWorld(),
  kromi_night: () => new KromiNightWorld(),
  kart: () => new KartWorld(),
  ice: () => new IceWorld(),
  volcano: () => new VolcanoWorld(),
  ocean: () => new OceanWorld(),
  unicorn: () => new UnicornWorld()
};

const PROGRESS_KEY = 'pikohaven_adventure_v1';

export class AdventureSystem {
  /** Town-side gates (added to the town group so they hide with it). */
  public readonly townGates = new THREE.Group();
  /** Container for the active world + its exit gate. */
  public readonly worldRoot = new THREE.Group();

  private gateHandles: { slot: PortalSlot; handle: PortalGateHandle; armed: boolean }[] = [];
  private worlds = new Map<AdventureWorldId, AdventureWorld>();
  private exitGate: PortalGateHandle | null = null;
  public active: AdventureWorld | null = null;
  public activeSlot: PortalSlot | null = null;
  private animTime = 0;
  private cleared: Set<AdventureWorldId>;

  constructor() {
    this.worldRoot.position.copy(ADVENTURE_ORIGIN);
    this.worldRoot.visible = false;
    this.cleared = this.loadCleared();

    for (const slot of PORTAL_SLOTS) {
      const handle = buildPortalGate({ icon: slot.icon, label: slot.label, tagline: slot.tagline, accent: slot.accent });
      handle.group.position.copy(slot.gatePos);
      handle.group.rotation.y = slot.gateRotY;
      this.townGates.add(handle.group);
      this.gateHandles.push({ slot, handle, armed: true });
    }
  }

  private loadCleared(): Set<AdventureWorldId> {
    try {
      const raw = localStorage.getItem(PROGRESS_KEY);
      if (raw) return new Set(JSON.parse(raw) as AdventureWorldId[]);
    } catch {
      // ignore
    }
    return new Set();
  }

  public markCleared(id: AdventureWorldId): { firstClear: boolean; allClearedNow: boolean } {
    const wasCleared = this.cleared.has(id);
    this.cleared.add(id);
    if (!wasCleared) {
      try {
        localStorage.setItem(PROGRESS_KEY, JSON.stringify(Array.from(this.cleared)));
      } catch {
        // ignore
      }
    }
    const firstClear = !wasCleared;
    const allClearedNow = firstClear && this.cleared.size === PORTAL_SLOTS.length;
    return { firstClear, allClearedNow };
  }

  public get clearedIds(): AdventureWorldId[] {
    return Array.from(this.cleared);
  }

  public getSlot(id: AdventureWorldId): PortalSlot {
    return PORTAL_SLOTS.find((s) => s.id === id)!;
  }

  /** Lazily builds the world and makes it the only visible one. */
  public activate(id: AdventureWorldId): AdventureWorld {
    let w = this.worlds.get(id);
    if (!w) {
      w = FACTORIES[id]();
      this.worlds.set(id, w);
      this.worldRoot.add(w.group);
    }
    for (const other of this.worlds.values()) other.group.visible = other === w;

    if (this.exitGate) this.worldRoot.remove(this.exitGate.group);
    const slot = this.getSlot(id);
    this.exitGate = buildPortalGate({ icon: slot.icon, label: slot.label, tagline: '', accent: slot.accent, exit: true });
    this.exitGate.group.position.copy(w.exitLocal);
    // Face the spawn point so the sign is readable
    const dx = w.spawnLocal.x - w.exitLocal.x;
    const dz = w.spawnLocal.z - w.exitLocal.z;
    this.exitGate.group.rotation.y = Math.atan2(dx, dz);
    this.worldRoot.add(this.exitGate.group);

    this.worldRoot.visible = true;
    this.active = w;
    this.activeSlot = slot;
    return w;
  }

  public deactivate() {
    this.worldRoot.visible = false;
    this.active = null;
    this.activeSlot = null;
  }

  /** Returns the slot whose town gate the player stepped into (with re-arm logic). */
  public checkTownGates(playerPos: THREE.Vector3): PortalSlot | null {
    let hit: PortalSlot | null = null;
    for (const g of this.gateHandles) {
      const d = Math.hypot(playerPos.x - g.slot.gatePos.x, playerPos.z - g.slot.gatePos.z);
      if (d > 6.0) g.armed = true;
      if (g.armed && d < 2.55 && playerPos.y < 3) {
        g.armed = false;
        hit = g.slot;
      }
    }
    return hit;
  }

  public disarm(id: AdventureWorldId) {
    const g = this.gateHandles.find((x) => x.slot.id === id);
    if (g) g.armed = false;
  }

  /** True when the player (local coords) is inside the exit gate. */
  public isAtExit(playerLocal: THREE.Vector3): boolean {
    if (!this.active) return false;
    const e = this.active.exitLocal;
    return Math.hypot(playerLocal.x - e.x, playerLocal.z - e.z) < 2.0 && Math.abs(playerLocal.y - e.y) < 3;
  }

  public update(dt: number, nightFactor: number, playerPos: THREE.Vector3, inAdventure: boolean) {
    this.animTime += dt;
    if (inAdventure) {
      this.exitGate?.update(dt, this.animTime, nightFactor);
      return;
    }
    for (const g of this.gateHandles) {
      // Only animate gates near the player (saves matrix work)
      const d = Math.abs(playerPos.x - g.slot.gatePos.x) + Math.abs(playerPos.z - g.slot.gatePos.z);
      if (d < 90) g.handle.update(dt, this.animTime, nightFactor);
    }
  }
}
