import type {
  AvatarAgeId,
  AvatarConfig,
  BackId,
  EmoteType,
  FaceEmotionId,
  FurnitureId,
  HatId,
  HeldItemId,
  ParkourBlockType,
  PetHatId,
  PetSpecies,
  RpRoleId,
  TeleportPlaceId,
  VehicleId,
  WeatherId
} from '../../../shared/types';
import type { VillaStyleId } from '../engine/houses';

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
  { id: 'crown', label: 'Altın Taç', icon: '👑', cost: 0 },
  { id: 'astro', label: 'Uzay Kaskı', icon: '👩‍🚀', cost: 25 },
  { id: 'wizard', label: 'Büyücü', icon: '🧙', cost: 25 }
];

export const BACK_CATALOG: CatalogItem<BackId>[] = [
  { id: 'none', label: 'Boş', icon: '➖', cost: 0 },
  { id: 'bat_wings', label: 'Yarasa Kanadı', icon: '🦇', cost: 0 },
  { id: 'wings', label: 'Melek Kanadı', icon: '🧚', cost: 0 },
  { id: 'backpack', label: 'Okul Çantası', icon: '🎒', cost: 0 },
  { id: 'jetpack', label: 'Roket Çanta', icon: '🚀', cost: 30 }
];

export interface AvatarAgeSpec {
  id: AvatarAgeId;
  label: string;
  icon: string;
  scale: number;
  headScaleBoost: number;
  nametagY: number;
  chatY: number;
}

export const AVATAR_AGE_CATALOG: AvatarAgeSpec[] = [
  { id: 'baby', label: 'Bebek', icon: '👶', scale: 0.56, headScaleBoost: 1.22, nametagY: 1.56, chatY: 2.04 },
  { id: 'kid', label: 'Çocuk', icon: '🧒', scale: 0.80, headScaleBoost: 1.08, nametagY: 2.02, chatY: 2.52 },
  { id: 'teen', label: 'Genç', icon: '🧑', scale: 0.96, headScaleBoost: 1.00, nametagY: 2.38, chatY: 2.88 },
  { id: 'adult', label: 'Yetişkin', icon: '👩', scale: 1.12, headScaleBoost: 0.96, nametagY: 2.74, chatY: 3.26 }
];

export interface FaceEmotionSpec {
  id: FaceEmotionId;
  label: string;
  icon: string;
  pauseAutoBlink: boolean;
}

export const FACE_EMOTION_CATALOG: FaceEmotionSpec[] = [
  { id: 'normal', label: 'Normal', icon: '🙂', pauseAutoBlink: false },
  { id: 'happy', label: 'Mutlu', icon: '😄', pauseAutoBlink: true },
  { id: 'shocked', label: 'Şok!', icon: '😱', pauseAutoBlink: false },
  { id: 'crying', label: 'Ağla', icon: '😭', pauseAutoBlink: true },
  { id: 'angry', label: 'Kızgın', icon: '😡', pauseAutoBlink: false },
  { id: 'star', label: 'Yıldız', icon: '🤩', pauseAutoBlink: false },
  { id: 'heart', label: 'Kalp', icon: '😍', pauseAutoBlink: false }
];

export const WEATHER_CATALOG: { id: WeatherId; label: string; icon: string }[] = [
  { id: 'sunny', label: 'Güneşli', icon: '☀️' },
  { id: 'snow', label: 'Kar Yağışı', icon: '❄️' },
  { id: 'rain', label: 'Yağmur', icon: '🌧️' },
  { id: 'tornado', label: 'Tornado!', icon: '🌪️' }
];

export type RpItemCategory = 'all' | 'family' | 'job' | 'magic' | 'classic';

export const RP_ITEM_CATEGORIES: { id: RpItemCategory; label: string; icon: string }[] = [
  { id: 'all', label: 'Tümü', icon: '🎒' },
  { id: 'family', label: 'Aile', icon: '🍼' },
  { id: 'job', label: 'Meslek', icon: '🩺' },
  { id: 'magic', label: 'Sihir', icon: '✨' },
  { id: 'classic', label: 'Klasik', icon: '🍕' }
];

