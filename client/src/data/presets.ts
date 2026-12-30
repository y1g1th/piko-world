import type { HouseData, ParkourData } from '../../../shared/types';

export const STARTER_HOUSE: HouseData = {
  schemaVersion: 1,
  items: []
};

export const PARTY_HOUSE: HouseData = {
  schemaVersion: 1,
  items: [
    { id: 'party_rug', assetId: 'rug', pos: [0, 0, 0], rotY: 0, color: '#FF6B9D' },
    { id: 'party_sofa1', assetId: 'sofa', pos: [0, 0, -3.0], rotY: 0, color: '#9B6BFF' },
    { id: 'party_sofa2', assetId: 'sofa', pos: [-3.0, 0, 0], rotY: Math.PI / 2, color: '#4D96FF' },
    { id: 'party_table', assetId: 'table', pos: [0, 0, -1.0], rotY: 0, color: '#FFD23F' },
    { id: 'party_tramp1', assetId: 'trampoline', pos: [2.5, 0, 1.5], rotY: 0, color: '#4CD97B' },
    { id: 'party_tramp2', assetId: 'trampoline', pos: [2.5, 0, -1.5], rotY: 0, color: '#FF6B9D' },
    { id: 'party_dj', assetId: 'chair', pos: [0, 0, 3.0], rotY: Math.PI, color: '#FF8C42' },
    { id: 'party_star1', assetId: 'star_lamp', pos: [-3.5, 0, -3.5], rotY: 0, color: '#FFD23F' },
    { id: 'party_star2', assetId: 'star_lamp', pos: [3.5, 0, -3.5], rotY: 0, color: '#48CAE4' },
    { id: 'party_lamp1', assetId: 'lamp', pos: [-3.5, 0, 3.0], rotY: 0, color: '#FF6B9D' },
    { id: 'party_lamp2', assetId: 'lamp', pos: [3.5, 0, 3.0], rotY: 0, color: '#9B6BFF' },
    { id: 'party_plant', assetId: 'plant', pos: [-3.5, 0, -1.5], rotY: 0, color: '#4CD97B' }
  ]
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
