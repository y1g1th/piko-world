export type GameMode = 'plaza' | 'house_edit' | 'parkour_play' | 'parkour_build' | 'adventure';

export type HatId = 'none' | 'crown' | 'cat_ears' | 'jester_ears' | 'reversed_cap' | 'astro' | 'cap' | 'wizard';
export type BackId = 'none' | 'wings' | 'bat_wings' | 'jetpack' | 'backpack';
export type VehicleId = 'none' | 'sport' | 'police' | 'suv' | 'scooter' | 'monster_truck' | 'cyber_car' | 'gold_limo';
export type HeldItemId =
  | 'none'
  | 'flashlight'
  | 'pizza'
  | 'skateboard'
  | 'guitar'
  | 'medkit'
  | 'whistle'
  | 'icecream'
  | 'diamond'
  | 'stroller'
  | 'baby'
  | 'food_tray'
  | 'wand'
  | 'syringe'
  | 'money_bag'
  | 'cctv_tablet';
export type PetSpecies = 'cat' | 'dog' | 'dragon' | 'bunny';
export type PetHatId = 'none' | 'crown' | 'bow' | 'shades';
export type PetTrickId = 'jump' | 'spin' | 'find_star';
export type EmoteType = 'none' | 'wave' | 'dance' | 'cheer' | 'heart' | 'backflip';

export type AvatarAgeId = 'baby' | 'kid' | 'teen' | 'adult';
export type FaceEmotionId = 'normal' | 'happy' | 'shocked' | 'crying' | 'angry' | 'star' | 'heart';
export type RpRoleId =
  | 'none'
  | 'good_princess'
  | 'evil_princess'
  | 'rich_family'
  | 'mom'
  | 'dad'
  | 'naughty_student'
  | 'teacher'
  | 'police'
  | 'thief'
  | 'doctor_nurse'
  | 'baker_grocer';

export type TeleportPlaceId =
  | 'square'
  | 'house'
  | 'hospital'
  | 'police'
  | 'school'
  | 'pizza'
  | 'bank'
  | 'petpark';

export type WeatherId = 'sunny' | 'snow' | 'rain' | 'tornado';
export type CctvFeedId = 'villa_front' | 'villa_vault' | 'town_square' | 'school';

export interface AvatarConfig {
  name: string;
  skinColor: string;
  shirtColor: string;
  pantsColor: string;
  hairColor: string;
  hairStyle?: 'short' | 'space_buns';
  glasses?: boolean;
  bubblegum?: boolean;
  umbrellaMode?: boolean;
  hat: HatId;
  back: BackId;
  vehicle?: VehicleId;
  vehicleColor?: string;
  heldItem?: HeldItemId;
  flashlightOn?: boolean;
  age?: AvatarAgeId;
  faceEmotion?: FaceEmotionId;
  roleId?: RpRoleId;
  roleTitle?: string;
}

export interface PetConfig {
  species: PetSpecies;
  name: string;
  color: string;
  hat?: PetHatId;
  joy: number; // 0 - 100
  stage: 1 | 2 | 3; // 1: Bebek, 2: Genç, 3: Parlak Yıldız
}

export type FurnitureId =
  | 'sofa'
  | 'table'
  | 'bed'
  | 'chair'
  | 'lamp'
  | 'plant'
  | 'rug'
  | 'trampoline'
  | 'star_lamp'
  | 'vanity'
  | 'aquarium'
  | 'boba_bar'
  | 'plushie_beanbag'
  | 'disco_floor';

export type HousePresetId = 'party' | 'kromi' | 'princess';

export interface HouseItem {
  id: string;
  assetId: FurnitureId;
  pos: [number, number, number];
  rotY: number;
  color: string;
}

export interface HouseData {
  schemaVersion: 1;
  items: HouseItem[];
}

export type ParkourBlockType =
  | 'platform'
  | 'trampoline'
  | 'moving'
  | 'checkpoint'
  | 'star'
  | 'finish';

export interface ParkourBlock {
  id: string;
  type: ParkourBlockType;
  pos: [number, number, number];
  color: string;
}

