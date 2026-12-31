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
const hasFinePointer = Boolean(
  typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine) and (hover: hover)').matches
);
const isMobileUA =
  typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
const isTouchDevice = Boolean(
  typeof window !== 'undefined' &&
    (isNativeCap ||
      params?.get('touch') === '1' ||
      isMobileUA ||
      (!hasFinePointer && window.matchMedia?.('(pointer: coarse)').matches))
);
const isAndroid = isNativeCap || params?.get('android') === '1' || /Android/i.test(navigator.userAgent || '');

if (isTouchDevice) document.body.classList.add('is-touch');
if (isAndroid) document.body.classList.add('is-android');

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
};

const preventNativeGesture = (e: Event) => {
  if (isEditableTarget(e.target)) return;
  e.preventDefault();
};

window.addEventListener('contextmenu', preventNativeGesture);
window.addEventListener('dragstart', preventNativeGesture);
document.addEventListener('selectstart', preventNativeGesture);

const preventIosPinch = (e: Event) => {
  e.preventDefault();
};
window.addEventListener('gesturestart', preventIosPinch, { passive: false });
window.addEventListener('gesturechange', preventIosPinch, { passive: false });
window.addEventListener('gestureend', preventIosPinch, { passive: false });

const unlockAudio = () => {
  sound.unlock();
};
window.addEventListener('pointerdown', unlockAudio, { capture: true, passive: true });
window.addEventListener('touchstart', unlockAudio, { capture: true, passive: true });
window.addEventListener('keydown', unlockAudio, { capture: true, passive: true });

const container = document.getElementById('game-container')!;
const hudRoot = document.getElementById('hud-root')!;
const touchRoot = document.getElementById('touch-root')!;

let hud: HudController;

const game = new PikoGame(container, {
  onStateChange: (snap) => hud?.updateState(snap),
  onNeedsUpdate: (needs) => hud?.patchNeeds(needs),
  onToast: (msg) => hud?.showToast(msg)
});

if (game.isTouch) {
  document.body.classList.add('is-touch');
}

const touchControls = new TouchControlsController(touchRoot, game);
hud = new HudController(hudRoot, game, touchControls);
game.emitState();

// Android hardware Back button & native app lifecycle (Capacitor native only)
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
    void CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        touchControls.resetJoystick();
        game.resumeFromForeground();
        sound.resume();
      } else {
        touchControls.resetJoystick();
        game.clearPointerState();
      }
    });
    void CapApp.addListener('resume', () => {
      touchControls.resetJoystick();
      game.resumeFromForeground();
      sound.resume();
    });
  }
} catch {
  // Web browser environment — ignore native Capacitor listener errors
}

hud.showToast(
  game.isTouch
    ? '🏙️ Hoş geldin! Sol çubukla yürü, ☰ Menü ile keşfet!'
    : "🏙️ PikoHaven RP'ye hoş geldin! Sağ menüden arabanı çağır, kasabayı gez veya villanı süsle!"
);
