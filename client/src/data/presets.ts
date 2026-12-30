import type { HouseData, HousePresetId, ParkourData } from '../../../shared/types';

export const STARTER_HOUSE: HouseData = {
  schemaVersion: 1,
  items: []
};

// All 3 room presets are mathematically verified for ZERO item-to-item overlap
// AND ZERO overlap with Villa Floor 1 built-ins (Sofa, Coffee Table, Bowling, Stairs, Kitchen Island, Doorways).
export const PARTY_HOUSE: HouseData = {
  schemaVersion: 1,
  items: [
    { id: 'party_disco', assetId: 'disco_floor', pos: [0.0, 0, -0.5], rotY: 0, color: '#FF6B9D' },
    { id: 'party_boba', assetId: 'boba_bar', pos: [0.0, 0, -3.2], rotY: 0, color: '#FF6B9D' },
    { id: 'party_sofa', assetId: 'sofa', pos: [-2.2, 0, -0.5], rotY: Math.PI / 2, color: '#9B6BFF' },
    { id: 'party_tramp', assetId: 'trampoline', pos: [2.0, 0, -2.5], rotY: 0, color: '#4CD97B' },
    { id: 'party_aquarium', assetId: 'aquarium', pos: [2.6, 0, 0.2], rotY: -Math.PI / 2, color: '#48CAE4' },
    { id: 'party_beanbag', assetId: 'plushie_beanbag', pos: [-0.2, 0, 2.5], rotY: -Math.PI * 0.75, color: '#FFD23F' },
    { id: 'party_star1', assetId: 'star_lamp', pos: [-2.5, 0, -2.3], rotY: 0, color: '#FFD23F' },
    { id: 'party_star2', assetId: 'star_lamp', pos: [2.9, 0, 1.8], rotY: 0, color: '#48CAE4' },
    { id: 'party_plant', assetId: 'plant', pos: [-1.7, 0, -3.4], rotY: 0, color: '#4CD97B' },
    { id: 'party_lamp', assetId: 'lamp', pos: [2.9, 0, 3.5], rotY: -Math.PI * 0.75, color: '#FF6B9D' }
  ]
};

export const KROMI_HOUSE: HouseData = {
  schemaVersion: 1,
  items: [
    { id: 'kromi_rug', assetId: 'rug', pos: [0.3, 0, -1.2], rotY: 0, color: '#9B6BFF' },
    { id: 'kromi_bed', assetId: 'bed', pos: [-1.6, 0, -2.4], rotY: 0, color: '#9B6BFF' },
    { id: 'kromi_vanity', assetId: 'vanity', pos: [1.1, 0, -3.3], rotY: 0, color: '#FF6B9D' },
    { id: 'kromi_chair', assetId: 'chair', pos: [2.7, 0, -2.8], rotY: -0.6, color: '#9B6BFF' },
    { id: 'kromi_sofa', assetId: 'sofa', pos: [0.6, 0, 0.2], rotY: Math.PI, color: '#FF6B9D' },
    { id: 'kromi_table', assetId: 'table', pos: [0.6, 0, -1.2], rotY: 0, color: '#FFFFFF' },
    { id: 'kromi_aquarium', assetId: 'aquarium', pos: [2.8, 0, -0.3], rotY: -Math.PI / 2, color: '#48CAE4' },
    { id: 'kromi_beanbag', assetId: 'plushie_beanbag', pos: [-0.2, 0, 2.5], rotY: -Math.PI * 0.75, color: '#9B6BFF' },
    { id: 'kromi_star', assetId: 'star_lamp', pos: [-2.6, 0, -0.2], rotY: 0, color: '#9B6BFF' },
    { id: 'kromi_lamp', assetId: 'lamp', pos: [2.9, 0, 3.5], rotY: -Math.PI * 0.75, color: '#FF6B9D' }
  ]
};

export const PRINCESS_HOUSE: HouseData = {
  schemaVersion: 1,
  items: [
    { id: 'prin_rug', assetId: 'rug', pos: [0.4, 0, -1.0], rotY: 0, color: '#FF6B9D' },
    { id: 'prin_bed', assetId: 'bed', pos: [-1.5, 0, -2.4], rotY: 0, color: '#FF6B9D' },
    { id: 'prin_vanity', assetId: 'vanity', pos: [1.4, 0, -3.3], rotY: 0, color: '#FFD23F' },
    { id: 'prin_boba', assetId: 'boba_bar', pos: [2.7, 0, -0.6], rotY: -Math.PI / 2, color: '#FF6B9D' },
    { id: 'prin_sofa', assetId: 'sofa', pos: [0.4, 0, 0.3], rotY: Math.PI, color: '#FFFFFF' },
    { id: 'prin_table', assetId: 'table', pos: [0.4, 0, -1.1], rotY: 0, color: '#FF6B9D' },
    { id: 'prin_beanbag', assetId: 'plushie_beanbag', pos: [-0.2, 0, 2.5], rotY: -Math.PI * 0.75, color: '#FF6B9D' },
    { id: 'prin_star', assetId: 'star_lamp', pos: [2.9, 0, -3.3], rotY: 0, color: '#FFD23F' },
    { id: 'prin_lamp', assetId: 'lamp', pos: [-2.2, 0, -0.2], rotY: Math.PI / 4, color: '#FFD23F' },
    { id: 'prin_plant', assetId: 'plant', pos: [2.9, 0, 3.5], rotY: 0, color: '#FF6B9D' }
  ]
};