export interface ParkourData {
  schemaVersion: 1;
  title: string;
  blocks: ParkourBlock[];
}

export interface SafePhrase {
  id: string;
  text: string;
  emoji: string;
  contexts: GameMode[];
}

export const SAFE_CHAT_PHRASES: SafePhrase[] = [
  { id: 'hi', text: 'Selam arkadaşlar!', emoji: '👋', contexts: ['plaza', 'house_edit', 'parkour_play', 'parkour_build', 'adventure'] },
  { id: 'portal_meet', text: 'Portalda buluşalım!', emoji: '🌀', contexts: ['plaza', 'adventure'] },
  { id: 'world_fun', text: 'Bu dünya çok eğlenceli!', emoji: '🎢', contexts: ['adventure'] },
  { id: 'rp_baby', text: 'Bebeğim uyudu, sessiz olun! 🤫', emoji: '🍼', contexts: ['plaza', 'house_edit'] },
  { id: 'rp_princess', text: 'Bu sarayın tek prensesi benim!', emoji: '👑', contexts: ['plaza', 'house_edit'] },
  { id: 'rp_thief', text: 'Gizli kamerada birini gördüm!', emoji: '📹', contexts: ['plaza', 'house_edit'] },
  { id: 'rp_school', text: 'Öğretmen geliyor, yerlere geçin!', emoji: '🎒', contexts: ['plaza'] },
  { id: 'rp_doctor', text: 'Hemen muayene edelim, hiç acımayacak!', emoji: '💉', contexts: ['plaza'] },
  { id: 'rp_shop', text: 'Taze sıcak donutlar geldi, buyurun!', emoji: '🍩', contexts: ['plaza'] },
  { id: 'come_house', text: 'Altın Villama gelin!', emoji: '🏠', contexts: ['plaza', 'house_edit'] },
  { id: 'play_together', text: 'Limuzine bin, kasabayı gezelim!', emoji: '🚗', contexts: ['plaza', 'parkour_play'] },
  { id: 'nice_house', text: 'Evin harika olmuş!', emoji: '✨', contexts: ['plaza', 'house_edit'] },
  { id: 'race_parkour', text: 'Parkurda yarışalım!', emoji: '🏃', contexts: ['plaza', 'parkour_play', 'adventure'] },
  { id: 'cute_pet', text: 'Evcil hayvanın çok tatlı!', emoji: '🐾', contexts: ['plaza', 'house_edit'] },
  { id: 'good_job', text: 'Süpersin, harika!', emoji: '🌟', contexts: ['plaza', 'parkour_play', 'parkour_build', 'adventure'] },
  { id: 'yay_win', text: 'Başardım! Yaşasın!', emoji: '🎉', contexts: ['parkour_play', 'plaza', 'adventure'] }
];

export const DEFAULT_AVATAR: AvatarConfig = {
  name: 'PikoKaşif',
  skinColor: '#FFD5B4',
  shirtColor: '#4D96FF',
  pantsColor: '#2B3A67',
  hairColor: '#5C3D2E',
  hat: 'cap',
  back: 'backpack',
  vehicle: 'none',
  heldItem: 'none',
  flashlightOn: false,
  age: 'teen',
  faceEmotion: 'normal',
  roleId: 'none',
  roleTitle: ''
};

export const DEFAULT_PET: PetConfig = {
  species: 'cat',
  name: 'Mırmır',
  color: '#FFB84C',
  hat: 'none',
  joy: 35,
  stage: 1
};

// ===================== MULTIPLAYER & 8-PLOT SOCIAL TOWN =====================

export type AdventureWorldId =
  | 'candy'
  | 'space'
  | 'kromi_night'
  | 'kart'
  | 'ice'
  | 'volcano'
  | 'ocean'
  | 'unicorn';

export type TimePreset = 'day' | 'sunset' | 'night';
export type VillaStyleId = 'modern' | 'galakxy' | 'gold' | 'craftsman' | 'mansion';
export type PlotId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type ValidPlotId = Exclude<PlotId, 0>;
export type RpActionType = 'heal' | 'treat' | 'whistle' | 'magic';

