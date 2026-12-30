import type { HouseData, ParkourData } from '../../../shared/types';

export const STARTER_HOUSE: HouseData = {
  schemaVersion: 1,
  items: [
    { id: 'h1', assetId: 'rug', pos: [0, 0, 0], rotY: 0, color: '#9B6BFF' },
    { id: 'h2', assetId: 'sofa', pos: [0, 0, -2.5], rotY: 0, color: '#FF6B9D' },
    { id: 'h3', assetId: 'table', pos: [0, 0, -0.5], rotY: 0, color: '#FFD23F' },
    { id: 'h4', assetId: 'plant', pos: [-3.5, 0, -3], rotY: 0, color: '#4CD97B' },
    { id: 'h5', assetId: 'bed', pos: [3.2, 0, -2.5], rotY: 0, color: '#4D96FF' },
    { id: 'h6', assetId: 'star_lamp', pos: [3.5, 0, 1.5], rotY: 0, color: '#FFD23F' },
    { id: 'h7', assetId: 'trampoline', pos: [-3.2, 0, 2], rotY: 0, color: '#4CD97B' }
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
