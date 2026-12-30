export type GameMode = 'plaza' | 'house_edit' | 'parkour_play' | 'parkour_build';

export type HatId = 'none' | 'crown' | 'cat_ears' | 'jester_ears' | 'reversed_cap' | 'astro' | 'cap' | 'wizard';
export type BackId = 'none' | 'wings' | 'bat_wings' | 'jetpack' | 'backpack';
export type VehicleId = 'none' | 'sport' | 'police' | 'suv' | 'scooter' | 'monster_truck' | 'cyber_car';
export type HeldItemId = 'none' | 'flashlight' | 'pizza' | 'skateboard' | 'guitar' | 'medkit' | 'whistle' | 'icecream' | 'diamond';
export type PetSpecies = 'cat' | 'dog' | 'dragon' | 'bunny';
export type EmoteType = 'none' | 'wave' | 'dance' | 'cheer' | 'heart' | 'backflip';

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
  heldItem?: HeldItemId;
  flashlightOn?: boolean;
}

export interface PetConfig {
  species: PetSpecies;
  name: string;
  color: string;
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
  | 'star_lamp';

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
  { id: 'hi', text: 'Selam arkadaşlar!', emoji: '👋', contexts: ['plaza', 'house_edit', 'parkour_play', 'parkour_build'] },
  { id: 'come_house', text: 'Villama gelin!', emoji: '🏠', contexts: ['plaza', 'house_edit'] },
  { id: 'play_together', text: 'Arabama bin, gezelim!', emoji: '🚗', contexts: ['plaza', 'parkour_play'] },
  { id: 'dance_party', text: 'Pizza Kafede buluşalım!', emoji: '🍕', contexts: ['plaza', 'house_edit'] },
  { id: 'wait_me', text: 'Polis devriyesi başlıyor!', emoji: '🚓', contexts: ['plaza', 'parkour_play'] },
  { id: 'nice_house', text: 'Evin harika olmuş!', emoji: '✨', contexts: ['plaza', 'house_edit'] },
  { id: 'race_parkour', text: 'Parkurda yarışalım!', emoji: '🏃', contexts: ['plaza', 'parkour_play'] },
  { id: 'cute_pet', text: 'Evcil hayvanın çok tatlı!', emoji: '🐾', contexts: ['plaza', 'house_edit'] },
  { id: 'good_job', text: 'Süpersin, harika!', emoji: '🌟', contexts: ['plaza', 'parkour_play', 'parkour_build'] },
  { id: 'building', text: 'Yeni parkur inşa ediyorum!', emoji: '🧱', contexts: ['parkour_build', 'house_edit'] },
  { id: 'yay_win', text: 'Başardım! Yaşasın!', emoji: '🎉', contexts: ['parkour_play', 'plaza'] }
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
  flashlightOn: false
};

export const DEFAULT_PET: PetConfig = {
  species: 'cat',
  name: 'Mırmır',
  color: '#FFB84C',
  joy: 35,
  stage: 1
};
