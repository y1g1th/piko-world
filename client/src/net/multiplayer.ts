/// <reference types="vite/client" />
import { Client, Room } from 'colyseus.js';
import type { AvatarConfig, EmoteType, GameMode, PetConfig } from '../../../shared/types';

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
}

export class MultiplayerClient {
  private room: Room | null = null;
  public connected = false;
  public connectionMode: ConnectionMode = 'standalone';
  public mySessionId = '';
  public playerCount = 1;

  private lastSend = 0;

  private resolveServerUrl(): string | null {
    if (import.meta.env.VITE_OFFLINE_ONLY === 'true') {
      return null;
    }

    const envUrl = import.meta.env.VITE_MP_SERVER_URL?.trim();
    if (envUrl) {
      return envUrl;
    }

    try {
      const storedUrl = localStorage.getItem('piko_mp_url')?.trim();
      if (storedUrl) {
        return storedUrl;
      }
    } catch {
      // Ignore storage access errors in restricted WebViews
    }

    const isNativeCapacitor = Boolean(
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
    );
    const { protocol, hostname } = window.location;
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

    return (protocol === 'https:' ? 'wss://' : 'ws://') + hostname + ':2567';
  }

  async connect(
    avatar: AvatarConfig,
    pet: PetConfig,
    callbacks: {
      onPlayerAdd: (id: string, data: RemotePlayerSnapshot) => void;
      onPlayerUpdate: (id: string, data: RemotePlayerSnapshot) => void;
      onPlayerRemove: (id: string) => void;
      onStatusChange: (connected: boolean, count: number) => void;
    }
  ) {
    const wsUrl = this.resolveServerUrl();
    if (!wsUrl) {
      this.connected = false;
      this.room = null;
      this.connectionMode = 'standalone';
      this.playerCount = 1;
      callbacks.onStatusChange(false, 1);
      return;
    }

    let timedOut = false;
    let timerId: ReturnType<typeof setTimeout> | undefined;

    try {
      const client = new Client(wsUrl);
      const joinPromise = client.joinOrCreate('piko_hub', {
        avatarJson: JSON.stringify(avatar),
        petJson: JSON.stringify(pet)
      });
      joinPromise.then(
        (lateRoom) => {
          if (timedOut) {
            lateRoom.leave().catch(() => {});
          }
        },
        () => {}
      );

      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timerId = setTimeout(() => {
          timedOut = true;
          reject(new Error('Multiplayer connection timeout'));
        }, 2500);
      });

      const room = await Promise.race([joinPromise, timeoutPromise]);
      if (timerId !== undefined) clearTimeout(timerId);

      this.room = room;
      this.connected = true;
      this.connectionMode = 'online';
      this.mySessionId = room.sessionId;

      const updateCount = () => {
        const players = (room.state as unknown as { players?: Map<string, RemotePlayerSnapshot> })?.players;
        this.playerCount = players ? players.size : 1;
        callbacks.onStatusChange(true, this.playerCount);
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const stateAny = room.state as any;
      if (stateAny?.players) {
        stateAny.players.onAdd((player: RemotePlayerSnapshot, sessionId: string) => {
          updateCount();
          if (sessionId === room.sessionId) return;
          callbacks.onPlayerAdd(sessionId, { ...player });
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (player as any).onChange?.(() => {
            callbacks.onPlayerUpdate(sessionId, { ...player });
          });
        });

        stateAny.players.onRemove((_player: RemotePlayerSnapshot, sessionId: string) => {
          updateCount();
          if (sessionId === room.sessionId) return;
          callbacks.onPlayerRemove(sessionId);
        });
      }

      room.onLeave(() => {
        this.connected = false;
        this.connectionMode = 'offline';
        this.room = null;
        this.playerCount = 1;
        callbacks.onStatusChange(false, 1);
      });

      updateCount();
    } catch {
      if (timerId !== undefined) clearTimeout(timerId);
      // Graceful offline fallback when server is unreachable or times out
      this.connected = false;
      this.connectionMode = 'offline';
      this.room = null;
      this.playerCount = 1;
      callbacks.onStatusChange(false, 1);
    }
  }

  sendMove(x: number, y: number, z: number, rotY: number, isMoving: boolean, isJumping: boolean, mode: GameMode) {
    if (!this.room || !this.connected) return;
    const now = performance.now();
    if (now - this.lastSend < 75) return; // ~13 Hz
    this.lastSend = now;
    this.room.send('move', { x, y, z, rotY, isMoving, isJumping, mode });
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
}
