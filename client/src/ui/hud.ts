import {
  AI_DIRECTOR_CHALLENGES,
  AVATAR_AGE_CATALOG,
  BACK_CATALOG,
  CLOTHING_SWATCHES,
  COLOR_SWATCHES,
  FACE_EMOTION_CATALOG,
  FURNITURE_CATALOG,
  HAT_CATALOG,
  PARKOUR_BLOCK_CATALOG,
  PET_CATALOG,
  PET_COLOR_SWATCHES,
  PET_HAT_CATALOG,
  RP_ITEM_CATALOG,
  RP_ITEM_CATEGORIES,
  RP_ROLE_CATALOG,
  RP_STORY_SCENARIOS,
  SKIN_SWATCHES,
  VEHICLE_CATALOG,
  VEHICLE_PAINT_SWATCHES,
  WEATHER_CATALOG,
  type RpItemCategory
} from '../data/catalog';
import {
  ROOM_CODE_PUBLIC,
  SAFE_CHAT_PHRASES,
  TOWN_PLOTS,
  formatRoomCode,
  generateRoomCode,
  getTownPlot,
  type AvatarAgeId,
  type CctvFeedId,
  type EmoteType,
  type FaceEmotionId,
  type FurnitureId,
  type HeldItemId,
  type HousePresetId,
  type ParkourBlockType,
  type PetHatId,
  type PetTrickId,
  type RpRoleId,
  type TeleportPlaceId,
  type ValidPlotId,
  type VehicleId,
  type WeatherId
} from '../../../shared/types';
import { CCTV_FEEDS, type GameStateSnapshot, type PikoGame } from '../engine/game';
import type { NeedsState } from '../engine/needs';
import { VILLA_STYLE_CATALOG, type VillaStyleId } from '../engine/houses';
import { HOUSE_PRESETS } from '../data/presets';
import { PORTAL_SLOTS } from '../engine/worlds/adventureSystem';
import { sound } from '../audio/sound';
import { TouchControlsController } from './touchControls';

type ActiveModal = 'none' | 'wardrobe' | 'pet' | 'share' | 'vehicles' | 'map' | 'bag' | 'phone';

function readRotateTipSeen(): boolean {
  try {
    return sessionStorage.getItem('piko_rotate_tip_seen') === '1';
  } catch {
    return false;
  }
}

export class HudController {
  private root: HTMLElement;
  private game: PikoGame;
  private touchControls?: TouchControlsController;
  private state: GameStateSnapshot | null = null;
  private toastHost: HTMLDivElement;

  private hudPointerActive = false;
  private pendingRender = false;
  private hudPointerTimer: number | null = null;
  private pendingRenderTimer: number | null = null;
  private wasOverlayOpen = false;
  private lastPreviewFocus = false;

  private chatOpen = false;
  private modal: ActiveModal = 'none';
  private lastModal: ActiveModal = 'none';
  private lastChatOpen = false;
  private seenChatCount = 0;
  private mobileMenuOpen = false;
  private envPopoverOpen = false;
  private villaStylePopoverOpen = false;
  private housePresetPopoverOpen = false;
  private storyExpanded = false;
  private serverCfgOpen = false;
  private rotateTipDismissed = readRotateTipSeen();

  private phoneTab: 'roles' | 'stories' | 'town' | 'apps' = 'roles';
  private bagCategory: RpItemCategory = 'all';
  private wardrobeTab: 'style' | 'face' | 'gear' = 'style';
  private aiChallengeIdx = 0;
  private toastTimer = 0;

  // Editor selections
  private houseAsset: FurnitureId = 'sofa';
  private houseColor = '#FF6B9D';
  private houseDelete = false;

  private blockType: ParkourBlockType = 'platform';
  private blockColor = '#4D96FF';
  private blockDelete = false;

  private timerInterval: number;
  private mapTickCounter = 0;

  private onHudPointerDown = () => {
    this.hudPointerActive = true;
    if (this.pendingRenderTimer !== null) {
      window.clearTimeout(this.pendingRenderTimer);
      this.pendingRenderTimer = null;
    }
    if (this.hudPointerTimer !== null) {
      window.clearTimeout(this.hudPointerTimer);
    }
    this.hudPointerTimer = window.setTimeout(() => this.releaseHudPointer(), 900);
  };

  private onWindowPointerEnd = () => {
    this.releaseHudPointer();
  };

  private onHudClick = (e: MouseEvent) => {
    this.hudPointerActive = false;
    if (this.hudPointerTimer !== null) {
      window.clearTimeout(this.hudPointerTimer);
      this.hudPointerTimer = null;
    }
    const btn = (e.target as HTMLElement | null)?.closest('button');
    if (btn) btn.blur();
  };

  private releaseHudPointer() {
    if (this.hudPointerTimer !== null) {
      window.clearTimeout(this.hudPointerTimer);
      this.hudPointerTimer = null;
    }
    if (!this.hudPointerActive) return;
    this.hudPointerActive = false;
    if (this.pendingRender) {
      if (this.pendingRenderTimer !== null) {
        window.clearTimeout(this.pendingRenderTimer);
      }
      // Small delay so a pending native click on the tapped HUD button fires before any deferred DOM re-render
      this.pendingRenderTimer = window.setTimeout(() => {
        this.pendingRenderTimer = null;
        if (this.hudPointerActive || !this.pendingRender) return;
        this.pendingRender = false;
        const active = document.activeElement as HTMLElement | null;
        if (active && this.root.contains(active) && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
          return;
        }
        this.render();
      }, 45);
    }
  }

  private isAnyOverlayOpen(): boolean {
    return (
      this.modal !== 'none' ||
      this.mobileMenuOpen ||
      this.chatOpen ||
      this.envPopoverOpen ||
      this.villaStylePopoverOpen ||
      this.housePresetPopoverOpen
    );
  }

  private syncOverlayAndPreview() {
    const overlayOpen = this.isAnyOverlayOpen();
    if (overlayOpen && !this.wasOverlayOpen) {
      this.touchControls?.resetJoystick();
      this.game.clearPointerState();
      this.game.setUiOverlayOpen(true);
    } else if (!overlayOpen && this.wasOverlayOpen) {
      this.game.setUiOverlayOpen(false);
    }
    this.wasOverlayOpen = overlayOpen;

    const wantPreview = this.modal === 'wardrobe' || this.modal === 'pet' || this.modal === 'vehicles';
    if (wantPreview !== this.lastPreviewFocus) {
      this.lastPreviewFocus = wantPreview;
      this.game.setPreviewFocus(wantPreview);
    }

    if (this.state) {
      this.touchControls?.syncState(this.state, overlayOpen);
    }
  }

  private syncToastHostClass() {
    const mode = this.state?.mode;
    const inPhotoOrCctv = Boolean(this.state?.photoMode || this.state?.cctvFeed);
    this.toastHost.classList.toggle('in-photo', inPhotoOrCctv);
    this.toastHost.classList.toggle('toast-mode-adventure', !inPhotoOrCctv && mode === 'adventure');
    this.toastHost.classList.toggle(
      'toast-mode-editor',
      !inPhotoOrCctv && (mode === 'house_edit' || mode === 'parkour_build')
    );
    this.toastHost.classList.toggle(
      'toast-mode-plaza',
      !inPhotoOrCctv && (mode === 'plaza' || mode === 'parkour_play')
    );
  }

  private renderImmediate() {
    if (this.hudPointerTimer !== null) {
      window.clearTimeout(this.hudPointerTimer);
      this.hudPointerTimer = null;
    }
    if (this.pendingRenderTimer !== null) {
      window.clearTimeout(this.pendingRenderTimer);
      this.pendingRenderTimer = null;
    }
    this.hudPointerActive = false;
    this.pendingRender = false;
    this.syncOverlayAndPreview();
    this.render();
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'Escape') {
      if (this.closeActiveOverlay()) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      return;
    }

    if (this.state?.cctvFeed) return;

    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (this.state?.photoMode) return;

