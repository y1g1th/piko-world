import { RP_ITEM_CATALOG } from '../data/catalog';
import { sound } from '../audio/sound';
import type { GameStateSnapshot, PikoGame } from '../engine/game';

function shortStationLabel(label: string): string {
  const clean = label.trim();
  if (clean.length <= 13) return clean;
  const words = clean.split(/\s+/);
  if (words[0].length <= 13) {
    if (words.length > 1 && words[0].length + 1 + words[1].length <= 13) {
      return `${words[0]} ${words[1]}`;
    }
    return words[0];
  }
  return clean.slice(0, 12) + '…';
}

export class TouchControlsController {
  private joyZone: HTMLDivElement;
  private joyBase: HTMLDivElement;
  private joyKnob: HTMLDivElement;

  private footGroup: HTMLDivElement;
  private vehicleGroup: HTMLDivElement;

  private jumpBtn: HTMLButtonElement;
  private interactBtn: HTMLButtonElement;
  private interactIcon: HTMLSpanElement;
  private interactLabel: HTMLSpanElement;

  private useItemBtn: HTMLButtonElement;
  private useItemIcon: HTMLSpanElement;
  private dropItemBtn: HTMLButtonElement;
  private umbrellaExitBtn: HTMLButtonElement;

  private turboBtn: HTMLButtonElement;
  private turboLabel: HTMLSpanElement;
  private hornBtn: HTMLButtonElement;
  private exitCarBtn: HTMLButtonElement;

  private joyPointerId: number | null = null;
  private joyLastEventAt = 0;
  private joyCenterX = 0;
  private joyCenterY = 0;

  private readonly onWindowPointerMove = (e: PointerEvent) => {
    if (this.joyPointerId === null || e.pointerId !== this.joyPointerId) return;
    e.preventDefault();
    this.joyLastEventAt = performance.now();
    this.updateJoystick(e.clientX, e.clientY);
  };

  private readonly onWindowPointerUp = (e: PointerEvent) => {
    if (this.joyPointerId === null || e.pointerId !== this.joyPointerId) return;
    this.resetJoystick();
  };

  private readonly onJoyLostPointerCapture = (e: PointerEvent) => {
    if (this.joyPointerId === null || e.pointerId === this.joyPointerId) {
      this.resetJoystick();
    }
  };

  private readonly onWindowTouchEnd = (e: TouchEvent) => {
    if (e.touches.length === 0 && this.joyPointerId !== null) {
      this.resetJoystick();
    }
  };

  private readonly onRootTouchGuard = (e: TouchEvent) => {
    const target = e.target as Element | null;
    if (
      target &&
      (this.joyZone.contains(target) || Boolean(target.closest('.touch-action-btn, .touch-drop-btn')))
    ) {
      e.preventDefault();
    }
  };

  private readonly onRootContextMenu = (e: Event) => {
    e.preventDefault();
  };

  private readonly onWindowBlur = () => {
    this.resetJoystick();
  };

  private readonly onVisibilityChange = () => {
    if (document.hidden) {
      this.resetJoystick();
    }
  };

