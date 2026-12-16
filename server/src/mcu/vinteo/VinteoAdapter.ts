// Maps the vendor-neutral McuAdapter interface onto the Vinteo VCS API.
import { McuAdapter, DEFAULT_CAPABILITIES } from '../McuAdapter.ts';
import { VinteoClient, type VinteoClientOptions } from './VinteoClient.ts';

const POSITIONS = 150;

export class VinteoAdapter extends McuAdapter {
  client: VinteoClient;
  autoCellValue: string;

  constructor(clientOrOptions: VinteoClient | VinteoClientOptions, { autoCellValue = 'auto' } = {}) {
    super();
    this.client = clientOrOptions instanceof VinteoClient ? clientOrOptions : new VinteoClient(clientOrOptions);
    this.autoCellValue = autoCellValue;
  }

  get vendor() { return 'vinteo'; }

  get capabilities() {
    return {
      ...DEFAULT_CAPABILITIES,
      cellAssignment: true,
      personalLayout: true,
      moveParticipant: true,
      recording: true,
      webcast: true,
      screenMessage: true,
      lecturerMode: true,
      webhooks: true,
    };
  }

  async getVersion() {
    const { data } = await this.client.v1('GET', '/version');
    return data?.version ?? data;
  }

  async listConferences({ limit = 100, offset = 0, search, filter }: any = {}) {
    const { data, total } = await this.client.v1('GET', '/conferences', { query: { limit, offset, search, filter } });
    const rows = pickArray(data, 'conferences');
    return { items: rows.map(mapConference), total: total ?? rows.length };
  }

  async getConference(id: string) {
    const { data } = await this.client.v1('GET', `/conference/${enc(id)}`);
    return mapConference(data?.conference ?? data);
  }

  async createConference({ name, layout, ...rest }: any = {}) {
    const body: any = { description: name, ...rest };
    if (layout != null) body.mosaic = String(layout);
    const { data } = await this.client.v1('POST', '/conferences', { body });
    return mapConference(data?.conference ?? data);
  }

  async updateConference(id: string, { name, layout, ...rest }: any = {}) {
    const body: any = { ...rest };
    if (name != null) body.description = name;
    if (layout != null) body.mosaic = String(layout);
    const { data } = await this.client.v1('PATCH', `/conference/${enc(id)}`, { body });
    return mapConference(data?.conference ?? data);
  }

  async deleteConference(id: string) {
    await this.client.v1('DELETE', `/conference/${enc(id)}`);
  }