    const map: Record<string, ActiveModal> = {
      KeyP: 'phone',
      KeyB: 'bag',
      KeyV: 'vehicles',
      KeyM: 'map'
    };
    if (map[e.code]) {
      this.chatOpen = false;
      this.modal = this.modal === map[e.code] ? 'none' : map[e.code];
      sound.click();
      this.renderImmediate();
    } else if (e.code === 'KeyC') {
      this.modal = 'none';
      this.chatOpen = !this.chatOpen;
      if (this.chatOpen && this.state) {
        this.seenChatCount = this.state.chatHistory.length;
      }
      sound.click();
      this.renderImmediate();
    }
  };

  constructor(root: HTMLElement, game: PikoGame, touchControls?: TouchControlsController) {
    this.root = root;
    this.game = game;
    this.touchControls = touchControls;

    this.toastHost = document.createElement('div');
    this.toastHost.className = 'toast-layer toast-mode-plaza';
    document.body.appendChild(this.toastHost);

    this.root.addEventListener('pointerdown', this.onHudPointerDown, { capture: true, passive: true });
    this.root.addEventListener('click', this.onHudClick);
    window.addEventListener('pointerup', this.onWindowPointerEnd, { passive: true });
    window.addEventListener('pointercancel', this.onWindowPointerEnd, { passive: true });
    window.addEventListener('touchend', this.onWindowPointerEnd, { passive: true });
    window.addEventListener('keydown', this.onKeyDown, true);

    this.timerInterval = window.setInterval(() => {
      if (this.state?.mode === 'parkour_play' && !this.state.parkourFinished) {
        const el = document.getElementById('parkour-timer-val');
        if (el) el.textContent = `${this.game.parkour.elapsedSec.toFixed(1)} sn`;
      }
      this.mapTickCounter = (this.mapTickCounter + 1) % 5;
      if (this.modal === 'map' && this.mapTickCounter === 0) {
        this.patchMapDistances();
      }
      if (this.state?.mode === 'adventure' && this.mapTickCounter % 2 === 0) {
        const hud = this.game.getAdventureHud();
        const el = document.getElementById('adv-status-val');
        if (hud && el && el.textContent !== hud.status) el.textContent = hud.status;
        const hintEl = document.getElementById('adv-hint-val');
        if (hud && hintEl && hintEl.textContent !== (hud.hint || '')) hintEl.textContent = hud.hint || '';
      }
    }, 100);
  }

  public destroy() {
    window.clearInterval(this.timerInterval);
    window.clearTimeout(this.toastTimer);
    if (this.hudPointerTimer !== null) window.clearTimeout(this.hudPointerTimer);
    if (this.pendingRenderTimer !== null) window.clearTimeout(this.pendingRenderTimer);
    this.root.removeEventListener('pointerdown', this.onHudPointerDown, { capture: true });
    this.root.removeEventListener('click', this.onHudClick);
    window.removeEventListener('pointerup', this.onWindowPointerEnd);
    window.removeEventListener('pointercancel', this.onWindowPointerEnd);
    window.removeEventListener('touchend', this.onWindowPointerEnd);
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.toastHost.remove();
  }

  public closeActiveOverlay(): boolean {
    if (this.mobileMenuOpen || this.envPopoverOpen || this.villaStylePopoverOpen || this.housePresetPopoverOpen) {
      this.mobileMenuOpen = false;
      this.envPopoverOpen = false;
      this.villaStylePopoverOpen = false;
      this.housePresetPopoverOpen = false;
      sound.click();
      this.renderImmediate();
      return true;
    }
    if (this.modal !== 'none' || this.chatOpen) {
      const active = document.activeElement as HTMLElement | null;
      if (active && this.root.contains(active) && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
        active.blur();
      }
      this.modal = 'none';
      this.chatOpen = false;
      sound.click();
      this.renderImmediate();
      return true;
    }
    if (this.state?.cctvFeed) {
      this.game.setCctvFeed(null);
      return true;
    }
    if (this.state?.photoMode) {
      this.game.setPhotoMode(false);
      return true;
    }
    if (this.state?.mode === 'house_edit' || this.state?.mode === 'parkour_build' || this.state?.mode === 'parkour_play') {
      this.game.setMode('plaza');
      return true;
    }
    if (this.state?.mode === 'adventure') {
      this.game.exitAdventure();
      return true;
    }
    return false;
  }

  public patchNeeds(needs: NeedsState): void {
    if (this.state) {
      this.state.needs = { ...needs };
    }
    const palette: Record<'energy' | 'hunger' | 'happiness' | 'hygiene', string> = {
      energy: '#facc15',
      hunger: '#fb923c',
      happiness: '#f472b6',
      hygiene: '#38bdf8'
    };
    (['energy', 'hunger', 'happiness', 'hygiene'] as const).forEach((id) => {
      const val = Math.max(0, Math.min(100, needs[id]));
      const item = this.root.querySelector<HTMLElement>(`.need-item[data-need="${id}"]`);
      if (!item) return;
      item.classList.toggle('low', val < 25);
      const fill = item.querySelector<HTMLElement>('.need-fill');
      if (fill) {
        fill.style.width = `${val}%`;
        fill.style.background = val < 25 ? '#ef4444' : palette[id];
      }
    });
    const badge = this.root.querySelector<HTMLElement>('.wellbeing-badge');
    if (badge) {
      badge.style.display = needs.wellbeingBoost ? '' : 'none';
    }
  }

  private patchMapDistances() {
    const metrics = this.game.getMapPlaceMetrics();
    this.root.querySelectorAll<HTMLElement>('[data-place-dist]').forEach((badge) => {
      const pid = badge.dataset.placeDist as TeleportPlaceId | 'parkour';
      const m = metrics[pid];
      if (!m) return;
      badge.textContent = m.isHere ? '📍 Buradasın' : m.distMeters < 0 ? '☁️ Kasaba' : `📏 ${m.distMeters} m`;
      const card = badge.closest('.option-card');
      if (card) {
        card.classList.toggle('map-here', m.isHere);
      }
    });
  }

  public updateState(snap: GameStateSnapshot) {
    const prevMode = this.state?.mode;
    const prevStoryId = this.state?.activeStory?.scenarioId ?? null;
    this.state = snap;

    if (snap.mode !== prevMode || snap.cctvFeed !== null || snap.photoMode) {
      this.envPopoverOpen = false;
      this.mobileMenuOpen = false;
      this.villaStylePopoverOpen = false;
      this.housePresetPopoverOpen = false;
      this.chatOpen = false;
      this.modal = 'none';
    }
    if (!snap.activeStory || snap.activeStory.scenarioId !== prevStoryId) {
      this.storyExpanded = false;
    }
    if (this.chatOpen) {
      this.seenChatCount = snap.chatHistory.length;
    }

    this.syncOverlayAndPreview();
    this.syncToastHostClass();

    // Do not wipe DOM while the user is actively typing in an input/textarea
    const active = document.activeElement as HTMLElement | null;
    if (active && this.root.contains(active) && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      return;
    }
    // Defer render while finger/pointer is actively pressing inside #hud-root
    if (this.hudPointerActive) {
      this.pendingRender = true;
      return;
    }
    this.pendingRender = false;
    this.render();
  }

  public showToast(msg: string) {
    window.clearTimeout(this.toastTimer);
    this.syncToastHostClass();
    this.toastHost.replaceChildren();
    if (msg) {
      const pill = document.createElement('div');
      pill.className = 'toast-pill toast';
      pill.textContent = msg;
      this.toastHost.appendChild(pill);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastHost.replaceChildren();
    }, 3400);
  }

  private render() {
    if (!this.state) return;
    const s = this.state;
    this.syncOverlayAndPreview();
    this.syncToastHostClass();

    // Preserve scroll positions and only animate modal/chat when newly opened!
    const prevModalScroll = this.root.querySelector('.modal-body, .modal-card')?.scrollTop ?? 0;
    const prevChatScroll = this.root.querySelector('.side-panel-body, .side-panel')?.scrollTop ?? 0;
    const prevSideScroll = this.root.querySelector('.brookhaven-sidebar')?.scrollTop ?? 0;
    const prevCatalogScroll = this.root.querySelector('.editor-catalog-row')?.scrollLeft ?? 0;
    const prevToolsScroll = this.root.querySelector('.editor-tools-row')?.scrollLeft ?? 0;
    const animateModal = this.modal !== 'none' && this.modal !== this.lastModal;
    const animateChat = this.chatOpen && !this.lastChatOpen;
    this.lastModal = this.modal;
    this.lastChatOpen = this.chatOpen;

    const activeItemMeta = RP_ITEM_CATALOG.find((x) => x.id === s.heldItem);
    const activeVehicleMeta = VEHICLE_CATALOG.find((x) => x.id === s.vehicle);
    const activeRoleMeta = RP_ROLE_CATALOG.find((r) => r.id === s.avatar.roleId);
    const activeStoryMeta = s.activeStory ? RP_STORY_SCENARIOS.find((x) => x.id === s.activeStory!.scenarioId) : null;
    const unreadChat = this.chatOpen ? 0 : Math.max(0, s.chatHistory.length - this.seenChatCount);

    // Live CCTV Security Camera Tablet Overlay!
    if (s.cctvFeed) {
      const feedMeta = CCTV_FEEDS[s.cctvFeed];
      const cctvShort: Record<CctvFeedId, string> = {
        villa_front: '1.🏠 Ön',
        villa_vault: '2.💎 Kasa',
        town_square: '3.⛲ Meydan',
        school: '4.🏫 Okul'
      };
      this.root.innerHTML = `
        <div class="cctv-overlay">
          <div class="cctv-top">
            <div class="cctv-rec"><span class="rec-dot"></span> REC • CANLI GÜVENLİK KAMERASI</div>
            <div class="cctv-label">${feedMeta.icon} ${feedMeta.label}</div>
          </div>
          <div class="cctv-dock">
            ${(['villa_front', 'villa_vault', 'town_square', 'school'] as CctvFeedId[])
              .map((fid, i) => {
                const f = CCTV_FEEDS[fid];
                return `<button class="btn-toy ${s.cctvFeed === fid ? 'btn-green active' : 'btn-white'} cctv-dock-btn" data-cctv="${fid}">
                  <span class="lbl-full">${i + 1}. ${f.icon} ${f.label.split('• ')[1]}</span>
                  <span class="lbl-short">${cctvShort[fid]}</span>
                </button>`;
              })
              .join('')}
            <button class="btn-toy ${s.frontDoorLocked ? 'btn-pink' : 'btn-blue'} cctv-dock-btn" id="btn-cctv-lock" title="${s.frontDoorLocked ? 'Kapı Kilitli' : 'Kapı Açık'}">
              <span class="lbl-full">${s.frontDoorLocked ? '🔒 Kapı Kilitli' : '🔓 Kapı Açık'}</span>
              <span class="lbl-short">${s.frontDoorLocked ? '🔒' : '🔓'}</span>
            </button>
            <button class="btn-toy btn-yellow cctv-dock-btn" id="btn-cctv-bell" title="Zil">
              <span class="lbl-full">🔔 Zil</span>
              <span class="lbl-short">🔔</span>
            </button>
            <button class="btn-toy btn-orange cctv-dock-btn" id="btn-exit-cctv" title="Kapat">
              <span class="lbl-full">${s.isTouch ? '✕ Kapat' : '✕ Kapat (ESC)'}</span>
              <span class="lbl-short">✕</span>
            </button>
          </div>
        </div>
      `;
      this.bindEvents();
      return;
    }

    // Clean Fullscreen Photo & Pose Studio Mode!
    if (s.photoMode) {
      this.root.innerHTML = `
        <div class="driving-dock photo-dock">
          <button class="btn-toy btn-purple photo-dock-btn" data-emote="backflip" title="Takla">🤸<span class="lbl-full"> Takla</span></button>
          <button class="btn-toy btn-pink photo-dock-btn" data-emote="dance" title="Dans">💃<span class="lbl-full"> Dans</span></button>
          <button class="btn-toy btn-yellow photo-dock-btn" data-emote="wave" title="Selam">👋<span class="lbl-full"> Selam</span></button>
          <button class="btn-toy btn-orange photo-dock-btn" data-emote="heart" title="Kalp">❤️<span class="lbl-full"> Kalp</span></button>
          <button class="btn-toy btn-blue photo-dock-btn" id="btn-flip-photo-cam" title="Kamera">🔄<span class="lbl-full"> Kamera</span></button>
          <button class="btn-toy btn-green photo-dock-btn photo-snap-btn" id="btn-snap-photo">
            <span class="lbl-full">📸 Fotoğraf Çek!</span>
            <span class="lbl-short">📸 Çek</span>
          </button>
          <button class="btn-toy btn-white photo-dock-btn" id="btn-exit-photo" title="Çık">
            <span class="lbl-full">${s.isTouch ? '✕ Çık' : '✕ Çık (ESC)'}</span>
            <span class="lbl-short">✕</span>
          </button>
        </div>
      `;
      this.bindEvents();
      return;
    }

    const phoneBadge = s.doorbellRinging
      ? `<span class="bh-dot alert"></span>`
      : activeStoryMeta && s.activeStory && !s.activeStory.completed
        ? `<span class="bh-badge purple">${s.activeStory.stepIndex}/${activeStoryMeta.steps.length}</span>`
        : '';

    const bagBadge =
      s.heldItem !== 'none' && activeItemMeta ? `<span class="bh-badge">${activeItemMeta.icon}</span>` : '';

    const vehBadge =
      s.vehicle !== 'none' && activeVehicleMeta ? `<span class="bh-badge">${activeVehicleMeta.icon}</span>` : '';

    const mapBadge = s.activeBuildingName ? `<span class="bh-dot ok"></span>` : '';

    const houseBadge = s.frontDoorLocked
      ? `<span class="bh-badge">🔒</span>`
      : s.mode === 'house_edit'
        ? `<span class="bh-badge gold">${s.houseItemCount}</span>`
        : '';

    const parkourBadge =
      s.mode === 'parkour_play' || s.mode === 'parkour_build'
        ? `<span class="bh-badge">${s.parkourTheme === 'lava' ? '🌋' : '🌈'}</span>`
        : '';

    const avatarBadge = s.avatar.umbrellaMode
      ? `<span class="bh-badge">🌂</span>`
      : activeRoleMeta
        ? `<span class="bh-badge" style="background:${activeRoleMeta.badgeColor}">${activeRoleMeta.icon}</span>`
        : '';

    const petBadge = `<span class="bh-badge ${s.pet.stage === 3 ? 'gold' : ''}">S${s.pet.stage}</span>`;

    const chatBadge = unreadChat > 0 ? `<span class="bh-badge purple">${unreadChat}</span>` : '';

    const connDotCls =
      s.connectionMode === 'online' ? '' : s.connectionMode === 'standalone' ? 'standalone' : 'offline';
    const connLabel =
      s.connectionMode === 'online'
        ? `Canlı (${s.playerCount})`
        : s.connectionMode === 'standalone'
          ? 'Tek Kişilik RP'
          : 'Çevrimdışı RP';

    const activeWeatherMeta = WEATHER_CATALOG.find((w) => w.id === s.weather);
    const activeTimeIcon = s.timePreset === 'night' ? '🌙' : s.timePreset === 'sunset' ? '🌅' : '☀️';
    const menuAlertBadge = s.doorbellRinging
      ? `<span class="bh-dot alert"></span>`
      : unreadChat > 0
        ? `<span class="bh-badge purple">${unreadChat}</span>`
        : '';

    const renderNavButtons = (prefix: 'nav' | 'mob-nav') => {
      const keycap = (k: string) => (prefix === 'nav' ? `<span class="bh-key">${k}</span>` : '');
      return `
        <button class="bh-icon-btn ${this.modal === 'phone' ? 'active' : s.activeStory && !s.activeStory.completed ? 'has-state' : ''}" id="${prefix}-phone" data-nav-action="phone" title="PikoPhone & Roller (P)">
          ${keycap('P')}<span class="bh-ic">📱</span><span class="bh-lbl">Telefon</span>${phoneBadge}
        </button>
        <button class="bh-icon-btn ${this.modal === 'bag' ? 'active' : s.heldItem !== 'none' ? 'has-state' : ''}" id="${prefix}-bag" data-nav-action="bag" title="RP Eşya Çantası (B)">
          ${keycap('B')}<span class="bh-ic">🎒</span><span class="bh-lbl">Çanta</span>${bagBadge}
        </button>
        <button class="bh-icon-btn ${this.modal === 'vehicles' ? 'active' : s.vehicle !== 'none' ? 'has-state' : ''}" id="${prefix}-vehicles" data-nav-action="vehicles" title="Garaj & Araçlar (V)">
          ${keycap('V')}<span class="bh-ic">🚗</span><span class="bh-lbl">Araçlar</span>${vehBadge}
        </button>
        <button class="bh-icon-btn ${this.modal === 'map' ? 'active' : s.activeBuildingName ? 'has-state' : ''}" id="${prefix}-map" data-nav-action="map" title="Kasaba Haritası (M)">
          ${keycap('M')}<span class="bh-ic">📍</span><span class="bh-lbl">Harita</span>${mapBadge}
        </button>
        <button class="bh-icon-btn ${s.mode === 'house_edit' ? 'active' : s.frontDoorLocked ? 'has-state' : ''}" id="${prefix}-house" data-nav-action="house" title="Villam Tasarımcısı">
          <span class="bh-ic">🏠</span><span class="bh-lbl">Villam</span>${houseBadge}
        </button>
        <button class="bh-icon-btn ${s.mode === 'parkour_play' || s.mode === 'parkour_build' ? 'active' : ''}" id="${prefix}-parkour" data-nav-action="parkour" title="Gökyüzü Parkuru & UGC">
          <span class="bh-ic">🌈</span><span class="bh-lbl">Parkur</span>${parkourBadge}
        </button>
        <button class="bh-icon-btn ${this.modal === 'wardrobe' ? 'active' : s.avatar.umbrellaMode || activeRoleMeta ? 'has-state' : ''}" id="${prefix}-wardrobe" data-nav-action="wardrobe" title="Avatar Dolabı">
          <span class="bh-ic">👕</span><span class="bh-lbl">Avatar</span>${avatarBadge}
        </button>
        <button class="bh-icon-btn ${this.modal === 'pet' ? 'active' : ''}" id="${prefix}-pet" data-nav-action="pet" title="Evcil Hayvanım">
          <span class="bh-ic">🐾</span><span class="bh-lbl">Pet</span>${petBadge}
        </button>
        <button class="bh-icon-btn ${this.chatOpen ? 'active' : unreadChat > 0 ? 'has-state' : ''}" id="${prefix}-chat" data-nav-action="chat" title="Güvenli Sohbet & İfade (C)">
          ${keycap('C')}<span class="bh-ic">💬</span><span class="bh-lbl">Sohbet</span>${chatBadge}
        </button>
      `;
    };

    this.root.innerHTML = `
      <div class="top-bar">
        <div class="top-left">
          <div class="pill-card brand-badge">🏙️ PikoHaven RP</div>
          <button type="button" class="pill-card status-pill" id="btn-top-town-status" title="Canlı Kasaba & Arkadaşlar">
            <span class="status-dot ${connDotCls}"></span>
            <span>${connLabel}</span>
          </button>
          ${s.activeBuildingName ? `<div class="pill-card interior-pill" title="${this.escapeHtml(s.activeBuildingName)}">${s.activeBuildingName}</div>` : ''}
        </div>
        <div class="top-right">
          <div class="pill-card time-pill desktop-env-pill" title="Hava Durumu">
            ${WEATHER_CATALOG.map(
              (w) => `<button class="time-btn ${s.weather === w.id ? 'active' : ''}" data-weather="${w.id}" title="${w.label}">${w.icon}</button>`
            ).join('')}
          </div>
          <div class="pill-card time-pill desktop-env-pill">
            <button class="time-btn ${s.timePreset === 'day' ? 'active' : ''}" id="btn-time-day" data-time-preset="day" title="Gündüz">☀️</button>
            <button class="time-btn ${s.timePreset === 'sunset' ? 'active' : ''}" id="btn-time-sunset" data-time-preset="sunset" title="Gün Batımı">🌅</button>
            <button class="time-btn ${s.timePreset === 'night' ? 'active' : ''}" id="btn-time-night" data-time-preset="night" title="Yıldızlı Gece">🌙</button>
            <button class="time-btn ${s.autoCycle ? 'active' : ''}" id="btn-time-auto" data-time-auto="1" title="Otomatik Döngü">⏯️</button>
          </div>
          <button class="pill-card mobile-only-pill ${this.envPopoverOpen ? 'active' : ''}" id="btn-env-toggle" title="Hava & Saat">
            <span>${activeWeatherMeta?.icon || '☀️'}${activeTimeIcon}</span>
          </button>
          <div class="pill-card star-pill">⭐ <span id="star-count">${s.stars}</span></div>
          <button class="btn-toy btn-white quality-btn" id="btn-quality" title="Grafik Kalitesi (${s.graphicsQuality === 'auto' ? 'Otomatik' : s.resolvedQuality === 'high' ? 'Yüksek' : 'Akıcı'})">
            ${s.resolvedQuality === 'low' ? '⚡ Akıcı' : '✨ Yüksek'}
          </button>
          <button class="btn-toy btn-white" id="btn-mute" style="padding:6px 11px;font-size:14px">${sound.muted ? '🔇' : '🔊'}</button>
          <div class="mobile-quick-bar">
            <button class="btn-toy btn-white mobile-quick-btn ${this.modal === 'map' ? 'active' : ''}" id="quick-map" title="Kasaba Haritası">📍</button>
            <button class="btn-toy btn-white mobile-quick-btn ${this.modal === 'vehicles' || s.vehicle !== 'none' ? 'active' : ''}" id="btn-mobile-quick-cars" title="Garaj & Araçlar">${activeVehicleMeta && activeVehicleMeta.id !== 'none' ? activeVehicleMeta.icon : '🚗'}</button>
            <button class="btn-toy btn-white mobile-quick-btn ${this.modal === 'bag' || s.heldItem !== 'none' ? 'active' : ''}" id="quick-bag" title="RP Eşya Çantası">${activeItemMeta && activeItemMeta.id !== 'none' ? activeItemMeta.icon : '🎒'}</button>
            <button class="btn-toy btn-blue mobile-menu-btn ${this.mobileMenuOpen ? 'active' : ''}" id="btn-mobile-menu" title="Menü">
              <span>☰<span class="mob-menu-txt"> Menü</span></span>${menuAlertBadge}
            </button>
          </div>
        </div>
      </div>

      ${
        this.envPopoverOpen
          ? `<div class="env-popover-backdrop" id="env-popover-backdrop"></div>
             <div class="env-popover animate-pop">
               <div class="env-popover-row">
                 <span class="env-popover-lbl">Hava</span>
                 <div class="env-popover-strip">
                   ${WEATHER_CATALOG.map(
                     (w) => `<button class="time-btn ${s.weather === w.id ? 'active' : ''}" data-weather="${w.id}" title="${w.label}">${w.icon}</button>`
                   ).join('')}
                 </div>
               </div>
               <div class="env-popover-row">
                 <span class="env-popover-lbl">Saat</span>
                 <div class="env-popover-strip">
                   <button class="time-btn ${s.timePreset === 'day' ? 'active' : ''}" data-time-preset="day" title="Gündüz">☀️</button>
                   <button class="time-btn ${s.timePreset === 'sunset' ? 'active' : ''}" data-time-preset="sunset" title="Gün Batımı">🌅</button>
                   <button class="time-btn ${s.timePreset === 'night' ? 'active' : ''}" data-time-preset="night" title="Yıldızlı Gece">🌙</button>
                   <button class="time-btn ${s.autoCycle ? 'active' : ''}" data-time-auto="1" title="Otomatik Döngü">⏯️</button>
                 </div>
               </div>
             </div>`
          : ''
      }

      ${s.mode === 'plaza' ? this.renderNeedsAndStoryHud(s) : ''}

      <div class="center-banner">
        ${this.renderModeBanner(s)}
        ${
          s.partyBanner
            ? `<div class="mode-chip mode-chip-single party-invite-banner">
                <span>🎉 <b>${this.escapeHtml(s.partyBanner.hostName)}</b>'in Villasında Parti!</span>
                <button class="btn-toy btn-yellow mode-chip-btn" id="btn-join-party">📍 Katıl</button>
                <button class="close-btn party-close-btn" id="btn-dismiss-party" aria-label="Kapat">✕</button>
              </div>`
            : ''
        }
        ${
          s.doorbellRinging
            ? `<div class="mode-chip mode-chip-single" style="background:linear-gradient(135deg,#2563eb,#7c3aed)">
                <span>🔔 Villa Kapı Zili Çalıyor!</span>
                <button class="btn-toy btn-yellow mode-chip-btn" id="btn-doorbell-cam">📹 Ön Kapıya Bak</button>
              </div>`
            : ''
        }
      </div>

      ${
        s.mode === 'adventure' && s.adventure?.hud.finished
          ? `<div class="adv-win-overlay">
              <div class="adv-win-card animate-pop" style="--adv-accent:${s.adventure.accent}">
                <div class="adv-win-trophy">🏆 TEBRİKLER!</div>
                <div class="adv-win-world">${s.adventure.icon} ${s.adventure.label}</div>
                <div class="adv-win-stats">
                  <span class="adv-win-status">${this.escapeHtml(s.adventure.hud.status)}</span>
                  ${s.adventure.hud.best ? `<span class="adv-win-best">${this.escapeHtml(s.adventure.hud.best)}</span>` : ''}
                </div>
                <div class="adv-win-actions">
                  <button class="btn-toy btn-green adv-win-btn" id="btn-adv-win-restart">🔄 Tekrar Oyna</button>
                  <button class="btn-toy btn-pink adv-win-btn" id="btn-adv-win-exit">🏙️ Kasabaya Dön</button>
                </div>
              </div>
            </div>`
          : ''
      }

      ${
        s.mode === 'house_edit' && this.villaStylePopoverOpen
          ? `<div class="editor-popover-backdrop" id="editor-popover-backdrop"></div>
             <div class="villa-style-popover animate-pop">
               <div class="editor-popover-header">
                 <span class="editor-popover-title">🎨 Villa Stili Seç</span>
                 <button class="close-btn editor-popover-close" id="btn-close-editor-popover" aria-label="Kapat">✕</button>
               </div>
               <div class="villa-style-grid">
                 ${VILLA_STYLE_CATALOG.map(
                   (v) =>
                     `<button class="btn-toy ${s.villaStyle === v.id ? 'btn-blue active' : 'btn-white'} villa-style-btn" data-villa-style="${v.id}">${v.icon} ${v.label}</button>`
                 ).join('')}
               </div>
             </div>`
          : ''
      }

      ${
        s.mode === 'house_edit' && this.housePresetPopoverOpen
          ? `<div class="editor-popover-backdrop" id="editor-popover-backdrop"></div>
             <div class="house-preset-popover animate-pop">
               <div class="editor-popover-header">
                 <span class="editor-popover-title">✨ Hazır Oda Teması</span>
                 <button class="close-btn editor-popover-close" id="btn-close-editor-popover" aria-label="Kapat">✕</button>
               </div>
               <div class="house-preset-grid">
                 ${(['party', 'kromi', 'princess'] as HousePresetId[])
                   .map((pid) => {
                     const p = HOUSE_PRESETS[pid];
                     return `<button class="catalog-chip preset-chip house-preset-btn" data-house-preset="${pid}" style="--preset-accent:${p.accent}">${p.icon} ${p.label}</button>`;
                   })
                   .join('')}
                 <button class="catalog-chip house-preset-btn house-reset-btn" id="btn-house-reset">✨ Temizle</button>
               </div>
             </div>`
          : ''
      }

      <!-- Brookhaven + PK XD Minimalist Right-Side Icon Sidebar (Desktop) -->
      <div class="brookhaven-sidebar">
        ${renderNavButtons('nav')}
      </div>

      ${
        this.mobileMenuOpen
          ? `<div class="mobile-menu-backdrop" id="mobile-menu-backdrop">
              <div class="mobile-menu-drawer animate-pop">
                <div class="mobile-menu-header">
                  <span class="panel-title">🏙️ PikoHaven Menü</span>
                  <button class="close-btn" id="btn-close-mobile-menu" title="Kapat">✕</button>
                </div>
                <div class="mobile-menu-grid">
                  ${renderNavButtons('mob-nav')}
                </div>
                <div class="mobile-menu-footer">
                  <button class="btn-toy btn-white mobile-drawer-util-btn" id="mob-btn-quality">
                    ${s.resolvedQuality === 'low' ? '⚡ Akıcı Grafik' : '✨ Yüksek Grafik'}
                  </button>
                  <button class="btn-toy btn-white mobile-drawer-util-btn" id="mob-btn-mute">
                    ${sound.muted ? '🔇 Ses Kapalı' : '🔊 Ses Açık'}
                  </button>
                </div>
              </div>
            </div>`
          : ''
      }

      ${s.mode === 'house_edit' ? this.renderHouseBar(s) : ''}
      ${s.mode === 'parkour_build' ? this.renderParkourBuildBar(s) : ''}
      ${this.chatOpen ? this.renderSafeChatPanel(s, animateChat) : ''}
      ${this.modal !== 'none' ? this.renderModal(s, animateModal) : ''}

      ${
        !this.rotateTipDismissed && s.mode === 'plaza'
          ? `<div class="rotate-tip-pill">
              <span>📱 Yan çevirirsen ekran kocaman olur! 🔄</span>
              <button class="rotate-tip-close" id="btn-dismiss-rotate" aria-label="Kapat">✕</button>
            </div>`
          : ''
      }

      ${
        s.mode !== 'house_edit' && s.mode !== 'parkour_build'
          ? `<div class="controls-hint">
              ${
                s.vehicle !== 'none'
                  ? '<b>WASD / Oklar:</b> Sür • <b>T:</b> Turbo • <b>H:</b> Korna • <b>G:</b> İn'
                  : '<b>WASD / Oklar:</b> Yürü • <b>Boşluk:</b> Zıpla • <b>Sürükle / Q-Z:</b> Kamera • <b>E:</b> Etkileş • <b>F:</b> Eşya'
              }
            </div>`
          : ''
      }

      ${
        s.nearestStation && (s.mode === 'plaza' || s.mode === 'adventure')
          ? `<button class="interact-prompt" id="btn-interact-station">
              <span class="key-badge">E</span>
              <span>${s.nearestStation.icon} ${s.nearestStation.label}</span>
            </button>`
          : ''
      }

      ${
        s.ridingDriverId !== '' && !s.isTouch
          ? `
        <div class="driving-dock passenger-dock">
          <span>🚗 Yolcu Koltuğundasın</span>
          <button class="btn-toy btn-pink" style="padding:6px 12px;font-size:13px" id="btn-exit-passenger">🚶 Araçtan İn (Boşluk)</button>
        </div>`
          : (s.mode === 'plaza' || s.mode === 'adventure') && s.vehicle !== 'none'
            ? `
        <div class="driving-dock">
          <span>${activeVehicleMeta?.icon || '🚗'} ${activeVehicleMeta?.label || 'Araç'}</span>
          <span class="driving-hint-pill">WASD / Oklar: Sür</span>
          <button class="btn-toy ${s.turboActive ? 'btn-purple active' : s.turboReady ? 'btn-orange' : 'btn-white'}" style="padding:6px 12px;font-size:13px;${!s.turboActive && !s.turboReady ? 'opacity:0.65' : ''}" id="btn-turbo">${s.turboActive ? '🔥 TURBO!' : s.turboReady ? '🚀 Turbo (T)' : '⏳ Doluyor...'}</button>
          <button class="btn-toy btn-yellow" style="padding:6px 12px;font-size:13px" id="btn-horn">📯 Korna (H)</button>
          <button class="btn-toy btn-pink" style="padding:6px 12px;font-size:13px" id="btn-exit-car">🚶 İn (G)</button>
        </div>`
            : s.avatar.umbrellaMode && (s.mode === 'plaza' || s.mode === 'parkour_play' || s.mode === 'adventure')
              ? `
        <div class="driving-dock">
          <span>🌂 Şemsiye Şakası Aktif!</span>
          <button class="btn-toy btn-purple" style="padding:6px 12px;font-size:13px" id="btn-exit-umbrella">✨ Normal Ol</button>
        </div>`
              : activeItemMeta && activeItemMeta.id !== 'none' && (s.mode === 'plaza' || s.mode === 'parkour_play' || s.mode === 'adventure')
                ? `
        <div class="driving-dock item-dock">
          <button class="btn-toy btn-green" style="padding:7px 14px;font-size:14px" id="btn-use-item">
            ${activeItemMeta.icon} ${activeItemMeta.actionLabel} (F)
          </button>
          <button class="btn-toy btn-white" style="padding:6px 11px;font-size:13px" id="btn-drop-item">✋ Bırak</button>
        </div>`
                : ''
      }
    `;

    // Restore scroll positions cleanly before binding events
    const modalEl = this.root.querySelector('.modal-body, .modal-card');
    if (modalEl && !animateModal) modalEl.scrollTop = prevModalScroll;
    const chatEl = this.root.querySelector('.side-panel-body, .side-panel');
    if (chatEl && !animateChat) chatEl.scrollTop = prevChatScroll;
    const sideEl = this.root.querySelector('.brookhaven-sidebar');
    if (sideEl) sideEl.scrollTop = prevSideScroll;
    const catEl = this.root.querySelector('.editor-catalog-row');
    if (catEl) catEl.scrollLeft = prevCatalogScroll;
    const toolsEl = this.root.querySelector('.editor-tools-row');
    if (toolsEl) toolsEl.scrollLeft = prevToolsScroll;

    this.bindEvents();
  }

  private renderNeedsAndStoryHud(s: GameStateSnapshot): string {
    const n = s.needs;
    const bars: { id: 'energy' | 'hunger' | 'happiness' | 'hygiene'; ic: string; val: number; col: string; title: string }[] = [
      { id: 'energy', ic: '⚡', val: n.energy, col: '#facc15', title: 'Enerji (Yatak/Hastane)' },
      { id: 'hunger', ic: '🍕', val: n.hunger, col: '#fb923c', title: 'Açlık (Market/Pizza/Buzdolabı)' },
      { id: 'happiness', ic: '😊', val: n.happiness, col: '#f472b6', title: 'Mutluluk (Pet/Oyun/Piyano)' },
      { id: 'hygiene', ic: '🧼', val: n.hygiene, col: '#38bdf8', title: 'Temizlik (Jakuzi/Havuz)' }
    ];

    let storyCard = '';
    if (s.activeStory) {
      const sc = RP_STORY_SCENARIOS.find((x) => x.id === s.activeStory!.scenarioId);
      if (sc) {
        const stepNum = Math.min(s.activeStory.stepIndex, sc.steps.length);
        const totalSteps = sc.steps.length;
        const step = sc.steps[s.activeStory.stepIndex];
        const compactMobile = s.isTouch || window.innerWidth <= 960 || window.innerHeight <= 520;
        if (compactMobile && !this.storyExpanded) {
          storyCard = `
            <div class="story-hud-card compact-story" style="border-color:${sc.accent}">
              <button class="story-pill-btn" id="btn-toggle-story" title="${this.escapeHtml(sc.title)}">
                <span>🎬 ${stepNum}/${totalSteps} Görev ▸</span>
              </button>
            </div>
          `;
        } else {
          storyCard = `
            <div class="story-hud-card" style="border-color:${sc.accent}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                <b ${compactMobile ? 'id="btn-toggle-story" style="cursor:pointer"' : ''}>${sc.icon} ${sc.title} (${stepNum}/${totalSteps})${compactMobile ? ' ▾' : ''}</b>
                <button class="close-btn" style="width:24px;height:24px;font-size:12px" id="btn-stop-story">✕</button>
              </div>
              ${
                s.activeStory.completed
                  ? `<div style="color:#16a34a;font-weight:800;margin-top:4px">🏆 Hikaye Tamamlandı! Yeni hikaye seç!</div>`
                  : `<div style="margin-top:4px;font-weight:700">${step.label}</div>
                     <div style="font-size:11.5px;color:#64748b">${this.escapeHtml(this.formatHintForTouch(step.hint, s.isTouch))}</div>
                     ${step.quickPlace ? `<button class="btn-toy btn-blue" style="margin-top:6px;padding:4px 10px;font-size:11.5px" data-place="${step.quickPlace}">📍 Oraya Git</button>` : ''}`
              }
            </div>
          `;
        }
      }
    }

    return `
      <div class="lifesim-stack">
        <div class="needs-hud" title="Yaşam İhtiyaçları — Hepsi %75 üstündeyken +10% Süper Hız!">
          ${bars
            .map(
              (b) => `<div class="need-item ${b.val < 25 ? 'low' : ''}" data-need="${b.id}" title="${b.title}">
                <span>${b.ic}</span>
                <div class="need-track"><div class="need-fill" style="width:${b.val}%;background:${b.val < 25 ? '#ef4444' : b.col}"></div></div>
              </div>`
            )
            .join('')}
          <span class="wellbeing-badge" id="wellbeing-badge" style="${n.wellbeingBoost ? '' : 'display:none'}">✨ Hız+</span>
        </div>
        ${storyCard}
      </div>
    `;
  }

  private renderModeBanner(s: GameStateSnapshot): string {
    if (s.mode === 'adventure' && s.adventure) {
      const a = s.adventure;
      return `
        <div class="mode-chip mode-chip-single adv-chip ${a.hud.finished ? 'adv-chip-won' : ''}" style="border-color:${a.hud.finished ? '#ffd23f' : a.accent}">
          <span class="adv-title">${a.icon} ${a.label}</span>
          <span class="adv-status" id="adv-status-val">${this.escapeHtml(a.hud.status)}</span>
          ${a.hud.best ? `<span class="adv-best">${this.escapeHtml(a.hud.best)}</span>` : ''}
          <button class="btn-toy ${a.hud.finished ? 'btn-green' : 'btn-yellow'} mode-chip-btn" id="btn-adv-restart" title="Tekrar Oyna">
            <span class="lbl-full">🔄 Tekrar Oyna</span>
            <span class="lbl-short">🔄</span>
          </button>
          <button class="btn-toy btn-pink mode-chip-btn" id="btn-adv-exit">
            <span class="lbl-full">🏙️ Kasabaya Dön</span>
            <span class="lbl-short">🏙️ Çık</span>
          </button>
        </div>
        <div class="adv-hint" id="adv-hint-val">${this.escapeHtml(a.hud.hint || '')}</div>
      `;
    }
    if (s.mode === 'parkour_play') {
      return `
        <div class="mode-chip mode-chip-single parkour-mode-chip">
          <span class="mode-title">
            <span class="lbl-full">${s.parkourTheme === 'lava' ? '🌋 Galakxy Lav Parkuru' : '🌈 Gökyüzü Parkuru'}</span>
            <span class="lbl-short">${s.parkourTheme === 'lava' ? '🌋' : '🌈'}</span>
          </span>
          <span class="mode-stat">⏱️ <b id="parkour-timer-val">${s.parkourTime.toFixed(1)} sn</b></span>
          <span class="mode-stat lbl-full">🏆 En İyi: <b>${s.parkourBestTime !== null ? `${s.parkourBestTime.toFixed(1)} sn` : '--'}</b></span>
          <button class="btn-toy btn-orange mode-chip-btn" id="btn-switch-lava" title="${s.parkourTheme === 'lava' ? 'Bulut Parkuru' : 'Lav Parkuru'}">
            <span class="lbl-full">${s.parkourTheme === 'lava' ? '🌈 Bulut' : '🌋 Lav Parkuru'}</span>
            <span class="lbl-short">${s.parkourTheme === 'lava' ? '🌈' : '🌋'}</span>
          </button>
          <button class="btn-toy btn-yellow mode-chip-btn" id="btn-toggle-build">
            <span class="lbl-full">🧱 İnşa Et</span>
            <span class="lbl-short">🧱 İnşa</span>
          </button>
          <button class="btn-toy btn-white mode-chip-btn" id="btn-restart-run" title="Baştan">
            <span class="lbl-full">🔄 Baştan</span>
            <span class="lbl-short">🔄</span>
          </button>
          <button class="btn-toy btn-pink mode-chip-btn" id="btn-exit-parkour">
            <span class="lbl-full">🏙️ Kasabaya Dön</span>
            <span class="lbl-short">🏙️ Çık</span>
          </button>
        </div>
      `;
    }
    if (s.mode === 'parkour_build') {
      return `
        <div class="mode-chip mode-chip-single parkour-build-chip">
          <span class="mode-title">
            <span class="lbl-full">🧱 Parkur Atölyesi (${s.buildY}m • <b style="${s.parkourBlockCount >= 110 ? 'color:#ff5d9e' : ''}">${s.parkourBlockCount}/120</b>)</span>
            <span class="lbl-short">🧱 ${s.buildY}m • <b style="${s.parkourBlockCount >= 110 ? 'color:#ff5d9e' : ''}">${s.parkourBlockCount}/120</b></span>
          </span>
          <button class="btn-toy btn-green mode-chip-btn" id="btn-toggle-play">
            <span class="lbl-full">▶️ Oyna & Test Et</span>
            <span class="lbl-short">▶️ Test</span>
          </button>
          <button class="btn-toy btn-blue mode-chip-btn" id="btn-share-parkour" title="Paylaş">
            <span class="lbl-full">🔗 Paylaş</span>
            <span class="lbl-short">🔗</span>
          </button>
          <button class="btn-toy btn-pink mode-chip-btn" id="btn-exit-parkour">
            <span class="lbl-full">🏙️ Kasabaya Dön</span>
            <span class="lbl-short">🏙️ Çık</span>
          </button>
        </div>
      `;
    }
    if (s.mode === 'house_edit') {
      return `
        <div class="mode-chip mode-chip-single house-mode-chip">
          <span class="mode-title">🏠 Villa • <b style="${s.houseItemCount >= 55 ? 'color:#ff5d9e' : ''}">${s.houseItemCount}/60</b></span>
          <button class="btn-toy ${this.villaStylePopoverOpen ? 'btn-blue active' : 'btn-white'} mode-chip-btn" id="btn-villa-style-toggle">🎨 Ev Stili ▾</button>
          <button class="btn-toy btn-green mode-chip-btn" id="btn-done-house">✅ Kaydet</button>
        </div>
      `;
    }
    return '';
  }

  private renderHouseBar(s: GameStateSnapshot): string {
    const items = FURNITURE_CATALOG.map((item) => {
      const unlocked = s.unlockedIds.includes(item.id) || item.cost === 0;
      const sel = !this.houseDelete && this.houseAsset === item.id;
      return `<button class="catalog-chip ${sel ? 'selected' : ''}" data-furniture="${item.id}" data-cost="${item.cost}">
        ${item.icon} ${item.label}${!unlocked ? ` (${item.cost}⭐)` : ''}
      </button>`;
    }).join('');

    const swatches = COLOR_SWATCHES.map(
      (c) => `<div class="swatch ${this.houseColor === c ? 'selected' : ''}" style="background:${c}" data-house-color="${c}"></div>`
    ).join('');

    return `
      <div class="editor-bar">
        <div class="editor-catalog-wrap">
          <button class="editor-scroll-btn" id="btn-cat-left" title="Sola Kaydır" aria-label="Sola Kaydır">‹</button>
          <div class="editor-row editor-catalog-row" id="editor-catalog-row">${items}</div>
          <button class="editor-scroll-btn" id="btn-cat-right" title="Sağa Kaydır" aria-label="Sağa Kaydır">›</button>
        </div>
        <div class="editor-row editor-tools-row">
          <div class="editor-swatch-group">${swatches}</div>
          <button class="catalog-chip ${s.editorTouchMode === 'camera' ? 'selected' : ''}" id="btn-editor-cam-toggle">${s.editorTouchMode === 'camera' ? '✋ Kamera' : '🧱 Koy'}</button>
          <button class="catalog-chip" id="btn-house-rotate">${s.isTouch ? '🔄 Döndür' : '🔄 Döndür (R)'}</button>
          <button class="catalog-chip" id="btn-house-undo" title="Geri Al" ${s.houseCanUndo ? '' : 'disabled style="opacity:0.45;cursor:not-allowed"'}>↩️<span class="lbl-full"> Geri Al</span></button>
          <button class="catalog-chip ${this.houseDelete ? 'selected' : ''}" id="btn-house-delete">🗑️ Sil</button>
          <button class="catalog-chip preset-chip ${this.housePresetPopoverOpen ? 'selected' : ''}" id="btn-house-preset-toggle">✨ Hazır Oda ▾</button>
        </div>
        <div class="editor-mini-hint">${s.isTouch ? 'Dokun: Koy • Sürükle: Döndür • 2 Parmak: Yakınlaştır' : 'Sol Tık: Koy • Shift+Tık: Sil • R: Döndür • Ctrl+Z: Geri Al • Sağ Tık: Kamera • ‹ › Kaydır'}</div>
      </div>
    `;
  }

  private renderParkourBuildBar(s: GameStateSnapshot): string {
    const blocks = PARKOUR_BLOCK_CATALOG.map((b) => {
      const sel = !this.blockDelete && this.blockType === b.id;
      return `<button class="catalog-chip ${sel ? 'selected' : ''}" data-block="${b.id}" data-defcolor="${b.defaultColor}">
        ${b.icon} ${b.label}
      </button>`;
    }).join('');

    const swatches = COLOR_SWATCHES.map(
      (c) => `<div class="swatch ${this.blockColor === c ? 'selected' : ''}" style="background:${c}" data-block-color="${c}"></div>`
    ).join('');

    return `
      <div class="editor-bar">
        <div class="editor-catalog-wrap">
          <button class="editor-scroll-btn" id="btn-parkour-cat-prev" title="Sola Kaydır" aria-label="Sola Kaydır">‹</button>
          <div class="editor-row editor-catalog-row" id="parkour-catalog-row">${blocks}</div>
          <button class="editor-scroll-btn" id="btn-parkour-cat-next" title="Sağa Kaydır" aria-label="Sağa Kaydır">›</button>
        </div>
        <div class="editor-row editor-tools-row">
          <div class="editor-swatch-group">${swatches}</div>
          <button class="catalog-chip ${s.editorTouchMode === 'camera' ? 'selected' : ''}" id="btn-editor-cam-toggle">${s.editorTouchMode === 'camera' ? '✋ Kamera' : '🧱 Koy'}</button>
          <button class="catalog-chip" id="btn-height-up">${s.isTouch ? '⬆️ +1m' : '⬆️ Yukarı (E)'}</button>
          <button class="catalog-chip" id="btn-height-down">${s.isTouch ? '⬇️ -1m' : '⬇️ Aşağı (Q)'}</button>
          <button class="catalog-chip" id="btn-parkour-undo" title="Geri Al" ${s.parkourCanUndo ? '' : 'disabled style="opacity:0.45;cursor:not-allowed"'}>↩️<span class="lbl-full"> Geri Al</span></button>
          <button class="catalog-chip ${this.blockDelete ? 'selected' : ''}" id="btn-block-delete">🗑️ Sil</button>
          <button class="catalog-chip" id="btn-parkour-reset">✨ Hazır Parkur</button>
        </div>
        <div class="editor-mini-hint">${s.isTouch ? 'Dokun: Koy • Sürükle: Döndür • 2 Parmak: Yakınlaştır' : 'Sol Tık: Blok Koy • Shift+Tık: Sil • Q/E: Yükseklik • Ctrl+Z: Geri Al • Sağ Tık: Kamera'}</div>
      </div>
    `;
  }

  private renderSafeChatPanel(s: GameStateSnapshot, animate: boolean): string {
    const emotes: { id: EmoteType; icon: string; label: string }[] = [
      { id: 'wave', icon: '👋', label: 'Selam' },
      { id: 'dance', icon: '💃', label: 'Dans' },
      { id: 'backflip', icon: '🤸', label: 'Takla' },
      { id: 'heart', icon: '❤️', label: 'Kalp' },
      { id: 'cheer', icon: '🎉', label: 'Kutla' }
    ];

    const phrases = SAFE_CHAT_PHRASES.filter((p) => p.contexts.includes(s.mode));

    return `
      <div class="chat-backdrop" id="chat-backdrop"></div>
      <div class="side-panel ${animate ? 'animate-pop' : ''}">
        <div class="side-panel-header">
          <h3 class="panel-title">💬 Güvenli Sohbet & İfade</h3>
          <button class="close-btn" id="btn-close-chat" title="Kapat (ESC)">✕</button>
        </div>
        <div class="side-panel-body">
          <div class="safety-note">🛡️ Çocuk Güvenli Mod: Sadece pozitif ve güvenli ifadeler paylaşılır!</div>
          ${
            s.chatHistory.length > 0
              ? `<div class="chat-history-box">
                  ${s.chatHistory
                    .map(
                      (m) =>
                        `<div class="chat-history-item"><b>${this.escapeHtml(m.sender)}:</b> ${this.escapeHtml(m.text)}</div>`
                    )
                    .join('')}
                </div>`
              : ''
          }
          <div class="emote-grid">
            ${emotes
              .map(
                (e) => `<button class="emote-tile" data-emote="${e.id}"><span>${e.icon}</span><span>${e.label}</span></button>`
              )
              .join('')}
          </div>
          <div class="face-strip-label">😊 Yüz İfadesi (1 Tık)</div>
          <div class="face-strip">
            ${FACE_EMOTION_CATALOG.map(
              (f) => `<button class="face-chip ${(s.avatar.faceEmotion || 'normal') === f.id ? 'active' : ''}" data-face-emotion="${f.id}" title="${f.label}">${f.icon}</button>`
            ).join('')}
          </div>
          <div class="phrase-list">
            ${phrases
              .map(
                (p) => `<button class="phrase-btn" data-phrase="${p.id}"><span>${p.emoji}</span><span>${p.text}</span></button>`
              )
              .join('')}
          </div>
        </div>
      </div>
    `;
  }

  private renderModal(s: GameStateSnapshot, animate: boolean): string {
    const popCls = animate ? 'animate-pop' : '';

    if (this.modal === 'phone') {
      const normIdx = this.aiChallengeIdx % AI_DIRECTOR_CHALLENGES.length;
      const ch = AI_DIRECTOR_CHALLENGES[normIdx];
      const claimed = s.claimedAiIndices.includes(normIdx);
      const activeRole = s.avatar.roleId && s.avatar.roleId !== 'none'
        ? RP_ROLE_CATALOG.find((r) => r.id === s.avatar.roleId) || null
        : null;

      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card modal-wide ${popCls}">
            <div class="modal-header">
              <h3 class="panel-title">📱 PikoPhone — RP, Hikayeler & Güvenlik</h3>
              <button class="close-btn" id="btn-close-modal" title="Kapat (ESC)">✕</button>
            </div>
            <div class="modal-tabs-bar">
              <div class="phone-tabs">
                <button class="phone-tab ${this.phoneTab === 'roles' ? 'active' : ''}" data-phone-tab="roles">🎭 Roller (11)</button>
                <button class="phone-tab ${this.phoneTab === 'stories' ? 'active' : ''}" data-phone-tab="stories">🎬 Hikayeler (6)</button>
                <button class="phone-tab ${this.phoneTab === 'town' ? 'active' : ''}" data-phone-tab="town">👥 Kasaba (${s.playerCount})</button>
                <button class="phone-tab ${this.phoneTab === 'apps' ? 'active' : ''}" data-phone-tab="apps">📹 CCTV & AI</button>
              </div>
            </div>
            <div class="modal-body">
              ${
                this.phoneTab === 'roles'
                  ? `${
                      activeRole
                        ? `<div class="active-role-box" style="border-color:${activeRole.badgeColor}">
                            <div class="active-role-head">
                              <span><b>${activeRole.icon} Aktif Rol: ${activeRole.label}</b></span>
                              <button class="btn-toy btn-pink modal-action-btn" id="btn-clear-role">✕ Rolü Temizle</button>
                            </div>
                            <div class="phrase-list">
                              ${activeRole.quickLines
                                .map(
                                  (line, idx) =>
                                    `<button class="phrase-btn" data-role-line="${idx}">${this.escapeHtml(line)}</button>`
                                )
                                .join('')}
                            </div>
                          </div>`
                        : ''
                    }
                    <label class="section-label">Tek Tıkla Rol Seç (Kostüm + Boyut + Yüz + Eşya!)</label>
                    <div class="option-grid">
                      ${RP_ROLE_CATALOG.map(
                        (r) => `<button class="option-card ${s.avatar.roleId === r.id ? 'selected' : ''}" data-role="${r.id}" title="${this.escapeHtml(r.tagline)}" style="border-top:3px solid ${r.badgeColor}">
                          <span class="icon">${r.icon}</span>${r.label}
                        </button>`
                      ).join('')}
                    </div>`
                  : this.phoneTab === 'stories'
                    ? `<label class="section-label">Kübra Nisa Tarzı Canlı Görevli RP Hikayeleri</label>
                       <div class="story-list">
                         ${RP_STORY_SCENARIOS.map((sc) => {
                           const done = s.completedStoryIds.includes(sc.id);
                           const active = s.activeStory?.scenarioId === sc.id;
                           return `<button class="story-card-btn ${active ? 'selected' : ''}" data-start-story="${sc.id}">
                             <div style="font-size:24px">${sc.icon}</div>
                             <div style="flex:1;text-align:left">
                               <div style="font-weight:800;font-size:14px">${sc.title} ${done ? '✅' : `(+${sc.rewardStars} ⭐)`}</div>
                               <div style="font-size:12px;color:#64748b">${sc.summary}</div>
                             </div>
                           </button>`;
                         }).join('')}
                       </div>`
                    : this.phoneTab === 'town'
                      ? this.renderTownTab(s)
                      : `<div class="ai-director-box">
                         <div style="font-weight:800;font-size:14.5px;margin-bottom:4px">🤖 AI Günümü Yönetiyor: ${ch.title}</div>
                         <div style="font-size:12.5px;line-height:1.4;margin-bottom:8px">"${ch.quote}"</div>
                         <div class="editor-row" style="justify-content:flex-start">
                           <button class="btn-toy btn-purple modal-action-btn" id="btn-apply-ai">${claimed ? '✅ Ödül Alındı • Giy' : `✨ Uygula (+${ch.reward} ⭐)`}</button>
                           <button class="btn-toy btn-white modal-action-btn" id="btn-next-ai">🎲 Yeni Görev</button>
                         </div>
                       </div>
                       <label class="section-label">Ev Güvenliği & Villalar</label>
                       <div class="option-grid">
                         <button class="option-card" id="app-open-cctv"><span class="icon">📹</span>Canlı CCTV</button>
                         <button class="option-card ${s.frontDoorLocked ? 'selected' : ''}" id="app-door-lock"><span class="icon">${s.frontDoorLocked ? '🔒' : '🔓'}</span>${s.frontDoorLocked ? 'Kapı Kilitli' : 'Kapıyı Kilitle'}</button>
                         <button class="option-card ${s.villaStyle === 'gold' ? 'selected' : ''}" id="app-gold-house"><span class="icon">👑</span>Altın Malikâne</button>
                         <button class="option-card ${s.villaStyle === 'galakxy' ? 'selected' : ''}" id="app-galakxy-house"><span class="icon">💜</span>Kromi Evi (2K)</button>
                         <button class="option-card" id="app-photo-mode"><span class="icon">📸</span>Fotoğraf & Poz</button>
                         <button class="option-card" id="app-lava-parkour"><span class="icon">🌋</span>Lav Parkuru</button>
                         <button class="option-card ${s.avatar.umbrellaMode ? 'selected' : ''}" id="app-umbrella"><span class="icon">🌂</span>${s.avatar.umbrellaMode ? 'Normal Ol' : 'Şemsiye Ol!'}</button>
                         <button class="option-card" id="app-gold-limo"><span class="icon">👑</span>Altın Limuzin</button>
                         <button class="option-card" id="app-monster"><span class="icon">🚚</span>Canavar Kamyon</button>
                       </div>`
              }
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal === 'bag') {
      const filtered = RP_ITEM_CATALOG.filter(
        (it) => it.id !== 'none' && (this.bagCategory === 'all' || it.category === this.bagCategory)
      );
      const heldMeta = RP_ITEM_CATALOG.find((x) => x.id === s.heldItem);

      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card modal-wide ${popCls}">
            <div class="modal-header">
              <h3 class="panel-title">🎒 Brookhaven RP Eşya Çantası</h3>
              <button class="close-btn" id="btn-close-modal" title="Kapat (ESC)">✕</button>
            </div>
            <div class="modal-tabs-bar">
              <div class="bag-tabs">
                ${RP_ITEM_CATEGORIES.map(
                  (c) =>
                    `<button class="phone-tab ${this.bagCategory === c.id ? 'active' : ''}" data-bag-cat="${c.id}">${c.icon} ${c.label}</button>`
                ).join('')}
              </div>
            </div>
            <div class="modal-body">
              ${
                heldMeta && heldMeta.id !== 'none'
                  ? `<div class="bag-active-bar">
                      <span>Elinde: <b>${heldMeta.icon} ${heldMeta.label}</b></span>
                      <button class="btn-toy btn-pink modal-action-btn" data-rp-item="none">✋ Bırak</button>
                    </div>`
                  : ''
              }
              <label class="section-label">Eşyayı seç — ${s.isTouch ? 'Kullan butonuna dokun' : '[F] tuşuyla kullan'}! (Hepsi Ücretsiz!)</label>
              <div class="option-grid">
                ${filtered
                  .map(
                    (it) => `<button class="option-card ${s.heldItem === it.id ? 'selected' : ''}" data-rp-item="${it.id}">
                      <span class="icon">${it.icon}</span>${it.label}
                      ${it.actionLabel ? `<span class="option-sub">${it.actionLabel}</span>` : ''}
                    </button>`
                  )
                  .join('')}
              </div>
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal === 'vehicles') {
      const activePaint = (s.avatar.vehicleColor || '').toLowerCase();
      return `
        <div class="modal-backdrop modal-side-dock" id="modal-backdrop">
          <div class="modal-card modal-wide ${popCls}">
            <div class="modal-header">
              <h3 class="panel-title">🚗 Brookhaven Garajı</h3>
              <button class="close-btn" id="btn-close-modal" title="Kapat (ESC)">✕</button>
            </div>
            <div class="modal-body">
              <label class="section-label">🎨 Araç Boyası (Canlı Boya — Modalı Kapatmadan Dene!)</label>
              <div class="editor-row" style="justify-content:flex-start;margin-bottom:10px">
                ${VEHICLE_PAINT_SWATCHES.map(
                  (sw) =>
                    `<div class="swatch ${activePaint === sw.hex.toLowerCase() ? 'selected' : ''}" style="background:${sw.hex}" data-vehicle-color="${sw.hex}" title="${sw.label}"></div>`
                ).join('')}
                <button class="catalog-chip vehicle-reset-chip ${!activePaint ? 'selected' : ''}" data-vehicle-color="">↺ Varsayılan</button>
              </div>
              <label class="section-label">Kasabada sürmek için bir araç seç (Ücretsiz • ${s.isTouch ? 'Turbo butonuyla uç!' : '[T] ile Turbo!'})</label>
              <div class="option-grid">
                ${VEHICLE_CATALOG.map(
                  (v) => `<button class="option-card ${s.vehicle === v.id ? 'selected' : ''}" data-vehicle="${v.id}" style="border-top:3px solid ${v.color}">
                    <span class="icon">${v.icon}</span>${v.label}
                    <span class="option-sub">⚡ Hız ${v.speed.toFixed(0)}</span>
                  </button>`
                ).join('')}
              </div>
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal === 'map') {
      const metrics = this.game.getMapPlaceMetrics();
      const activeStoryStepPlace =
        s.activeStory && !s.activeStory.completed
          ? RP_STORY_SCENARIOS.find((x) => x.id === s.activeStory!.scenarioId)?.steps[s.activeStory.stepIndex]?.quickPlace
          : undefined;
      const places: { id: TeleportPlaceId | 'parkour'; icon: string; label: string; tag: string }[] = [
        { id: 'square', icon: '⛲', label: 'Kasaba Meydanı', tag: 'Müzikli Havuz' },
        { id: 'house', icon: '👑', label: 'Benim Villam', tag: '2K Altın • Gizli Oda!' },
        { id: 'school', icon: '🏫', label: 'Piko Okulu', tag: 'İçine Gir • Ders & Şaka!' },
        { id: 'bank', icon: '🛒', label: 'Mini Market & Fırın', tag: 'İçine Gir • Donut & Kasa!' },
        { id: 'hospital', icon: '🏥', label: 'Hastane', tag: 'İçine Girilebilir!' },
        { id: 'police', icon: '🚓', label: 'Polis Merkezi', tag: 'İçine Girilebilir!' },
        { id: 'pizza', icon: '🍕', label: 'Pizza & Kafe', tag: 'İçine Girilebilir!' },
        { id: 'petpark', icon: '🐾', label: 'Pati Parkı', tag: 'Yeşil Park Alanı' },
        { id: 'parkour', icon: '🌈', label: 'Gökyüzü Parkuru', tag: 'Bulut & Lav!' }
      ];
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card modal-wide ${popCls}">
            <div class="modal-header">
              <h3 class="panel-title">📍 Kasaba Haritası (Hızlı Git)</h3>
              <button class="close-btn" id="btn-close-modal" title="Kapat (ESC)">✕</button>
            </div>
            <div class="modal-body">
              <div class="option-grid">
                ${places
                  .map((p) => {
                    const m = metrics[p.id];
                    const isQuest = activeStoryStepPlace === p.id;
                    const distText = m.isHere ? '📍 Buradasın' : m.distMeters < 0 ? '☁️ Kasaba' : `📏 ${m.distMeters} m`;
                    return `<button class="option-card ${m.isHere ? 'selected map-here' : ''} ${isQuest ? 'map-quest' : ''}" data-place="${p.id}">
                      <span class="icon">${p.icon}</span>${p.label}
                      <span class="option-sub">${p.tag}</span>
                      <span class="map-dist-badge" data-place-dist="${p.id}">${distText}</span>
                      ${isQuest ? `<span class="map-quest-badge">🎬 Görev</span>` : ''}
                    </button>`;
                  })
                  .join('')}
              </div>
              <label class="section-label">🏡 Villa Arsaları (#01–#08) — Seç veya Ziyaret Et</label>
              <div class="plot-picker-grid map-plot-grid">
                ${this.renderPlotChips(s, true)}
              </div>
              ${(() => {
                const clearedCount = s.clearedWorlds.length;
                const totalWorlds = PORTAL_SLOTS.length;
                const pct = Math.min(100, Math.round((clearedCount / totalWorlds) * 100));
                const allCleared = clearedCount >= totalWorlds;
                return `
                  <div class="portal-trophy-bar ${allCleared ? 'all-cleared' : ''}">
                    <div class="portal-trophy-head">
                      <span>🏆 Portal Dünyaları — <b>${clearedCount}/${totalWorlds} Dünya Kupası</b></span>
                      ${allCleared ? `<span class="portal-champ-badge">👑 8/8 Portal Şampiyonu!</span>` : `<span class="portal-trophy-pct">${pct}%</span>`}
                    </div>
                    <div class="portal-trophy-track">
                      <div class="portal-trophy-fill" style="width:${pct}%"></div>
                    </div>
                  </div>
                `;
              })()}
              <div class="option-grid">
                ${PORTAL_SLOTS.map((ps) => {
                  const done = s.clearedWorlds.includes(ps.id);
                  const bestRecord = this.readWorldBest(ps.id);
                  return `<button class="option-card portal-card ${done ? 'portal-cleared' : ''}" data-portal-go="${ps.id}" style="border-top:3px solid ${ps.accent}">
                    <span class="icon">${ps.icon}</span>${ps.label}
                    <span class="option-sub">${ps.tagline}</span>
                    <span class="map-dist-badge ${done ? 'cleared' : ''}">${done ? '✅ Tamamlandı' : `🛣️ ${ps.roadLabel}`}</span>
                    ${bestRecord ? `<span class="portal-best-badge">${this.escapeHtml(bestRecord)}</span>` : ''}
                  </button>`;
                }).join('')}
              </div>
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal === 'wardrobe') {
      return `
        <div class="modal-backdrop modal-side-dock" id="modal-backdrop">
          <div class="modal-card modal-wide ${popCls}">
            <div class="modal-header">
              <h3 class="panel-title">👕 Avatar Dolabı</h3>
              <div style="display:flex;align-items:center;gap:8px">
                <span class="modal-star-pill">⭐ ${s.stars}</span>
                <button class="close-btn" id="btn-close-modal" title="Kapat (ESC)">✕</button>
              </div>
            </div>
            <div class="modal-tabs-bar">
              <div class="phone-tabs tabs-3">
                <button class="phone-tab ${this.wardrobeTab === 'style' ? 'active' : ''}" data-wardrobe-tab="style">🎨 Stil & Renk</button>
                <button class="phone-tab ${this.wardrobeTab === 'face' ? 'active' : ''}" data-wardrobe-tab="face">😊 Yaş & İfade</button>
                <button class="phone-tab ${this.wardrobeTab === 'gear' ? 'active' : ''}" data-wardrobe-tab="gear">👑 Şapka & Kanat</button>
              </div>
            </div>
            <div class="modal-body">
              ${
                this.wardrobeTab === 'style'
                  ? `<input class="text-input" id="input-avatar-name" maxlength="16" placeholder="Oyuncu Adın" value="${this.escapeHtml(s.avatar.name)}" />
                     <div class="editor-row" style="justify-content:flex-start;margin:8px 0 4px">
                       <button class="btn-toy btn-purple modal-action-btn" id="btn-galakxy-preset">💜 Galakxy Stili</button>
                       <button class="btn-toy btn-yellow modal-action-btn" id="btn-random-outfit">🎲 Sürpriz Kombin</button>
                     </div>

                     <label class="section-label">Saç Modeli</label>
                     <div class="option-grid option-grid-2">
                       <button class="option-card ${s.avatar.hairStyle !== 'space_buns' ? 'selected' : ''}" id="btn-hair-short"><span class="icon">🧑</span>Kısa Saç</button>
                       <button class="option-card ${s.avatar.hairStyle === 'space_buns' ? 'selected' : ''}" id="btn-hair-buns"><span class="icon">👧</span>Örgülü Topuz</button>
                     </div>

                     <label class="section-label">Saç Rengi</label>
                     <div class="editor-row" style="justify-content:flex-start">
                       ${['#C8A2FF', '#F472B6', '#5C3D2E', '#1E1E24', '#FFD23F', '#38BDF8', '#FFFFFF'].map((c) => `<div class="swatch ${(s.avatar.hairColor || '').toLowerCase() === c.toLowerCase() ? 'selected' : ''}" style="background:${c}" data-haircolor="${c}"></div>`).join('')}
                     </div>

                     <label class="section-label">Ten Rengi</label>
                     <div class="editor-row" style="justify-content:flex-start">
                       ${SKIN_SWATCHES.map((c) => `<div class="swatch ${(s.avatar.skinColor || '').toLowerCase() === c.toLowerCase() ? 'selected' : ''}" style="background:${c}" data-skin="${c}"></div>`).join('')}
                     </div>

                     <label class="section-label">Tişört Rengi</label>
                     <div class="editor-row" style="justify-content:flex-start">
                       ${CLOTHING_SWATCHES.map((c) => `<div class="swatch ${(s.avatar.shirtColor || '').toLowerCase() === c.toLowerCase() ? 'selected' : ''}" style="background:${c}" data-shirt="${c}"></div>`).join('')}
                     </div>

                     <label class="section-label">Pantolon / Etek & Ayakkabı Rengi</label>
                     <div class="editor-row" style="justify-content:flex-start">
                       ${CLOTHING_SWATCHES.map((c) => `<div class="swatch ${(s.avatar.pantsColor || '').toLowerCase() === c.toLowerCase() ? 'selected' : ''}" style="background:${c}" data-pants="${c}"></div>`).join('')}
                     </div>`
                  : this.wardrobeTab === 'face'
                    ? `<label class="section-label">Yaş & Boyut Ölçeği (RP)</label>
                       <div class="option-grid" style="grid-template-columns:repeat(4,1fr)">
                         ${AVATAR_AGE_CATALOG.map(
                           (a) => `<button class="option-card ${(s.avatar.age || 'teen') === a.id ? 'selected' : ''}" data-avatar-age="${a.id}">
                             <span class="icon">${a.icon}</span>${a.label}
                           </button>`
                         ).join('')}
                       </div>

                       <label class="section-label">Yüz İfadesi (Canlı Tepki)</label>
                       <div class="option-grid" style="grid-template-columns:repeat(4,1fr)">
                         ${FACE_EMOTION_CATALOG.map(
                           (f) => `<button class="option-card ${(s.avatar.faceEmotion || 'normal') === f.id ? 'selected' : ''}" data-face-emotion="${f.id}">
                             <span class="icon">${f.icon}</span>${f.label}
                           </button>`
                         ).join('')}
                       </div>

                       <label class="section-label">Yüz & Şaka Efektleri</label>
                       <div class="option-grid">
                         <button class="option-card ${s.avatar.glasses ? 'selected' : ''}" id="btn-toggle-glasses"><span class="icon">👓</span>Pembe Gözlük</button>
                         <button class="option-card ${s.avatar.bubblegum ? 'selected' : ''}" id="btn-toggle-gum"><span class="icon">🫧</span>Şişen Sakız</button>
                         <button class="option-card ${s.avatar.umbrellaMode ? 'selected' : ''}" id="btn-toggle-umb-w"><span class="icon">🌂</span>Şemsiye Şakası</button>
                       </div>`
                    : `<label class="section-label">Şapka / Aksesuar</label>
                       <div class="option-grid">
                         ${HAT_CATALOG.map((h) => {
                           const unlocked = s.unlockedIds.includes(h.id) || h.cost === 0;
                           return `<button class="option-card ${s.avatar.hat === h.id ? 'selected' : ''}" data-hat="${h.id}" data-cost="${h.cost}">
                             <span class="icon">${h.icon}</span>${h.label}${!unlocked ? `<span class="option-sub">${h.cost} ⭐</span>` : ''}
                           </button>`;
                         }).join('')}
                       </div>

                       <label class="section-label">Sırt Aksesuarı</label>
                       <div class="option-grid">
                         ${BACK_CATALOG.map((b) => {
                           const unlocked = s.unlockedIds.includes(b.id) || b.cost === 0;
                           return `<button class="option-card ${s.avatar.back === b.id ? 'selected' : ''}" data-back="${b.id}" data-cost="${b.cost}">
                             <span class="icon">${b.icon}</span>${b.label}${!unlocked ? `<span class="option-sub">${b.cost} ⭐</span>` : ''}
                           </button>`;
                         }).join('')}
                       </div>`
              }
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal === 'pet') {
      const stageLabel = s.pet.stage === 1 ? 'Bebek (Seviye 1)' : s.pet.stage === 2 ? 'Genç Yoldaş (Seviye 2)' : '✨ Parlak Yıldız (Seviye 3)';
      const activePetHat: PetHatId = s.pet.hat || 'none';
      return `
        <div class="modal-backdrop modal-side-dock" id="modal-backdrop">
          <div class="modal-card modal-wide ${popCls}">
            <div class="modal-header">
              <h3 class="panel-title">🐾 Evcil Hayvanım</h3>
              <div style="display:flex;align-items:center;gap:8px">
                <span class="modal-star-pill">⭐ ${s.stars}</span>
                <button class="close-btn" id="btn-close-modal" title="Kapat (ESC)">✕</button>
              </div>
            </div>
            <div class="modal-body">
              <label class="section-label">Pet Adı</label>
              <input class="text-input" id="input-pet-name" maxlength="14" value="${this.escapeHtml(s.pet.name)}" />

              <label class="section-label">Neşe & Evrim: <b>${stageLabel}</b> (${s.pet.joy}/100)</label>
              <div class="progress-bar"><div class="progress-fill" style="width:${s.pet.joy}%"></div></div>
              <div class="editor-row" style="justify-content:space-between;margin-bottom:8px">
                <button class="btn-toy btn-pink" style="padding:8px 13px;font-size:13.5px" id="btn-pet-care">❤️ Sev & Besle (+5 ⭐)</button>
                <button class="btn-toy btn-green" style="padding:8px 13px;font-size:13.5px" id="btn-go-petpark">🌳 Pati Parkına Git</button>
              </div>

              <label class="section-label">🎪 Pet Numaraları (Canlı 3D Komut!)</label>
              <div class="option-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:6px">
                <button class="option-card" data-pet-trick="jump"><span class="icon">🦘</span>Zıpla!</button>
                <button class="option-card" data-pet-trick="spin"><span class="icon">🌀</span>Takla / Dön</button>
                <button class="option-card" data-pet-trick="find_star"><span class="icon">⭐</span>Yıldız Bul!</button>
              </div>

              <label class="section-label">👑 Mini Pet Şapkası (Ücretsiz!)</label>
              <div class="option-grid" style="grid-template-columns:repeat(4,1fr)">
                ${PET_HAT_CATALOG.map(
                  (h) => `<button class="option-card ${activePetHat === h.id ? 'selected' : ''}" data-pet-hat="${h.id}">
                    <span class="icon">${h.icon}</span>${h.label}
                  </button>`
                ).join('')}
              </div>

              <label class="section-label">Tür Seçimi</label>
              <div class="option-grid" style="grid-template-columns:repeat(4,1fr)">
                ${PET_CATALOG.map((p) => {
                  const unlocked = s.unlockedIds.includes(p.id) || p.cost === 0;
                  return `<button class="option-card ${s.pet.species === p.id ? 'selected' : ''}" data-pet-species="${p.id}" data-cost="${p.cost}">
                    <span class="icon">${p.icon}</span>${p.label}${!unlocked ? `<span class="option-sub">${p.cost} ⭐</span>` : ''}
                  </button>`;
                }).join('')}
              </div>

              <label class="section-label">Tüy / Renk</label>
              <div class="editor-row" style="justify-content:flex-start">
                ${PET_COLOR_SWATCHES.map((c) => `<div class="swatch ${(s.pet.color || '').toLowerCase() === c.toLowerCase() ? 'selected' : ''}" style="background:${c}" data-pet-color="${c}"></div>`).join('')}
              </div>
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal === 'share') {
      const code = this.game.parkour.exportShareCode();
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card ${popCls}">
            <div class="modal-header">
              <h3 class="panel-title">🔗 Parkur Paylaş & Yükle</h3>
              <button class="close-btn" id="btn-close-modal" title="Kapat (ESC)">✕</button>
            </div>
            <div class="modal-body">
              <label class="section-label">Senin Parkur Kodun (Arkadaşına kopyala!)</label>
              <textarea class="text-input" id="share-export-box" rows="3" readonly>${code}</textarea>
              <div style="margin:8px 0 14px">
                <button class="btn-toy btn-blue" id="btn-copy-code">📋 Kodu Kopyala</button>
              </div>
              <label class="section-label">Arkadaşının Parkur Kodunu Yapıştır</label>
              <textarea class="text-input" id="share-import-box" rows="3" placeholder="Kodu buraya yapıştır..."></textarea>
              <div style="margin-top:10px">
                <button class="btn-toy btn-green" id="btn-import-code">🚀 Parkuru Yükle & Oyna</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    return '';
  }

  private renderPlotChips(s: GameStateSnapshot, compactMap = false): string {
    return TOWN_PLOTS.map((def) => {
      const snap = s.plots.find((p) => p.plotId === def.plotId);
      const isMine = def.plotId === s.myPlotId;
      const isTaken = !isMine && Boolean(snap && snap.ownerSessionId);
      const hasParty = Boolean(snap?.partyActive);
      const cls = ['plot-chip', isMine ? 'mine' : isTaken ? 'taken' : 'free', hasParty ? 'party' : '']
        .filter(Boolean)
        .join(' ');
      const actionAttr = isMine
        ? `data-plot-go="mine"`
        : isTaken
          ? `data-plot-go="${this.escapeHtml(snap!.ownerSessionId)}"`
          : `data-plot-claim="${def.plotId}"`;
      const statusText = isMine
        ? 'Senin'
        : isTaken
          ? `👑 ${this.escapeHtml(snap!.ownerName)}`
          : compactMap
            ? 'Boş'
            : 'Boş — Seç';
      return `<button class="${cls}" ${actionAttr} title="#${def.code} ${this.escapeHtml(def.label)}">
        <span class="plot-chip-top">
          <span>#${def.code}</span>
          ${hasParty ? `<span class="plot-party-tag">🎉 Parti!</span>` : isMine ? `<span class="plot-mine-tag">🏡</span>` : ''}
        </span>
        <span class="plot-chip-status">${statusText}</span>
        ${compactMap ? `<span class="plot-chip-sub">${this.escapeHtml(def.label)}</span>` : ''}
      </button>`;
    }).join('');
  }

  private renderTownTab(s: GameStateSnapshot): string {
    const myPlot = getTownPlot(s.myPlotId);
    const isPrivateRoom = s.roomCode !== ROOM_CODE_PUBLIC;
    const onlineBadge = s.connectionMode === 'online' ? `🟢 ${s.playerCount}/20` : '⚪ Tek Kişilik';

    return `
      <div class="town-room-box">
        <div class="town-room-head">
          <div class="town-room-pills">
            <span class="town-room-pill">🌐 Oda: ${this.escapeHtml(formatRoomCode(s.roomCode))}</span>
            <span class="town-online-badge ${s.connectionMode === 'online' ? 'online' : ''}">${onlineBadge}</span>
          </div>
          <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap">
            ${
              isPrivateRoom
                ? `<button class="btn-toy btn-white town-copy-btn" id="btn-copy-room-code">📋 Kopyala</button>`
                : ''
            }
            <button class="btn-toy btn-blue town-copy-btn" id="btn-copy-room-link">🔗 Davet Linki</button>
            <button class="btn-toy btn-white town-copy-btn" id="btn-toggle-server-cfg" title="Canlı sunucu adresi">⚙️ Sunucu</button>
          </div>
        </div>
        ${
          this.serverCfgOpen
            ? `<div class="town-server-row">
                <input
                  class="text-input town-code-input"
                  id="input-server-url"
                  type="url"
                  autocomplete="off"
                  spellcheck="false"
                  value="${this.escapeHtml(s.serverUrl || '')}"
                  placeholder="https://pikohaven-rp.onrender.com"
                />
                <button class="btn-toy btn-green modal-action-btn" id="btn-save-server-url">🔌 Bağlan</button>
                <button class="btn-toy btn-white modal-action-btn" id="btn-reset-server-url" title="Varsayılana dön">🔄</button>
              </div>`
            : ''
        }
        <div class="town-room-form">
          <input
            class="text-input town-code-input"
            id="input-room-code"
            type="text"
            maxlength="9"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            placeholder="Kod gir (örn: A7K2)"
          />
          <button class="btn-toy btn-blue modal-action-btn" id="btn-join-room-code">🔗 Katıl</button>
          <button class="btn-toy btn-purple modal-action-btn" id="btn-create-room-code">🎲 Yeni Oda</button>
          ${
            isPrivateRoom
              ? `<button class="btn-toy btn-white modal-action-btn" id="btn-join-public-room">🌐 Genel</button>`
              : ''
          }
        </div>
      </div>

      <div class="town-party-box">
        <div class="town-plot-head">
          <span>🏡 Arsan: <b>#${myPlot.code} • ${this.escapeHtml(myPlot.label)}</b></span>
        </div>
        <button class="btn-toy btn-pink town-party-cta" id="btn-start-villa-party">🎉 Villamda Parti Başlat!</button>
        <div class="plot-picker-grid">
          ${this.renderPlotChips(s, false)}
        </div>
      </div>

      <label class="section-label">👥 Canlı Oyuncular (${s.onlinePlayers.length})</label>
      <div class="town-player-list">
        ${
          s.onlinePlayers.length === 0
            ? `<div class="town-empty-note">Henüz başka oyuncu bağlı değil — oda kodunu arkadaşınla paylaş!</div>`
            : s.onlinePlayers
                .map((p) => {
                  const plotBadge = p.plotId > 0 ? `🏠 #${getTownPlot(p.plotId).code}` : '';
                  const portalSlot = p.worldId ? PORTAL_SLOTS.find((w) => w.id === p.worldId) : null;
                  const locBadge = portalSlot
                    ? `${portalSlot.icon} ${portalSlot.label}`
                    : p.worldId
                      ? `🌀 ${this.escapeHtml(p.worldId)}`
                      : '🏙️ Kasaba';
                  return `<div class="town-player-row ${p.isSelf ? 'is-self' : ''}">
                    <div class="town-player-info">
                      <div class="town-player-name">
                        <span>${this.escapeHtml(p.name)}</span>
                        ${p.isSelf ? `<span class="town-self-tag">Sen</span>` : ''}
                      </div>
                      <div class="town-player-meta">
                        ${p.roleTitle ? `<span class="town-meta-pill role">${this.escapeHtml(p.roleTitle)}</span>` : ''}
                        ${plotBadge ? `<span class="town-meta-pill plot">${plotBadge}</span>` : ''}
                        <span class="town-meta-pill world">${locBadge}</span>
                      </div>
                    </div>
                    ${
                      !p.isSelf
                        ? `<button class="btn-toy btn-blue town-tp-btn" data-tp-player="${this.escapeHtml(p.sessionId)}">📍 Yanına Git</button>`
                        : ''
                    }
                  </div>`;
                })
                .join('')
        }
      </div>
    `;
  }

  private bindEvents() {
    const q = (id: string) => document.getElementById(id);
    const bindBackdropDismiss = (id: string, onDismiss: () => void) => {
      const el = q(id);
      if (!el) return;
      const handler = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        onDismiss();
      };
      el.addEventListener('pointerdown', handler);
      el.addEventListener('click', handler);
    };

    q('btn-top-town-status')?.addEventListener('click', () => {
      this.mobileMenuOpen = false;
      this.envPopoverOpen = false;
      this.villaStylePopoverOpen = false;
      this.housePresetPopoverOpen = false;
      this.chatOpen = false;
      this.phoneTab = 'town';
      this.modal = 'phone';
      sound.click();
      this.renderImmediate();
    });

    q('btn-mute')?.addEventListener('click', () => {
      sound.muted = !sound.muted;
      this.renderImmediate();
    });
    q('mob-btn-mute')?.addEventListener('click', () => {
      sound.muted = !sound.muted;
      this.renderImmediate();
    });

    q('btn-quality')?.addEventListener('click', () => {
      sound.click();
      this.game.toggleGraphicsQuality();
    });
    q('mob-btn-quality')?.addEventListener('click', () => {
      sound.click();
      this.game.toggleGraphicsQuality();
    });

    q('btn-env-toggle')?.addEventListener('click', () => {
      this.envPopoverOpen = !this.envPopoverOpen;
      this.mobileMenuOpen = false;
      this.villaStylePopoverOpen = false;
      this.housePresetPopoverOpen = false;
      sound.click();
      this.renderImmediate();
    });
    bindBackdropDismiss('env-popover-backdrop', () => {
      this.envPopoverOpen = false;
      this.renderImmediate();
    });

    q('btn-villa-style-toggle')?.addEventListener('click', () => {
      this.villaStylePopoverOpen = !this.villaStylePopoverOpen;
      this.housePresetPopoverOpen = false;
      this.envPopoverOpen = false;
      this.mobileMenuOpen = false;
      sound.click();
      this.renderImmediate();
    });
    q('btn-house-preset-toggle')?.addEventListener('click', () => {
      this.housePresetPopoverOpen = !this.housePresetPopoverOpen;
      this.villaStylePopoverOpen = false;
      this.envPopoverOpen = false;
      this.mobileMenuOpen = false;
      sound.click();
      this.renderImmediate();
    });
    bindBackdropDismiss('editor-popover-backdrop', () => {
      this.villaStylePopoverOpen = false;
      this.housePresetPopoverOpen = false;
      this.renderImmediate();
    });
    q('btn-close-editor-popover')?.addEventListener('click', () => {
      this.villaStylePopoverOpen = false;
      this.housePresetPopoverOpen = false;
      sound.click();
      this.renderImmediate();
    });

    q('quick-map')?.addEventListener('click', () => {
      this.mobileMenuOpen = false;
      this.envPopoverOpen = false;
      this.villaStylePopoverOpen = false;
      this.housePresetPopoverOpen = false;
      this.chatOpen = false;
      this.modal = this.modal === 'map' ? 'none' : 'map';
      sound.click();
      this.renderImmediate();
    });
    q('btn-mobile-quick-cars')?.addEventListener('click', () => {
      this.mobileMenuOpen = false;
      this.envPopoverOpen = false;
      this.villaStylePopoverOpen = false;
      this.housePresetPopoverOpen = false;
      this.chatOpen = false;
      this.modal = this.modal === 'vehicles' ? 'none' : 'vehicles';
      sound.click();
      this.renderImmediate();
    });
    q('quick-bag')?.addEventListener('click', () => {
      this.mobileMenuOpen = false;
      this.envPopoverOpen = false;
      this.villaStylePopoverOpen = false;
      this.housePresetPopoverOpen = false;
      this.chatOpen = false;
      this.modal = this.modal === 'bag' ? 'none' : 'bag';
      sound.click();
      this.renderImmediate();
    });
    q('btn-mobile-menu')?.addEventListener('click', () => {
      this.mobileMenuOpen = !this.mobileMenuOpen;
      this.envPopoverOpen = false;
      this.villaStylePopoverOpen = false;
      this.housePresetPopoverOpen = false;
      sound.click();
      this.renderImmediate();
    });
    q('btn-close-mobile-menu')?.addEventListener('click', () => {
      this.mobileMenuOpen = false;
      sound.click();
      this.renderImmediate();
    });
    q('mobile-menu-backdrop')?.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).id === 'mobile-menu-backdrop') {
        this.mobileMenuOpen = false;
        this.renderImmediate();
      }
    });

    q('btn-toggle-story')?.addEventListener('click', () => {
      this.storyExpanded = !this.storyExpanded;
      sound.click();
      this.renderImmediate();
    });

    q('btn-dismiss-rotate')?.addEventListener('click', () => {
      this.rotateTipDismissed = true;
      try {
        sessionStorage.setItem('piko_rotate_tip_seen', '1');
      } catch {
        // ignore storage errors
      }
      sound.click();
      this.renderImmediate();
    });

    this.root.querySelectorAll('[data-time-preset]').forEach((el) => {
      el.addEventListener('click', () => {
        const preset = (el as HTMLElement).dataset.timePreset as 'day' | 'sunset' | 'night';
        this.game.setTimePreset(preset);
      });
    });
    this.root.querySelectorAll('[data-time-auto]').forEach((el) => {
      el.addEventListener('click', () => this.game.toggleAutoTime());
    });

    this.root.querySelectorAll('[data-weather]').forEach((el) => {
      el.addEventListener('click', () => this.game.setWeather((el as HTMLElement).dataset.weather as WeatherId));
    });

    // CCTV Tablet Overlay buttons
    this.root.querySelectorAll('[data-cctv]').forEach((el) => {
      el.addEventListener('click', () => this.game.setCctvFeed((el as HTMLElement).dataset.cctv as CctvFeedId));
    });
    q('btn-cctv-lock')?.addEventListener('click', () => this.game.toggleFrontDoorLock());
    q('btn-cctv-bell')?.addEventListener('click', () => this.game.ringVillaDoorbell());
    q('btn-exit-cctv')?.addEventListener('click', () => this.game.setCctvFeed(null));
    q('btn-doorbell-cam')?.addEventListener('click', () => this.game.setCctvFeed('villa_front'));
    q('btn-join-party')?.addEventListener('click', () => {
      sound.click();
      this.game.joinPartyInvite();
    });
    q('btn-dismiss-party')?.addEventListener('click', () => {
      sound.click();
      this.game.dismissPartyBanner();
    });
    q('btn-exit-passenger')?.addEventListener('click', () => {
      sound.click();
      this.game.exitPassengerSeat();
    });
    q('btn-stop-story')?.addEventListener('click', () => this.game.stopStory());

    // Phone Tabs, Roles, Quick-Lines, Stories & Social Town
    this.root.querySelectorAll('[data-phone-tab]').forEach((el) => {
      el.addEventListener('click', () => {
        this.phoneTab = (el as HTMLElement).dataset.phoneTab as 'roles' | 'stories' | 'town' | 'apps';
        sound.click();
        this.renderImmediate();
      });
    });

    q('btn-copy-room-code')?.addEventListener('click', () => {
      if (!this.state) return;
      const formatted = formatRoomCode(this.state.roomCode);
      navigator.clipboard?.writeText(formatted).catch(() => {});
      sound.click();
      this.showToast(`📋 Oda kodu kopyalandı: ${formatted}`);
    });
    q('btn-copy-room-link')?.addEventListener('click', () => {
      if (!this.state) return;
      const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(this.state.roomCode)}`;
      navigator.clipboard?.writeText(url).catch(() => {});
      sound.click();
      this.showToast("🔗 Davet linki kopyalandı! WhatsApp'tan arkadaşına gönder!");
    });
    q('btn-join-room-code')?.addEventListener('click', () => {
      const input = q('input-room-code') as HTMLInputElement | null;
      const val = input?.value.trim() || '';
      if (!val) {
        this.showToast('⚠️ Önce bir oda kodu gir!');
        input?.focus();
        return;
      }
      input?.blur();
      sound.click();
      this.game.joinRoomCode(val);
    });
    q('input-room-code')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const input = e.target as HTMLInputElement;
        const val = input.value.trim();
        if (!val) return;
        input.blur();
        sound.click();
        this.game.joinRoomCode(val);
      }
    });
    q('btn-create-room-code')?.addEventListener('click', () => {
      (q('input-room-code') as HTMLInputElement | null)?.blur();
      const code = generateRoomCode();
      const formatted = formatRoomCode(code);
      navigator.clipboard?.writeText(formatted).catch(() => {});
      sound.click();
      this.game.joinRoomCode(code);
      this.showToast(`🎲 Yeni oda oluşturuldu: ${formatted} (kopyalandı!)`);
    });
    q('btn-join-public-room')?.addEventListener('click', () => {
      (q('input-room-code') as HTMLInputElement | null)?.blur();
      sound.click();
      this.game.joinRoomCode(ROOM_CODE_PUBLIC);
    });
    q('btn-start-villa-party')?.addEventListener('click', () => {
      this.modal = 'none';
      sound.click();
      this.renderImmediate();
      this.game.startVillaParty();
    });
    this.root.querySelectorAll('[data-plot-claim]').forEach((el) => {
      el.addEventListener('click', () => {
        const plotId = Number((el as HTMLElement).dataset.plotClaim) as ValidPlotId;
        if (plotId >= 1 && plotId <= 8) {
          sound.click();
          this.game.claimPlot(plotId);
        }
      });
    });
    q('btn-toggle-server-cfg')?.addEventListener('click', () => {
      this.serverCfgOpen = !this.serverCfgOpen;
      sound.click();
      this.renderImmediate();
    });
    q('btn-save-server-url')?.addEventListener('click', () => {
      const inp = document.getElementById('input-server-url') as HTMLInputElement | null;
      const val = inp?.value.trim() || '';
      inp?.blur();
      this.serverCfgOpen = false;
      this.game.setServerUrl(val);
    });
    q('btn-reset-server-url')?.addEventListener('click', () => {
      this.serverCfgOpen = false;
      this.game.setServerUrl('');
    });
    this.root.querySelectorAll('[data-plot-go]').forEach((el) => {
      el.addEventListener('click', () => {
        const target = (el as HTMLElement).dataset.plotGo || '';
        this.modal = 'none';
        sound.click();
        this.renderImmediate();
        if (target === 'mine') {
          this.game.teleportToPlace('house');
        } else if (target) {
          this.game.teleportToPlayer(target);
        }
      });
    });
    this.root.querySelectorAll('[data-tp-player]').forEach((el) => {
      el.addEventListener('click', () => {
        const sid = (el as HTMLElement).dataset.tpPlayer || '';
        if (!sid) return;
        this.modal = 'none';
        sound.click();
        this.renderImmediate();
        this.game.teleportToPlayer(sid);
      });
    });
    q('btn-clear-role')?.addEventListener('click', () => this.game.clearRole());
    this.root.querySelectorAll('[data-role-line]').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number((el as HTMLElement).dataset.roleLine || 0);
        this.modal = 'none';
        this.syncOverlayAndPreview();
        this.game.speakRoleLine(idx);
      });
    });
    this.root.querySelectorAll('[data-role]').forEach((el) => {
      el.addEventListener('click', () => {
        const rid = (el as HTMLElement).dataset.role as Exclude<RpRoleId, 'none'>;
        this.modal = 'none';
        this.syncOverlayAndPreview();
        this.game.applyRolePreset(rid, false);
      });
    });
    this.root.querySelectorAll('[data-start-story]').forEach((el) => {
      el.addEventListener('click', () => {
        const sid = (el as HTMLElement).dataset.startStory as Parameters<PikoGame['startStory']>[0];
        this.modal = 'none';
        this.syncOverlayAndPreview();
        this.game.startStory(sid);
      });
    });
    q('app-open-cctv')?.addEventListener('click', () => {
      this.modal = 'none';
      this.syncOverlayAndPreview();
      this.game.setCctvFeed('villa_front');
    });
    q('app-door-lock')?.addEventListener('click', () => this.game.toggleFrontDoorLock());
    q('app-gold-house')?.addEventListener('click', () => {
      this.modal = 'none';
      this.syncOverlayAndPreview();
      this.game.setVillaStyle('gold');
      this.game.teleportToPlace('house');
    });
    q('app-gold-limo')?.addEventListener('click', () => {
      this.modal = 'none';
      this.syncOverlayAndPreview();
      this.game.setVehicle('gold_limo');
    });

    // Bag Category Filter Tabs
    this.root.querySelectorAll('[data-bag-cat]').forEach((el) => {
      el.addEventListener('click', () => {
        this.bagCategory = (el as HTMLElement).dataset.bagCat as RpItemCategory;
        sound.click();
        this.renderImmediate();
      });
    });

    // Wardrobe Tabs & Randomizer
    this.root.querySelectorAll('[data-wardrobe-tab]').forEach((el) => {
      el.addEventListener('click', () => {
        this.wardrobeTab = (el as HTMLElement).dataset.wardrobeTab as 'style' | 'face' | 'gear';
        sound.click();
        this.renderImmediate();
      });
    });
    q('btn-random-outfit')?.addEventListener('click', () => this.game.randomizeAvatar());

    // Avatar Age & Face Emotions (works in both Wardrobe and Safe Chat!)
    this.root.querySelectorAll('[data-avatar-age]').forEach((el) => {
      el.addEventListener('click', () => this.game.setAvatarAge((el as HTMLElement).dataset.avatarAge as AvatarAgeId));
    });
    this.root.querySelectorAll('[data-face-emotion]').forEach((el) => {
      el.addEventListener('click', () => this.game.setFaceEmotion((el as HTMLElement).dataset.faceEmotion as FaceEmotionId));
    });

    const handleNav = (nav: string) => {
      this.mobileMenuOpen = false;
      this.envPopoverOpen = false;
      this.villaStylePopoverOpen = false;
      this.housePresetPopoverOpen = false;
      if (nav === 'phone' || nav === 'bag' || nav === 'vehicles' || nav === 'map' || nav === 'wardrobe' || nav === 'pet') {
        this.chatOpen = false;
        this.modal = this.modal === nav ? 'none' : nav;
        sound.click();
        this.renderImmediate();
      } else if (nav === 'house') {
        this.modal = 'none';
        this.chatOpen = false;
        this.syncOverlayAndPreview();
        this.game.setMode(this.state?.mode === 'house_edit' ? 'plaza' : 'house_edit');
      } else if (nav === 'parkour') {
        this.modal = 'none';
        this.chatOpen = false;
        this.syncOverlayAndPreview();
        const inParkour = this.state?.mode === 'parkour_play' || this.state?.mode === 'parkour_build';
        this.game.setMode(inParkour ? 'plaza' : 'parkour_play');
      } else if (nav === 'chat') {
        this.modal = 'none';
        this.chatOpen = !this.chatOpen;
        if (this.chatOpen && this.state) {
          this.seenChatCount = this.state.chatHistory.length;
        }
        sound.click();
        this.renderImmediate();
      }
    };

    this.root.querySelectorAll<HTMLElement>('[data-nav-action]').forEach((el) => {
      el.addEventListener('click', () => handleNav(el.dataset.navAction!));
    });

    q('btn-apply-ai')?.addEventListener('click', () => {
      this.modal = 'none';
      this.syncOverlayAndPreview();
      this.game.applyAiChallenge(this.aiChallengeIdx);
    });
    q('btn-next-ai')?.addEventListener('click', () => {
      this.aiChallengeIdx = (this.aiChallengeIdx + 1) % AI_DIRECTOR_CHALLENGES.length;
      sound.click();
      this.renderImmediate();
    });
    q('app-galakxy-house')?.addEventListener('click', () => {
      this.modal = 'none';
      this.syncOverlayAndPreview();
      this.game.setVillaStyle('galakxy');
      this.game.teleportToPlace('house');
    });
    q('app-photo-mode')?.addEventListener('click', () => {
      this.modal = 'none';
      this.syncOverlayAndPreview();
      this.game.setPhotoMode(true);
    });
    q('btn-flip-photo-cam')?.addEventListener('click', () => this.game.flipPhotoCamera());
    q('btn-snap-photo')?.addEventListener('click', () => this.game.capturePhoto());
    q('btn-exit-photo')?.addEventListener('click', () => this.game.setPhotoMode(false));
    q('btn-exit-umbrella')?.addEventListener('click', () => this.game.toggleUmbrellaTransform());
    q('app-lava-parkour')?.addEventListener('click', () => {
      this.modal = 'none';
      this.syncOverlayAndPreview();
      this.game.switchParkourTheme('lava');
    });
    q('btn-switch-lava')?.addEventListener('click', () => {
      const next = this.state?.parkourTheme === 'lava' ? 'rainbow' : 'lava';
      this.game.switchParkourTheme(next);
    });
    q('app-umbrella')?.addEventListener('click', () => {
      this.modal = 'none';
      this.syncOverlayAndPreview();
      this.game.toggleUmbrellaTransform();
    });
    q('app-monster')?.addEventListener('click', () => {
      this.modal = 'none';
      this.syncOverlayAndPreview();
      this.game.setVehicle('monster_truck');
    });

    q('btn-galakxy-preset')?.addEventListener('click', () => {
      this.game.updateAvatar({
        shirtColor: '#312A48',
        pantsColor: '#C084FC',
        hairColor: '#C8A2FF',
        hairStyle: 'space_buns',
        hat: 'reversed_cap',
        back: 'bat_wings',
        glasses: true,
        bubblegum: true,
        umbrellaMode: false
      });
      this.showToast('💜 Galakxy Gotik-Tatlı stili kuşanıldı!');
    });
    q('btn-hair-short')?.addEventListener('click', () => this.game.updateAvatar({ hairStyle: 'short' }));
    q('btn-hair-buns')?.addEventListener('click', () => this.game.updateAvatar({ hairStyle: 'space_buns' }));
    q('btn-toggle-glasses')?.addEventListener('click', () => this.game.updateAvatar({ glasses: !this.state?.avatar.glasses }));
    q('btn-toggle-gum')?.addEventListener('click', () => this.game.updateAvatar({ bubblegum: !this.state?.avatar.bubblegum }));
    q('btn-toggle-umb-w')?.addEventListener('click', () => this.game.toggleUmbrellaTransform());
    this.root.querySelectorAll('[data-haircolor]').forEach((el) => {
      el.addEventListener('click', () => this.game.updateAvatar({ hairColor: (el as HTMLElement).dataset.haircolor! }));
    });

    q('btn-interact-station')?.addEventListener('click', () => this.game.interactNearestStation());
    q('btn-use-item')?.addEventListener('click', () => this.game.useHeldItem());
    q('btn-drop-item')?.addEventListener('click', () => this.game.equipItem('none'));

    this.root.querySelectorAll('[data-rp-item]').forEach((el) => {
      el.addEventListener('click', () => {
        const itemId = (el as HTMLElement).dataset.rpItem as HeldItemId;
        this.modal = 'none';
        this.syncOverlayAndPreview();
        this.game.equipItem(itemId);
      });
    });

    q('btn-turbo')?.addEventListener('click', () => this.game.triggerTurboBoost());
    q('btn-horn')?.addEventListener('click', () => this.game.honkHorn());
    q('btn-exit-car')?.addEventListener('click', () => this.game.setVehicle('none'));

    this.root.querySelectorAll('[data-vehicle-color]').forEach((el) => {
      el.addEventListener('click', () => {
        const hex = (el as HTMLElement).dataset.vehicleColor || '';
        this.game.setVehicleColor(hex || null);
      });
    });

    this.root.querySelectorAll('[data-vehicle]').forEach((el) => {
      el.addEventListener('click', () => {
        const vId = (el as HTMLElement).dataset.vehicle as VehicleId;
        this.modal = 'none';
        this.syncOverlayAndPreview();
        this.game.setVehicle(vId);
      });
    });

    this.root.querySelectorAll('[data-portal-go]').forEach((el) => {
      el.addEventListener('click', () => {
        const pid = (el as HTMLElement).dataset.portalGo as (typeof PORTAL_SLOTS)[number]['id'];
        this.modal = 'none';
        this.syncOverlayAndPreview();
        this.game.enterAdventure(pid);
      });
    });
    q('btn-adv-restart')?.addEventListener('click', () => this.game.restartAdventure());
    q('btn-adv-exit')?.addEventListener('click', () => this.game.exitAdventure());
    q('btn-adv-win-restart')?.addEventListener('click', () => {
      sound.click();
      this.game.restartAdventure();
    });
    q('btn-adv-win-exit')?.addEventListener('click', () => {
      sound.click();
      this.game.exitAdventure();
    });

    this.root.querySelectorAll('[data-place]').forEach((el) => {
      el.addEventListener('click', () => {
        const pId = (el as HTMLElement).dataset.place as TeleportPlaceId | 'parkour';
        this.modal = 'none';
        this.syncOverlayAndPreview();
        this.game.teleportToPlace(pId);
      });
    });

    q('btn-close-chat')?.addEventListener('click', () => {
      this.chatOpen = false;
      this.renderImmediate();
    });
    bindBackdropDismiss('chat-backdrop', () => {
      this.chatOpen = false;
      this.renderImmediate();
    });

    q('btn-close-modal')?.addEventListener('click', () => {
      this.modal = 'none';
      this.renderImmediate();
    });
    q('modal-backdrop')?.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).id === 'modal-backdrop') {
        this.modal = 'none';
        this.renderImmediate();
      }
    });

    // Mode Banner buttons
    q('btn-toggle-build')?.addEventListener('click', () => {
      this.chatOpen = false;
      this.syncOverlayAndPreview();
      this.game.setMode('parkour_build');
    });
    q('btn-toggle-play')?.addEventListener('click', () => this.game.setMode('parkour_play'));
    q('btn-restart-run')?.addEventListener('click', () => this.game.setMode('parkour_play'));
    q('btn-exit-parkour')?.addEventListener('click', () => this.game.setMode('plaza'));
    q('btn-done-house')?.addEventListener('click', () => this.game.setMode('plaza'));
    this.root.querySelectorAll('[data-villa-style]').forEach((el) => {
      el.addEventListener('click', () => {
        const style = (el as HTMLElement).dataset.villaStyle as VillaStyleId;
        this.villaStylePopoverOpen = false;
        this.game.setVillaStyle(style);
        this.renderImmediate();
      });
    });
    q('btn-share-parkour')?.addEventListener('click', () => {
      this.modal = 'share';
      this.renderImmediate();
    });

    // Emotes & Safe Chat
    this.root.querySelectorAll('[data-emote]').forEach((el) => {
      el.addEventListener('click', () => {
        const emote = (el as HTMLElement).dataset.emote as EmoteType;
        this.game.triggerEmote(emote);
      });
    });

    this.root.querySelectorAll('[data-phrase]').forEach((el) => {
      el.addEventListener('click', () => {
        const phraseId = (el as HTMLElement).dataset.phrase!;
        this.game.sendSafeChat(phraseId);
      });
    });

    // Editor Touch Camera/Place toggle (shared between House Edit & Parkour Build)
    q('btn-editor-cam-toggle')?.addEventListener('click', () => {
      const nextMode = this.state?.editorTouchMode === 'place' ? 'camera' : 'place';
      sound.click();
      this.game.setEditorTouchMode(nextMode);
    });

    // House Editor Toolbar
    this.root.querySelectorAll('[data-furniture]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.furniture as FurnitureId;
        const cost = Number((el as HTMLElement).dataset.cost || 0);
        if (!this.game.unlockAndSelect(id, cost)) return;
        this.houseAsset = id;
        this.houseDelete = false;
        this.game.house.setTool(this.houseAsset, this.houseColor, false);
        this.renderImmediate();
      });
    });
    this.root.querySelectorAll('[data-house-color]').forEach((el) => {
      el.addEventListener('click', () => {
        this.houseColor = (el as HTMLElement).dataset.houseColor!;
        this.houseDelete = false;
        this.game.house.setTool(this.houseAsset, this.houseColor, false);
        this.renderImmediate();
      });
    });
    q('btn-house-rotate')?.addEventListener('click', () => {
      this.game.house.rotatePreview();
      sound.placeBlock();
    });
    q('btn-house-undo')?.addEventListener('click', () => this.game.undoHouse());
    q('btn-house-delete')?.addEventListener('click', () => {
      this.houseDelete = !this.houseDelete;
      this.game.house.setTool(this.houseAsset, this.houseColor, this.houseDelete);
      this.renderImmediate();
    });
    this.root.querySelectorAll('[data-house-preset]').forEach((el) => {
      el.addEventListener('click', () => {
        const pid = (el as HTMLElement).dataset.housePreset as HousePresetId;
        this.housePresetPopoverOpen = false;
        this.game.loadHousePreset(pid);
        this.renderImmediate();
      });
    });
    const catRow = q('editor-catalog-row');
    if (catRow) {
      q('btn-cat-left')?.addEventListener('click', () => catRow.scrollBy({ left: -240, behavior: 'smooth' }));
      q('btn-cat-right')?.addEventListener('click', () => catRow.scrollBy({ left: 240, behavior: 'smooth' }));
      catRow.addEventListener(
        'wheel',
        (e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            e.preventDefault();
            catRow.scrollLeft += e.deltaY;
          }
        },
        { passive: false }
      );
    }
    const parkourCatRow = q('parkour-catalog-row');
    if (parkourCatRow) {
      q('btn-parkour-cat-prev')?.addEventListener('click', () => parkourCatRow.scrollBy({ left: -240, behavior: 'smooth' }));
      q('btn-parkour-cat-next')?.addEventListener('click', () => parkourCatRow.scrollBy({ left: 240, behavior: 'smooth' }));
      parkourCatRow.addEventListener(
        'wheel',
        (e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            e.preventDefault();
            parkourCatRow.scrollLeft += e.deltaY;
          }
        },
        { passive: false }
      );
    }
    q('btn-house-reset')?.addEventListener('click', () => {
      this.housePresetPopoverOpen = false;
      this.game.resetHouse();
      this.renderImmediate();
    });

    // Parkour Builder Toolbar
    this.root.querySelectorAll('[data-block]').forEach((el) => {
      el.addEventListener('click', () => {
        this.blockType = (el as HTMLElement).dataset.block as ParkourBlockType;
        this.blockColor = (el as HTMLElement).dataset.defcolor || this.blockColor;
        this.blockDelete = false;
        this.game.parkour.setTool(this.blockType, this.blockColor, false);
        this.renderImmediate();
      });
    });
    this.root.querySelectorAll('[data-block-color]').forEach((el) => {
      el.addEventListener('click', () => {
        this.blockColor = (el as HTMLElement).dataset.blockColor!;
        this.blockDelete = false;
        this.game.parkour.setTool(this.blockType, this.blockColor, false);
        this.renderImmediate();
      });
    });
    q('btn-height-up')?.addEventListener('click', () => this.game.changeBuildHeight(1));
    q('btn-height-down')?.addEventListener('click', () => this.game.changeBuildHeight(-1));
    q('btn-parkour-undo')?.addEventListener('click', () => this.game.undoParkour());
    q('btn-block-delete')?.addEventListener('click', () => {
      this.blockDelete = !this.blockDelete;
      this.game.parkour.setTool(this.blockType, this.blockColor, this.blockDelete);
      this.renderImmediate();
    });
    q('btn-parkour-reset')?.addEventListener('click', () => this.game.resetParkour());

    // Wardrobe Modal
    const avatarNameInput = q('input-avatar-name') as HTMLInputElement | null;
    avatarNameInput?.addEventListener('change', (e) => {
      const val = (e.target as HTMLInputElement).value.trim() || 'PikoKaşif';
      this.game.updateAvatar({ name: val });
    });
    avatarNameInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const inp = e.target as HTMLInputElement;
        const val = inp.value.trim() || 'PikoKaşif';
        this.game.updateAvatar({ name: val });
        inp.blur();
        sound.click();
        this.showToast('✅ İsim kaydedildi!');
      }
    });
    this.root.querySelectorAll('[data-skin]').forEach((el) => {
      el.addEventListener('click', () => this.game.updateAvatar({ skinColor: (el as HTMLElement).dataset.skin! }));
    });
    this.root.querySelectorAll('[data-shirt]').forEach((el) => {
      el.addEventListener('click', () => this.game.updateAvatar({ shirtColor: (el as HTMLElement).dataset.shirt! }));
    });
    this.root.querySelectorAll('[data-pants]').forEach((el) => {
      el.addEventListener('click', () => this.game.updateAvatar({ pantsColor: (el as HTMLElement).dataset.pants! }));
    });
    this.root.querySelectorAll('[data-hat]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.hat as GameStateSnapshot['avatar']['hat'];
        const cost = Number((el as HTMLElement).dataset.cost || 0);
        if (!this.game.unlockAndSelect(id, cost)) return;
        this.game.updateAvatar({ hat: id });
      });
    });
    this.root.querySelectorAll('[data-back]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.back as GameStateSnapshot['avatar']['back'];
        const cost = Number((el as HTMLElement).dataset.cost || 0);
        if (!this.game.unlockAndSelect(id, cost)) return;
        this.game.updateAvatar({ back: id });
      });
    });

    // Pet Modal
    const petNameInput = q('input-pet-name') as HTMLInputElement | null;
    petNameInput?.addEventListener('change', (e) => {
      const val = (e.target as HTMLInputElement).value.trim() || 'Mırmır';
      this.game.updatePet({ name: val });
    });
    petNameInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const inp = e.target as HTMLInputElement;
        const val = inp.value.trim() || 'Mırmır';
        this.game.updatePet({ name: val });
        inp.blur();
        sound.click();
        this.showToast('✅ İsim kaydedildi!');
      }
    });
    q('btn-pet-care')?.addEventListener('click', () => this.game.careForPet());
    q('btn-go-petpark')?.addEventListener('click', () => {
      this.modal = 'none';
      this.syncOverlayAndPreview();
      this.game.teleportToPetPark();
    });
    this.root.querySelectorAll('[data-pet-trick]').forEach((el) => {
      el.addEventListener('click', () => {
        const trick = (el as HTMLElement).dataset.petTrick as PetTrickId;
        this.modal = 'none';
        this.renderImmediate();
        this.game.commandPetTrick(trick);
      });
    });
    this.root.querySelectorAll('[data-pet-hat]').forEach((el) => {
      el.addEventListener('click', () => {
        const hat = (el as HTMLElement).dataset.petHat as PetHatId;
        this.game.updatePet({ hat });
        sound.click();
      });
    });
    this.root.querySelectorAll('[data-pet-species]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.petSpecies as GameStateSnapshot['pet']['species'];
        const cost = Number((el as HTMLElement).dataset.cost || 0);
        if (!this.game.unlockAndSelect(id, cost)) return;
        const meta = PET_CATALOG.find((p) => p.id === id);
        this.game.updatePet({
          species: id,
          color: meta?.defaultColor || this.state?.pet.color || '#FFB84C'
        });
      });
    });
    this.root.querySelectorAll('[data-pet-color]').forEach((el) => {
      el.addEventListener('click', () => this.game.updatePet({ color: (el as HTMLElement).dataset.petColor! }));
    });

    // Share Modal
    q('btn-copy-code')?.addEventListener('click', () => {
      const box = q('share-export-box') as HTMLTextAreaElement | null;
      if (box) {
        navigator.clipboard?.writeText(box.value).catch(() => {});
        this.showToast('📋 Parkur kodu kopyalandı!');
      }
    });
    q('btn-import-code')?.addEventListener('click', () => {
      const box = q('share-import-box') as HTMLTextAreaElement | null;
      if (box && this.game.parkour.importShareCode(box.value)) {
        this.modal = 'none';
        this.syncOverlayAndPreview();
        this.game.setMode('parkour_play');
        this.showToast('🚀 Arkadaşının parkuru yüklendi!');
      } else {
        this.showToast('⚠️ Geçersiz parkur kodu!');
      }
    });
  }

  private formatHintForTouch(hint: string, isTouch: boolean): string {
    if (!isTouch) return hint;
    return hint
      .replace(/\[E\]\s*(?:tuşuna\s*)?bas/gi, 'Etkileş butonuna dokun')
      .replace(/\[F\]\s*(?:tuşuna\s*)?bas/gi, 'Kullan butonuna dokun')
      .replace(/\[E\]/g, 'Etkileş butonuna dokun')
      .replace(/\[F\]/g, 'Kullan butonuna dokun');
  }

  private readWorldBest(worldId: string): string | null {
    try {
      const raw = localStorage.getItem(`piko_world_best_${worldId}`);
      if (!raw) return null;
      const trimmed = raw.trim();
      if (!trimmed) return null;
      let num = Number(trimmed);
      if (!Number.isFinite(num)) {
        try {
          const parsed = JSON.parse(trimmed) as unknown;
          if (typeof parsed === 'number') {
            num = parsed;
          } else if (parsed && typeof parsed === 'object') {
            const obj = parsed as Record<string, unknown>;
            const candidate = obj.best ?? obj.value ?? obj.score ?? obj.time;
            if (typeof candidate === 'number') num = candidate;
          }
        } catch {
          return trimmed;
        }
      }
      if (!Number.isFinite(num)) return trimmed;
      if (worldId === 'kromi_night') return `⭐ ${Math.round(num)} puan`;
      if (worldId === 'ocean') return `❤️ ${Math.round(num)}/3`;
      return `⏱️ ${num.toFixed(1)} sn`;
    } catch {
      return null;
    }
  }

  private escapeHtml(str: string): string {
    return str.replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]!);
  }
}
