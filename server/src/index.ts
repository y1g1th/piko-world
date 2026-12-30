import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import cors from 'cors';
import { Server, Room, Client } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Schema, MapSchema, type } from '@colyseus/schema';
import {
  ALLOWED_VILLA_STYLES,
  ALLOWED_WORLD_IDS,
  ROOM_CODE_PUBLIC,
  SAFE_CHAT_PHRASES,
  TOWN_PLOTS,
  normalizeRoomCode,
  type AdventureWorldId,
  type ClaimPlotPayload,
  type DoorbellEvent,
  type EnvChangedEvent,
  type HeldItemId,
  type MovePayload,
  type PartyInviteEvent,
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
} from '../../shared/types';

const SAFE_PHRASE_MAP: Record<string, string> = Object.fromEntries(
  SAFE_CHAT_PHRASES.map((p) => [p.id, `${p.emoji} ${p.text}`])
);

const ALLOWED_EMOTES = new Set(['none', 'wave', 'dance', 'cheer', 'heart', 'backflip']);
const ALLOWED_MODES = new Set(['plaza', 'house_edit', 'parkour_play', 'parkour_build', 'adventure']);
const ALLOWED_WORLD_SET = new Set<string>(ALLOWED_WORLD_IDS);
const ALLOWED_VILLA_SET = new Set<string>(ALLOWED_VILLA_STYLES);
const ALLOWED_WEATHERS = new Set<WeatherId>(['sunny', 'snow', 'rain', 'tornado']);
const ALLOWED_TIME_PRESETS = new Set<TimePreset>(['day', 'sunset', 'night']);

const MULTI_SEAT_CAPACITY: Record<string, number> = {
  gold_limo: 3,
  suv: 3,
  police: 3,
  sport: 1,
  cyber_car: 1,
  monster_truck: 1
};

const RP_ACTION_ITEMS: Record<RpActionType, Set<HeldItemId>> = {
  heal: new Set<HeldItemId>(['medkit', 'syringe']),
  treat: new Set<HeldItemId>(['pizza', 'icecream', 'food_tray']),
  whistle: new Set<HeldItemId>(['whistle']),
  magic: new Set<HeldItemId>(['wand'])
};

const PARTY_DURATION_MS = 90_000;
const PODIUM_WINDOW_MS = 90_000;

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'PikoKaşif';
  return raw.replace(/[^\p{L}\p{N}_ -]/gu, '').trim().slice(0, 16) || 'PikoKaşif';
}

function sanitizeRoleTitle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F<>&"']/g, '').trim().slice(0, 28);
}

function sanitizePartyTitle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F<>&"']/g, '').trim().slice(0, 32);
}

