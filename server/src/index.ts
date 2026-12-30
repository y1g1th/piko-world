import http from 'http';
import express from 'express';
import cors from 'cors';
import { Server, Room, Client } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Schema, MapSchema, type } from '@colyseus/schema';

const SAFE_PHRASE_MAP: Record<string, string> = {
  hi: '👋 Selam arkadaşlar!',
  play_together: '🚗 Arabama bin, gezelim!',
  come_house: '🏠 Villama gelin!',
  nice_house: '✨ Evin harika olmuş!',
  race_parkour: '🏃 Parkurda yarışalım!',
  cute_pet: '🐾 Evcil hayvanın çok tatlı!',
  dance_party: '🍕 Pizza Kafede buluşalım!',
  good_job: '🌟 Süpersin, harika!',
  wait_me: '🚓 Polis devriyesi başlıyor!',
  building: '🧱 Yeni parkur inşa ediyorum!',
  yay_win: '🎉 Başardım! Yaşasın!',
  portal_meet: '🌀 Portalda buluşalım!',
  world_fun: '🎢 Bu dünya çok eğlenceli!'
};

const ALLOWED_EMOTES = new Set(['none', 'wave', 'dance', 'cheer', 'heart', 'backflip']);

class PlayerState extends Schema {
  @type('string') sessionId = '';
  @type('string') name = 'PikoKaşif';
  @type('number') x = 0;
  @type('number') y = 0;
  @type('number') z = 12;
  @type('number') rotY = 0;
  @type('boolean') isMoving = false;
  @type('boolean') isJumping = false;
  @type('string') emote = 'none';
  @type('string') chatText = '';
  @type('number') chatTimestamp = 0;
  @type('string') avatarJson = '';
  @type('string') petJson = '';
  @type('string') mode = 'plaza';
}

class HubState extends Schema {
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
}

class HubRoom extends Room<HubState> {
  maxClients = 32;

  onCreate() {
    this.setState(new HubState());
    this.setPatchRate(80); // ~12.5 Hz smooth social hub sync

    this.onMessage('move', (client, data: { x: number; y: number; z: number; rotY: number; isMoving: boolean; isJumping: boolean; mode?: string }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || !data) return;
      // Basic server-side coordinate clamping for safety
      p.x = Math.max(-120, Math.min(120, Number(data.x) || 0));
      p.y = Math.max(-10, Math.min(120, Number(data.y) || 0));
      p.z = Math.max(-120, Math.min(120, Number(data.z) || 0));
      p.rotY = Number(data.rotY) || 0;
      p.isMoving = Boolean(data.isMoving);
      p.isJumping = Boolean(data.isJumping);
      if (typeof data.mode === 'string') {
        p.mode = data.mode.slice(0, 20);
      }
    });

    this.onMessage('avatar', (client, avatarJson: string) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || typeof avatarJson !== 'string' || avatarJson.length > 600) return;
      p.avatarJson = avatarJson;
      try {
        const parsed = JSON.parse(avatarJson);
        if (typeof parsed.name === 'string') {
          p.name = parsed.name.replace(/[^\p{L}\p{N}_ -]/gu, '').slice(0, 16) || 'PikoKaşif';
        }
      } catch {
        // Ignore malformed JSON
      }
    });

    this.onMessage('pet', (client, petJson: string) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || typeof petJson !== 'string' || petJson.length > 400) return;
      p.petJson = petJson;
    });

    this.onMessage('emote', (client, emote: string) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || !ALLOWED_EMOTES.has(emote)) return;
      p.emote = emote;
    });

    // Child-safe strict whitelist chat: only pre-approved phrase IDs accepted!
    this.onMessage('safe_chat', (client, phraseId: string) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || !SAFE_PHRASE_MAP[phraseId]) return;
      p.chatText = SAFE_PHRASE_MAP[phraseId];
      p.chatTimestamp = Date.now();
    });
  }

  onJoin(client: Client, options?: { avatarJson?: string; petJson?: string }) {
    const p = new PlayerState();
    p.sessionId = client.sessionId;
    p.x = (Math.random() - 0.5) * 8;
    p.z = 11 + (Math.random() - 0.5) * 4;
    if (options?.avatarJson && options.avatarJson.length < 600) {
      p.avatarJson = options.avatarJson;
      try {
        const parsed = JSON.parse(options.avatarJson);
        if (typeof parsed.name === 'string') {
          p.name = parsed.name.replace(/[^\p{L}\p{N}_ -]/gu, '').slice(0, 16) || 'PikoKaşif';
        }
      } catch {
        // fallback name
      }
    }
    if (options?.petJson && options.petJson.length < 400) {
      p.petJson = options.petJson;
    }
    this.state.players.set(client.sessionId, p);
    console.log(`[PikoWorld Hub] Oyuncu katıldı: ${p.name} (${client.sessionId})`);
  }

  onLeave(client: Client) {
    this.state.players.delete(client.sessionId);
    console.log(`[PikoWorld Hub] Oyuncu ayrıldı: ${client.sessionId}`);
  }
}

const PORT = Number(process.env.PORT) || 2567;
const app = express();
app.use(cors());
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', game: 'PikoWorld Hub' });
});

const httpServer = http.createServer(app);
const gameServer = new Server({
  transport: new WebSocketTransport({ server: httpServer })
});

gameServer.define('piko_hub', HubRoom);

httpServer.listen(PORT, () => {
  console.log(`🌟 PikoWorld Multiplayer Sunucusu çalışıyor: ws://localhost:${PORT}`);
});