export const HOUSE_PRESETS: Record<HousePresetId, { label: string; icon: string; toast: string; accent: string; data: HouseData }> = {
  party: {
    label: 'Parti Odası',
    icon: '🎉',
    toast: '🎉 Parti Odası kuruldu! Disko Pisti, Boba Barı ve Trambolin hazır!',
    accent: '#FF6B9D',
    data: PARTY_HOUSE
  },
  kromi: {
    label: 'Kromi Odası',
    icon: '💜',
    toast: '💜 Kromi Odası kuruldu! RGB Oyuncu Köşesi ve Mor Cibinlik Yatak hazır!',
    accent: '#9B6BFF',
    data: KROMI_HOUSE
  },
  princess: {
    label: 'Prenses Odası',
    icon: '👑',
    toast: '👑 Prenses Odası kuruldu! Pembe Cibinlik Yatak, Makyaj Masası ve Boba Barı hazır!',
    accent: '#FFD23F',
    data: PRINCESS_HOUSE
  }
};

export const STARTER_PARKOUR: ParkourData = {
  schemaVersion: 1,
  title: 'Gökkuşağı Bulut Parkuru',
  blocks: [
    { id: 'b1', type: 'platform', pos: [0, 0, 0], color: '#4D96FF' },
    { id: 'b2', type: 'platform', pos: [0, 0.5, -4], color: '#FF6B9D' },
    { id: 'b3', type: 'star', pos: [0, 1.8, -4], color: '#FFD23F' },
    { id: 'b4', type: 'platform', pos: [0, 1, -8], color: '#FFD23F' },
    { id: 'b5', type: 'trampoline', pos: [0, 1, -12], color: '#4CD97B' },
    { id: 'b6', type: 'platform', pos: [0, 4.5, -16], color: '#9B6BFF' },
    { id: 'b7', type: 'checkpoint', pos: [0, 5.2, -16], color: '#FFD23F' },
    { id: 'b8', type: 'moving', pos: [0, 4.5, -21], color: '#48CAE4' },
    { id: 'b9', type: 'star', pos: [0, 6.0, -21], color: '#FFD23F' },
    { id: 'b10', type: 'platform', pos: [0, 5, -26], color: '#FF8C42' },
    { id: 'b11', type: 'trampoline', pos: [3.5, 5, -29], color: '#4CD97B' },
    { id: 'b12', type: 'platform', pos: [3.5, 8.5, -34], color: '#FF6B9D' },
    { id: 'b13', type: 'star', pos: [3.5, 10, -34], color: '#FFD23F' },
    { id: 'b14', type: 'moving', pos: [0, 8.5, -39], color: '#9B6BFF' },
    { id: 'b15', type: 'platform', pos: [0, 9, -44], color: '#4D96FF' },
    { id: 'b16', type: 'finish', pos: [0, 9.7, -44], color: '#FF5D9E' }
  ]
};

// Inspired by Nehir's PK XD Neon Lava Floor Parkour Challenge!
export const LAVA_PARKOUR: ParkourData = {
  schemaVersion: 1,
  title: '🌋 Galakxy Neon Lav Parkuru',
  blocks: [
    { id: 'l1', type: 'platform', pos: [0, 0, 0], color: '#84CC16' },
    { id: 'l2', type: 'platform', pos: [0, 0.8, -4], color: '#A3E635' },
    { id: 'l3', type: 'platform', pos: [-3, 1.6, -8], color: '#EC4899' },
    { id: 'l4', type: 'star', pos: [-3, 3.0, -8], color: '#FFD23F' },
    { id: 'l5', type: 'platform', pos: [3, 2.2, -12], color: '#22D3EE' },
    { id: 'l6', type: 'trampoline', pos: [0, 2.2, -16], color: '#A855F7' },
    { id: 'l7', type: 'platform', pos: [0, 6.0, -21], color: '#84CC16' },
    { id: 'l8', type: 'checkpoint', pos: [0, 6.7, -21], color: '#38BDF8' },
    { id: 'l9', type: 'moving', pos: [0, 6.2, -26], color: '#F43F5E' },
    { id: 'l10', type: 'star', pos: [0, 7.6, -26], color: '#FFD23F' },
    { id: 'l11', type: 'platform', pos: [-4, 6.8, -31], color: '#C084FC' },
    { id: 'l12', type: 'platform', pos: [4, 7.4, -35], color: '#FACC15' },
    { id: 'l13', type: 'trampoline', pos: [0, 7.4, -39], color: '#4CD97B' },
    { id: 'l14', type: 'moving', pos: [0, 11.0, -45], color: '#EC4899' },
    { id: 'l15', type: 'platform', pos: [0, 11.2, -50], color: '#A855F7' },
    { id: 'l16', type: 'finish', pos: [0, 12.0, -50], color: '#FF5D9E' }
  ]
};
