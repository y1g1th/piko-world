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
  RP_ITEM_CATALOG,
  RP_ROLE_CATALOG,
  RP_STORY_SCENARIOS,
  SKIN_SWATCHES,
  VEHICLE_CATALOG,
  WEATHER_CATALOG
} from '../data/catalog';
import {
  SAFE_CHAT_PHRASES,
  type AvatarAgeId,
  type CctvFeedId,
  type EmoteType,
  type FaceEmotionId,
  type FurnitureId,
  type HeldItemId,
  type ParkourBlockType,
  type RpRoleId,
  type TeleportPlaceId,
  type VehicleId,
  type WeatherId
} from '../../../shared/types';
import { CCTV_FEEDS, type GameStateSnapshot, type PikoGame } from '../engine/game';
import { VILLA_STYLE_CATALOG, type VillaStyleId } from '../engine/houses';
import { sound } from '../audio/sound';

type ActiveModal = 'none' | 'wardrobe' | 'pet' | 'share' | 'vehicles' | 'map' | 'bag' | 'phone';

export class HudController {
  private root: HTMLElement;
  private game: PikoGame;
  private state: GameStateSnapshot | null = null;

  private chatOpen = false;
  private modal: ActiveModal = 'none';
  private phoneTab: 'roles' | 'stories' | 'apps' = 'roles';
  private aiChallengeIdx = 0;
  private toastMsg = '';
  private toastTimer = 0;

  // Editor selections
  private houseAsset: FurnitureId = 'sofa';
  private houseColor = '#FF6B9D';
  private houseDelete = false;

  private blockType: ParkourBlockType = 'platform';
  private blockColor = '#4D96FF';
  private blockDelete = false;

  private timerInterval: number;

  constructor(root: HTMLElement, game: PikoGame) {
    this.root = root;
    this.game = game;

    this.timerInterval = window.setInterval(() => {
      if (this.state?.mode === 'parkour_play' && !this.state.parkourFinished) {
        const el = document.getElementById('parkour-timer-val');
        if (el) el.textContent = `${this.game.parkour.elapsedSec.toFixed(1)} sn`;
      }
    }, 100);
  }

  public destroy() {
    window.clearInterval(this.timerInterval);
  }

  public updateState(snap: GameStateSnapshot) {
    this.state = snap;
    // Do not wipe DOM while the user is actively typing in an input/textarea
    const active = document.activeElement as HTMLElement | null;
    if (active && this.root.contains(active) && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      return;
    }
    this.render();
  }

