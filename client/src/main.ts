import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import './style.css';
import { App as CapApp } from '@capacitor/app';
import { PikoGame } from './engine/game';
import { HudController } from './ui/hud';
import { TouchControlsController } from './ui/touchControls';
import { sound } from './audio/sound';

const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
const isNativeCap = Boolean(
  (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
);
const isTouchDevice =
  (typeof window !== 'undefined' &&
    (isNativeCap ||
      params?.get('touch') === '1' ||
      window.matchMedia?.('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0 ||
      'ontouchstart' in window)) ||
  false;
const isAndroid = isNativeCap || params?.get('android') === '1' || /Android/i.test(navigator.userAgent || '');

if (isTouchDevice) document.body.classList.add('is-touch');
if (isAndroid) document.body.classList.add('is-android');

const unlockAudio = () => {
  sound.unlock();
};
window.addEventListener('pointerdown', unlockAudio, { capture: true, passive: true, once: true });
window.addEventListener('touchstart', unlockAudio, { capture: true, passive: true, once: true });
window.addEventListener('keydown', unlockAudio, { capture: true, passive: true, once: true });

const container = document.getElementById('game-container')!;
const hudRoot = document.getElementById('hud-root')!;
const touchRoot = document.getElementById('touch-root')!;

let hud: HudController;

const game = new PikoGame(container, {
  onStateChange: (snap) => hud?.updateState(snap),
  onToast: (msg) => hud?.showToast(msg)
});

if (game.isTouch) {
  document.body.classList.add('is-touch');
}

const touchControls = new TouchControlsController(touchRoot, game);
hud = new HudController(hudRoot, game, touchControls);
game.emitState();

// Android hardware Back button support (Capacitor native only)
try {
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) {
    let lastBackPress = 0;
    void CapApp.addListener('backButton', () => {
      if (!hud.closeActiveOverlay()) {
        const now = Date.now();
        if (now - lastBackPress < 2200) {
          void CapApp.exitApp();
        } else {
          lastBackPress = now;
          hud.showToast('🚪 Çıkmak için Geri tuşuna tekrar bas!');
        }
      }
    });
  }
} catch {
  // Web browser environment — ignore native Capacitor listener errors
}

hud.showToast(
  game.isTouch
    ? "🏙️ PikoHaven RP'ye hoş geldin! Sol çubukla yürü, sağdan kamerayı çevir, ☰ Menü ile kasabayı keşfet!"
    : "🏙️ PikoHaven RP'ye hoş geldin! Sağ menüden arabanı çağır, kasabayı gez veya villanı süsle!"
);
