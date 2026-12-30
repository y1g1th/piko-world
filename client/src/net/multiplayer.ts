/// <reference types="vite/client" />
import { Client, Room } from 'colyseus.js';
import {
  ROOM_CODE_PUBLIC,
  normalizeRoomCode,
  type AdventureWorldId,
  type AvatarConfig,
  type ClaimPlotPayload,
  type DoorbellEvent,
  type EmoteType,
  type EnvChangedEvent,
  type GameMode,
  type HeldItemId,
  type MovePayload,
  type PartyInviteEvent,
  type PetConfig,
  type PlotId,
  type PlotSnapshot,
  type RideVehiclePayload,
  type RingDoorbellPayload,
  type RpActionEvent,
  type RpActionPayload,
  type RpActionType,
  type SetEnvPayload,
  type StartPartyPayload,
  type TimePreset,
  type UpdatePlotPayload,
  type ValidPlotId,
  type VillaStyleId,
  type WeatherId,
  type WorldFinishEvent,
  type WorldFinishPayload
} from '../../../shared/types';

export type ConnectionMode = 'online' | 'standalone' | 'offline';

export interface RemotePlayerSnapshot {
  sessionId: string;
  name: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  isMoving: boolean;
  isJumping: boolean;
  emote: EmoteType;
  chatText: string;
  chatTimestamp: number;
  avatarJson: string;
  petJson: string;
  mode: string;
  worldId: string;
  plotId: PlotId;
  ridingDriverId: string;
  roleTitle: string;
}

export interface MultiplayerCallbacks {
  onPlayerAdd: (id: string, data: RemotePlayerSnapshot) => void;
  onPlayerUpdate: (id: string, data: RemotePlayerSnapshot) => void;
  onPlayerRemove: (id: string) => void;
  onStatusChange: (connected: boolean, count: number) => void;
  onRoomReset?: () => void;
  onLocalStateSync?: (data: RemotePlayerSnapshot) => void;
  onPlotChange?: (plot: PlotSnapshot) => void;
  onPartyInvite?: (event: PartyInviteEvent) => void;
  onDoorbell?: (event: DoorbellEvent) => void;
  onRpAction?: (event: RpActionEvent) => void;
  onWorldFinish?: (event: WorldFinishEvent) => void;
  onEnvChanged?: (event: EnvChangedEvent) => void;
}

export class MultiplayerClient {
  private room: Room | null = null;
  private callbacks: MultiplayerCallbacks | null = null;
  private connectSeq = 0;

  public connected = false;
  public connectionMode: ConnectionMode = 'standalone';
  public mySessionId = '';
  public playerCount = 1;
  public roomCode = ROOM_CODE_PUBLIC;
  public plots = new Map<ValidPlotId, PlotSnapshot>();
  public weather: WeatherId = 'sunny';
  public timePreset: TimePreset = 'day';

  public activeServerUrl = '';

  private lastSend = 0;
  private heartbeatTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private lastJoinArgs: { avatar: AvatarConfig; pet: PetConfig; villaStyle?: VillaStyleId } | null = null;