function sanitizeMetricText(raw: unknown, fallbackValue: number): string {
  if (typeof raw !== 'string') return String(fallbackValue);
  return raw.replace(/[\u0000-\u001F\u007F<>&"']/g, '').trim().slice(0, 24) || String(fallbackValue);
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function isValidPlotId(val: unknown): val is ValidPlotId {
  return typeof val === 'number' && Number.isInteger(val) && val >= 1 && val <= 8;
}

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
  @type('string') worldId = '';
  @type('number') plotId = 0;
  @type('string') ridingDriverId = '';
  @type('string') roleTitle = '';
}

class PlotState extends Schema {
  @type('number') plotId = 0;
  @type('string') ownerSessionId = '';
  @type('string') ownerName = '';
  @type('string') style = 'gold';
  @type('boolean') locked = false;
  @type('boolean') partyActive = false;
  @type('string') partyTitle = '';
}

class WorldRecordState extends Schema {
  @type('string') worldId = '';
  @type('number') bestMetric = 0;
  @type('string') bestLabel = '';
  @type('string') holderName = '';
  @type('boolean') lowerIsBetter = true;
}

class HubState extends Schema {
  @type('string') roomCode = ROOM_CODE_PUBLIC;
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
  @type({ map: PlotState }) plots = new MapSchema<PlotState>();
  @type('string') weather = 'sunny';
  @type('string') timePreset = 'day';
  @type({ map: WorldRecordState }) worldRecords = new MapSchema<WorldRecordState>();
}

interface PodiumEntry {
  sessionId: string;
  metricValue: number;
  lowerIsBetter: boolean;
  ts: number;
}

interface HubRoomOptions {
  roomCode?: string;
}

interface JoinOptions {
  avatarJson?: string;
  petJson?: string;
  roomCode?: string;
  villaStyle?: string;
}

class HubRoom extends Room<HubState> {
  maxClients = 20;

  private rateMap = new Map<string, Map<string, number>>();
  private lastSeenMap = new Map<string, number>();
  private partyTimers = new Map<number, { clear: () => void }>();
  private worldFinishes = new Map<AdventureWorldId, PodiumEntry[]>();

  private allowRate(sessionId: string, key: string, minMs: number): boolean {
    const now = Date.now();
    this.lastSeenMap.set(sessionId, now);
    let perClient = this.rateMap.get(sessionId);
    if (!perClient) {
      perClient = new Map<string, number>();
      this.rateMap.set(sessionId, perClient);
    }
    const last = perClient.get(key) ?? 0;
    if (now - last < minMs) return false;
    perClient.set(key, now);
    return true;
  }

  private getPlayerVehicle(p: PlayerState): string {
    if (!p.avatarJson) return 'none';
    try {
      const parsed = JSON.parse(p.avatarJson) as { vehicle?: unknown };
      return typeof parsed.vehicle === 'string' ? parsed.vehicle : 'none';
    } catch {
      return 'none';
    }
  }

  private ejectRiders(driverSessionId: string): void {
    this.state.players.forEach((other) => {
      if (other.ridingDriverId === driverSessionId) {
        other.ridingDriverId = '';
      }
    });
  }

  private clearPartyTimer(plotId: number): void {
    const existing = this.partyTimers.get(plotId);
    if (existing) {
      existing.clear();
      this.partyTimers.delete(plotId);
    }
  }

  private findFreePlotId(): ValidPlotId | 0 {
    for (let i = 1; i <= 8; i++) {
      const plot = this.state.plots.get(String(i));
      if (plot && !plot.ownerSessionId) {
        return i as ValidPlotId;
      }
    }
    return 0;
  }

  private releasePlot(plotId: number, expectedOwnerSessionId?: string): void {
    if (!isValidPlotId(plotId)) return;
    const plot = this.state.plots.get(String(plotId));
    if (!plot) return;
    if (expectedOwnerSessionId && plot.ownerSessionId !== expectedOwnerSessionId) return;

    this.clearPartyTimer(plotId);
    plot.ownerSessionId = '';
    plot.ownerName = '';
    plot.style = 'gold';
    plot.locked = false;
    plot.partyActive = false;
    plot.partyTitle = '';
  }

  private claimPlotForPlayer(
    p: PlayerState,
    requestedPlotId?: number,
    requestedStyle?: string
  ): ValidPlotId | 0 {
    const validStyle: VillaStyleId | undefined =
      typeof requestedStyle === 'string' && ALLOWED_VILLA_SET.has(requestedStyle)
        ? (requestedStyle as VillaStyleId)
        : undefined;

    if (isValidPlotId(requestedPlotId)) {
      const target = this.state.plots.get(String(requestedPlotId));
      if (!target) return 0;

      if (target.ownerSessionId === p.sessionId) {
        if (validStyle) target.style = validStyle;
        p.plotId = requestedPlotId;
        return requestedPlotId;
      }

      if (!target.ownerSessionId) {
        const inheritedStyle =
          validStyle ||
          (isValidPlotId(p.plotId)
            ? (this.state.plots.get(String(p.plotId))?.style as VillaStyleId | undefined)
            : undefined) ||
          'gold';

        if (isValidPlotId(p.plotId) && p.plotId !== requestedPlotId) {
          this.releasePlot(p.plotId, p.sessionId);
        }

        target.ownerSessionId = p.sessionId;
        target.ownerName = p.name;
        target.style = ALLOWED_VILLA_SET.has(inheritedStyle) ? inheritedStyle : 'gold';
        target.locked = false;
        target.partyActive = false;
        target.partyTitle = '';
        p.plotId = requestedPlotId;
        return requestedPlotId;
      }

      return 0;
    }

    // plotId 0 or omitted: keep existing owned plot if any, otherwise auto-claim first free plot 1..8
    if (isValidPlotId(p.plotId)) {
      const current = this.state.plots.get(String(p.plotId));
      if (current && current.ownerSessionId === p.sessionId) {
        if (validStyle) current.style = validStyle;
        return p.plotId;
      }
    }

    const freeId = this.findFreePlotId();
    if (!freeId) return 0;

    const plot = this.state.plots.get(String(freeId));
    if (!plot) return 0;

    plot.ownerSessionId = p.sessionId;
    plot.ownerName = p.name;
    plot.style = validStyle ?? 'gold';
    plot.locked = false;
    plot.partyActive = false;
    plot.partyTitle = '';
    p.plotId = freeId;
    return freeId;
  }

  onCreate(options?: HubRoomOptions) {
    const state = new HubState();
    state.roomCode = normalizeRoomCode(options?.roomCode);

    for (let i = 1; i <= 8; i++) {
      const plot = new PlotState();
      plot.plotId = i;
      plot.style = 'gold';
      state.plots.set(String(i), plot);
    }

    this.setState(state);
    this.setMetadata({ roomCode: state.roomCode });
    this.setPatchRate(80); // ~12.5 Hz smooth social hub sync

    // Application-level heartbeat + 15s stale-client reaper (proxy-safe on Render/Cloudflare/4G!)
    this.onMessage('hb', (client) => {
      this.lastSeenMap.set(client.sessionId, Date.now());
    });
    this.clock.setInterval(() => {
      const now = Date.now();
      for (const client of this.clients) {
        const last = this.lastSeenMap.get(client.sessionId) ?? now;
        if (now - last > 15_000) {
          console.log(`[PikoHaven Hub:${this.state.roomCode}] Zaman aşımı düşürülüyor: ${client.sessionId}`);
          client.leave(4000);
        }
      }
    }, 3000);

    this.onMessage('move', (client, data: MovePayload) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || !data || typeof data !== 'object') return;

      const rawWid = typeof data.worldId === 'string' ? data.worldId : '';
      if (rawWid !== '' && !ALLOWED_WORLD_SET.has(rawWid)) return;

      const isWorldSwitch = rawWid !== p.worldId;
      if (!this.allowRate(client.sessionId, isWorldSwitch ? 'move_world' : 'move', isWorldSwitch ? 200 : 45)) {
        return;
      }

      const rawX = Number(data.x);
      const rawY = Number(data.y);
      const rawZ = Number(data.z);
      const rawRotY = Number(data.rotY);

      const safeX = Number.isFinite(rawX) ? rawX : p.x;
      const safeY = Number.isFinite(rawY) ? rawY : p.y;
      const safeZ = Number.isFinite(rawZ) ? rawZ : p.z;

      if (rawWid !== '') {
        p.x = clamp(safeX, -120, 120);
        p.y = clamp(safeY, -20, 160);
        p.z = clamp(safeZ, 2480, 2720);
      } else {
        p.x = clamp(safeX, -120, 120);
        p.y = clamp(safeY, -10, 150);
        p.z = clamp(safeZ, -120, 120);
      }

      p.worldId = rawWid;
      p.rotY = Number.isFinite(rawRotY) ? rawRotY : p.rotY;
      p.isMoving = Boolean(data.isMoving);
      p.isJumping = Boolean(data.isJumping);
      if (typeof data.mode === 'string' && ALLOWED_MODES.has(data.mode)) {
        p.mode = data.mode;
      }

      // If driver enters an adventure portal, eject any riders (and clear own riding link)
      if (rawWid !== '') {
        this.ejectRiders(client.sessionId);
        if (p.ridingDriverId) {
          p.ridingDriverId = '';
        }
      }
    });

    this.onMessage('avatar', (client, avatarJson: string) => {
      if (!this.allowRate(client.sessionId, 'avatar', 250)) return;
      const p = this.state.players.get(client.sessionId);
      if (!p || typeof avatarJson !== 'string' || Buffer.byteLength(avatarJson, 'utf8') > 1024) return;

      let parsed: Record<string, unknown>;
      try {
        const val = JSON.parse(avatarJson);
        if (!val || typeof val !== 'object' || Array.isArray(val)) return;
        parsed = val as Record<string, unknown>;
      } catch {
        return;
      }

      p.avatarJson = avatarJson;
      if (typeof parsed.name === 'string') {
        p.name = sanitizeName(parsed.name);
      }
      if (typeof parsed.roleTitle === 'string') {
        p.roleTitle = sanitizeRoleTitle(parsed.roleTitle);
      }

      const vehicle = typeof parsed.vehicle === 'string' ? parsed.vehicle : 'none';
      if (vehicle === 'none' || !MULTI_SEAT_CAPACITY[vehicle]) {
        this.ejectRiders(client.sessionId);
      }

      if (isValidPlotId(p.plotId)) {
        const plot = this.state.plots.get(String(p.plotId));
        if (plot && plot.ownerSessionId === client.sessionId && plot.ownerName !== p.name) {
          plot.ownerName = p.name;
        }
      }
    });

    this.onMessage('pet', (client, petJson: string) => {
      if (!this.allowRate(client.sessionId, 'pet', 250)) return;
      const p = this.state.players.get(client.sessionId);
      if (!p || typeof petJson !== 'string' || Buffer.byteLength(petJson, 'utf8') > 500) return;

      try {
        const val = JSON.parse(petJson);
        if (!val || typeof val !== 'object' || Array.isArray(val)) return;
      } catch {
        return;
      }

      p.petJson = petJson;
    });

    this.onMessage('emote', (client, emote: string) => {
      if (!this.allowRate(client.sessionId, 'emote', 700)) return;
      const p = this.state.players.get(client.sessionId);
      if (!p || typeof emote !== 'string' || !ALLOWED_EMOTES.has(emote)) return;
      p.emote = emote;
    });

    // Child-safe strict whitelist chat: only pre-approved phrase IDs accepted!
    this.onMessage('safe_chat', (client, phraseId: string) => {
      if (!this.allowRate(client.sessionId, 'safe_chat', 1200)) return;
      const p = this.state.players.get(client.sessionId);
      if (!p || typeof phraseId !== 'string' || !SAFE_PHRASE_MAP[phraseId]) return;
      p.chatText = SAFE_PHRASE_MAP[phraseId];
      p.chatTimestamp = Date.now();
    });

    this.onMessage('claim_plot', (client, data: ClaimPlotPayload) => {
      if (!this.allowRate(client.sessionId, 'claim_plot', 500)) return;
      const p = this.state.players.get(client.sessionId);
      if (!p) return;

      const requestedId = data && typeof data === 'object' ? data.plotId : undefined;
      const requestedStyle = data && typeof data === 'object' ? data.style : undefined;
      this.claimPlotForPlayer(p, requestedId, requestedStyle);
    });

    this.onMessage('update_plot', (client, data: UpdatePlotPayload) => {
      if (!this.allowRate(client.sessionId, 'update_plot', 400)) return;
      const p = this.state.players.get(client.sessionId);
      if (!p || !data || typeof data !== 'object' || !isValidPlotId(data.plotId)) return;

      const plot = this.state.plots.get(String(data.plotId));
      if (!plot || plot.ownerSessionId !== client.sessionId) return;

      if (typeof data.style === 'string' && ALLOWED_VILLA_SET.has(data.style)) {
        plot.style = data.style;
      }
      if (typeof data.locked === 'boolean') {
        plot.locked = data.locked;
      }
    });

    this.onMessage('ring_doorbell', (client, data: RingDoorbellPayload) => {
      if (!this.allowRate(client.sessionId, 'ring_doorbell', 2500)) return;
      const p = this.state.players.get(client.sessionId);
      if (!p || !data || typeof data !== 'object' || !isValidPlotId(data.plotId)) return;

      const plot = this.state.plots.get(String(data.plotId));
      if (!plot) return;

      const ev: DoorbellEvent = {
        plotId: data.plotId,
        ringerId: client.sessionId,
        ringerName: p.name,
        ownerSessionId: plot.ownerSessionId
      };
      this.broadcast('doorbell', ev);
    });

    this.onMessage('start_party', (client, data: StartPartyPayload) => {
      if (!this.allowRate(client.sessionId, 'start_party', 8000)) return;
      const p = this.state.players.get(client.sessionId);
      if (!p) return;

      let ownedPlotId: ValidPlotId | 0 = isValidPlotId(p.plotId) ? p.plotId : 0;
      if (!ownedPlotId) {
        const reqPlot = data && typeof data === 'object' ? data.plotId : undefined;
        ownedPlotId = this.claimPlotForPlayer(p, reqPlot);
      }
      if (!ownedPlotId) return;

      const plot = this.state.plots.get(String(ownedPlotId));
      if (!plot || plot.ownerSessionId !== client.sessionId) return;

      const customTitle = data && typeof data === 'object' ? sanitizePartyTitle(data.title) : '';
      const partyTitle = customTitle || `${p.name} Partisi!`;

      plot.partyActive = true;
      plot.partyTitle = partyTitle;

      this.clearPartyTimer(ownedPlotId);
      const timer = this.clock.setTimeout(() => {
        const currentPlot = this.state.plots.get(String(ownedPlotId));
        if (currentPlot && currentPlot.ownerSessionId === client.sessionId) {
          currentPlot.partyActive = false;
          currentPlot.partyTitle = '';
        }
        this.partyTimers.delete(ownedPlotId);
      }, PARTY_DURATION_MS);
      this.partyTimers.set(ownedPlotId, timer);

      const plotDef = TOWN_PLOTS[ownedPlotId - 1];
      const ev: PartyInviteEvent = {
        plotId: ownedPlotId,
        hostSessionId: client.sessionId,
        hostName: p.name,
        title: partyTitle,
        x: plotDef.frontDoorPos[0],
        y: plotDef.frontDoorPos[1],
        z: plotDef.frontDoorPos[2],
        expiresAt: Date.now() + PARTY_DURATION_MS
      };
      this.broadcast('party_invite', ev);
    });

    this.onMessage('ride_vehicle', (client, data: RideVehiclePayload) => {
      if (!this.allowRate(client.sessionId, 'ride_vehicle', 400)) return;
      const p = this.state.players.get(client.sessionId);
      if (!p || !data || typeof data !== 'object') return;

      const driverId = typeof data.driverId === 'string' ? data.driverId.trim() : '';
      if (driverId === '') {
        p.ridingDriverId = '';
        return;
      }

      if (driverId === client.sessionId) return;
      const driver = this.state.players.get(driverId);
      if (!driver) return;
      if (driver.worldId !== p.worldId) return;
      if (driver.ridingDriverId !== '') return;

      const driverVehicle = this.getPlayerVehicle(driver);
      const maxSeats = MULTI_SEAT_CAPACITY[driverVehicle] ?? 0;
      if (maxSeats <= 0) return;

      const dist = Math.hypot(p.x - driver.x, p.y - driver.y, p.z - driver.z);
      if (dist > 7.5) return;

      let occupiedSeats = 0;
      this.state.players.forEach((other, sid) => {
        if (sid !== client.sessionId && other.ridingDriverId === driverId) {
          occupiedSeats++;
        }
      });
      if (occupiedSeats >= maxSeats) return;

      this.ejectRiders(client.sessionId);
      p.ridingDriverId = driverId;
    });

    this.onMessage('rp_action', (client, data: RpActionPayload) => {
      if (!this.allowRate(client.sessionId, 'rp_action', 1500)) return;
      const p = this.state.players.get(client.sessionId);
      if (!p || !data || typeof data !== 'object') return;

      const action = data.action;
      if (!action || !Object.prototype.hasOwnProperty.call(RP_ACTION_ITEMS, action)) return;
      const allowedItems = RP_ACTION_ITEMS[action];
      if (!allowedItems.has(data.itemId)) return;

      const targetId = typeof data.targetSessionId === 'string' ? data.targetSessionId.trim() : '';
      let target: PlayerState | undefined;

      if (targetId !== '') {
        target = this.state.players.get(targetId);
        if (!target) return;
        if (target.worldId !== p.worldId) return;
        const dist = Math.hypot(p.x - target.x, p.y - target.y, p.z - target.z);
        if (dist > 12) return;
      } else if (action !== 'whistle') {
        // Non-AoE RP actions require a valid nearby target
        return;
      }

      const ev: RpActionEvent = {
        actorId: client.sessionId,
        actorName: p.name,
        targetId: target ? target.sessionId : '',
        targetName: target ? target.name : '',
        action,
        itemId: data.itemId,
        x: target ? target.x : p.x,
        y: target ? target.y : p.y,
        z: target ? target.z : p.z
      };
      this.broadcast('rp_action', ev);
    });

    this.onMessage('world_finish', (client, data: WorldFinishPayload) => {
      if (!this.allowRate(client.sessionId, 'world_finish', 3000)) return;
      const p = this.state.players.get(client.sessionId);
      if (!p || !data || typeof data !== 'object') return;
      if (typeof data.worldId !== 'string' || !ALLOWED_WORLD_SET.has(data.worldId)) return;

      const metricValue = Number(data.metricValue);
      if (!Number.isFinite(metricValue) || metricValue < 0) return;

      const lowerIsBetter = Boolean(data.lowerIsBetter);
      const metricText = sanitizeMetricText(data.metricText, metricValue);
      const worldId = data.worldId as AdventureWorldId;
      const now = Date.now();

      const existing = this.worldFinishes.get(worldId) ?? [];
      const recent = existing.filter((entry) => now - entry.ts <= PODIUM_WINDOW_MS);
      const currentEntry: PodiumEntry = {
        sessionId: client.sessionId,
        metricValue,
        lowerIsBetter,
        ts: now
      };
      recent.push(currentEntry);
      recent.sort((a, b) => {
        const diff = lowerIsBetter
          ? a.metricValue - b.metricValue
          : b.metricValue - a.metricValue;
        return diff !== 0 ? diff : a.ts - b.ts;
      });
      this.worldFinishes.set(worldId, recent);

      const rank = Math.max(1, recent.indexOf(currentEntry) + 1);

      let rec = this.state.worldRecords.get(worldId);
      let isRoomRecord = false;
      if (!rec) {
        rec = new WorldRecordState();
        rec.worldId = worldId;
        rec.bestMetric = metricValue;
        rec.bestLabel = metricText;
        rec.holderName = p.name;
        rec.lowerIsBetter = lowerIsBetter;
        this.state.worldRecords.set(worldId, rec);
        isRoomRecord = true;
      } else {
        const isBetter = lowerIsBetter
          ? metricValue < rec.bestMetric
          : metricValue > rec.bestMetric;
        if (isBetter) {
          rec.bestMetric = metricValue;
          rec.bestLabel = metricText;
          rec.holderName = p.name;
          rec.lowerIsBetter = lowerIsBetter;
          isRoomRecord = true;
        }
      }

      const ev: WorldFinishEvent = {
        worldId,
        sessionId: client.sessionId,
        playerName: p.name,
        rank,
        metricText,
        isRoomRecord
      };
      this.broadcast('world_finish', ev);
    });

    this.onMessage('set_env', (client, data: SetEnvPayload) => {
      if (!this.allowRate(client.sessionId, 'set_env', 4000)) return;
      const p = this.state.players.get(client.sessionId);
      if (!p || !data || typeof data !== 'object') return;

      let changed = false;
      if (data.weather && ALLOWED_WEATHERS.has(data.weather)) {
        this.state.weather = data.weather;
        changed = true;
      }
      if (data.timePreset && ALLOWED_TIME_PRESETS.has(data.timePreset)) {
        this.state.timePreset = data.timePreset;
        changed = true;
      }
      if (!changed) return;

      const ev: EnvChangedEvent = {
        actorId: client.sessionId,
        actorName: p.name,
        weather: this.state.weather as WeatherId,
        timePreset: this.state.timePreset as TimePreset
      };
      this.broadcast('env_changed', ev);
    });
  }

  onJoin(client: Client, options?: JoinOptions) {
    const p = new PlayerState();
    p.sessionId = client.sessionId;

    // Spawn on circular plaza fountain ring (r ∈ [5.0, 8.5]), rejecting corner flower-bed boxes
    let spawnX = 0;
    let spawnZ = 7.0;
    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 5.0 + Math.random() * 3.5;
      const cx = Math.cos(angle) * radius;
      const cz = Math.sin(angle) * radius;
      if (Math.abs(cx) > 5.2 && Math.abs(cz) > 5.2) continue;
      spawnX = cx;
      spawnZ = cz;
      break;
    }
    p.x = spawnX;
    p.y = 0;
    p.z = spawnZ;

    if (
      typeof options?.avatarJson === 'string' &&
      Buffer.byteLength(options.avatarJson, 'utf8') <= 1024
    ) {
      try {
        const parsed = JSON.parse(options.avatarJson) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          p.avatarJson = options.avatarJson;
          if (typeof parsed.name === 'string') {
            p.name = sanitizeName(parsed.name);
          }
          if (typeof parsed.roleTitle === 'string') {
            p.roleTitle = sanitizeRoleTitle(parsed.roleTitle);
          }
        }
      } catch {
        // Fallback to defaults
      }
    }

    if (
      typeof options?.petJson === 'string' &&
      Buffer.byteLength(options.petJson, 'utf8') <= 500
    ) {
      try {
        const parsed = JSON.parse(options.petJson);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          p.petJson = options.petJson;
        }
      } catch {
        // Ignore malformed petJson
      }
    }

    // Auto-claim first free plot 1..8
    const preferredStyle =
      typeof options?.villaStyle === 'string' && ALLOWED_VILLA_SET.has(options.villaStyle)
        ? options.villaStyle
        : 'gold';
    this.claimPlotForPlayer(p, 0, preferredStyle);

    this.lastSeenMap.set(client.sessionId, Date.now());
    this.state.players.set(client.sessionId, p);
    console.log(
      `[PikoHaven Hub:${this.state.roomCode}] Oyuncu katıldı: ${p.name} (${client.sessionId}) [Arsa #${p.plotId || '-'}]`
    );
  }

  onLeave(client: Client) {
    const p = this.state.players.get(client.sessionId);
    if (p && isValidPlotId(p.plotId)) {
      this.releasePlot(p.plotId, client.sessionId);
    }
    this.ejectRiders(client.sessionId);
    this.rateMap.delete(client.sessionId);
    this.lastSeenMap.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
    console.log(`[PikoHaven Hub:${this.state.roomCode}] Oyuncu ayrıldı: ${client.sessionId}`);
  }

  onDispose() {
    this.partyTimers.forEach((timer) => timer.clear());
    this.partyTimers.clear();
    this.rateMap.clear();
    this.lastSeenMap.clear();
    this.worldFinishes.clear();
  }
}

