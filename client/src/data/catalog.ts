import type { BackId, FurnitureId, HatId, HeldItemId, ParkourBlockType, PetSpecies, VehicleId } from '../../../shared/types';

export interface CatalogItem<T extends string> {
  id: T;
  label: string;
  icon: string;
  cost: number;
}

export const HAT_CATALOG: CatalogItem<HatId>[] = [
  { id: 'none', label: 'Şapkasız', icon: '🙂', cost: 0 },
  { id: 'reversed_cap', label: 'Ters Şapka', icon: '🧢', cost: 0 },
  { id: 'jester_ears', label: 'Kromi Kulak', icon: '😈', cost: 0 },
  { id: 'cat_ears', label: 'Kedi Kulağı', icon: '🐱', cost: 0 },
  { id: 'cap', label: 'Spor Şapka', icon: '⚾', cost: 0 },
  { id: 'crown', label: 'Altın Taç', icon: '👑', cost: 25 },
  { id: 'astro', label: 'Uzay Kaskı', icon: '👩‍🚀', cost: 40 },
  { id: 'wizard', label: 'Büyücü', icon: '🧙', cost: 35 }
];

export const BACK_CATALOG: CatalogItem<BackId>[] = [
  { id: 'none', label: 'Boş', icon: '➖', cost: 0 },
  { id: 'bat_wings', label: 'Yarasa Kanadı', icon: '🦇', cost: 0 },
  { id: 'wings', label: 'Melek Kanadı', icon: '🧚', cost: 0 },
  { id: 'backpack', label: 'Okul Çantası', icon: '🎒', cost: 0 },
  { id: 'jetpack', label: 'Roket Çanta', icon: '🚀', cost: 45 }
];

export const RP_ITEM_CATALOG: { id: HeldItemId; label: string; icon: string; actionLabel: string }[] = [
  { id: 'none', label: 'Boş El', icon: '✋', actionLabel: '' },
  { id: 'flashlight', label: 'El Feneri', icon: '🔦', actionLabel: 'Işığı Aç/Kapa' },
  { id: 'pizza', label: 'Pizza Kutusu', icon: '🍕', actionLabel: 'Dilim Ye & Paylaş' },
  { id: 'skateboard', label: 'Kaykay', icon: '🛹', actionLabel: '360° Ollie!' },
  { id: 'guitar', label: 'Gitar', icon: '🎸', actionLabel: 'Müzik Çal!' },
  { id: 'medkit', label: 'İlk Yardım', icon: '🩺', actionLabel: 'İyileştir!' },
  { id: 'whistle', label: 'Polis Düdüğü', icon: '🚨', actionLabel: 'Düdük Çal!' },
  { id: 'icecream', label: 'Dondurma', icon: '🍦', actionLabel: 'Yala & Hızlan!' },
  { id: 'diamond', label: 'Gizli Elmas', icon: '💎', actionLabel: 'Parıltı Saç!' }
];

export const VEHICLE_CATALOG: { id: VehicleId; label: string; icon: string; speed: number; cost: number; color: string }[] = [
  { id: 'none', label: 'Yürüyerek', icon: '🚶', speed: 8.6, cost: 0, color: '#ffffff' },
  { id: 'monster_truck', label: 'Canavar Kamyon', icon: '🚚', speed: 17.5, cost: 0, color: '#1E293B' },
  { id: 'cyber_car', label: 'Mor Uçan Araba', icon: '🚀', speed: 19.5, cost: 0, color: '#9B6BFF' },
  { id: 'scooter', label: 'Scooter', icon: '🛴', speed: 13.5, cost: 0, color: '#FFD23F' },
  { id: 'suv', label: 'Aile SUV', icon: '🚙', speed: 15.0, cost: 0, color: '#4D96FF' },
  { id: 'sport', label: 'Spor Araba', icon: '🏎️', speed: 18.0, cost: 0, color: '#FF4757' },
  { id: 'police', label: 'Polis Arabası', icon: '🚓', speed: 17.5, cost: 0, color: '#1E293B' }
];

export interface AiChallenge {
  title: string;
  quote: string;
  outfit: {
    shirtColor: string;
    pantsColor: string;
    hairColor: string;
    hairStyle: 'short' | 'space_buns';
    hat: HatId;
    back: BackId;
    glasses: boolean;
    bubblegum: boolean;
  };
  vehicle: VehicleId;
  reward: number;
}