export const RP_ITEM_CATALOG: {
  id: HeldItemId;
  label: string;
  icon: string;
  actionLabel: string;
  category: Exclude<RpItemCategory, 'all'>;
}[] = [
  { id: 'none', label: 'Boş El', icon: '✋', actionLabel: '', category: 'classic' },
  { id: 'stroller', label: 'Bebek Arabası', icon: '🛒', actionLabel: 'Pusetle Gezdir!', category: 'family' },
  { id: 'baby', label: 'Kundaklı Bebek', icon: '👶', actionLabel: 'Bebeği Salla!', category: 'family' },
  { id: 'food_tray', label: 'Fast-Food Tepsi', icon: '🍔', actionLabel: 'Servis Yap & Ye!', category: 'family' },
  { id: 'wand', label: 'Prenses Asası', icon: '🪄', actionLabel: 'Sihir Yap!', category: 'magic' },
  { id: 'syringe', label: 'Doktor İğnesi', icon: '💉', actionLabel: 'Aşı & İyileştir!', category: 'job' },
  { id: 'money_bag', label: 'Altın Çuvalı', icon: '💰', actionLabel: 'Altın Saç!', category: 'magic' },
  { id: 'cctv_tablet', label: 'CCTV Tableti', icon: '📹', actionLabel: 'Kameraları Aç!', category: 'job' },
  { id: 'flashlight', label: 'El Feneri', icon: '🔦', actionLabel: 'Işığı Aç/Kapa', category: 'classic' },
  { id: 'pizza', label: 'Pizza Kutusu', icon: '🍕', actionLabel: 'Dilim Ye & Paylaş', category: 'classic' },
  { id: 'skateboard', label: 'Kaykay', icon: '🛹', actionLabel: '360° Ollie!', category: 'classic' },
  { id: 'guitar', label: 'Gitar', icon: '🎸', actionLabel: 'Müzik Çal!', category: 'classic' },
  { id: 'medkit', label: 'İlk Yardım', icon: '🩺', actionLabel: 'İyileştir!', category: 'job' },
  { id: 'whistle', label: 'Polis Düdüğü', icon: '🚨', actionLabel: 'Düdük Çal!', category: 'job' },
  { id: 'icecream', label: 'Dondurma', icon: '🍦', actionLabel: 'Yala & Hızlan!', category: 'family' },
  { id: 'diamond', label: 'Gizli Elmas', icon: '💎', actionLabel: 'Parıltı Saç!', category: 'magic' }
];

export const VEHICLE_PAINT_SWATCHES: { hex: string; label: string }[] = [
  { hex: '#FF4757', label: 'Kırmızı' },
  { hex: '#3B82F6', label: 'Mavi' },
  { hex: '#FACC15', label: 'Altın' },
  { hex: '#FF6B9D', label: 'Pembe' },
  { hex: '#9B6BFF', label: 'Mor' },
  { hex: '#10B981', label: 'Zümrüt' },
  { hex: '#1E293B', label: 'Gece Siyahı' },
  { hex: '#F8FAFC', label: 'İnci Beyazı' }
];

export const VEHICLE_CATALOG: { id: VehicleId; label: string; icon: string; speed: number; cost: number; color: string }[] = [
  { id: 'none', label: 'Yürüyerek', icon: '🚶', speed: 8.6, cost: 0, color: '#ffffff' },
  { id: 'gold_limo', label: 'Altın VIP Limuzin', icon: '👑', speed: 18.5, cost: 0, color: '#FACC15' },
  { id: 'monster_truck', label: 'Canavar Kamyon', icon: '🚚', speed: 17.5, cost: 0, color: '#1E293B' },
  { id: 'cyber_car', label: 'Mor Uçan Araba', icon: '🚀', speed: 19.5, cost: 0, color: '#9B6BFF' },
  { id: 'scooter', label: 'Scooter', icon: '🛴', speed: 13.5, cost: 0, color: '#FFD23F' },
  { id: 'suv', label: 'Aile SUV', icon: '🚙', speed: 15.0, cost: 0, color: '#4D96FF' },
  { id: 'sport', label: 'Spor Araba', icon: '🏎️', speed: 18.0, cost: 0, color: '#FF4757' },
  { id: 'police', label: 'Polis Arabası', icon: '🚓', speed: 17.5, cost: 0, color: '#1E293B' }
];