  private stopReconnect() {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private stopHeartbeat() {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private startHeartbeat(room: Room) {
    this.stopHeartbeat();
    try {
      room.send('hb');
    } catch {
      // ignore
    }
    this.heartbeatTimer = window.setInterval(() => {
      if (this.room !== room || !this.connected) {
        this.stopHeartbeat();
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        room.send('hb');
      } catch {
        // ignore
      }
    }, 3000);
  }

  public disconnectGraceful(): void {
    this.stopHeartbeat();
    this.stopReconnect();
    const prev = this.room;
    if (!prev) return;
    this.connectSeq++;
    this.room = null;
    this.connected = false;
    this.connectionMode = 'offline';
    this.mySessionId = '';
    this.playerCount = 1;
    this.plots.clear();
    try {
      void prev.leave(true);
    } catch {
      // ignore
    }
    this.callbacks?.onRoomReset?.();
    this.callbacks?.onStatusChange(false, 1);
  }

  public normalizeServerUrl(raw: string): string | null {
    const trimmed = raw.trim().replace(/\/+$/, '');
    if (!trimmed) return null;
    if (/^wss?:\/\//i.test(trimmed)) return trimmed;
    if (/^https:\/\//i.test(trimmed)) return trimmed.replace(/^https:\/\//i, 'wss://');
    if (/^http:\/\//i.test(trimmed)) return trimmed.replace(/^http:\/\//i, 'ws://');
    if (/^(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(trimmed)) {
      return `ws://${trimmed}`;
    }
    return `wss://${trimmed}`;
  }

  public setCustomServerUrl(raw: string): string | null {
    const normalized = this.normalizeServerUrl(raw);
    try {
      if (normalized) localStorage.setItem('piko_mp_url', normalized);
      else localStorage.removeItem('piko_mp_url');
    } catch {
      // ignore storage errors
    }
    return normalized;
  }

  public getSavedCustomServerUrl(): string {
    try {
      return localStorage.getItem('piko_mp_url')?.trim() || '';
    } catch {
      return '';
    }
  }

  private readRoomCodeFromUrl(): string {
    try {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get('room');
      if (raw) {
        return normalizeRoomCode(raw);
      }
    } catch {
      // Ignore URL parsing errors in restricted environments
    }
    return ROOM_CODE_PUBLIC;
  }

  private resolveServerUrl(): string | null {
    if (import.meta.env.VITE_OFFLINE_ONLY === 'true') {
      return null;
    }

    try {
      const params = new URLSearchParams(window.location.search);
      const querySrv = params.get('server');
      if (querySrv) {
        const norm = this.normalizeServerUrl(querySrv);
        if (norm) return norm;
      }
    } catch {
      // ignore
    }

    try {
      const storedUrl = localStorage.getItem('piko_mp_url')?.trim();
      if (storedUrl) {
        return this.normalizeServerUrl(storedUrl);
      }
    } catch {
      // Ignore storage access errors in restricted WebViews
    }

    const envUrl = import.meta.env.VITE_MP_SERVER_URL?.trim();
    if (envUrl) {
      return this.normalizeServerUrl(envUrl);
    }

    const isNativeCapacitor = Boolean(
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
    );
    const { protocol, hostname, port, host } = window.location;
    const isStandaloneProtocol = protocol === 'file:' || protocol === 'capacitor:' || protocol === 'app:';
    const isCapacitorHttpsLocal = protocol === 'https:' && (hostname === 'localhost' || hostname === '127.0.0.1');

    if (
      isNativeCapacitor ||
      isStandaloneProtocol ||
      isCapacitorHttpsLocal ||
      !hostname ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      return null;
    }

    const wsProto = protocol === 'https:' ? 'wss://' : 'ws://';
    // Local Vite dev server runs on 5290 while Colyseus dev runs on 2567
    if (port === '5290') {
      return `${wsProto}${hostname}:2567`;
    }
    // Unified production server (Render / Railway / Fly.io / Docker / Tunnel) serves Web + WS on same host!
    return `${wsProto}${host}`;
  }

  private snapshotPlayer(raw: Record<string, unknown>, fallbackSessionId: string): RemotePlayerSnapshot {
    const plotNum = Number(raw.plotId);
    const safePlotId = (Number.isInteger(plotNum) && plotNum >= 0 && plotNum <= 8 ? plotNum : 0) as PlotId;
    return {
      sessionId: typeof raw.sessionId === 'string' && raw.sessionId ? raw.sessionId : fallbackSessionId,
      name: typeof raw.name === 'string' ? raw.name : 'PikoKaşif',
      x: Number(raw.x) || 0,
      y: Number(raw.y) || 0,
      z: Number(raw.z) || 0,
      rotY: Number(raw.rotY) || 0,
      isMoving: Boolean(raw.isMoving),
      isJumping: Boolean(raw.isJumping),
      emote: (typeof raw.emote === 'string' ? raw.emote : 'none') as EmoteType,
      chatText: typeof raw.chatText === 'string' ? raw.chatText : '',
      chatTimestamp: Number(raw.chatTimestamp) || 0,
      avatarJson: typeof raw.avatarJson === 'string' ? raw.avatarJson : '',
      petJson: typeof raw.petJson === 'string' ? raw.petJson : '',
      mode: typeof raw.mode === 'string' ? raw.mode : 'plaza',
      worldId: typeof raw.worldId === 'string' ? raw.worldId : '',
      plotId: safePlotId,
      ridingDriverId: typeof raw.ridingDriverId === 'string' ? raw.ridingDriverId : '',
      roleTitle: typeof raw.roleTitle === 'string' ? raw.roleTitle : ''
    };
  }

  private snapshotPlot(raw: Record<string, unknown>, fallbackPlotId: number): PlotSnapshot | null {
    const idNum = Number(raw.plotId) || fallbackPlotId;
    if (!Number.isInteger(idNum) || idNum < 1 || idNum > 8) return null;
    return {
      plotId: idNum as ValidPlotId,
      ownerSessionId: typeof raw.ownerSessionId === 'string' ? raw.ownerSessionId : '',
      ownerName: typeof raw.ownerName === 'string' ? raw.ownerName : '',
      style: (typeof raw.style === 'string' ? raw.style : 'gold') as VillaStyleId,
      locked: Boolean(raw.locked),
      partyActive: Boolean(raw.partyActive),
      partyTitle: typeof raw.partyTitle === 'string' ? raw.partyTitle : ''
    };
  }

  private async joinHub(
    seq: number,
    targetRoomCode: string,
    avatar: AvatarConfig,
    pet: PetConfig,
    villaStyle?: VillaStyleId
  ): Promise<boolean> {
    const callbacks = this.callbacks;
    if (!callbacks) return false;

    const normalizedCode = normalizeRoomCode(targetRoomCode);
    this.roomCode = normalizedCode;
    this.lastJoinArgs = { avatar, pet, villaStyle };
    this.stopReconnect();

    const wsUrl = this.resolveServerUrl();
    this.activeServerUrl = wsUrl || '';
    if (!wsUrl) {
      if (seq !== this.connectSeq) return false;
      this.connected = false;
      this.room = null;
      this.connectionMode = 'standalone';
      this.mySessionId = '';
      this.playerCount = 1;
      callbacks.onStatusChange(false, 1);
      return false;
    }

    let timedOut = false;
    let timerId: ReturnType<typeof setTimeout> | undefined;

    try {
      const client = new Client(wsUrl);
      const joinOptions: Record<string, string> = {
        roomCode: normalizedCode,
        avatarJson: JSON.stringify(avatar),
        petJson: JSON.stringify(pet)
      };
      if (villaStyle) {
        joinOptions.villaStyle = villaStyle;
      }

      const joinPromise = client.joinOrCreate('piko_hub', joinOptions);
      joinPromise.then(
        (lateRoom) => {
          if (timedOut || seq !== this.connectSeq) {
            lateRoom.leave().catch(() => {});
          }
        },
        () => {}
      );

      const isRemoteCloud = /^wss:\/\//i.test(wsUrl) && !/localhost|127\.0\.0\.1/i.test(wsUrl);
      const timeoutMs = isRemoteCloud ? 6500 : 2500;
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timerId = setTimeout(() => {
          timedOut = true;
          reject(new Error('Multiplayer connection timeout'));
        }, timeoutMs);
      });

      const room = await Promise.race([joinPromise, timeoutPromise]);
      if (timerId !== undefined) clearTimeout(timerId);

      if (seq !== this.connectSeq) {
        room.leave().catch(() => {});
        return false;
      }

      this.room = room;
      this.connected = true;
      this.connectionMode = 'online';
      this.mySessionId = room.sessionId;

      const updateCount = () => {
        if (seq !== this.connectSeq || this.room !== room) return;
        const players = (room.state as unknown as { players?: Map<string, unknown> })?.players;
        this.playerCount = players ? players.size : 1;
        callbacks.onStatusChange(true, this.playerCount);
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const stateAny = room.state as any;

      if (stateAny?.players) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        stateAny.players.onAdd((player: any, sessionId: string) => {
          if (seq !== this.connectSeq || this.room !== room) return;
          updateCount();

          if (sessionId === room.sessionId) {
            callbacks.onLocalStateSync?.(this.snapshotPlayer(player, sessionId));
            player.onChange?.(() => {
              if (seq !== this.connectSeq || this.room !== room) return;
              callbacks.onLocalStateSync?.(this.snapshotPlayer(player, sessionId));
            });
            return;
          }

          callbacks.onPlayerAdd(sessionId, this.snapshotPlayer(player, sessionId));
          player.onChange?.(() => {
            if (seq !== this.connectSeq || this.room !== room) return;
            callbacks.onPlayerUpdate(sessionId, this.snapshotPlayer(player, sessionId));
          });
        });

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        stateAny.players.onRemove((_player: any, sessionId: string) => {
          if (seq !== this.connectSeq || this.room !== room) return;
          updateCount();
          if (sessionId === room.sessionId) return;
          callbacks.onPlayerRemove(sessionId);
        });
      }

      if (stateAny?.plots) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        stateAny.plots.onAdd((plot: any, key: string) => {
          if (seq !== this.connectSeq || this.room !== room) return;
          const snap = this.snapshotPlot(plot, Number(key));
          if (snap) {
            this.plots.set(snap.plotId, snap);
            callbacks.onPlotChange?.(snap);
          }
          plot.onChange?.(() => {
            if (seq !== this.connectSeq || this.room !== room) return;
            const updated = this.snapshotPlot(plot, Number(key));
            if (updated) {
              this.plots.set(updated.plotId, updated);
              callbacks.onPlotChange?.(updated);
            }
          });
        });

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        stateAny.plots.onRemove((_plot: any, key: string) => {
          if (seq !== this.connectSeq || this.room !== room) return;
          const idNum = Number(key);
          if (Number.isInteger(idNum) && idNum >= 1 && idNum <= 8) {
            this.plots.delete(idNum as ValidPlotId);
          }
        });
      }

      stateAny?.listen?.('roomCode', (val: string) => {
        if (seq !== this.connectSeq || this.room !== room) return;
        if (typeof val === 'string' && val) {
          this.roomCode = normalizeRoomCode(val);
          callbacks.onStatusChange(this.connected, this.playerCount);
        }
      });

      stateAny?.listen?.('weather', (val: WeatherId) => {
        if (seq !== this.connectSeq || this.room !== room) return;
        if (val && val !== this.weather) {
          this.weather = val;
          callbacks.onEnvChanged?.({
            actorId: '',
            actorName: '',
            weather: this.weather,
            timePreset: this.timePreset
          });
        }
      });

      stateAny?.listen?.('timePreset', (val: TimePreset) => {
        if (seq !== this.connectSeq || this.room !== room) return;
        if (val && val !== this.timePreset) {
          this.timePreset = val;
          callbacks.onEnvChanged?.({
            actorId: '',
            actorName: '',
            weather: this.weather,
            timePreset: this.timePreset
          });
        }
      });

      room.onMessage('party_invite', (ev: PartyInviteEvent) => {
        if (seq !== this.connectSeq || this.room !== room) return;
        callbacks.onPartyInvite?.(ev);
      });

      room.onMessage('doorbell', (ev: DoorbellEvent) => {
        if (seq !== this.connectSeq || this.room !== room) return;
        callbacks.onDoorbell?.(ev);
      });

      room.onMessage('rp_action', (ev: RpActionEvent) => {
        if (seq !== this.connectSeq || this.room !== room) return;
        callbacks.onRpAction?.(ev);
      });

      room.onMessage('world_finish', (ev: WorldFinishEvent) => {
        if (seq !== this.connectSeq || this.room !== room) return;
        callbacks.onWorldFinish?.(ev);
      });

      room.onMessage('env_changed', (ev: EnvChangedEvent) => {
        if (seq !== this.connectSeq || this.room !== room) return;
        if (ev.weather) this.weather = ev.weather;
        if (ev.timePreset) this.timePreset = ev.timePreset;
        callbacks.onEnvChanged?.(ev);
      });

      room.onLeave((code) => {
        if (seq !== this.connectSeq || this.room !== room) return;
        this.stopHeartbeat();
        this.connected = false;
        this.connectionMode = 'offline';
        this.room = null;
        this.mySessionId = '';
        this.playerCount = 1;
        this.plots.clear();
        callbacks.onRoomReset?.();
        callbacks.onStatusChange(false, 1);

        // Auto-reconnect on unexpected network/proxy drop while app is foregrounded
        const isForeground = typeof document === 'undefined' || !document.hidden;
        if (code !== 1000 && isForeground && this.lastJoinArgs) {
          const retrySeq = seq;
          const args = this.lastJoinArgs;
          this.stopReconnect();
          this.reconnectTimer = window.setTimeout(() => {
            this.reconnectTimer = null;
            if (retrySeq !== this.connectSeq || this.connected) return;
            if (typeof document !== 'undefined' && document.hidden) return;
            const nextSeq = ++this.connectSeq;
            void this.joinHub(nextSeq, this.roomCode, args.avatar, args.pet, args.villaStyle);
          }, 2500);
        }
      });

      this.startHeartbeat(room);
      updateCount();
      return true;
    } catch {
      if (timerId !== undefined) clearTimeout(timerId);
      if (seq !== this.connectSeq) return false;
      // Graceful offline fallback when server is unreachable or times out
      this.connected = false;
      this.connectionMode = 'offline';
      this.room = null;
      this.mySessionId = '';
      this.playerCount = 1;
      callbacks.onStatusChange(false, 1);
      return false;
    }
  }

  async connect(
    avatar: AvatarConfig,
    pet: PetConfig,
    callbacks: MultiplayerCallbacks,
    options?: { roomCode?: string; villaStyle?: VillaStyleId }
  ): Promise<boolean> {
    this.callbacks = callbacks;
    const seq = ++this.connectSeq;

    if (this.room) {
      const prevRoom = this.room;
      this.room = null;
      prevRoom.leave().catch(() => {});
    }

    this.plots.clear();
    this.weather = 'sunny';
    this.timePreset = 'day';

    const targetCode = options?.roomCode ? normalizeRoomCode(options.roomCode) : this.readRoomCodeFromUrl();
    return this.joinHub(seq, targetCode, avatar, pet, options?.villaStyle);
  }

  async switchRoom(
    roomCode: string,
    avatar: AvatarConfig,
    pet: PetConfig,
    villaStyle?: VillaStyleId
  ): Promise<boolean> {
    const seq = ++this.connectSeq;
    this.stopHeartbeat();
    const prevRoom = this.room;
    this.room = null;
    this.connected = false;
    this.mySessionId = '';
    this.playerCount = 1;
    this.plots.clear();
    this.weather = 'sunny';
    this.timePreset = 'day';

    if (prevRoom) {
      try {
        await prevRoom.leave();
      } catch {
        // Ignore errors when leaving previous room
      }
    }

    if (seq !== this.connectSeq) return false;
    this.callbacks?.onRoomReset?.();

    return this.joinHub(seq, roomCode, avatar, pet, villaStyle);
  }

  sendMove(
    x: number,
    y: number,
    z: number,
    rotY: number,
    isMoving: boolean,
    isJumping: boolean,
    mode: GameMode,
    worldId = '',
    force = false
  ) {
    if (!this.room || !this.connected) return;
    const now = performance.now();
    if (!force && now - this.lastSend < 75) return; // ~13 Hz
    this.lastSend = now;
    const payload: MovePayload = { x, y, z, rotY, isMoving, isJumping, mode, worldId };
    this.room.send('move', payload);
  }

  sendAvatar(avatar: AvatarConfig) {
    if (!this.room || !this.connected) return;
    this.room.send('avatar', JSON.stringify(avatar));
  }

  sendPet(pet: PetConfig) {
    if (!this.room || !this.connected) return;
    this.room.send('pet', JSON.stringify(pet));
  }

  sendEmote(emote: EmoteType) {
    if (!this.room || !this.connected) return;
    this.room.send('emote', emote);
  }

  sendSafeChat(phraseId: string) {
    if (!this.room || !this.connected) return;
    this.room.send('safe_chat', phraseId);
  }

  sendClaimPlot(plotId?: PlotId, style?: VillaStyleId) {
    if (!this.room || !this.connected) return;
    const payload: ClaimPlotPayload = {};
    if (plotId !== undefined) payload.plotId = plotId;
    if (style !== undefined) payload.style = style;
    this.room.send('claim_plot', payload);
  }

  sendUpdatePlot(plotId: ValidPlotId, patch: { style?: VillaStyleId; locked?: boolean }) {
    if (!this.room || !this.connected) return;
    const payload: UpdatePlotPayload = { plotId, ...patch };
    this.room.send('update_plot', payload);
  }

  sendRingDoorbell(plotId: ValidPlotId) {
    if (!this.room || !this.connected) return;
    const payload: RingDoorbellPayload = { plotId };
    this.room.send('ring_doorbell', payload);
  }

  sendStartParty(title?: string, plotId?: PlotId) {
    if (!this.room || !this.connected) return;
    const payload: StartPartyPayload = {};
    if (title !== undefined) payload.title = title;
    if (plotId !== undefined) payload.plotId = plotId;
    this.room.send('start_party', payload);
  }

  sendRideVehicle(driverId: string) {
    if (!this.room || !this.connected) return;
    const payload: RideVehiclePayload = { driverId };
    this.room.send('ride_vehicle', payload);
  }

  sendRpAction(action: RpActionType, targetSessionId: string, itemId: HeldItemId) {
    if (!this.room || !this.connected) return;
    const payload: RpActionPayload = { action, targetSessionId, itemId };
    this.room.send('rp_action', payload);
  }

  sendWorldFinish(
    worldId: AdventureWorldId,
    metricValue: number,
    lowerIsBetter: boolean,
    metricText: string
  ) {
    if (!this.room || !this.connected) return;
    const payload: WorldFinishPayload = { worldId, metricValue, lowerIsBetter, metricText };
    this.room.send('world_finish', payload);
  }

  sendSetEnv(payload: SetEnvPayload) {
    if (!this.room || !this.connected) return;
    this.room.send('set_env', payload);
  }
}