const PORT = Number(process.env.PORT) || 2567;
const HOST = process.env.HOST || '0.0.0.0';
const SERVER_STARTED_AT = Date.now();
const app = express();
app.use(cors());
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    game: 'PikoHaven RP Hub',
    uptimeSec: Math.round((Date.now() - SERVER_STARTED_AT) / 1000),
    version: '1.0.0'
  });
});

// Unified production hosting: serve built client/dist on the exact same domain & port!
const distCandidates = [
  path.resolve(__dirname, '../../../../client/dist'), // compiled server/dist/server/src/index.js
  path.resolve(__dirname, '../../../client/dist'),
  path.resolve(__dirname, '../../client/dist'), // tsx server/src/index.ts
  path.resolve(process.cwd(), 'client/dist'),
  path.resolve(process.cwd(), '../client/dist')
];
const clientDistDir = distCandidates.find((dir) => fs.existsSync(path.join(dir, 'index.html')));
if (clientDistDir) {
  app.use(express.static(clientDistDir, { maxAge: '1h', index: 'index.html' }));
}

const httpServer = http.createServer(app);
// Disable low-level WS ping termination (Render/Cloudflare proxies can drop raw ping/pong frames);
// application-level 'hb' heartbeat + 15s reaper above handles disconnects cleanly and reliably!
const gameServer = new Server({
  transport: new WebSocketTransport({
    server: httpServer,
    pingInterval: 0
  })
});

gameServer.define('piko_hub', HubRoom).filterBy(['roomCode']);

if (clientDistDir) {
  const indexHtml = path.join(clientDistDir, 'index.html');
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/matchmake') || req.path === '/health') return next();
    res.sendFile(indexHtml);
  });
}

httpServer.listen(PORT, HOST, () => {
  console.log(`🌟 PikoHaven RP Canlı Sunucu çalışıyor: http://${HOST}:${PORT}`);
  if (clientDistDir) {
    console.log(`📦 Web istemci yayında: ${clientDistDir}`);
  }
});

const shutdown = () => {
  void gameServer.gracefullyShutdown(false).finally(() => process.exit(0));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
