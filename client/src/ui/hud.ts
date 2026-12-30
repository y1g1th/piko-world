import {
  BACK_CATALOG,
  COLOR_SWATCHES,
  FURNITURE_CATALOG,
  HAT_CATALOG,
  PARKOUR_BLOCK_CATALOG,
  PET_CATALOG,
  SKIN_SWATCHES
} from '../data/catalog';
import { SAFE_CHAT_PHRASES, type EmoteType, type FurnitureId, type ParkourBlockType } from '../../../shared/types';
import type { GameStateSnapshot, PikoGame } from '../engine/game';
import { sound } from '../audio/sound';

type ActiveModal = 'none' | 'wardrobe' | 'pet' | 'share';

export class HudController {
  private root: HTMLElement;
  private game: PikoGame;
  private state: GameStateSnapshot | null = null;

  private chatOpen = false;
  private modal: ActiveModal = 'none';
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
    this.render();
  }

  public showToast(msg: string) {
    this.toastMsg = msg;
    window.clearTimeout(this.toastTimer);
    this.render();
    this.toastTimer = window.setTimeout(() => {
      this.toastMsg = '';
      this.render();
    }, 3400);
  }

  private render() {
    if (!this.state) return;
    const s = this.state;

    this.root.innerHTML = `
      <div class="top-bar">
        <div class="top-left">
          <div class="pill-card brand-badge">🌟 PikoWorld</div>
          <div class="pill-card">
            <span class="status-dot ${s.online ? '' : 'offline'}"></span>
            <span>${s.online ? `Canlı Oda (${s.playerCount} Oyuncu)` : 'Keşif Modu (Yerel)'}</span>
          </div>
        </div>
        <div class="top-right">
          <div class="pill-card star-pill">⭐ <span id="star-count">${s.stars}</span> Yıldız</div>
          <button class="btn-toy btn-white" id="btn-mute">${sound.muted ? '🔇 Sessiz' : '🔊 Ses Açık'}</button>
        </div>
      </div>

      <div class="center-banner">
        ${this.renderModeBanner(s)}
        ${this.toastMsg ? `<div class="toast">${this.toastMsg}</div>` : ''}
      </div>

      ${s.mode === 'house_edit' ? this.renderHouseBar(s) : ''}
      ${s.mode === 'parkour_build' ? this.renderParkourBuildBar(s) : ''}
      ${this.chatOpen ? this.renderSafeChatPanel(s) : ''}
      ${this.modal !== 'none' ? this.renderModal(s) : ''}

      <div class="controls-hint">
        ${
          s.mode === 'house_edit'
            ? '<b>Sol Tık:</b> Eşya Koy • <b>Shift+Tık:</b> Sil • <b>R:</b> Döndür • <b>Sağ Tık:</b> Kamera'
            : s.mode === 'parkour_build'
              ? '<b>Sol Tık:</b> Blok Koy • <b>Shift+Tık:</b> Sil • <b>Q/E:</b> Yükseklik • <b>Sağ Tık:</b> Kamera'
              : '<b>WASD / Oklar:</b> Yürü • <b>Boşluk:</b> Zıpla • <b>Sürükle:</b> Kamera'
        }
      </div>

      ${
        s.mode === 'plaza' || s.mode === 'parkour_play'
          ? `
        <div class="mobile-controls">
          <div class="joystick-base" id="joystick-base"><div class="joystick-knob" id="joystick-knob"></div></div>
          <button class="jump-touch-btn" id="btn-touch-jump">ZIPLA!</button>
        </div>`
          : ''
      }

      <div class="bottom-dock">
        <button class="btn-toy btn-blue ${s.mode === 'plaza' ? 'active' : ''}" id="nav-plaza">🏛️ Meydan</button>
        <button class="btn-toy btn-pink ${s.mode === 'house_edit' ? 'active' : ''}" id="nav-house">🏠 Evim</button>
        <button class="btn-toy btn-purple ${s.mode === 'parkour_play' || s.mode === 'parkour_build' ? 'active' : ''}" id="nav-parkour">🌈 Parkur & UGC</button>
        <button class="btn-toy btn-orange" id="nav-wardrobe">👕 Dolap</button>
        <button class="btn-toy btn-green" id="nav-pet">🐾 Petim</button>
        <button class="btn-toy btn-yellow ${this.chatOpen ? 'active' : ''}" id="nav-chat">💬 Sohbet</button>
      </div>
    `;

    this.bindEvents();
  }

  private renderModeBanner(s: GameStateSnapshot): string {
    if (s.mode === 'parkour_play') {
      return `
        <div class="mode-chip">
          <span>🌈 Gökyüzü Parkuru</span>
          <span>⏱️ <b id="parkour-timer-val">${s.parkourTime.toFixed(1)} sn</b></span>
          <button class="btn-toy btn-yellow" style="padding:5px 12px;font-size:13px" id="btn-toggle-build">🧱 İnşa Et</button>
          <button class="btn-toy btn-white" style="padding:5px 11px;font-size:13px" id="btn-restart-run">🔄 Baştan</button>
        </div>
      `;
    }
    if (s.mode === 'parkour_build') {
      return `
        <div class="mode-chip">
          <span>🧱 5 Dk Parkur Atölyesi (Yükseklik: ${s.buildY}m)</span>
          <button class="btn-toy btn-green" style="padding:5px 14px;font-size:13px" id="btn-toggle-play">▶️ Oyna & Test Et</button>
          <button class="btn-toy btn-blue" style="padding:5px 12px;font-size:13px" id="btn-share-parkour">🔗 Paylaş</button>
        </div>
      `;
    }
    if (s.mode === 'house_edit') {
      return `
        <div class="mode-chip">
          <span>🏠 Rüya Ev Tasarımcısı</span>
          <button class="btn-toy btn-green" style="padding:5px 14px;font-size:13px" id="btn-done-house">✅ Kaydet & Çık</button>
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
      </div>
    `;
  }

  private renderSafeChatPanel(s: GameStateSnapshot): string {
    const emotes: { id: EmoteType; icon: string; label: string }[] = [
      { id: 'wave', icon: '👋', label: 'Selam' },
      { id: 'dance', icon: '💃', label: 'Dans' },
      { id: 'cheer', icon: '🎉', label: 'Sevin' },
      { id: 'heart', icon: '❤️', label: 'Kalp' }
    ];

    const phrases = SAFE_CHAT_PHRASES.filter((p) => p.contexts.includes(s.mode));

    return `
      <div class="side-panel">
        <div class="panel-header">
          <h3 class="panel-title">💬 Güvenli Sohbet & İfade</h3>
          <button class="close-btn" id="btn-close-chat">✕</button>
        </div>
        <div class="safety-note">🛡️ Çocuk Güvenli Mod: Sadece pozitif ve güvenli ifadeler paylaşılır!</div>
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

            <label class="section-label">Ten Rengi</label>
            <div class="editor-row" style="justify-content:flex-start">
              ${SKIN_SWATCHES.map((c) => `<div class="swatch ${s.avatar.skinColor === c ? 'selected' : ''}" style="background:${c}" data-skin="${c}"></div>`).join('')}
            </div>

            <label class="section-label">Tişört Rengi</label>
            <div class="editor-row" style="justify-content:flex-start">
              ${COLOR_SWATCHES.map((c) => `<div class="swatch ${s.avatar.shirtColor === c ? 'selected' : ''}" style="background:${c}" data-shirt="${c}"></div>`).join('')}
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
              ${COLOR_SWATCHES.map((c) => `<div class="swatch ${s.pet.color === c ? 'selected' : ''}" style="background:${c}" data-pet-color="${c}"></div>`).join('')}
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

    q('nav-plaza')?.addEventListener('click', () => {
      this.modal = 'none';
      this.game.setMode('plaza');
    });
    q('nav-house')?.addEventListener('click', () => {
      this.modal = 'none';
      this.chatOpen = false;
      this.game.setMode('house_edit');
    });
    q('nav-parkour')?.addEventListener('click', () => {
      this.modal = 'none';
      this.chatOpen = false;
      this.game.setMode('parkour_play');
    });
    q('nav-wardrobe')?.addEventListener('click', () => {
      this.modal = this.modal === 'wardrobe' ? 'none' : 'wardrobe';
      this.render();
    });
    q('nav-pet')?.addEventListener('click', () => {
      this.modal = this.modal === 'pet' ? 'none' : 'pet';
      this.render();
    });
    q('nav-chat')?.addEventListener('click', () => {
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
    q('btn-done-house')?.addEventListener('click', () => this.game.setMode('plaza'));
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
        this.game.updatePet({ species: id });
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