export const AI_DIRECTOR_CHALLENGES: AiChallenge[] = [
  {
    title: '💜 Galakxy Gotik-Tatlı Moda Günü!',
    quote: 'Büyük Moda Direktörün konuşuyor! Bugün lila örgülü saç, ters şapka, pembe gözlük ve şişen sakız takıp Canavar Kamyonla kasabayı turluyorsun!',
    outfit: {
      shirtColor: '#312A48',
      pantsColor: '#C084FC',
      hairColor: '#C8A2FF',
      hairStyle: 'space_buns',
      hat: 'reversed_cap',
      back: 'bat_wings',
      glasses: true,
      bubblegum: true
    },
    vehicle: 'monster_truck',
    reward: 20
  },
  {
    title: '🧚 Gökyüzü Meleği & Lav Parkuru!',
    quote: 'Bugün melek kanatlarını ve altın tacını tak, Mor Uçan Araba ile hava at ve Lav Parkurunda rekor kır!',
    outfit: {
      shirtColor: '#FF6B9D',
      pantsColor: '#FFFFFF',
      hairColor: '#FFD23F',
      hairStyle: 'space_buns',
      hat: 'jester_ears',
      back: 'wings',
      glasses: true,
      bubblegum: true
    },
    vehicle: 'cyber_car',
    reward: 25
  },
  {
    title: '🕵️ Kromi Evinde Gizli Çay Partisi!',
    quote: 'Kromi kulaklarını tak, 2 katlı Galakxy Evine ışınlan, üst katta ters takla atıp fotoğraf çek ve gizli elması bul!',
    outfit: {
      shirtColor: '#6D28D9',
      pantsColor: '#1E1B2E',
      hairColor: '#F472B6',
      hairStyle: 'space_buns',
      hat: 'jester_ears',
      back: 'bat_wings',
      glasses: false,
      bubblegum: true
    },
    vehicle: 'monster_truck',
    reward: 20
  }
];

export interface PetCatalogItem extends CatalogItem<PetSpecies> {
  defaultColor: string;
}

export const PET_CATALOG: PetCatalogItem[] = [
  { id: 'cat', label: 'Kedi', icon: '🐱', cost: 0, defaultColor: '#FFB84C' },
  { id: 'dog', label: 'Köpek', icon: '🐶', cost: 0, defaultColor: '#E0A362' },
  { id: 'bunny', label: 'Tavşan', icon: '🐰', cost: 0, defaultColor: '#FFF0F5' },
  { id: 'dragon', label: 'Ejderha', icon: '🐉', cost: 0, defaultColor: '#7C3AED' }
];

export const FURNITURE_CATALOG: CatalogItem<FurnitureId>[] = [
  { id: 'sofa', label: 'Koltuk', icon: '🛋️', cost: 0 },
  { id: 'table', label: 'Masa', icon: '🪑', cost: 0 },
  { id: 'bed', label: 'Yatak', icon: '🛏️', cost: 0 },
  { id: 'chair', label: 'Oyuncu Koltuğu', icon: '🎮', cost: 0 },
  { id: 'lamp', label: 'Lambader', icon: '💡', cost: 0 },
  { id: 'plant', label: 'Çiçek', icon: '🪴', cost: 0 },
  { id: 'rug', label: 'Halı', icon: '🟣', cost: 0 },
  { id: 'trampoline', label: 'Ev Trambolini', icon: '🤸', cost: 15 },
  { id: 'star_lamp', label: 'Yıldız Lamba', icon: '⭐', cost: 20 }
];

export const PARKOUR_BLOCK_CATALOG: { id: ParkourBlockType; label: string; icon: string; defaultColor: string }[] = [
  { id: 'platform', label: 'Blok', icon: '🟦', defaultColor: '#4D96FF' },
  { id: 'trampoline', label: 'Trambolin', icon: '🟢', defaultColor: '#4CD97B' },
  { id: 'moving', label: 'Hareketli', icon: '🟣', defaultColor: '#9B6BFF' },
  { id: 'checkpoint', label: 'Bayrak', icon: '🚩', defaultColor: '#FFD23F' },
  { id: 'star', label: 'Yıldız', icon: '⭐', defaultColor: '#FFE169' },
  { id: 'finish', label: 'Bitiş', icon: '🏁', defaultColor: '#FF5D9E' }
];

export const COLOR_SWATCHES = [
  '#FF6B9D',
  '#4D96FF',
  '#4CD97B',
  '#FFD23F',
  '#9B6BFF',
  '#FF8C42',
  '#48CAE4',
  '#FFFFFF'
];

export const CLOTHING_SWATCHES = [
  '#312A48',
  '#C084FC',
  '#FF6B9D',
  '#4D96FF',
  '#4CD97B',
  '#FFD23F',
  '#9B6BFF',
  '#FF8C42',
  '#1E1B2E',
  '#FFFFFF'
];

export const PET_COLOR_SWATCHES = [
  '#FFB84C',
  '#E0A362',
  '#FFF0F5',
  '#7C3AED',
  '#FF6B9D',
  '#4D96FF',
  '#4CD97B',
  '#FFFFFF'
];

export const SKIN_SWATCHES = ['#FFE0C8', '#FFD5B4', '#F1B88E', '#C98A5B', '#8D5524'];