export interface RpRolePreset {
  id: Exclude<RpRoleId, 'none'>;
  label: string;
  icon: string;
  badgeColor: string;
  tagline: string;
  defaultAge: AvatarAgeId;
  defaultFace: FaceEmotionId;
  outfit: Pick<
    AvatarConfig,
    'shirtColor' | 'pantsColor' | 'hairColor' | 'hairStyle' | 'hat' | 'back' | 'glasses' | 'bubblegum'
  >;
  heldItem: HeldItemId;
  vehicle: VehicleId;
  recommendedPlace: TeleportPlaceId;
  quickLines: [string, string, string];
}

export const RP_ROLE_CATALOG: RpRolePreset[] = [
  {
    id: 'good_princess',
    label: 'İyi Prenses',
    icon: '👑',
    badgeColor: '#FF6B9D',
    tagline: 'Işıltılı asa ve melek kanatlarıyla herkesi mutlu et!',
    defaultAge: 'teen',
    defaultFace: 'star',
    outfit: { shirtColor: '#FF6B9D', pantsColor: '#FFFFFF', hairColor: '#FFD23F', hairStyle: 'space_buns', hat: 'crown', back: 'wings', glasses: false, bubblegum: false },
    heldItem: 'wand',
    vehicle: 'gold_limo',
    recommendedPlace: 'house',
    quickLines: ['👑 Herkese ışıltılı ve mutlu günler!', '🪄 Sihirli dilek zamanı, ne dilersin?', '✨ Sarayımda çay partisi başlıyor!']
  },
  {
    id: 'evil_princess',
    label: 'Kötü Prenses',
    icon: '😈',
    badgeColor: '#7C3AED',
    tagline: 'Kromi tahtı ve yarasa kanatlarıyla kasabayı şaşırt!',
    defaultAge: 'teen',
    defaultFace: 'angry',
    outfit: { shirtColor: '#1E1B2E', pantsColor: '#C084FC', hairColor: '#C8A2FF', hairStyle: 'space_buns', hat: 'jester_ears', back: 'bat_wings', glasses: true, bubblegum: true },
    heldItem: 'wand',
    vehicle: 'monster_truck',
    recommendedPlace: 'house',
    quickLines: ['😈 Bu kasabanın kurallarını ben yazarım!', '🦇 Sürpriz şaka zamanı, hazır olun!', '💜 Kromi evime izinsiz girilmez!']
  },
  {
    id: 'rich_family',
    label: 'Zengin Aile',
    icon: '💎',
    badgeColor: '#F59E0B',
    tagline: 'Altın malikâne, VIP limuzin ve gizli elmas kasası!',
    defaultAge: 'adult',
    defaultFace: 'star',
    outfit: { shirtColor: '#FFFFFF', pantsColor: '#FFD23F', hairColor: '#5C3D2E', hairStyle: 'space_buns', hat: 'crown', back: 'none', glasses: true, bubblegum: false },
    heldItem: 'money_bag',
    vehicle: 'gold_limo',
    recommendedPlace: 'house',
    quickLines: ['💎 Altın VIP Limuzinimiz hazır mı?', '💰 Herkese benden dondurma ve donut!', '👑 Altın Malikânemize hoş geldiniz!']
  },
  {
    id: 'mom',
    label: 'Anne',
    icon: '🤱',
    badgeColor: '#EC4899',
    tagline: 'Bebeğini pusetle gezdir, sıcak yuva kur!',
    defaultAge: 'adult',
    defaultFace: 'heart',
    outfit: { shirtColor: '#FF6B9D', pantsColor: '#FFFFFF', hairColor: '#5C3D2E', hairStyle: 'space_buns', hat: 'none', back: 'none', glasses: false, bubblegum: false },
    heldItem: 'stroller',
    vehicle: 'suv',
    recommendedPlace: 'hospital',
    quickLines: ['🍼 Minik bebeğim uyudu, sessiz olalım!', '🛒 Haydi parkta pusetle gezelim!', '❤️ Ailem için mis gibi yemek hazırladım!']
  },
  {
    id: 'dad',
    label: 'Baba',
    icon: '👨',
    badgeColor: '#2563EB',
    tagline: 'Aile SUV sürücüsü, süper kahraman baba!',
    defaultAge: 'adult',
    defaultFace: 'happy',
    outfit: { shirtColor: '#4D96FF', pantsColor: '#1E1B2E', hairColor: '#5C3D2E', hairStyle: 'short', hat: 'cap', back: 'none', glasses: true, bubblegum: false },
    heldItem: 'baby',
    vehicle: 'suv',
    recommendedPlace: 'house',
    quickLines: ['🚙 Herkes SUV’ye binsin, pikniğe gidiyoruz!', '👶 Babacım geldi, kim oyun oynamak ister?', '🍕 Akşama herkese sıcak pizza ısmarlıyorum!']
  },
  {
    id: 'naughty_student',
    label: 'Yaramaz Öğrenci',
    icon: '😜',
    badgeColor: '#FF8C42',
    tagline: 'Derste şaka yap, kaykayla kaç, dondurma kap!',
    defaultAge: 'kid',
    defaultFace: 'shocked',
    outfit: { shirtColor: '#FF8C42', pantsColor: '#1E1B2E', hairColor: '#5C3D2E', hairStyle: 'short', hat: 'reversed_cap', back: 'backpack', glasses: false, bubblegum: true },
    heldItem: 'skateboard',
    vehicle: 'scooter',
    recommendedPlace: 'school',
    quickLines: ['😜 Teneffüs zili ne zaman çalacak ya?!', '🛹 Kaykayla okul bahçesinde rekor kıracağım!', '🤡 Şşşt, küçük bir şaka hazırladım!']
  },
  {
    id: 'teacher',
    label: 'Öğretmen',
    icon: '👩‍🏫',
    badgeColor: '#10B981',
    tagline: 'Akıllı tahtayı aç, okul zilini çal ve yıldız dağıt!',
    defaultAge: 'adult',
    defaultFace: 'normal',
    outfit: { shirtColor: '#4CD97B', pantsColor: '#1E1B2E', hairColor: '#5C3D2E', hairStyle: 'space_buns', hat: 'none', back: 'none', glasses: true, bubblegum: false },
    heldItem: 'whistle',
    vehicle: 'suv',
    recommendedPlace: 'school',
    quickLines: ['👩‍🏫 Günaydın sınıf, herkes yerine geçsin!', '📚 Akıllı tahtada harika bir dersimiz var!', '🌟 Bugün çok usluydunuz, herkese yıldız!']
  },
  {
    id: 'police',
    label: 'Polis',
    icon: '👮',
    badgeColor: '#1D4ED8',
    tagline: 'Canlı CCTV kameraları izle, hırsızı yakala!',
    defaultAge: 'adult',
    defaultFace: 'angry',
    outfit: { shirtColor: '#4D96FF', pantsColor: '#1E1B2E', hairColor: '#1E1E24', hairStyle: 'short', hat: 'cap', back: 'none', glasses: true, bubblegum: false },
    heldItem: 'cctv_tablet',
    vehicle: 'police',
    recommendedPlace: 'police',
    quickLines: ['🚓 Dur! PikoHaven Polis kontrolü!', '📹 Canlı kameralardan her yeri izliyorum!', '🚨 Merak etmeyin, kasabamız güvende!']
  },
  {
    id: 'thief',
    label: 'Hırsız',
    icon: '🥷',
    badgeColor: '#334155',
    tagline: 'Altın çuvalını kap, gizli kasayı aç, kameradan saklan!',
    defaultAge: 'teen',
    defaultFace: 'shocked',
    outfit: { shirtColor: '#1E1B2E', pantsColor: '#312A48', hairColor: '#1E1E24', hairStyle: 'short', hat: 'reversed_cap', back: 'backpack', glasses: true, bubblegum: false },
    heldItem: 'money_bag',
    vehicle: 'scooter',
    recommendedPlace: 'bank',
    quickLines: ['🥷 Şşşt! Güvenlik kameralarına görünmeyeyim!', '💰 Gizli kitaplığın yerini buldum galiba!', '💨 Beni asla yakalayamazsınız!']
  },
  {
    id: 'doctor_nurse',
    label: 'Doktor / Hemşire',
    icon: '🩺',
    badgeColor: '#06B6D4',
    tagline: 'Röntgen çek, şırıngayla iyileştir, acil ışığını yak!',
    defaultAge: 'adult',
    defaultFace: 'happy',
    outfit: { shirtColor: '#FFFFFF', pantsColor: '#4D96FF', hairColor: '#5C3D2E', hairStyle: 'space_buns', hat: 'none', back: 'none', glasses: true, bubblegum: false },
    heldItem: 'syringe',
    vehicle: 'suv',
    recommendedPlace: 'hospital',
    quickLines: ['🩺 Merhaba! Hemen muayene edelim!', '💉 Hiç acımayacak, süper enerji aşısı!', '💚 Harikasın, turp gibi sağlıklısın!']
  },
  {
    id: 'baker_grocer',
    label: 'Fırıncı / Marketçi',
    icon: '🥐',
    badgeColor: '#EA580C',
    tagline: 'Mini Markette kasa yönet, sıcak donutlar pişir!',
    defaultAge: 'adult',
    defaultFace: 'happy',
    outfit: { shirtColor: '#FF8C42', pantsColor: '#FFFFFF', hairColor: '#5C3D2E', hairStyle: 'short', hat: 'cap', back: 'none', glasses: false, bubblegum: false },
    heldItem: 'food_tray',
    vehicle: 'scooter',
    recommendedPlace: 'bank',
    quickLines: ['🍩 Fırından taze pembe donutlar çıktı!', '🛒 Mini Marketimize hoş geldiniz!', '🍔 Sıcak burger menünüz hemen hazır!']
  }
];