  async startConference(id: string) { await this.#confAction('/start_conference', id); }
  async stopConference(id: string) { await this.#confAction('/stop_conference', id); }

  async listParticipants(confId: string, { limit = 500, offset = 0, search, filter }: any = {}) {
    const { data, total } = await this.client.v1('GET', `/participants/${enc(confId)}`, { query: { limit, offset, search, filter } });
    const rows = pickArray(data, 'participants');
    return { items: rows.map(mapParticipant), total: total ?? num(data?.total) ?? rows.length };
  }

  async listAllParticipants(confId: string, { pageSize = 500, maxTotal = 5000 } = {}) {
    const first = await this.listParticipants(confId, { limit: pageSize, offset: 0 });
    const items = [...first.items];
    const total = Math.min(Number.isFinite(first.total) ? first.total : items.length, maxTotal);
    let offset = items.length;
    while (items.length < total && first.items.length > 0) {
      const page = await this.listParticipants(confId, { limit: pageSize, offset });
      if (!page.items.length) break;
      items.push(...page.items);
      offset += page.items.length;
    }
    return { items, total: Math.max(Number.isFinite(first.total) ? first.total : 0, items.length) };
  }

  async getParticipant(confId: string, participantId: string) {
    const { data } = await this.client.v1('GET', `/participant/${enc(confId)}/${enc(participantId)}`);
    return mapParticipant(data?.participant ?? data);
  }

  async addParticipants(confId: string, numbers: string | string[]) {
    const list = (Array.isArray(numbers) ? numbers : [numbers]).map(String);
    if (!list.length) return;
    await this.client.v1('POST', '/participants', {
      body: { conference: confNum(confId), participants: list.map((n) => ({ number: n })) },
    });
  }

  async removeParticipants(confId: string, ids: string | string[]) {
    const removed: string[] = [];
    const notFound: string[] = [];
    for (const rawId of (Array.isArray(ids) ? ids : [ids])) {
      const id = String(rawId);
      try {
        await this.client.v1('DELETE', `/participant/${enc(confId)}/${enc(id)}`);
        removed.push(id);
      } catch (e: any) {
        if (e?.httpStatus === 404 && id.includes('/')) {
          const segs = id.split('/');
          if (segs.every((s) => s !== '' && s !== '.' && s !== '..')) {
            try {
              await this.client.v1('DELETE', `/participant/${enc(confId)}/${segs.map(enc).join('/')}`);
              removed.push(id);
              continue;
            } catch (e2: any) {
              if (e2?.httpStatus === 404) {
                notFound.push(id);
                continue;
              }
              throw e2;
            }
          }
        }
        if (e?.httpStatus === 404) {
          notFound.push(id);
          continue;
        }
        throw e;
      }
    }
    return { removed, notFound };
  }

  async dialOut(confId: string, participantIds: string[]) { await this.#bulk('/call', confId, participantIds); }

  async dialAddress(confId: string, address: string, { protocol = 'SIP', resolution, bandwidthKbps, fps }: any = {}) {
    await this.client.v1('POST', '/fast_call', {
      body: clean({ conference: confNum(confId), number: String(address), type: protocol, resolution, speed: bandwidthKbps, fps }),
    });
  }

  async disconnect(confId: string, participantIds: string[]) { await this.#bulk('/disconnect', confId, participantIds); }
  async setMic(confId: string, ids: string[], enabled: boolean) { await this.#bulk(enabled ? '/enable_mic' : '/disable_mic', confId, ids); }
  async setCamera(confId: string, ids: string[], enabled: boolean) { await this.#bulk(enabled ? '/enable_camera' : '/disable_camera', confId, ids); }
  async setAudioOut(confId: string, ids: string[], enabled: boolean) { await this.#bulk(enabled ? '/enable_audio' : '/disable_audio', confId, ids); }
  async setVideoOut(confId: string, ids: string[], enabled: boolean) { await this.#bulk(enabled ? '/enable_video' : '/disable_video', confId, ids); }

  async moveParticipants(toConfId: string, moves: any[], { addAsParticipants, saveSettings }: any = {}) {
    await this.client.v1('POST', '/move', {
      body: clean({
        conference: confNum(toConfId),
        participants: moves.map((m) => ({ from: confNum(m.fromConfId), participant: String(m.participantId) })),
        addAsParticipants, saveSettings,
      }),
    });
  }

  async fetchSnapshot(confId: string, participantId: string, { direction = 'in' } = {}) {
    const ts = Math.floor(Date.now() / 1000);
    return this.client.binary(`/conferences/screenShot/${enc(confId)}/${enc(participantId)}/${direction}?${ts}.jpg`);
  }

  async showCaption(confId: string, participantId: string) {
    await this.client.v1('POST', '/show_titer', { body: { conference: confNum(confId), participant: String(participantId) } });
  }

  async getLayout(confId: string) {
    const { data } = await this.client.v1('GET', `/layout/${enc(confId)}`);
    return this.#mapLayout(data?.layout ?? data);
  }

  async setLayout(confId: string, { layout, cells = [], lecturerFlags, preset }: any = {}) {
    if (layout == null) throw new Error('setLayout: layout (Vinteo mosaic code) is required');
    await this.client.v1('POST', `/layout/${enc(confId)}`, {
      body: clean({ mosaic: String(layout), positions: this.#positions(cells), positionsCanBecomeLecturer: lecturerFlags, preset }),
    });
  }

  async getPersonalLayout(confId: string, participantId: string) {
    const { data } = await this.client.v1('GET', `/layout/${enc(confId)}/${enc(participantId)}`);
    return this.#mapLayout(data?.layout ?? data);
  }

  async setPersonalLayout(confId: string, participantId: string, { layout, cells = [], lecturerFlags, hideSelf }: any = {}) {
    if (layout == null) throw new Error('setPersonalLayout: layout (Vinteo mosaic code) is required');
    await this.client.v1('POST', `/layout/${enc(confId)}/${enc(participantId)}`, {
      body: clean({ mosaic: String(layout), positions: this.#positions(cells), positionsCanBecomeLecturer: lecturerFlags, dontShowYourself: hideSelf }),
    });
  }

  async placeInCell(confId: string, cellIndex: number, source: any, { keepOtherCells = false } = {}) {
    if (!Number.isInteger(cellIndex) || cellIndex < 0) throw new Error('placeInCell: cellIndex must be a non-negative integer');
    let participantId: string;
    let dialed = false;

    if (source?.kind === 'participant') {
      participantId = String(source.id);
    } else if (source?.kind === 'account') {
      participantId = String(source.number);
      const { items } = await this.listAllParticipants(confId);
      const existing = items.find((p) => p.id === participantId);
      if (!existing) {
        await this.client.v1('POST', '/participants', { body: { conference: confNum(confId), participants: [{ number: participantId }] } });
      }
      if (!existing?.online) { await this.dialOut(confId, [participantId]); dialed = true; }
    } else if (source?.kind === 'address') {
      const rawAddr = String(source.address).trim();
      const proto = source.protocol === 'H323' || source.protocol === 'H.323' ? 'H323' : 'SIP';
      await this.dialAddress(confId, rawAddr, { protocol: proto, bandwidthKbps: source.bandwidthKbps });
      dialed = true;
      const prefixed = /^(?:SIP|H323)\//i.test(rawAddr) ? rawAddr : `${proto}/${rawAddr}`;
      const { items } = await this.listAllParticipants(confId).catch(() => ({ items: [] as any[] }));
      const matched = items.find((p) => p.id === rawAddr || p.id === prefixed);
      participantId = matched ? String(matched.id) : prefixed;
    } else {
      throw new Error('placeInCell: source.kind must be participant, account or address');
    }

    const current = await this.getLayout(confId);
    if (current.layout == null) throw new Error(`placeInCell: conference ${confId} has no mosaic set`);
    const cells = keepOtherCells ? [...current.cells] : current.cells.map((c: any) => (c === participantId ? null : c));
    while (cells.length <= cellIndex) cells.push(null);
    cells[cellIndex] = participantId;

    const layout = { layout: current.layout, cells, lecturerFlags: current.lecturerFlags };
    try {
      await this.setLayout(confId, layout);
    } catch (e) {
      if (!dialed) throw e;
    }
    return { participantId, dialed, layout };
  }

  async clearCell(confId: string, cellIndex: number) {
    if (!Number.isInteger(cellIndex) || cellIndex < 0) return;
    const current = await this.getLayout(confId);
    if (current.layout == null) return;
    const cells = [...current.cells];
    if (cellIndex < cells.length) cells[cellIndex] = null;
    await this.setLayout(confId, { layout: current.layout, cells, lecturerFlags: current.lecturerFlags });
  }

  async clearAllCells(confId: string) {
    const current = await this.getLayout(confId);
    if (current.layout == null) return;
    await this.setLayout(confId, {
      layout: current.layout,
      cells: current.cells.map(() => null),
      lecturerFlags: current.lecturerFlags,
    });
  }

  async setMosaic(confId: string, layout: string) {
    await this.client.v1('POST', '/mosaic', { body: { conference: confNum(confId), mosaic: String(layout) } });
  }

  async setLecturer(confId: string, participantId: string, on = true) {
    await this.client.v1('POST', on ? '/appoint_lecturer' : '/disappoint_lecturer', {
      body: { conference: confNum(confId), participant: String(participantId) },
    });
  }

  async setLecturerMode(confId: string, on: boolean) {
    await this.#confAction(on ? '/enable_lecturer_mode' : '/disable_lecturer_mode', confId);
  }

  async setRecording(confId: string, on: boolean) { await this.#confAction(on ? '/start_recording' : '/stop_recording', confId); }
  async setWebcast(confId: string, on: boolean) { await this.#confAction(on ? '/enable_webcast' : '/disable_webcast', confId); }
  async setPresentation(confId: string, on: boolean) { await this.#confAction(on ? '/enable_presentation' : '/disable_presentation', confId); }

  async listRecordings({ from, to, limit = 100, offset = 0, search }: any = {}) {
    const { data, total } = await this.client.v1('GET', '/records', { query: { from, to, limit, offset, search } });
    const rows = pickArray(data, 'records');
    return { items: rows, total: total ?? rows.length };
  }

  async deleteRecording(id: string) { await this.client.v1('DELETE', `/record/${enc(id)}`); }

  async getLicenses() {
    const { data } = await this.client.v2('GET', '/system/licenses');
    return data;
  }

  async listCdr({ from, to, search = '', limit = 50, offset = 0 }: any = {}) {
    const { data } = await this.client.v2('GET', '/cdr/records', { query: { from, to, search, limit, offset } });
    return data;
  }

  async admitPurgatory(confId: string, pid: string) {
    const { data } = await this.client.v2('POST', `/conferences/${enc(confId)}/connections/${enc(pid)}`);
    return data;
  }

  async rejectPurgatory(confId: string, pid: string) {
    const { data } = await this.client.v2('DELETE', `/conferences/${enc(confId)}/connections/${enc(pid)}`);
    return data;
  }

  async modifySpectators(confId: string, body: any) {
    const { data } = await this.client.v2('PATCH', `/spectators/${enc(confId)}`, { body });
    return data;
  }

  async sendScreenMessage(confId: string, text: string, { participantIds, ...style }: any = {}) {
    const base = clean({ conference: confNum(confId), message: String(text), participants: participantIds?.map(String) });
    const styled = clean({ ...base, ...style });
    try {
      await this.client.v1('POST', '/message', { body: styled });
    } catch (e: any) {
      if ((e?.httpStatus === 400 || e?.httpStatus === 422) && Object.keys(styled).length > Object.keys(base).length) {
        await this.client.v1('POST', '/message', { body: base });
        return;
      }
      throw e;
    }
  }

  async listAccounts({ limit = 1000, offset = 0, search }: any = {}) {
    const { data, total } = await this.client.v1('GET', '/accounts', { query: { limit, offset, search } });
    const rows = pickArray(data, 'accounts');
    return {
      items: rows.map((a: any) => ({
        number: String(a.number),
        name: a.description || String(a.number),
        protocol: a.type ?? null,
        email: a.email || null,
        source: a.source ?? null,
        ldapInfo: a.ldapInfo || null,
        groups: a.groups ?? [],
        status: a.status ?? null,
        online: a.status === 'online' || a.status === 1 || a.online === true,
      })),
      total: total ?? rows.length,
    };
  }

  async #confAction(path: string, confId: string) {
    await this.client.v1('POST', path, { body: { conference: confNum(confId) } });
  }

  async #bulk(path: string, confId: string, participantIds: string | string[]) {
    const ids = (Array.isArray(participantIds) ? participantIds : [participantIds]).map(String);
    if (ids.length === 0) return;
    await this.client.v1('POST', path, { body: { conference: confNum(confId), participants: ids } });
  }

  #positions(cells: Array<string | null>) {
    const out = cells.map((c) => (c == null ? this.autoCellValue : String(c)));
    while (out.length < POSITIONS) out.push(this.autoCellValue);
    return out;
  }

  #mapLayout(raw: any) {
    const positions = Array.isArray(raw?.positions) ? raw.positions : [];
    const rawOnScreen = Array.isArray(raw?.nowOnScreen?.positions)
      ? raw.nowOnScreen.positions
      : Array.isArray(raw?.nowOnScreen)
        ? raw.nowOnScreen
        : [];
    const normSlot = (p: any): string | null => {
      const v = typeof p === 'object' && p !== null ? (p.participant ?? p.number ?? p.id) : p;
      return v == null || v === '' || v === this.autoCellValue ? null : String(v);
    };
    const normOnScreenSlot = (p: any): string | null => {
      const rawVal = normSlot(p);
      if (!rawVal) return null;
      const bracket = /\[([^\]]*)\]\s*$/.exec(rawVal);
      if (bracket) {
        const inside = bracket[1].trim();
        return inside && inside !== this.autoCellValue ? inside : null;
      }
      return rawVal;
    };
    return {
      layout: raw?.mosaic != null ? String(raw.mosaic) : null,
      cells: positions.map(normSlot),
      lecturerFlags: Array.isArray(raw?.positionsCanBecomeLecturer) ? raw.positionsCanBecomeLecturer : undefined,
      onScreen: rawOnScreen.length ? rawOnScreen.map(normOnScreenSlot) : null,
      raw,
    };
  }
}

export function mapConference(c: any = {}) {
  const onlineCount = num(c.participants?.online) ?? 0;
  const totalCount = num(c.participants?.total) ?? 0;
  return {
    id: String(c.number ?? c.id ?? ''),
    number: String(c.number ?? c.id ?? ''),
    name: c.description ?? '',
    active: toBool(c.active),
    locked: toBool(c.locked ?? c.settings?.locked),
    recording: toBool(c.recording),
    webcast: toBool(c.webcast),
    presentation: toBool(c.presentation),
    lecturerMode: toBool(c.lecturerMode),
    layout: c.settings?.mosaic != null ? String(c.settings.mosaic) : (c.mosaic != null ? String(c.mosaic) : null),
    pin: c.settings?.pin ?? c.pin ?? null,
    audioChannels: num(c.audioChannels ?? c.settings?.audioChannels) ?? undefined,
    maxBandwidthTx: num(c.maxBandwidthTx ?? c.settings?.maxBandwidthTx) ?? undefined,
    maxBandwidthRx: num(c.maxBandwidthRx ?? c.settings?.maxBandwidthRx) ?? undefined,
    imageOverlay: c.imageOverlay ?? c.settings?.imageOverlay ?? undefined,
    participantsTotal: totalCount,
    participantsOnline: onlineCount,
    onlineCount,
    totalCount,
    raw: c,
  };
}

export function mapParticipant(p: any = {}) {
  const prm = p.params || {};
  const hasStats = Object.keys(prm).length > 0;
  const has = (v: any) => v != null && !/^(0x0|-|none|)$/i.test(String(v).trim());
  const presenting = toBool(p.isOnline) && (has(prm.txH239Resolution) || (num(prm.txH239Bitrate) || 0) > 0);
  const micOn = toBool(prm.mic, true);
  const speaking =
    toBool(p.isOnline) &&
    micOn &&
    (toBool(p.isLead) ||
      toBool(p.isSpeaking) ||
      toBool(p.speaking) ||
      toBool(p.activeSpeaker) ||
      toBool(prm.isSpeaking) ||
      toBool(prm.speaking) ||
      toBool(prm.activeSpeaker) ||
      toBool(prm.voiceActivity) ||
      (num(prm.vad) ?? 0) > 0);
  const onlineDur = num(prm.onlineDuration);
  const durationMin = num(prm.duration);
  const durationSec =
    onlineDur != null && onlineDur >= 0
      ? Math.round(onlineDur)
      : durationMin != null
        ? Math.round(durationMin * 60)
        : null;
  return {
    id: String(p.number ?? p.id ?? ''),
    name: p.displayName || p.watermark || String(p.number ?? ''),
    protocol: p.type ?? null,
    online: toBool(p.isOnline),
    duration: durationSec,
    speaking,
    media: {
      mic: micOn,
      camera: toBool(prm.camera, true),
      audioOut: toBool(prm.audio, true),
      videoOut: toBool(prm.video, true),
    },
    isLecturer: toBool(p.isLecturer ?? p.lecturer ?? prm.isLecturer),
    isModerator: toBool(p.isModerator ?? p.moderator ?? prm.isModerator),
    isAnonymous: toBool(p.isAnonymous),
    requestingFloor: toBool(p.requestWord),
    spectator: toBool(prm.spectator),
    clientType: p.clientType ?? null,
    presenting,
    screenshots: Array.isArray(p.shots) ? p.shots : [],
    stats: hasStats ? {
      txBitrate: num(prm.txBitrate),
      rxBitrate: num(prm.rxBitrate),
      txResolution: prm.txResolution ?? null,
      rxResolution: prm.rxResolution ?? null,
      videoRx: prm.rxResolution ?? null,
      videoTx: prm.txResolution ?? null,
      txFPS: num(prm.txFPS),
      rxFPS: num(prm.rxFPS),
      fps: num(prm.rxFPS) ?? num(prm.txFPS),
      durationSec,
      rxLossPct: pct(prm.rxLostPercent),
      txLossPct: pct(prm.txLostPercent),
      jitterBuffer: prm.jBLen ?? null,
      content: presenting ? { resolution: has(prm.txH239Resolution) ? String(prm.txH239Resolution) : null, bitrate: num(prm.txH239Bitrate), fps: num(prm.txH239FPS), codec: has(prm.txH239Codec ?? prm.rxH239Codec) ? (prm.txH239Codec ?? prm.rxH239Codec) : null } : null,
    } : null,
    raw: p,
  };
}

function pickArray(data: any, key: string): any[] {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data[key])) return data[key];
  return [];
}

function toBool(v: any, dflt = false): boolean {
  if (v === undefined || v === null) return dflt;
  if (typeof v === 'string') return v === '1' || v.toLowerCase() === 'true' || v.toLowerCase() === 'on';
  return Boolean(v);
}

function pct(v: any): number | null {
  if (v == null || v === '') return null;
  const n = parseFloat(String(v).replace('%', ''));
  return Number.isFinite(n) ? n : null;
}

function num(v: any): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function confNum(id: string | number): string | number {
  const n = Number(id);
  return Number.isInteger(n) && String(n) === String(id).trim() ? n : String(id);
}

function enc(v: string | number): string { return encodeURIComponent(String(v)); }

function clean(o: Record<string, any>): Record<string, any> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
}