export const ALLOWED_WORLD_IDS: readonly AdventureWorldId[] = [
  'candy',
  'space',
  'kromi_night',
  'kart',
  'ice',
  'volcano',
  'ocean',
  'unicorn'
] as const;

export const ALLOWED_VILLA_STYLES: readonly VillaStyleId[] = [
  'gold',
  'modern',
  'galakxy',
  'craftsman',
  'mansion'
] as const;

export const ROOM_CODE_PUBLIC = 'GENEL';
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeRoomCode(raw?: string | null): string {
  if (!raw) return ROOM_CODE_PUBLIC;
  const cleaned = raw
    .toUpperCase()
    .replace(/^PIKO[-_\s]?/, '')
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
  if (cleaned === 'GENE' || cleaned.length === 0) return ROOM_CODE_PUBLIC;
  return cleaned;
}

export function formatRoomCode(code: string): string {
  return !code || code === ROOM_CODE_PUBLIC ? ROOM_CODE_PUBLIC : `PIKO-${code}`;
}

export function generateRoomCode(): string {
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return out;
}

export interface TownPlotDef {
  plotId: ValidPlotId;
  code: string; // '01'..'08'
  label: string;
  origin: [number, number, number];
  rotY: number;
  driveway: [number, number, number, number]; // [cx, cz, width, depth]
  signPos: [number, number, number]; // [x, z, rotY]
  frontDoorPos: [number, number, number]; // safe exterior teleport / spawn point
  frontDoorRotY: number; // facing the villa front door
}

/**
 * 8 mathematically collision-free claimable villa plots around PikoHaven town.
 * Verified >= 7.5m clear of all 8 road-end portals, >= 2.2m between plots,
 * zero overlap with asphalt roads, downtown buildings, lamps, or [-68, 68] bounds.
 */
export const TOWN_PLOTS: readonly TownPlotDef[] = [
  {
    plotId: 1,
    code: '01',
    label: 'Batı Bulvarı (Merkez)',
    origin: [-33.5, 0.02, 0.0],
    rotY: Math.PI / 2,
    driveway: [-23.0, 0.0, 7.6, 6.2],
    signPos: [-22.0, -6.5, Math.PI / 2 - 0.14],
    frontDoorPos: [-23.5, 0.16, 0.0],
    frontDoorRotY: -Math.PI / 2
  },
  {
    plotId: 2,
    code: '02',
    label: 'Kuzeybatı Cadde',
    origin: [-47.5, 0.02, -31.8],
    rotY: 0,
    driveway: [-47.5, -22.2, 6.0, 5.6],
    signPos: [-42.0, -20.6, 0],
    frontDoorPos: [-47.5, 0.16, -21.8],
    frontDoorRotY: Math.PI
  },
  {
    plotId: 3,
    code: '03',
    label: 'Güneybatı Cadde',
    origin: [-47.5, 0.02, 31.8],
    rotY: Math.PI,
    driveway: [-47.5, 22.2, 6.0, 5.6],
    signPos: [-42.0, 20.6, Math.PI],
    frontDoorPos: [-47.5, 0.16, 21.8],
    frontDoorRotY: 0
  },
  {
    plotId: 4,
    code: '04',
    label: 'Kuzeydoğu Cadde',
    origin: [47.5, 0.02, -31.8],
    rotY: 0,
    driveway: [47.5, -22.2, 6.0, 5.6],
    signPos: [42.0, -20.6, 0],
    frontDoorPos: [47.5, 0.16, -21.8],
    frontDoorRotY: Math.PI
  },
  {
    plotId: 5,
    code: '05',
    label: 'Güneydoğu Bulvarı',
    origin: [33.5, 0.02, 45.5],
    rotY: -Math.PI / 2,
    driveway: [23.0, 45.5, 7.6, 6.0],
    signPos: [22.3, 40.0, -Math.PI / 2],
    frontDoorPos: [23.5, 0.16, 45.5],
    frontDoorRotY: Math.PI / 2
  },
  {
    plotId: 6,
    code: '06',
    label: 'Kuzeybatı Tepe',
    origin: [-36.0, 0.02, -57.5],
    rotY: Math.PI / 2,
    driveway: [-25.8, -57.5, 5.2, 6.0],
    signPos: [-24.8, -52.0, Math.PI / 2],
    frontDoorPos: [-26.0, 0.16, -57.5],
    frontDoorRotY: -Math.PI / 2
  },
  {
    plotId: 7,
    code: '07',
    label: 'Kuzeydoğu Tepe',
    origin: [36.0, 0.02, -57.5],
    rotY: -Math.PI / 2,
    driveway: [25.8, -57.5, 5.2, 6.0],
    signPos: [24.8, -52.0, -Math.PI / 2],
    frontDoorPos: [26.0, 0.16, -57.5],
    frontDoorRotY: Math.PI / 2
  },
  {
    plotId: 8,
    code: '08',
    label: 'Güneybatı Tepe',
    origin: [-36.0, 0.02, 57.5],
    rotY: Math.PI / 2,
    driveway: [-25.8, 57.5, 5.2, 6.0],
    signPos: [-24.8, 52.0, Math.PI / 2],
    frontDoorPos: [-26.0, 0.16, 57.5],
    frontDoorRotY: -Math.PI / 2
  }
] as const;

