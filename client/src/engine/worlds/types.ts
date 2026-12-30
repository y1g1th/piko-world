import * as THREE from 'three';

/** All 8 portal worlds reachable from the 8 road ends of PikoHaven town. */
export type AdventureWorldId =
  | 'candy'
  | 'space'
  | 'kromi_night'
  | 'kart'
  | 'ice'
  | 'volcano'
  | 'ocean'
  | 'unicorn';

/** Services the game engine hands to every world module. */
export interface WorldContext {
  /** Spawns a colorful voxel particle burst at a WORLD-LOCAL position (relative to world origin). */
  burst(localPos: THREE.Vector3, color: string, count?: number, rainbow?: boolean): void;
  /** Shows a HUD toast. */
  notify(msg: string): void;
  /** Rewards stars to the player. */
  addStars(amount: number): void;
  /** Plays a named procedural sound effect. */
  sfx(name: 'star' | 'victory' | 'jump' | 'trampoline' | 'checkpoint' | 'click' | 'splash' | 'magic' | 'horn' | 'whoosh' | 'fail'): void;
  /** Asks the HUD to refresh (call after score / phase changes). */
  refreshHud(): void;
  /** Marks the active portal world as beaten (shows trophy badge in Map; call ONLY on winning the world!). */
  markCleared(): void;
  /** Triggers a real turbo speed boost when in a vehicle (e.g., Kart boost pads). */
  triggerTurbo?(): void;
  /** True on touchscreens / Android phones so worlds can tailor hints. */
  readonly isTouch?: boolean;
}

/** Result of a world's custom ground / physics resolution for this frame. */
export interface WorldGroundResult {
  /** Local Y of walkable surface under player (null = falling / no ground). */
  groundY: number | null;
  /** If set, launches the player upward with this velocity (trampolines, geysers). */
  launchVelY?: number;
  /** Horizontal carry from moving platforms / conveyor (local units this frame). */
  carryX?: number;
  carryZ?: number;
  /** Set true to instantly respawn the player at the world's current respawn point (fell in lava/sea). */
  respawn?: boolean;
}

export interface WorldHudInfo {
  /** Short status line, e.g. "🍬 12/20 • ⏱️ 34.2 sn". */
  status: string;
  /** Optional best record line, e.g. "🏆 En İyi: 41.3 sn". */
  best?: string;
  /** Optional current objective hint. */
  hint?: string;
  /** True when the run is finished (shows replay emphasis). */
  finished?: boolean;
}

/**
 * Contract every portal world module implements.
 * ALL coordinates passed in/out are WORLD-LOCAL (relative to `group` origin, +Y up).
 * The playable area should stay roughly inside x,z ∈ [-38, 38].
 */
export interface AdventureWorld {
  readonly id: AdventureWorldId;
  readonly label: string; // Turkish name, e.g. "Şeker Diyarı"
  readonly icon: string; // emoji
  readonly tagline: string; // 1-line Turkish pitch
  readonly accent: string; // portal glow hex color
  readonly group: THREE.Group; // fully built scene (engine positions it at the world origin)
  readonly spawnLocal: THREE.Vector3; // where the player appears on entry
  readonly exitLocal: THREE.Vector3; // exit portal location inside the world (engine draws/handles it)
  readonly gravityMul: number; // 1 = normal, 0.45 = moon
  readonly speedMul: number; // walking speed multiplier
  readonly autoVehicle?: 'sport' | 'cyber_car' | 'scooter'; // kart worlds auto-equip a vehicle

  /** Called every time the player enters (or presses "Tekrar Oyna"): reset the game state. */
  start(ctx: WorldContext): void;
  /** Per-frame animation & game logic. `playerLocal` is the player's feet position in world-local coords. */
  update(dt: number, playerLocal: THREE.Vector3, ctx: WorldContext): void;
  /** Ground / hazard resolution. velY = current vertical velocity. */
  resolveGround(playerLocal: THREE.Vector3, velY: number, ctx: WorldContext): WorldGroundResult;
  /** Push the player out of solid props (mutates playerLocal x/z). */
  resolveCollisions(playerLocal: THREE.Vector3, radius: number): void;
  /** Current respawn point (checkpoint) in world-local coords. */
  getRespawn(): THREE.Vector3;
  /** Live HUD info for the banner. */
  getHud(): WorldHudInfo;
}