  constructor(private root: HTMLElement, private game: PikoGame) {
    // Mount persistent DOM tree ONCE — never wiped on HudController.render()!
    this.root.innerHTML = '';

    // Left virtual analog joystick zone
    this.joyZone = document.createElement('div');
    this.joyZone.className = 'touch-joy-zone';

    this.joyBase = document.createElement('div');
    this.joyBase.className = 'joystick-base';

    this.joyKnob = document.createElement('div');
    this.joyKnob.className = 'joystick-knob';

    this.joyBase.appendChild(this.joyKnob);
    this.joyZone.appendChild(this.joyBase);
    this.root.appendChild(this.joyZone);

    // Right-thumb PK XD / Roblox action cluster
    const cluster = document.createElement('div');
    cluster.className = 'touch-action-cluster';

    // --- On-foot group ---
    this.footGroup = document.createElement('div');
    this.footGroup.className = 'touch-foot-group';

    this.interactBtn = document.createElement('button');
    this.interactBtn.type = 'button';
    this.interactBtn.id = 'btn-touch-interact';
    this.interactBtn.className = 'touch-action-btn touch-interact-btn';
    this.interactBtn.style.display = 'none';
    this.interactIcon = document.createElement('span');
    this.interactIcon.className = 'ta-ic';
    this.interactLabel = document.createElement('span');
    this.interactLabel.className = 'ta-lbl';
    this.interactBtn.append(this.interactIcon, this.interactLabel);

    this.useItemBtn = document.createElement('button');
    this.useItemBtn.type = 'button';
    this.useItemBtn.id = 'btn-touch-use-item';
    this.useItemBtn.className = 'touch-action-btn touch-item-btn';
    this.useItemBtn.style.display = 'none';
    this.useItemIcon = document.createElement('span');
    this.useItemIcon.className = 'ta-ic';
    const useItemLbl = document.createElement('span');
    useItemLbl.className = 'ta-lbl';
    useItemLbl.textContent = 'Kullan';
    this.useItemBtn.append(this.useItemIcon, useItemLbl);

    this.dropItemBtn = document.createElement('button');
    this.dropItemBtn.type = 'button';
    this.dropItemBtn.id = 'btn-touch-drop-item';
    this.dropItemBtn.className = 'touch-drop-btn';
    this.dropItemBtn.setAttribute('aria-label', 'Eşyayı Bırak');
    this.dropItemBtn.textContent = '✕';
    this.dropItemBtn.style.display = 'none';

    this.umbrellaExitBtn = document.createElement('button');
    this.umbrellaExitBtn.type = 'button';
    this.umbrellaExitBtn.id = 'btn-touch-umbrella-exit';
    this.umbrellaExitBtn.className = 'touch-action-btn touch-umbrella-btn';
    this.umbrellaExitBtn.style.display = 'none';
    const umbIc = document.createElement('span');
    umbIc.className = 'ta-ic';
    umbIc.textContent = '🌂';
    const umbLbl = document.createElement('span');
    umbLbl.className = 'ta-lbl';
    umbLbl.textContent = 'Normal';
    this.umbrellaExitBtn.append(umbIc, umbLbl);

    this.jumpBtn = document.createElement('button');
    this.jumpBtn.type = 'button';
    this.jumpBtn.id = 'btn-touch-jump';
    this.jumpBtn.className = 'touch-action-btn jump-touch-btn';
    this.jumpBtn.textContent = 'ZIPLA';

    this.footGroup.append(
      this.interactBtn,
      this.useItemBtn,
      this.dropItemBtn,
      this.umbrellaExitBtn,
      this.jumpBtn
    );

    // --- Vehicle group ---
    this.vehicleGroup = document.createElement('div');
    this.vehicleGroup.className = 'touch-vehicle-group';
    this.vehicleGroup.style.display = 'none';

    this.hornBtn = document.createElement('button');
    this.hornBtn.type = 'button';
    this.hornBtn.id = 'btn-touch-horn';
    this.hornBtn.className = 'touch-action-btn touch-horn-btn';
    this.hornBtn.setAttribute('aria-label', 'Korna');
    this.hornBtn.textContent = '📯';

    this.exitCarBtn = document.createElement('button');
    this.exitCarBtn.type = 'button';
    this.exitCarBtn.id = 'btn-touch-exit-car';
    this.exitCarBtn.className = 'touch-action-btn touch-exit-car-btn';
    this.exitCarBtn.textContent = '🚶 İn';

    this.turboBtn = document.createElement('button');
    this.turboBtn.type = 'button';
    this.turboBtn.id = 'btn-touch-turbo';
    this.turboBtn.className = 'touch-action-btn touch-turbo-btn turbo-ready';
    this.turboLabel = document.createElement('span');
    this.turboLabel.className = 'ta-lbl';
    this.turboLabel.textContent = '🚀 TURBO';
    this.turboBtn.appendChild(this.turboLabel);

    this.vehicleGroup.append(this.hornBtn, this.exitCarBtn, this.turboBtn);

    cluster.append(this.footGroup, this.vehicleGroup);
    this.root.appendChild(cluster);

    this.bindJoystick();
    this.bindButtons();

    this.root.addEventListener('touchstart', this.onRootTouchGuard, { passive: false });
    this.root.addEventListener('touchmove', this.onRootTouchGuard, { passive: false });
    this.root.addEventListener('contextmenu', this.onRootContextMenu);

    window.addEventListener('pointermove', this.onWindowPointerMove, { passive: false });
    window.addEventListener('pointerup', this.onWindowPointerUp);
    window.addEventListener('pointercancel', this.onWindowPointerUp);
    window.addEventListener('touchend', this.onWindowTouchEnd, true);
    window.addEventListener('touchcancel', this.onWindowTouchEnd, true);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  public destroy() {
    this.resetJoystick();
    this.joyZone.removeEventListener('lostpointercapture', this.onJoyLostPointerCapture);
    this.root.removeEventListener('touchstart', this.onRootTouchGuard);
    this.root.removeEventListener('touchmove', this.onRootTouchGuard);
    this.root.removeEventListener('contextmenu', this.onRootContextMenu);
    window.removeEventListener('pointermove', this.onWindowPointerMove);
    window.removeEventListener('pointerup', this.onWindowPointerUp);
    window.removeEventListener('pointercancel', this.onWindowPointerUp);
    window.removeEventListener('touchend', this.onWindowTouchEnd, true);
    window.removeEventListener('touchcancel', this.onWindowTouchEnd, true);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private safeHasCapture(pointerId: number): boolean {
    try {
      return this.joyZone.hasPointerCapture(pointerId);
    } catch {
      return false;
    }
  }

  private bindJoystick() {
    this.joyZone.addEventListener('pointerdown', (e) => {
      if (this.joyPointerId !== null) {
        const isStale =
          performance.now() - this.joyLastEventAt > 3500 ||
          !this.safeHasCapture(this.joyPointerId);
        if (!isStale) return;
        this.resetJoystick();
      }
      e.stopPropagation();
      e.preventDefault();
      sound.unlock();

      this.joyPointerId = e.pointerId;
      this.joyLastEventAt = performance.now();
      try {
        this.joyZone.setPointerCapture(e.pointerId);
      } catch {
        // ignore if synthetic pointer
      }

      // Reset base transform briefly to measure resting center accurately
      this.joyBase.style.transform = 'translate3d(0px, 0px, 0px)';
      const rect = this.joyBase.getBoundingClientRect();
      const restCenterX = rect.left + rect.width * 0.5;
      const restCenterY = rect.top + rect.height * 0.5;

      // Subtle dynamic center offset clamped within 24px of base center
      const rawDx = e.clientX - restCenterX;
      const rawDy = e.clientY - restCenterY;
      const rawDist = Math.hypot(rawDx, rawDy);
      let offX = 0;
      let offY = 0;
      if (rawDist > 0.001) {
        const shift = Math.min(24, rawDist);
        offX = (rawDx / rawDist) * shift;
        offY = (rawDy / rawDist) * shift;
      }

      this.joyCenterX = restCenterX + offX;
      this.joyCenterY = restCenterY + offY;
      this.joyBase.style.transform = `translate3d(${offX.toFixed(1)}px, ${offY.toFixed(1)}px, 0)`;
      this.joyBase.classList.add('active');

      this.updateJoystick(e.clientX, e.clientY);
    });

    this.joyZone.addEventListener('lostpointercapture', this.onJoyLostPointerCapture);
  }

  private updateJoystick(clientX: number, clientY: number) {
    const maxR = Math.max(34, (this.joyBase.offsetWidth || 112) * 0.37);
    const dx = clientX - this.joyCenterX;
    const dy = clientY - this.joyCenterY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);

    const kx = dist > 0.001 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 0.001 ? Math.sin(angle) * clamped : 0;
    this.joyKnob.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;

    const rawMag = clamped / maxR;
    const deadzone = 0.12;
    if (rawMag < deadzone) {
      this.game.mobileMove = { x: 0, y: 0 };
      this.joyBase.classList.remove('sprinting');
      return;
    }

    const mag = (rawMag - deadzone) / (1 - deadzone);
    this.game.mobileMove = {
      x: Math.cos(angle) * mag,
      y: Math.sin(angle) * mag
    };
    this.joyBase.classList.toggle('sprinting', mag >= 0.85);
  }

  public resetJoystick(): void {
    const pid = this.joyPointerId;
    this.joyPointerId = null;
    this.joyLastEventAt = 0;
    if (pid !== null) {
      try {
        if (this.joyZone.hasPointerCapture(pid)) {
          this.joyZone.releasePointerCapture(pid);
        }
      } catch {
        // ignore if pointer is no longer active
      }
    }
    this.joyBase.style.transform = 'translate3d(0px, 0px, 0px)';
    this.joyKnob.style.transform = 'translate3d(0px, 0px, 0px)';
    this.joyBase.classList.remove('active', 'sprinting');
    this.game.mobileMove = { x: 0, y: 0 };
  }

  private bindButtons() {
    const bindAction = (btn: HTMLButtonElement, fn: () => void) => {
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        sound.unlock();
        fn();
      });
    };