  public showToast(msg: string) {
    this.toastMsg = msg;
    window.clearTimeout(this.toastTimer);
    const active = document.activeElement as HTMLElement | null;
    if (active && this.root.contains(active) && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      const banner = this.root.querySelector('.center-banner');
      if (banner) {
        let el = banner.querySelector('.toast') as HTMLElement | null;
        if (!el) {
          el = document.createElement('div');
          el.className = 'toast';
          banner.appendChild(el);
        }
        el.textContent = msg;
      }
    } else {
      this.render();
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastMsg = '';
      const act = document.activeElement as HTMLElement | null;
      if (act && this.root.contains(act) && (act.tagName === 'INPUT' || act.tagName === 'TEXTAREA')) {
        this.root.querySelector('.toast')?.remove();
      } else {
        this.render();
      }
    }, 3400);
  }

  private render() {
    if (!this.state) return;
    const s = this.state;

    const activeItemMeta = RP_ITEM_CATALOG.find((x) => x.id === s.heldItem);

    // Live CCTV Security Camera Tablet Overlay!
    if (s.cctvFeed) {
      const feedMeta = CCTV_FEEDS[s.cctvFeed];
      this.root.innerHTML = `
        <div class="cctv-overlay">
          <div class="cctv-top">
            <div class="cctv-rec"><span class="rec-dot"></span> REC • CANLI GÜVENLİK KAMERASI</div>
            <div class="cctv-label">${feedMeta.icon} ${feedMeta.label}</div>
          </div>
          <div class="center-banner">
            ${this.toastMsg ? `<div class="toast">${this.toastMsg}</div>` : ''}
          </div>
          <div class="cctv-dock">
            ${(['villa_front', 'villa_vault', 'town_square', 'school'] as CctvFeedId[])
              .map((fid, i) => {
                const f = CCTV_FEEDS[fid];
                return `<button class="btn-toy ${s.cctvFeed === fid ? 'btn-green active' : 'btn-white'}" style="padding:7px 11px;font-size:12.5px" data-cctv="${fid}">${i + 1}. ${f.icon} ${f.label.split('• ')[1]}</button>`;
              })
              .join('')}
            <button class="btn-toy ${s.frontDoorLocked ? 'btn-pink' : 'btn-blue'}" style="padding:7px 12px;font-size:12.5px" id="btn-cctv-lock">${s.frontDoorLocked ? '🔒 Kapı Kilitli' : '🔓 Kapı Açık'}</button>
            <button class="btn-toy btn-yellow" style="padding:7px 11px;font-size:12.5px" id="btn-cctv-bell">🔔 Zil</button>
            <button class="btn-toy btn-orange" style="padding:7px 12px;font-size:13px" id="btn-exit-cctv">✕ Kapat (ESC)</button>
          </div>
        </div>
      `;
      this.bindEvents();
      return;
    }

    // Clean Fullscreen Photo & Pose Studio Mode!
    if (s.photoMode) {
      this.root.innerHTML = `
        <div class="center-banner">
          ${this.toastMsg ? `<div class="toast">${this.toastMsg}</div>` : ''}
        </div>
        <div class="driving-dock" style="bottom:22px;flex-wrap:wrap;justify-content:center">
          <button class="btn-toy btn-purple" style="padding:7px 11px;font-size:13px" data-emote="backflip">🤸 Takla</button>
          <button class="btn-toy btn-pink" style="padding:7px 11px;font-size:13px" data-emote="dance">💃 Dans</button>
          <button class="btn-toy btn-yellow" style="padding:7px 11px;font-size:13px" data-emote="wave">👋 Selam</button>
          <button class="btn-toy btn-orange" style="padding:7px 11px;font-size:13px" data-emote="heart">❤️ Kalp</button>
          <button class="btn-toy btn-blue" style="padding:7px 11px;font-size:13px" id="btn-flip-photo-cam">🔄 Kamera</button>
          <button class="btn-toy btn-green" style="padding:7px 14px;font-size:14px" id="btn-snap-photo">📸 Fotoğraf Çek!</button>
          <button class="btn-toy btn-white" style="padding:7px 12px;font-size:13px" id="btn-exit-photo">✕ Çık</button>
        </div>
      `;
      this.bindEvents();
      return;
    }

    this.root.innerHTML = `
      <div class="top-bar">
        <div class="top-left">
          <div class="pill-card brand-badge">🏙️ PikoHaven RP</div>
          <div class="pill-card">
            <span class="status-dot ${s.online ? '' : 'offline'}"></span>
            <span>${s.online ? `Canlı Kasaba (${s.playerCount})` : 'Keşif Modu'}</span>
          </div>
          ${s.activeBuildingName ? `<div class="pill-card interior-pill">${s.activeBuildingName}</div>` : ''}
        </div>
        <div class="top-right">
          <div class="pill-card time-pill" title="Hava Durumu">
            ${WEATHER_CATALOG.map(
              (w) => `<button class="time-btn ${s.weather === w.id ? 'active' : ''}" data-weather="${w.id}" title="${w.label}">${w.icon}</button>`
            ).join('')}
          </div>
          <div class="pill-card time-pill">
            <button class="time-btn ${s.timePreset === 'day' ? 'active' : ''}" id="btn-time-day" title="Gündüz">☀️</button>
            <button class="time-btn ${s.timePreset === 'sunset' ? 'active' : ''}" id="btn-time-sunset" title="Gün Batımı">🌅</button>
            <button class="time-btn ${s.timePreset === 'night' ? 'active' : ''}" id="btn-time-night" title="Yıldızlı Gece">🌙</button>
            <button class="time-btn ${s.autoCycle ? 'active' : ''}" id="btn-time-auto" title="Otomatik Döngü">⏯️</button>
          </div>
          <div class="pill-card star-pill">⭐ <span id="star-count">${s.stars}</span></div>
          <button class="btn-toy btn-white" id="btn-mute" style="padding:7px 12px;font-size:14px">${sound.muted ? '🔇' : '🔊'}</button>
        </div>
      </div>

      ${s.mode === 'plaza' ? this.renderNeedsAndStoryHud(s) : ''}

      <div class="center-banner">
        ${this.renderModeBanner(s)}
        ${
          s.doorbellRinging
            ? `<div class="mode-chip" style="background:linear-gradient(135deg,#2563eb,#7c3aed)">
                <span>🔔 Villa Kapı Zili Çalıyor!</span>
                <button class="btn-toy btn-yellow" style="padding:4px 10px;font-size:12px" id="btn-doorbell-cam">📹 Ön Kapıya Bak</button>
              </div>`
            : ''
        }
        ${this.toastMsg ? `<div class="toast">${this.toastMsg}</div>` : ''}
      </div>

      <!-- Brookhaven + PK XD Minimalist Right-Side Icon Sidebar -->
      <div class="brookhaven-sidebar">
        <button class="bh-icon-btn ${this.modal === 'phone' ? 'active' : ''}" id="nav-phone" title="PikoPhone & AI Direktör">
          <span class="bh-ic">📱</span><span class="bh-lbl">Telefon</span>
        </button>
        <button class="bh-icon-btn ${this.modal === 'bag' || s.heldItem !== 'none' ? 'active' : ''}" id="nav-bag" title="RP Eşya Çantası">
          <span class="bh-ic">🎒</span><span class="bh-lbl">Çanta</span>
        </button>
        <button class="bh-icon-btn ${this.modal === 'vehicles' || s.vehicle !== 'none' ? 'active' : ''}" id="nav-vehicles" title="Araçlar">
          <span class="bh-ic">🚗</span><span class="bh-lbl">Araçlar</span>
        </button>
        <button class="bh-icon-btn ${this.modal === 'map' ? 'active' : ''}" id="nav-map" title="Kasaba Haritası">
          <span class="bh-ic">📍</span><span class="bh-lbl">Harita</span>
        </button>
        <button class="bh-icon-btn ${s.mode === 'house_edit' ? 'active' : ''}" id="nav-house" title="Villam">
          <span class="bh-ic">🏠</span><span class="bh-lbl">Villam</span>
        </button>
        <button class="bh-icon-btn ${s.mode === 'parkour_play' || s.mode === 'parkour_build' ? 'active' : ''}" id="nav-parkour" title="Parkur & UGC">
          <span class="bh-ic">🌈</span><span class="bh-lbl">Parkur</span>
        </button>
        <button class="bh-icon-btn ${this.modal === 'wardrobe' ? 'active' : ''}" id="nav-wardrobe" title="Avatar">
          <span class="bh-ic">👕</span><span class="bh-lbl">Avatar</span>
        </button>
        <button class="bh-icon-btn ${this.modal === 'pet' ? 'active' : ''}" id="nav-pet" title="Evcil Hayvan">
          <span class="bh-ic">🐾</span><span class="bh-lbl">Pet</span>
        </button>
        <button class="bh-icon-btn ${this.chatOpen ? 'active' : ''}" id="nav-chat" title="Güvenli Sohbet">
          <span class="bh-ic">💬</span><span class="bh-lbl">Sohbet</span>
        </button>
      </div>

      ${s.mode === 'house_edit' ? this.renderHouseBar(s) : ''}
      ${s.mode === 'parkour_build' ? this.renderParkourBuildBar(s) : ''}
      ${this.chatOpen ? this.renderSafeChatPanel(s) : ''}
      ${this.modal !== 'none' ? this.renderModal(s) : ''}

      ${
        s.mode !== 'house_edit' && s.mode !== 'parkour_build'
          ? `<div class="controls-hint">
              ${
                s.vehicle !== 'none'
                  ? '<b>WASD:</b> Sür • <b>H:</b> Korna'
                  : '<b>WASD:</b> Yürü • <b>Boşluk:</b> Zıpla • <b>E:</b> Etkileşim • <b>F:</b> Eşya'
              }
            </div>`
          : ''
      }

      ${
        s.nearestStation && s.mode === 'plaza'
          ? `<button class="interact-prompt" id="btn-interact-station">
              <span class="key-badge">E</span>
              <span>${s.nearestStation.icon} ${s.nearestStation.label}</span>
            </button>`
          : ''
      }

      ${
        s.mode === 'plaza' && s.vehicle !== 'none'
          ? `
        <div class="driving-dock">
          <span>${VEHICLE_CATALOG.find((v) => v.id === s.vehicle)?.icon || '🚗'} ${VEHICLE_CATALOG.find((v) => v.id === s.vehicle)?.label || 'Araç'}</span>
          <button class="btn-toy btn-yellow" style="padding:6px 12px;font-size:13px" id="btn-horn">📯 Korna (H)</button>
          <button class="btn-toy btn-pink" style="padding:6px 12px;font-size:13px" id="btn-exit-car">🚶 İn</button>
        </div>`
          : s.avatar.umbrellaMode && (s.mode === 'plaza' || s.mode === 'parkour_play')
            ? `
        <div class="driving-dock">
          <span>🌂 Şemsiye Şakası Aktif!</span>
          <button class="btn-toy btn-purple" style="padding:6px 12px;font-size:13px" id="btn-exit-umbrella">✨ Normal Ol</button>
        </div>`
            : activeItemMeta && activeItemMeta.id !== 'none' && (s.mode === 'plaza' || s.mode === 'parkour_play')
              ? `
        <div class="driving-dock item-dock">
          <button class="btn-toy btn-green" style="padding:7px 14px;font-size:14px" id="btn-use-item">
            ${activeItemMeta.icon} ${activeItemMeta.actionLabel} (F)
          </button>
          <button class="btn-toy btn-white" style="padding:6px 11px;font-size:13px" id="btn-drop-item">✋ Bırak</button>
        </div>`
              : ''
      }

      ${
        s.mode === 'plaza' || s.mode === 'parkour_play'
          ? `
        <div class="mobile-controls">
          <div class="joystick-base" id="joystick-base"><div class="joystick-knob" id="joystick-knob"></div></div>
          <button class="jump-touch-btn" id="btn-touch-jump">ZIPLA!</button>
        </div>`
          : ''
      }
    `;

    this.bindEvents();
  }

  private renderNeedsAndStoryHud(s: GameStateSnapshot): string {
    const n = s.needs;
    const bars = [
      { ic: '⚡', val: n.energy, col: '#facc15', title: 'Enerji (Yatak/Hastane)' },
      { ic: '🍕', val: n.hunger, col: '#fb923c', title: 'Açlık (Market/Pizza/Buzdolabı)' },
      { ic: '😊', val: n.happiness, col: '#f472b6', title: 'Mutluluk (Pet/Oyun/Piyano)' },
      { ic: '🧼', val: n.hygiene, col: '#38bdf8', title: 'Temizlik (Jakuzi/Havuz)' }
    ];

    let storyCard = '';
    if (s.activeStory) {
      const sc = RP_STORY_SCENARIOS.find((x) => x.id === s.activeStory!.scenarioId);
      if (sc) {
        const step = sc.steps[s.activeStory.stepIndex];
        storyCard = `
          <div class="story-hud-card" style="border-color:${sc.accent}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
              <b>${sc.icon} ${sc.title} (${Math.min(s.activeStory.stepIndex, sc.steps.length)}/${sc.steps.length})</b>
              <button class="close-btn" style="width:22px;height:22px;font-size:12px" id="btn-stop-story">✕</button>
            </div>
            ${
              s.activeStory.completed
                ? `<div style="color:#16a34a;font-weight:800;margin-top:4px">🏆 Hikaye Tamamlandı! Yeni hikaye seç!</div>`
                : `<div style="margin-top:4px;font-weight:700">${step.label}</div>
                   <div style="font-size:11.5px;color:#64748b">${step.hint}</div>
                   ${step.quickPlace ? `<button class="btn-toy btn-blue" style="margin-top:6px;padding:4px 10px;font-size:11.5px" data-place="${step.quickPlace}">📍 Oraya Git</button>` : ''}`
            }
          </div>
        `;
      }
    }

    return `
      <div class="lifesim-stack">
        <div class="needs-hud" title="Yaşam İhtiyaçları — Hepsi %75 üstündeyken +10% Süper Hız!">
          ${bars
            .map(
              (b) => `<div class="need-item ${b.val < 25 ? 'low' : ''}" title="${b.title}">
                <span>${b.ic}</span>
                <div class="need-track"><div class="need-fill" style="width:${b.val}%;background:${b.col}"></div></div>
              </div>`
            )
            .join('')}
          ${n.wellbeingBoost ? `<span class="wellbeing-badge">✨ Hız+</span>` : ''}
        </div>
        ${storyCard}
      </div>
    `;
  }

  private renderModeBanner(s: GameStateSnapshot): string {
    if (s.mode === 'parkour_play') {
      return `
        <div class="mode-chip" style="flex-wrap:wrap;justify-content:center">
          <span>${s.parkourTheme === 'lava' ? '🌋 Galakxy Lav Parkuru' : '🌈 Gökyüzü Parkuru'}</span>
          <span>⏱️ <b id="parkour-timer-val">${s.parkourTime.toFixed(1)} sn</b></span>
          <button class="btn-toy btn-orange" style="padding:5px 11px;font-size:12.5px" id="btn-switch-lava">${s.parkourTheme === 'lava' ? '🌈 Bulut' : '🌋 Lav Parkuru'}</button>
          <button class="btn-toy btn-yellow" style="padding:5px 11px;font-size:12.5px" id="btn-toggle-build">🧱 İnşa Et</button>
          <button class="btn-toy btn-white" style="padding:5px 10px;font-size:12.5px" id="btn-restart-run">🔄 Baştan</button>
          <button class="btn-toy btn-pink" style="padding:5px 11px;font-size:12.5px" id="btn-exit-parkour">🏙️ Kasabaya Dön</button>
        </div>
      `;
    }
    if (s.mode === 'parkour_build') {
      return `
        <div class="mode-chip" style="flex-wrap:wrap;justify-content:center">
          <span>🧱 Parkur Atölyesi (${s.buildY}m)</span>
          <button class="btn-toy btn-green" style="padding:5px 12px;font-size:12.5px" id="btn-toggle-play">▶️ Oyna & Test Et</button>
          <button class="btn-toy btn-blue" style="padding:5px 11px;font-size:12.5px" id="btn-share-parkour">🔗 Paylaş</button>
          <button class="btn-toy btn-pink" style="padding:5px 11px;font-size:12.5px" id="btn-exit-parkour">🏙️ Kasabaya Dön</button>
        </div>
      `;
    }
    if (s.mode === 'house_edit') {
      return `
        <div class="mode-chip" style="flex-wrap:wrap;justify-content:center;gap:8px">
          <span>🏠 Lüks Villa Tasarımcısı</span>
          ${VILLA_STYLE_CATALOG.map(
            (v) => `<button class="btn-toy ${s.villaStyle === v.id ? 'btn-blue active' : 'btn-white'}" style="padding:5px 11px;font-size:12.5px" data-villa-style="${v.id}">${v.icon} ${v.label}</button>`
          ).join('')}
          <button class="btn-toy btn-green" style="padding:5px 13px;font-size:13px" id="btn-done-house">✅ Kaydet & Çık</button>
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
        <div class="editor-row">${items}</div>
        <div class="editor-row">
          ${swatches}
          <button class="catalog-chip" id="btn-house-rotate">🔄 Döndür (R)</button>
          <button class="catalog-chip ${this.houseDelete ? 'selected' : ''}" id="btn-house-delete">🗑️ Sil Modu</button>
          <button class="catalog-chip" id="btn-house-reset">✨ Başlangıç Evi</button>
        </div>
        <div class="editor-mini-hint">Sol Tık: Eşya Koy • Shift+Tık: Sil • R: Döndür • Sağ Tık: Kamera</div>
      </div>
    `;
  }

  private renderParkourBuildBar(_s: GameStateSnapshot): string {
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
        <div class="editor-row">${blocks}</div>
        <div class="editor-row">
          ${swatches}
          <button class="catalog-chip" id="btn-height-up">⬆️ Yukarı (E)</button>
          <button class="catalog-chip" id="btn-height-down">⬇️ Aşağı (Q)</button>
          <button class="catalog-chip ${this.blockDelete ? 'selected' : ''}" id="btn-block-delete">🗑️ Sil Modu</button>
          <button class="catalog-chip" id="btn-parkour-reset">✨ Hazır Parkur</button>
        </div>
        <div class="editor-mini-hint">Sol Tık: Blok Koy • Shift+Tık: Sil • Q/E: Yükseklik • Sağ Tık: Kamera</div>
      </div>
    `;
  }

  private renderSafeChatPanel(s: GameStateSnapshot): string {
    const emotes: { id: EmoteType; icon: string; label: string }[] = [
      { id: 'wave', icon: '👋', label: 'Selam' },
      { id: 'dance', icon: '💃', label: 'Dans' },
      { id: 'backflip', icon: '🤸', label: 'Takla' },
      { id: 'heart', icon: '❤️', label: 'Kalp' },
      { id: 'cheer', icon: '🎉', label: 'Kutla' }
    ];

    const phrases = SAFE_CHAT_PHRASES.filter((p) => p.contexts.includes(s.mode));

    return `
      <div class="side-panel">
        <div class="panel-header">
          <h3 class="panel-title">💬 Güvenli Sohbet & İfade</h3>
          <button class="close-btn" id="btn-close-chat">✕</button>
        </div>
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
        <div class="phrase-list">
          ${phrases
            .map(
              (p) => `<button class="phrase-btn" data-phrase="${p.id}"><span>${p.emoji}</span><span>${p.text}</span></button>`
            )
            .join('')}
        </div>
      </div>
    `;
  }

  private renderModal(s: GameStateSnapshot): string {
    if (this.modal === 'phone') {
      const normIdx = this.aiChallengeIdx % AI_DIRECTOR_CHALLENGES.length;
      const ch = AI_DIRECTOR_CHALLENGES[normIdx];
      const claimed = s.claimedAiIndices.includes(normIdx);
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card" style="width:520px">
            <div class="panel-header">
              <h3 class="panel-title">📱 PikoPhone — RP, Hikayeler & Güvenlik</h3>
              <button class="close-btn" id="btn-close-modal">✕</button>
            </div>
            <div class="phone-tabs">
              <button class="phone-tab ${this.phoneTab === 'roles' ? 'active' : ''}" data-phone-tab="roles">🎭 Roller (11)</button>
              <button class="phone-tab ${this.phoneTab === 'stories' ? 'active' : ''}" data-phone-tab="stories">🎬 Hikayeler (6)</button>
              <button class="phone-tab ${this.phoneTab === 'apps' ? 'active' : ''}" data-phone-tab="apps">📹 CCTV & AI</button>
            </div>

            ${
              this.phoneTab === 'roles'
                ? `<label class="section-label">Tek Tıkla Rol Seç (Kostüm + Boyut + Yüz + Eşya!)</label>
                   <div class="option-grid">
                     ${RP_ROLE_CATALOG.map(
                       (r) => `<button class="option-card ${s.avatar.roleId === r.id ? 'selected' : ''}" data-role="${r.id}">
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
                  : `<div class="ai-director-box">
                       <div style="font-weight:800;font-size:14.5px;margin-bottom:4px">🤖 AI Günümü Yönetiyor: ${ch.title}</div>
                       <div style="font-size:12.5px;line-height:1.4;margin-bottom:8px">"${ch.quote}"</div>
                       <div class="editor-row" style="justify-content:flex-start">
                         <button class="btn-toy btn-purple" style="padding:6px 12px;font-size:12.5px" id="btn-apply-ai">${claimed ? '✅ Ödül Alındı • Giy' : `✨ Uygula (+${ch.reward} ⭐)`}</button>
                         <button class="btn-toy btn-white" style="padding:6px 11px;font-size:12.5px" id="btn-next-ai">🎲 Yeni Görev</button>
                       </div>
                     </div>
                     <label class="section-label">Ev Güvenlik & Hızlı Uygulamalar</label>
                     <div class="option-grid">
                       <button class="option-card" id="app-open-cctv"><span class="icon">📹</span>Canlı CCTV</button>
                       <button class="option-card ${s.frontDoorLocked ? 'selected' : ''}" id="app-door-lock"><span class="icon">${s.frontDoorLocked ? '🔒' : '🔓'}</span>${s.frontDoorLocked ? 'Kapı Kilitli' : 'Kapıyı Kilitle'}</button>
                       <button class="option-card" id="app-gold-house"><span class="icon">👑</span>Altın Malikâne</button>
                       <button class="option-card" id="app-galakxy-house"><span class="icon">💜</span>Kromi Evi (2K)</button>
                       <button class="option-card" id="app-photo-mode"><span class="icon">📸</span>Fotoğraf & Poz</button>
                       <button class="option-card" id="app-lava-parkour"><span class="icon">🌋</span>Lav Parkuru</button>
                       <button class="option-card ${s.avatar.umbrellaMode ? 'selected' : ''}" id="app-umbrella"><span class="icon">🌂</span>${s.avatar.umbrellaMode ? 'Normal Ol' : 'Şemsiye Ol!'}</button>
                       <button class="option-card" id="app-gold-limo"><span class="icon">👑</span>Altın Limuzin</button>
                       <button class="option-card" id="app-monster"><span class="icon">🚚</span>Canavar Kamyon</button>
                     </div>`
            }
          </div>
        </div>
      `;
    }

    if (this.modal === 'bag') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="panel-header">
              <h3 class="panel-title">🎒 Brookhaven RP Eşya Çantası</h3>
              <button class="close-btn" id="btn-close-modal">✕</button>
            </div>
            <label class="section-label">Eline almak istediğin eşyayı seç — [F] tuşuyla kullan! (Hepsi Ücretsiz!)</label>
            <div class="option-grid">
              ${RP_ITEM_CATALOG.map(
                (it) => `<button class="option-card ${s.heldItem === it.id ? 'selected' : ''}" data-rp-item="${it.id}">
                  <span class="icon">${it.icon}</span>${it.label}
                </button>`
              ).join('')}
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal === 'vehicles') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="panel-header">
              <h3 class="panel-title">🚗 Brookhaven Garajı</h3>
              <button class="close-btn" id="btn-close-modal">✕</button>
            </div>
            <label class="section-label">Kasabada sürmek için bir araç seç (Ücretsiz!)</label>
            <div class="option-grid">
              ${VEHICLE_CATALOG.map(
                (v) => `<button class="option-card ${s.vehicle === v.id ? 'selected' : ''}" data-vehicle="${v.id}">
                  <span class="icon">${v.icon}</span>${v.label}
                </button>`
              ).join('')}
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal === 'map') {
      const places = [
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
          <div class="modal-card">
            <div class="panel-header">
              <h3 class="panel-title">📍 Kasaba Haritası (Hızlı Git)</h3>
              <button class="close-btn" id="btn-close-modal">✕</button>
            </div>
            <div class="option-grid">
              ${places
                .map(
                  (p) => `<button class="option-card" data-place="${p.id}">
                    <span class="icon">${p.icon}</span>${p.label}<br><small style="color:#64748b;font-size:10.5px">${p.tag}</small>
                  </button>`
                )
                .join('')}
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal === 'wardrobe') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="panel-header">
              <h3 class="panel-title">👕 Avatar Dolabı</h3>
              <button class="close-btn" id="btn-close-modal">✕</button>
            </div>
            <label class="section-label">Oyuncu Adın</label>
            <input class="text-input" id="input-avatar-name" maxlength="16" value="${this.escapeHtml(s.avatar.name)}" />

            <div class="editor-row" style="justify-content:flex-start;margin-top:10px">
              <button class="btn-toy btn-purple" style="padding:7px 13px;font-size:13px" id="btn-galakxy-preset">💜 Galakxy Stili (Lila Örgü + Gözlük + Sakız)</button>
            </div>

            <label class="section-label">Yaş & Boyut Ölçeği (RP)</label>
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

            <label class="section-label">Saç Modeli & Gözlük / Sakız</label>
            <div class="option-grid">
              <button class="option-card ${s.avatar.hairStyle !== 'space_buns' ? 'selected' : ''}" id="btn-hair-short"><span class="icon">🧑</span>Kısa Saç</button>
              <button class="option-card ${s.avatar.hairStyle === 'space_buns' ? 'selected' : ''}" id="btn-hair-buns"><span class="icon">👧</span>Örgülü Topuz</button>
              <button class="option-card ${s.avatar.glasses ? 'selected' : ''}" id="btn-toggle-glasses"><span class="icon">👓</span>Pembe Gözlük</button>
              <button class="option-card ${s.avatar.bubblegum ? 'selected' : ''}" id="btn-toggle-gum"><span class="icon">🫧</span>Şişen Sakız</button>
              <button class="option-card ${s.avatar.umbrellaMode ? 'selected' : ''}" id="btn-toggle-umb-w"><span class="icon">🌂</span>Şemsiye Şakası</button>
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
            </div>

            <label class="section-label">Şapka / Aksesuar</label>
            <div class="option-grid">
              ${HAT_CATALOG.map((h) => {
                const unlocked = s.unlockedIds.includes(h.id) || h.cost === 0;
                return `<button class="option-card ${s.avatar.hat === h.id ? 'selected' : ''}" data-hat="${h.id}" data-cost="${h.cost}">
                  <span class="icon">${h.icon}</span>${h.label}${!unlocked ? `<br><small>${h.cost} ⭐</small>` : ''}
                </button>`;
              }).join('')}
            </div>

            <label class="section-label">Sırt Aksesuarı</label>
            <div class="option-grid">
              ${BACK_CATALOG.map((b) => {
                const unlocked = s.unlockedIds.includes(b.id) || b.cost === 0;
                return `<button class="option-card ${s.avatar.back === b.id ? 'selected' : ''}" data-back="${b.id}" data-cost="${b.cost}">
                  <span class="icon">${b.icon}</span>${b.label}${!unlocked ? `<br><small>${b.cost} ⭐</small>` : ''}
                </button>`;
              }).join('')}
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal === 'pet') {
      const stageLabel = s.pet.stage === 1 ? 'Bebek (Seviye 1)' : s.pet.stage === 2 ? 'Genç Yoldaş (Seviye 2)' : '✨ Parlak Yıldız (Seviye 3)';
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="panel-header">
              <h3 class="panel-title">🐾 Evcil Hayvanım</h3>
              <button class="close-btn" id="btn-close-modal">✕</button>
            </div>
            <label class="section-label">Pet Adı</label>
            <input class="text-input" id="input-pet-name" maxlength="14" value="${this.escapeHtml(s.pet.name)}" />

            <label class="section-label">Neşe & Evrim: <b>${stageLabel}</b> (${s.pet.joy}/100)</label>
            <div class="progress-bar"><div class="progress-fill" style="width:${s.pet.joy}%"></div></div>
            <div class="editor-row" style="justify-content:space-between;margin-bottom:10px">
              <button class="btn-toy btn-pink" id="btn-pet-care">❤️ Sev & Besle (+5 ⭐)</button>
              <button class="btn-toy btn-green" id="btn-go-petpark">🌳 Pati Parkına Git</button>
            </div>

            <label class="section-label">Tür Seçimi</label>
            <div class="option-grid">
              ${PET_CATALOG.map((p) => {
                const unlocked = s.unlockedIds.includes(p.id) || p.cost === 0;
                return `<button class="option-card ${s.pet.species === p.id ? 'selected' : ''}" data-pet-species="${p.id}" data-cost="${p.cost}">
                  <span class="icon">${p.icon}</span>${p.label}${!unlocked ? `<br><small>${p.cost} ⭐</small>` : ''}
                </button>`;
              }).join('')}
            </div>

            <label class="section-label">Tüy / Renk</label>
            <div class="editor-row" style="justify-content:flex-start">
              ${PET_COLOR_SWATCHES.map((c) => `<div class="swatch ${(s.pet.color || '').toLowerCase() === c.toLowerCase() ? 'selected' : ''}" style="background:${c}" data-pet-color="${c}"></div>`).join('')}
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal === 'share') {
      const code = this.game.parkour.exportShareCode();
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="panel-header">
              <h3 class="panel-title">🔗 Parkur Paylaş & Yükle</h3>
              <button class="close-btn" id="btn-close-modal">✕</button>
            </div>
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
      `;
    }

    return '';
  }

  private bindEvents() {
    const q = (id: string) => document.getElementById(id);

    q('btn-mute')?.addEventListener('click', () => {
      sound.muted = !sound.muted;
      this.render();
    });

    q('btn-time-day')?.addEventListener('click', () => this.game.setTimePreset('day'));
    q('btn-time-sunset')?.addEventListener('click', () => this.game.setTimePreset('sunset'));
    q('btn-time-night')?.addEventListener('click', () => this.game.setTimePreset('night'));
    q('btn-time-auto')?.addEventListener('click', () => this.game.toggleAutoTime());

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
    q('btn-stop-story')?.addEventListener('click', () => this.game.stopStory());

    // Phone Tabs, Roles & Stories
    this.root.querySelectorAll('[data-phone-tab]').forEach((el) => {
      el.addEventListener('click', () => {
        this.phoneTab = (el as HTMLElement).dataset.phoneTab as 'roles' | 'stories' | 'apps';
        sound.click();
        this.render();
      });
    });
    this.root.querySelectorAll('[data-role]').forEach((el) => {
      el.addEventListener('click', () => {
        const rid = (el as HTMLElement).dataset.role as Exclude<RpRoleId, 'none'>;
        this.modal = 'none';
        this.game.applyRolePreset(rid, false);
      });
    });
    this.root.querySelectorAll('[data-start-story]').forEach((el) => {
      el.addEventListener('click', () => {
        const sid = (el as HTMLElement).dataset.startStory as Parameters<PikoGame['startStory']>[0];
        this.modal = 'none';
        this.game.startStory(sid);
      });
    });
    q('app-open-cctv')?.addEventListener('click', () => {
      this.modal = 'none';
      this.game.setCctvFeed('villa_front');
    });
    q('app-door-lock')?.addEventListener('click', () => this.game.toggleFrontDoorLock());
    q('app-gold-house')?.addEventListener('click', () => {
      this.modal = 'none';
      this.game.setVillaStyle('gold');
      this.game.teleportToPlace('house');
    });
    q('app-gold-limo')?.addEventListener('click', () => {
      this.modal = 'none';
      this.game.setVehicle('gold_limo');
    });

    // Avatar Age & Face Emotions
    this.root.querySelectorAll('[data-avatar-age]').forEach((el) => {
      el.addEventListener('click', () => this.game.setAvatarAge((el as HTMLElement).dataset.avatarAge as AvatarAgeId));
    });
    this.root.querySelectorAll('[data-face-emotion]').forEach((el) => {
      el.addEventListener('click', () => this.game.setFaceEmotion((el as HTMLElement).dataset.faceEmotion as FaceEmotionId));
    });

    q('nav-phone')?.addEventListener('click', () => {
      this.modal = this.modal === 'phone' ? 'none' : 'phone';
      this.chatOpen = false;
      this.render();
    });
    q('btn-apply-ai')?.addEventListener('click', () => {
      this.modal = 'none';
      this.game.applyAiChallenge(this.aiChallengeIdx);
    });
    q('btn-next-ai')?.addEventListener('click', () => {
      this.aiChallengeIdx = (this.aiChallengeIdx + 1) % AI_DIRECTOR_CHALLENGES.length;
      sound.click();
      this.render();
    });
    q('app-galakxy-house')?.addEventListener('click', () => {
      this.modal = 'none';
      this.game.setVillaStyle('galakxy');
      this.game.teleportToPlace('house');
    });
    q('app-photo-mode')?.addEventListener('click', () => {
      this.modal = 'none';
      this.game.setPhotoMode(true);
    });
    q('btn-flip-photo-cam')?.addEventListener('click', () => this.game.flipPhotoCamera());
    q('btn-snap-photo')?.addEventListener('click', () => this.game.capturePhoto());
    q('btn-exit-photo')?.addEventListener('click', () => this.game.setPhotoMode(false));
    q('btn-exit-umbrella')?.addEventListener('click', () => this.game.toggleUmbrellaTransform());
    q('app-lava-parkour')?.addEventListener('click', () => {
      this.modal = 'none';
      this.game.switchParkourTheme('lava');
    });
    q('btn-switch-lava')?.addEventListener('click', () => {
      const next = this.state?.parkourTheme === 'lava' ? 'rainbow' : 'lava';
      this.game.switchParkourTheme(next);
    });
    q('app-umbrella')?.addEventListener('click', () => {
      this.modal = 'none';
      this.game.toggleUmbrellaTransform();
    });
    q('app-monster')?.addEventListener('click', () => {
      this.modal = 'none';
      this.game.setVehicle('monster_truck');
    });
    q('app-cyber')?.addEventListener('click', () => {
      this.modal = 'none';
      this.game.setVehicle('cyber_car');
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

    q('nav-bag')?.addEventListener('click', () => {
      this.modal = this.modal === 'bag' ? 'none' : 'bag';
      this.chatOpen = false;
      this.render();
    });
    q('btn-interact-station')?.addEventListener('click', () => this.game.interactNearestStation());
    q('btn-use-item')?.addEventListener('click', () => this.game.useHeldItem());
    q('btn-drop-item')?.addEventListener('click', () => this.game.equipItem('none'));

    this.root.querySelectorAll('[data-rp-item]').forEach((el) => {
      el.addEventListener('click', () => {
        const itemId = (el as HTMLElement).dataset.rpItem as HeldItemId;
        this.modal = 'none';
        this.game.equipItem(itemId);
      });
    });

    q('nav-vehicles')?.addEventListener('click', () => {
      this.modal = this.modal === 'vehicles' ? 'none' : 'vehicles';
      this.chatOpen = false;
      this.render();
    });
    q('nav-map')?.addEventListener('click', () => {
      this.modal = this.modal === 'map' ? 'none' : 'map';
      this.chatOpen = false;
      this.render();
    });
    q('btn-horn')?.addEventListener('click', () => this.game.honkHorn());
    q('btn-exit-car')?.addEventListener('click', () => this.game.setVehicle('none'));

    this.root.querySelectorAll('[data-vehicle]').forEach((el) => {
      el.addEventListener('click', () => {
        const vId = (el as HTMLElement).dataset.vehicle as VehicleId;
        this.modal = 'none';
        this.game.setVehicle(vId);
      });
    });

    this.root.querySelectorAll('[data-place]').forEach((el) => {
      el.addEventListener('click', () => {
        const pId = (el as HTMLElement).dataset.place as TeleportPlaceId | 'parkour';
        this.modal = 'none';
        this.game.teleportToPlace(pId);
      });
    });

    q('nav-house')?.addEventListener('click', () => {
      this.modal = 'none';
      this.chatOpen = false;
      this.game.setMode(this.state?.mode === 'house_edit' ? 'plaza' : 'house_edit');
    });
    q('nav-parkour')?.addEventListener('click', () => {
      this.modal = 'none';
      this.chatOpen = false;
      const inParkour = this.state?.mode === 'parkour_play' || this.state?.mode === 'parkour_build';
      this.game.setMode(inParkour ? 'plaza' : 'parkour_play');
    });
    q('nav-wardrobe')?.addEventListener('click', () => {
      this.chatOpen = false;
      this.modal = this.modal === 'wardrobe' ? 'none' : 'wardrobe';
      this.render();
    });
    q('nav-pet')?.addEventListener('click', () => {
      this.chatOpen = false;
      this.modal = this.modal === 'pet' ? 'none' : 'pet';
      this.render();
    });
    q('nav-chat')?.addEventListener('click', () => {
      this.modal = 'none';
      this.chatOpen = !this.chatOpen;
      this.render();
    });

    q('btn-close-chat')?.addEventListener('click', () => {
      this.chatOpen = false;
      this.render();
    });

    q('btn-close-modal')?.addEventListener('click', () => {
      this.modal = 'none';
      this.render();
    });
    q('modal-backdrop')?.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).id === 'modal-backdrop') {
        this.modal = 'none';
        this.render();
      }
    });

    // Mode Banner buttons
    q('btn-toggle-build')?.addEventListener('click', () => {
      this.chatOpen = false;
      this.game.setMode('parkour_build');
    });
    q('btn-toggle-play')?.addEventListener('click', () => this.game.setMode('parkour_play'));
    q('btn-restart-run')?.addEventListener('click', () => this.game.setMode('parkour_play'));
    q('btn-exit-parkour')?.addEventListener('click', () => this.game.setMode('plaza'));
    q('btn-done-house')?.addEventListener('click', () => this.game.setMode('plaza'));
    this.root.querySelectorAll('[data-villa-style]').forEach((el) => {
      el.addEventListener('click', () => {
        const style = (el as HTMLElement).dataset.villaStyle as VillaStyleId;
        this.game.setVillaStyle(style);
      });
    });
    q('btn-share-parkour')?.addEventListener('click', () => {
      this.modal = 'share';
      this.render();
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

    // House Editor Toolbar
    this.root.querySelectorAll('[data-furniture]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.furniture as FurnitureId;
        const cost = Number((el as HTMLElement).dataset.cost || 0);
        if (!this.game.unlockAndSelect(id, cost)) return;
        this.houseAsset = id;
        this.houseDelete = false;
        this.game.house.setTool(this.houseAsset, this.houseColor, false);
        this.render();
      });
    });
    this.root.querySelectorAll('[data-house-color]').forEach((el) => {
      el.addEventListener('click', () => {
        this.houseColor = (el as HTMLElement).dataset.houseColor!;
        this.houseDelete = false;
        this.game.house.setTool(this.houseAsset, this.houseColor, false);
        this.render();
      });
    });
    q('btn-house-rotate')?.addEventListener('click', () => {
      this.game.house.rotatePreview();
      sound.placeBlock();
    });
    q('btn-house-delete')?.addEventListener('click', () => {
      this.houseDelete = !this.houseDelete;
      this.game.house.setTool(this.houseAsset, this.houseColor, this.houseDelete);
      this.render();
    });
    q('btn-house-reset')?.addEventListener('click', () => {
      this.game.house.resetToStarter();
      sound.placeBlock();
      this.showToast('🏠 Başlangıç evi geri yüklendi!');
    });

    // Parkour Builder Toolbar
    this.root.querySelectorAll('[data-block]').forEach((el) => {
      el.addEventListener('click', () => {
        this.blockType = (el as HTMLElement).dataset.block as ParkourBlockType;
        this.blockColor = (el as HTMLElement).dataset.defcolor || this.blockColor;
        this.blockDelete = false;
        this.game.parkour.setTool(this.blockType, this.blockColor, false);
        this.render();
      });
    });
    this.root.querySelectorAll('[data-block-color]').forEach((el) => {
      el.addEventListener('click', () => {
        this.blockColor = (el as HTMLElement).dataset.blockColor!;
        this.blockDelete = false;
        this.game.parkour.setTool(this.blockType, this.blockColor, false);
        this.render();
      });
    });
    q('btn-height-up')?.addEventListener('click', () => this.game.changeBuildHeight(1));
    q('btn-height-down')?.addEventListener('click', () => this.game.changeBuildHeight(-1));
    q('btn-block-delete')?.addEventListener('click', () => {
      this.blockDelete = !this.blockDelete;
      this.game.parkour.setTool(this.blockType, this.blockColor, this.blockDelete);
      this.render();
    });
    q('btn-parkour-reset')?.addEventListener('click', () => {
      this.game.parkour.resetToStarter();
      sound.placeBlock();
      this.showToast('🌈 Hazır Gökkuşağı Parkuru yüklendi!');
    });

    // Wardrobe Modal
    q('input-avatar-name')?.addEventListener('change', (e) => {
      const val = (e.target as HTMLInputElement).value.trim() || 'PikoKaşif';
      this.game.updateAvatar({ name: val });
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
    q('input-pet-name')?.addEventListener('change', (e) => {
      const val = (e.target as HTMLInputElement).value.trim() || 'Mırmır';
      this.game.updatePet({ name: val });
    });
    q('btn-pet-care')?.addEventListener('click', () => this.game.careForPet());
    q('btn-go-petpark')?.addEventListener('click', () => {
      this.modal = 'none';
      this.game.teleportToPetPark();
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
        this.game.setMode('parkour_play');
        this.showToast('🚀 Arkadaşının parkuru yüklendi!');
      } else {
        this.showToast('⚠️ Geçersiz parkur kodu!');
      }
    });

    // Mobile Virtual Joystick & Jump
    const joyBase = q('joystick-base');
    const joyKnob = q('joystick-knob');
    if (joyBase && joyKnob) {
      let activeId: number | null = null;
      const updateJoy = (clientX: number, clientY: number) => {
        const rect = joyBase.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const maxR = rect.width / 2 - 14;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const d = Math.hypot(dx, dy);
        if (d > maxR) {
          dx = (dx / d) * maxR;
          dy = (dy / d) * maxR;
        }
        joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.game.mobileMove = { x: dx / maxR, y: dy / maxR };
      };
      joyBase.addEventListener('pointerdown', (e) => {
        activeId = e.pointerId;
        joyBase.setPointerCapture(e.pointerId);
        updateJoy(e.clientX, e.clientY);
      });
      joyBase.addEventListener('pointermove', (e) => {
        if (e.pointerId === activeId) updateJoy(e.clientX, e.clientY);
      });
      const resetJoy = () => {
        activeId = null;
        joyKnob.style.transform = 'translate(0px, 0px)';
        this.game.mobileMove = { x: 0, y: 0 };
      };
      joyBase.addEventListener('pointerup', resetJoy);
      joyBase.addEventListener('pointercancel', resetJoy);
    }

    q('btn-touch-jump')?.addEventListener('pointerdown', () => this.game.triggerJump());
  }

  private escapeHtml(str: string): string {
    return str.replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]!);
  }
}