export type StoryTrigger =
  | { type: 'equip_role'; roleId: Exclude<RpRoleId, 'none'> }
  | { type: 'set_face'; emotion: FaceEmotionId }
  | { type: 'use_item'; itemId: HeldItemId }
  | { type: 'reach_place'; place: TeleportPlaceId; radius?: number }
  | { type: 'interact_station'; stationId: string }
  | { type: 'set_villa'; style: VillaStyleId }
  | { type: 'open_cctv' }
  | { type: 'emote'; emote: EmoteType };

export interface RpStoryStep {
  id: string;
  label: string;
  hint: string;
  quickPlace?: TeleportPlaceId;
  trigger: StoryTrigger;
}

export interface RpStoryScenario {
  id:
    | 'anne_oldum'
    | 'iyi_vs_kotu_prenses'
    | 'okulda_yaramazlik'
    | 'zengin_ailenin_altin_evi'
    | 'gizli_kamerada_hirsiz'
    | 'mini_market_patronu';
  title: string;
  icon: string;
  accent: string;
  summary: string;
  starterRole: Exclude<RpRoleId, 'none'>;
  starterPlace: TeleportPlaceId;
  rewardStars: number;
  steps: RpStoryStep[];
}

export const RP_STORY_SCENARIOS: RpStoryScenario[] = [
  {
    id: 'anne_oldum',
    title: 'Anne Oldum!',
    icon: '🍼',
    accent: '#EC4899',
    summary: 'Hastanede bebeğini al, pusetle eve dön ve sıcacık aile günü yaşa!',
    starterRole: 'mom',
    starterPlace: 'hospital',
    rewardStars: 30,
    steps: [
      { id: 'm1', label: 'Hastane yatağında kontrol yaptır', hint: 'Hastane içinde [E] bas', quickPlace: 'hospital', trigger: { type: 'interact_station', stationId: 'hosp_bed' } },
      { id: 'm2', label: 'Kundaklı Bebeği kucağına al ve salla', hint: 'Çantadan 👶 Bebek seç ve [F] bas', trigger: { type: 'use_item', itemId: 'baby' } },
      { id: 'm3', label: 'Villana dön ve buzdolabından sürpriz çıkar', hint: 'Villa 1. kat buzdolabında [E] bas', quickPlace: 'house', trigger: { type: 'interact_station', stationId: 'villa_fridge' } }
    ]
  },
  {
    id: 'iyi_vs_kotu_prenses',
    title: 'İyi vs Kötü Prenses',
    icon: '👑',
    accent: '#A855F7',
    summary: 'İyi Prenses olarak sihir yap, sonra Kötü Prenses olup havuza kay!',
    starterRole: 'good_princess',
    starterPlace: 'house',
    rewardStars: 35,
    steps: [
      { id: 'p1', label: 'Prenses Asasıyla sihir yap!', hint: '🪄 Asa elindeyken [F] tuşuna bas', trigger: { type: 'use_item', itemId: 'wand' } },
      { id: 'p2', label: 'Kötü Prenses rolüne dönüş!', hint: 'Telefon -> Rollerden 😈 Kötü Prenses seç', trigger: { type: 'equip_role', roleId: 'evil_princess' } },
      { id: 'p3', label: 'Üst kat balkon kaydırağından havuza atla!', hint: '2. kat balkon kaydırağında [E] bas', quickPlace: 'house', trigger: { type: 'interact_station', stationId: 'villa_slide' } }
    ]
  },
  {
    id: 'okulda_yaramazlik',
    title: 'Okulda Yaramazlık!',
    icon: '🏫',
    accent: '#FF8C42',
    summary: 'Piko Okuluna gir, yaramazlık şakası yap ve okul zilini çal!',
    starterRole: 'naughty_student',
    starterPlace: 'school',
    rewardStars: 30,
    steps: [
      { id: 's1', label: 'Okul içinde 🤡 Yaramazlık Şakası butonuna bas!', hint: 'Piko Okulu sağ köşede [E] bas', quickPlace: 'school', trigger: { type: 'interact_station', stationId: 'sch_prank' } },
      { id: 's2', label: '😱 Şok Oldum yüzü yap!', hint: 'Avatar / Yüz İfadelerinden 😱 seç', trigger: { type: 'set_face', emotion: 'shocked' } },
      { id: 's3', label: 'Okul zilini çalıp teneffüs başlat!', hint: 'Okul sol köşedeki zilde [E] bas', quickPlace: 'school', trigger: { type: 'interact_station', stationId: 'sch_bell' } }
    ]
  },
  {
    id: 'zengin_ailenin_altin_evi',
    title: 'Zengin Ailenin Altın Evi',
    icon: '💰',
    accent: '#F59E0B',
    summary: 'Altın Malikâneyi kur, altın saç ve gizli elmas kasasını aç!',
    starterRole: 'rich_family',
    starterPlace: 'house',
    rewardStars: 40,
    steps: [
      { id: 'r1', label: 'Altın Çuvalından altın parıltısı saç!', hint: '💰 Altın Çuvalı elindeyken [F] bas', trigger: { type: 'use_item', itemId: 'money_bag' } },
      { id: 'r2', label: '2. katta Köpüklü Jakuzi keyfi yap', hint: 'Villanın üst katında jakuzide [E] bas', quickPlace: 'house', trigger: { type: 'interact_station', stationId: 'villa_jacuzzi' } },
      { id: 'r3', label: 'Gizli Kitaplığı aç ve Altın Kasadan Elması al!', hint: '2. kat kitaplık -> Altın Kasa [E]', trigger: { type: 'interact_station', stationId: 'villa_safe' } }
    ]
  },
  {
    id: 'gizli_kamerada_hirsiz',
    title: 'Gizli Kamerada Hırsız!',
    icon: '📹',
    accent: '#2563EB',
    summary: 'Canlı CCTV Güvenlik Kamerasını aç, sireni çal ve hırsızı yakala!',
    starterRole: 'police',
    starterPlace: 'police',
    rewardStars: 40,
    steps: [
      { id: 'c1', label: 'Canlı CCTV Güvenlik Kameralarını izle!', hint: '📱 Telefon -> CCTV veya 📹 Tablet [F]', trigger: { type: 'open_cctv' } },
      { id: 'c2', label: 'Polis Merkezinde alarm sirenini çalıştır!', hint: 'Karakolda siren masasında [E] bas', quickPlace: 'police', trigger: { type: 'interact_station', stationId: 'pol_siren' } },
      { id: 'c3', label: 'Sabıka fotoğrafı çek!', hint: 'Karakolda 📸 Fotoğraf istasyonunda [E] bas', quickPlace: 'police', trigger: { type: 'interact_station', stationId: 'pol_mugshot' } }
    ]
  },
  {
    id: 'mini_market_patronu',
    title: 'Mini Market & Fırın Patronu',
    icon: '🍩',
    accent: '#10B981',
    summary: 'Mini Markete gir, sıcak donut pişir, kasadan ödeme al ve zengin ol!',
    starterRole: 'baker_grocer',
    starterPlace: 'bank',
    rewardStars: 35,
    steps: [
      { id: 'b1', label: 'Çılgın Fırıncı Donut Fırınında donut pişir!', hint: 'Mini Market sağ arka fırında [E] bas', quickPlace: 'bank', trigger: { type: 'interact_station', stationId: 'mkt_bakery' } },
      { id: 'b2', label: 'Fast-Food Tepsisi ile servis yap!', hint: '🍔 Tepsi elindeyken [F] bas', trigger: { type: 'use_item', itemId: 'food_tray' } },
      { id: 'b3', label: 'Süpermarket Kasasında müşteri ödemesi al!', hint: 'Mini Market sol ön kasada [E] bas', quickPlace: 'bank', trigger: { type: 'interact_station', stationId: 'mkt_cashier' } }
    ]
  }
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
    title: '👑 Altın Prenses & VIP Limuzin Günü!',
    quote: 'Bugün Altın Tacını ve Melek Kanatlarını tak, Altın VIP Limuzin ile kasabada tur at ve Mini Marketten donut ısmarla!',
    outfit: {
      shirtColor: '#FF6B9D',
      pantsColor: '#FFFFFF',
      hairColor: '#FFD23F',
      hairStyle: 'space_buns',
      hat: 'crown',
      back: 'wings',
      glasses: false,
      bubblegum: false
    },
    vehicle: 'gold_limo',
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
    vehicle: 'cyber_car',
    reward: 20
  },
  {
    title: '🎀 Coquette Pembe Prenses Günü',
    quote: 'Pastel pembe coquette kombinini giy, altın tacını ve melek kanatlarını tak, pembe vibe scooterınla kasabanın en tatlı yıldızı ol!',
    outfit: {
      shirtColor: '#FF9EC7',
      pantsColor: '#FFFFFF',
      hairColor: '#F472B6',
      hairStyle: 'space_buns',
      hat: 'crown',
      back: 'wings',
      glasses: false,
      bubblegum: true
    },
    vehicle: 'scooter',
    reward: 25
  },
  {
    title: '🌀 8 Dünya Portal Kaşifi Günü',
    quote: 'Galaksi neon kaşif kostümünü ve kanatlarını kuşan, Mor Uçan Arabanla 8 gizli portal dünyasını fethedip Şampiyon Kupasını kap!',
    outfit: {
      shirtColor: '#4D96FF',
      pantsColor: '#312A48',
      hairColor: '#38BDF8',
      hairStyle: 'space_buns',
      hat: 'astro',
      back: 'wings',
      glasses: true,
      bubblegum: false
    },
    vehicle: 'cyber_car',
    reward: 30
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

export const PET_HAT_CATALOG: CatalogItem<PetHatId>[] = [
  { id: 'none', label: 'Yok', icon: '➖', cost: 0 },
  { id: 'crown', label: 'Mini Taç', icon: '👑', cost: 0 },
  { id: 'bow', label: 'Pembe Fiyonk', icon: '🎀', cost: 0 },
  { id: 'shades', label: 'Gözlük', icon: '🕶️', cost: 0 }
];

export const FURNITURE_CATALOG: CatalogItem<FurnitureId>[] = [
  { id: 'sofa', label: 'Puf Koltuk', icon: '🛋️', cost: 0 },
  { id: 'table', label: 'Cupcake Masası', icon: '🧁', cost: 0 },
  { id: 'bed', label: 'Cibinlik Yatak', icon: '🛏️', cost: 0 },
  { id: 'chair', label: 'RGB Oyuncu', icon: '🎮', cost: 0 },
  { id: 'lamp', label: 'Yay Lambader', icon: '💡', cost: 0 },
  { id: 'plant', label: 'Monstera', icon: '🪴', cost: 0 },
  { id: 'rug', label: 'Desenli Halı', icon: '🌸', cost: 0 },
  { id: 'trampoline', label: 'Ev Trambolini', icon: '🤸', cost: 0 },
  { id: 'star_lamp', label: 'Yıldız Lamba', icon: '⭐', cost: 0 },
  { id: 'vanity', label: 'Makyaj Masası', icon: '🪞', cost: 0 },
  { id: 'aquarium', label: 'Akvaryum', icon: '🐠', cost: 0 },
  { id: 'boba_bar', label: 'Boba Barı', icon: '🧋', cost: 0 },
  { id: 'plushie_beanbag', label: 'Peluş Köşesi', icon: '🧸', cost: 0 },
  { id: 'disco_floor', label: 'Disko Pisti', icon: '🪩', cost: 0 }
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
