import './style.css';
import { PikoGame } from './engine/game';
import { HudController } from './ui/hud';

const container = document.getElementById('game-container')!;
const hudRoot = document.getElementById('hud-root')!;

let hud: HudController;

const game = new PikoGame(container, {
  onStateChange: (snap) => hud?.updateState(snap),
  onToast: (msg) => hud?.showToast(msg)
});

hud = new HudController(hudRoot, game);
game.emitState();
hud.showToast('🏙️ PikoHaven RP\'ye hoş geldin! Sağ menüden arabanı çağır, kasabayı gez veya villanı süsle!');