    bindAction(this.jumpBtn, () => this.game.triggerJump());
    bindAction(this.interactBtn, () => this.game.interactNearestStation());
    bindAction(this.useItemBtn, () => this.game.useHeldItem());
    bindAction(this.dropItemBtn, () => this.game.equipItem('none'));
    bindAction(this.umbrellaExitBtn, () => this.game.toggleUmbrellaTransform());
    bindAction(this.turboBtn, () => this.game.triggerTurboBoost());
    bindAction(this.hornBtn, () => this.game.honkHorn());
    bindAction(this.exitCarBtn, () => {
      if (this.game.ridingDriverId !== '') {
        this.game.exitPassengerSeat();
      } else {
        this.game.setVehicle('none');
      }
    });
  }

  public syncState(snap: GameStateSnapshot, overlayOpen = false): void {
    const shouldHide =
      overlayOpen ||
      snap.mode === 'house_edit' ||
      snap.mode === 'parkour_build' ||
      snap.photoMode ||
      snap.cctvFeed !== null;

    if (shouldHide) {
      this.root.classList.add('hidden');
      if (this.joyPointerId !== null || this.game.mobileMove.x !== 0 || this.game.mobileMove.y !== 0) {
        this.resetJoystick();
      }
      return;
    }

    this.root.classList.remove('hidden');

    const isPassenger = snap.ridingDriverId !== '';
    if (isPassenger) {
      if (this.joyPointerId !== null) this.resetJoystick();
      this.joyZone.style.display = 'none';
      this.footGroup.style.display = 'none';
      this.vehicleGroup.style.display = '';
      this.hornBtn.style.display = 'none';
      this.turboBtn.style.display = 'none';
      this.exitCarBtn.style.display = '';
      this.exitCarBtn.textContent = '🚶 Araçtan İn';
      return;
    }

    this.joyZone.style.display = '';
    const inVehicle =
      snap.vehicle !== 'none' && (snap.mode === 'plaza' || snap.mode === 'adventure');

    this.footGroup.style.display = inVehicle ? 'none' : '';
    this.vehicleGroup.style.display = inVehicle ? '' : 'none';

    if (inVehicle) {
      this.hornBtn.style.display = '';
      this.turboBtn.style.display = '';
      this.exitCarBtn.textContent = '🚶 İn';
      // Turbo visual state
      this.turboBtn.classList.toggle('turbo-active', snap.turboActive);
      this.turboBtn.classList.toggle('active', snap.turboActive);
      this.turboBtn.classList.toggle('turbo-ready', !snap.turboActive && snap.turboReady);
      this.turboBtn.classList.toggle('ready', !snap.turboActive && snap.turboReady);
      this.turboBtn.classList.toggle('cooldown', !snap.turboActive && !snap.turboReady);
      this.turboLabel.textContent = snap.turboActive
        ? '🔥 TURBO!'
        : snap.turboReady
          ? '🚀 TURBO'
          : '⏳ DOLUYOR';

      // Hide dismount button during forced-kart adventure race so players don't accidentally exit
      const hideExit = snap.mode === 'adventure' && snap.adventure?.id === 'kart';
      this.exitCarBtn.style.display = hideExit ? 'none' : '';
    } else {
      // Station interaction prompt button
      const showInteract = Boolean(snap.nearestStation && (snap.mode === 'plaza' || snap.mode === 'adventure'));
      this.interactBtn.style.display = showInteract ? '' : 'none';
      if (showInteract && snap.nearestStation) {
        this.interactIcon.textContent = snap.nearestStation.icon;
        this.interactLabel.textContent = shortStationLabel(snap.nearestStation.label);
      }

      // Left action slot: Umbrella exit replaces held-item slot when active
      const showUmbrella = Boolean(snap.avatar.umbrellaMode);
      const showItem = !showUmbrella && snap.heldItem !== 'none';

      this.umbrellaExitBtn.style.display = showUmbrella ? '' : 'none';
      this.useItemBtn.style.display = showItem ? '' : 'none';
      this.dropItemBtn.style.display = showItem ? '' : 'none';

      if (showItem) {
        const meta = RP_ITEM_CATALOG.find((x) => x.id === snap.heldItem);
        this.useItemIcon.textContent = meta?.icon || '🎒';
      }
    }
  }
}
