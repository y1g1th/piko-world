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