export function getTownPlot(plotId: number): TownPlotDef {
  return TOWN_PLOTS.find((p) => p.plotId === plotId) || TOWN_PLOTS[0];
}

export interface PlotSnapshot {
  plotId: ValidPlotId;
  ownerSessionId: string;
  ownerName: string;
  style: VillaStyleId;
  locked: boolean;
  partyActive: boolean;
  partyTitle: string;
}

// ---- Client -> Server Message Payloads ----
export interface MovePayload {
  x: number;
  y: number;
  z: number;
  rotY: number;
  isMoving: boolean;
  isJumping: boolean;
  mode: GameMode;
  worldId: string; // '' = town/parkour, or AdventureWorldId
}

export interface ClaimPlotPayload {
  plotId?: PlotId; // 0 or omitted = auto-assign first free plot (1..8)
  style?: VillaStyleId;
}

export interface UpdatePlotPayload {
  plotId: ValidPlotId;
  style?: VillaStyleId;
  locked?: boolean;
}

export interface RingDoorbellPayload {
  plotId: ValidPlotId;
}

export interface StartPartyPayload {
  plotId?: PlotId;
  title?: string;
}

export interface RideVehiclePayload {
  driverId: string; // '' = hop out
}

export interface RpActionPayload {
  action: RpActionType;
  targetSessionId: string; // '' allowed for 'whistle' (AoE)
  itemId: HeldItemId;
}

export interface WorldFinishPayload {
  worldId: AdventureWorldId;
  metricValue: number;
  lowerIsBetter: boolean;
  metricText: string;
}

export interface SetEnvPayload {
  weather?: WeatherId;
  timePreset?: TimePreset;
}

// ---- Server -> Client Broadcast Events ----
export interface PartyInviteEvent {
  plotId: ValidPlotId;
  hostSessionId: string;
  hostName: string;
  title: string;
  x: number;
  y: number;
  z: number;
  expiresAt: number;
}

export interface DoorbellEvent {
  plotId: ValidPlotId;
  ringerId: string;
  ringerName: string;
  ownerSessionId: string;
}

export interface RpActionEvent {
  actorId: string;
  actorName: string;
  targetId: string;
  targetName: string;
  action: RpActionType;
  itemId: HeldItemId;
  x: number;
  y: number;
  z: number;
}

export interface WorldFinishEvent {
  worldId: AdventureWorldId;
  sessionId: string;
  playerName: string;
  rank: number;
  metricText: string;
  isRoomRecord: boolean;
}

export interface EnvChangedEvent {
  actorId: string;
  actorName: string;
  weather: WeatherId;
  timePreset: TimePreset;
}
