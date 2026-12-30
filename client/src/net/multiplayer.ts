import { Client, Room } from 'colyseus.js';
import type { AvatarConfig, EmoteType, GameMode, PetConfig } from '../../../shared/types';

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
  public mySessionId = '';
  public playerCount = 1;

  private lastSend = 0;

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
    try {
      const wsUrl = (window.location.protocol === 'https:' ? 'wss://' : 'ws://') + window.location.hostname + ':2567';
      const client = new Client(wsUrl);
      const room = await client.joinOrCreate('piko_hub', {
        avatarJson: JSON.stringify(avatar),
        petJson: JSON.stringify(pet)
      });

      this.room = room;
      this.connected = true;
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
        this.room = null;
        callbacks.onStatusChange(false, 1);
      });

      updateCount();
    } catch {
      // Graceful fallback when running standalone without multiplayer server
      this.connected = false;
      this.room = null;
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
