import type { GameMode, WeatherId } from '../../../shared/types';

export type NeedId = 'energy' | 'hunger' | 'happiness' | 'hygiene';

export interface NeedsState {
  energy: number;    // 0..100 ⚡ Enerji
  hunger: number;    // 0..100 🍕 Açlık (100 = tok)
  happiness: number; // 0..100 😊 Mutluluk
  hygiene: number;   // 0..100 🧼 Temizlik
  wellbeingBoost: boolean;
}

export const DEFAULT_NEEDS: NeedsState = {
  energy: 92,
  hunger: 88,
  happiness: 90,
  hygiene: 95,
  wellbeingBoost: true
};

export class NeedsSystem {
  public state: NeedsState;
  private lastEmittedKey = '';
  private lastWarnAt: Record<NeedId, number> = {
    energy: 0,
    hunger: 0,
    happiness: 0,
    hygiene: 0
  };

  constructor(initial?: Partial<NeedsState>) {
    this.state = {
      ...DEFAULT_NEEDS,
      ...(initial || {})
    };
    this.clampAndFlag();
  }

  public apply(delta: Partial<Record<NeedId, number>>): boolean {
    if (delta.energy) this.state.energy += delta.energy;
    if (delta.hunger) this.state.hunger += delta.hunger;
    if (delta.happiness) this.state.happiness += delta.happiness;
    if (delta.hygiene) this.state.hygiene += delta.hygiene;
    this.clampAndFlag();
    return this.checkEmitChanged();
  }

  public update(
    dt: number,
    opts: {
      mode: GameMode;
      paused: boolean;
      isMoving: boolean;
      isOutdoors: boolean;
      inPool: boolean;
      weather: WeatherId;
      onLowNeed?: (need: NeedId, msg: string) => void;
    }
  ): boolean {
    if (opts.mode !== 'plaza' || opts.paused) return false;

    // Gentle kid-friendly decay
    this.state.energy -= (opts.isMoving ? 0.24 : 0.16) * dt;
    this.state.hunger -= 0.20 * dt;
    this.state.happiness -= 0.14 * dt;
    const weatherHygieneExtra = opts.isOutdoors && (opts.weather === 'rain' || opts.weather === 'tornado') ? 0.08 : 0;
    this.state.hygiene -= (0.12 + weatherHygieneExtra) * dt;

    // Passive backyard pool refresh!
    if (opts.inPool) {
      this.state.hygiene += 18 * dt;
      this.state.happiness += 5 * dt;
    }

    this.clampAndFlag();

    // Gentle non-punishing reminders when < 25
    const now = performance.now();
    const hints: Record<NeedId, string> = {
      energy: '⚡ Biraz yoruldum! Villadaki yatakta veya hastanede dinlenebilirim!',
      hunger: '🍕 Karnım acıktı! Mini Market, Pizza Kafe veya buzdolabına uğrayalım!',
      happiness: '😊 Eğlenmek istiyorum! Piyano, TV, oyun masası veya petimle oynayalım!',
      hygiene: '🧼 Köpüklü jakuzi veya havuz zamanı!'
    };
    for (const id of ['energy', 'hunger', 'happiness', 'hygiene'] as NeedId[]) {
      if (this.state[id] < 25 && now - this.lastWarnAt[id] > 45000) {
        this.lastWarnAt[id] = now;
        opts.onLowNeed?.(id, hints[id]);
      }
    }

    return this.checkEmitChanged();
  }

  private clampAndFlag() {
    this.state.energy = Math.max(5, Math.min(100, this.state.energy));
    this.state.hunger = Math.max(5, Math.min(100, this.state.hunger));
    this.state.happiness = Math.max(5, Math.min(100, this.state.happiness));
    this.state.hygiene = Math.max(5, Math.min(100, this.state.hygiene));
    this.state.wellbeingBoost =
      this.state.energy >= 75 &&
      this.state.hunger >= 75 &&
      this.state.happiness >= 75 &&
      this.state.hygiene >= 75;
  }

  private checkEmitChanged(): boolean {
    const key = `${Math.round(this.state.energy / 2)}_${Math.round(this.state.hunger / 2)}_${Math.round(this.state.happiness / 2)}_${Math.round(this.state.hygiene / 2)}_${this.state.wellbeingBoost ? 1 : 0}`;
    if (key !== this.lastEmittedKey) {
      this.lastEmittedKey = key;
      return true;
    }
    return false;
  }

  public getSnapshot(): NeedsState {
    return {
      energy: Math.round(this.state.energy),
      hunger: Math.round(this.state.hunger),
      happiness: Math.round(this.state.happiness),
      hygiene: Math.round(this.state.hygiene),
      wellbeingBoost: this.state.wellbeingBoost
    };
  }
}
