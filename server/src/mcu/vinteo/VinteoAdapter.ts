// Maps the vendor-neutral McuAdapter interface onto the Vinteo 2.42.4 VCS REST API (v1 + v2).
import { McuAdapter, DEFAULT_CAPABILITIES } from '../McuAdapter.ts';
import { VinteoApiError, VinteoClient, type VinteoClientOptions } from './VinteoClient.ts';

const POSITIONS = 150;

const SAFE_SNAPSHOT_SVG = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">` +
    `<rect width="320" height="180" fill="#0f172a"/>` +
    `<rect x="12" y="12" width="296" height="156" rx="6" fill="#1e293b" stroke="#334155"/>` +
    `<text x="160" y="88" text-anchor="middle" fill="#cbd5e1" font-family="sans-serif" font-size="13" font-weight="600">Snapshot không khả dụng</text>` +
    `<text x="160" y="108" text-anchor="middle" fill="#64748b" font-family="sans-serif" font-size="11">MCU / Proxy chưa bật /conferences/screenShot</text>` +
    `</svg>`,
  'utf8'
);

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
      screenMessage: true,
      lecturerMode: true,
      webhooks: true,
    };
  }

  async getVersion() {
    const { data } = await this.client.v1('GET', '/version');
    return data?.version ?? data;
  }

  // ---------- Conferences ----------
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
    // Strip legacy non-2.42.4 fields if accidentally passed
    const {
      locked: _legacyLocked,
      audioChannels: _legacyAudioCh,
      maxBandwidthTx: _legacyTx,
      maxBandwidthRx: _legacyRx,
      imageOverlay: _legacyOverlay,
      ...validRest
    } = rest;
    const body: any = clean(validRest);
    if (name != null) body.description = name;
    if (layout != null) body.mosaic = String(layout);
    const { data } = await this.client.v1('PATCH', `/conference/${enc(id)}`, { body });
    return mapConference(data?.conference ?? data);
  }

  async deleteConference(id: string) {
    await this.client.v1('DELETE', `/conference/${enc(id)}`);
  }

  // Vinteo 2.42.4 v1 conference string actions (preserve leading zeros)
  async startConference(id: string) { await this.#confAction('/start_conference', id); }
  async stopConference(id: string) { await this.#confAction('/stop_conference', id); }

  async generatePin() {
    const { data } = await this.client.v2('GET', '/conferences/pin');
    const pin = typeof data === 'string' || typeof data === 'number' ? String(data) : String(data?.pin ?? '');
    return { pin };
  }

  // ---------- Room Audio Channels (v2) ----------
  async getConferenceAudioChannels(confId: string) {
    const { data } = await this.client.v2('GET', `/conference/${enc(confId)}/audioChannels`);
    return {
      enabled: toBool(data?.enabled, Array.isArray(data?.channels) && data.channels.length > 0),
      channels: Array.isArray(data?.channels) ? data.channels : Array.isArray(data) ? data : [],
    };
  }

  async updateConferenceAudioChannels(confId: string, body: any) {
    const { data } = await this.client.v2('PATCH', `/conference/${enc(confId)}/audioChannels`, { body });
    return {
      enabled: toBool(data?.enabled ?? body?.enabled),
      channels: Array.isArray(data?.channels) ? data.channels : Array.isArray(body?.channels) ? body.channels : [],
    };
  }

  // ---------- Participants ----------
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
      body: { conference: confStr(confId), participants: list.map((n) => ({ number: n })) },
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
      body: clean({ conference: confStr(confId), number: String(address), type: protocol, resolution, speed: bandwidthKbps, fps }),
    });
  }

  async disconnect(confId: string, participantIds: string[]) { await this.#bulk('/disconnect', confId, participantIds); }
  async setMic(confId: string, ids: string[], enabled: boolean) { await this.#bulk(enabled ? '/enable_mic' : '/disable_mic', confId, ids); }
  async setCamera(confId: string, ids: string[], enabled: boolean) { await this.#bulk(enabled ? '/enable_camera' : '/disable_camera', confId, ids); }
  async setAudioOut(confId: string, ids: string[], enabled: boolean) { await this.#bulk(enabled ? '/enable_audio' : '/disable_audio', confId, ids); }
  async setVideoOut(confId: string, ids: string[], enabled: boolean) { await this.#bulk(enabled ? '/enable_video' : '/disable_video', confId, ids); }

  /**
   * Native Vinteo 2.42.4 mute-guests: uses `notLecturer: true` on POST /api/v1/disable_mic
   * and falls back to `listAllParticipants` when unmuting or if server rejects notLecturer.
   */
  async muteGuests(confId: string, on: boolean) {
    if (on) {
      try {
        await this.client.v1('POST', '/disable_mic', {
          body: { conference: confStr(confId), notLecturer: true },
        });
        return { ok: true, mode: 'native-notLecturer' };
      } catch (e: any) {
        if (e?.httpStatus !== 400 && e?.httpStatus !== 422) throw e;
      }
    }
    const { items } = await this.listAllParticipants(confId);
    const guests = items
      .filter((p) => p.online && !p.isModerator && !p.isLecturer)
      .map((p) => String(p.id));
    if (guests.length > 0) await this.setMic(confId, guests, !on);
    return { ok: true, count: guests.length };
  }

  async stopParticipantPresentation(confId: string, participantId: string) {
    await this.client.v2('DELETE', `/conferences/${enc(confId)}/connections/${enc(participantId)}/presentation`);
  }

  async showParticipants(confId: string, ids: string[]) {
    await this.#bulk('/participants/show', confId, ids);
  }

  async hideParticipants(confId: string, ids: string[]) {
    await this.#bulk('/participants/hide', confId, ids);
  }

  async getParticipantSettings(confId: string, participantId: string) {
    const { data } = await this.client.v1('GET', `/participant/${enc(confId)}/${enc(participantId)}/settings`);
    return data?.settings ?? data ?? {};
  }

  async updateParticipantSettings(confId: string, participantId: string, patch: any) {
    const body = clean({
      txBandwidth: patch?.txBandwidth != null ? Number(patch.txBandwidth) : undefined,
      rxBandwidth: patch?.rxBandwidth != null ? Number(patch.rxBandwidth) : undefined,
      txResolution: patch?.txResolution,
      rxResolution: patch?.rxResolution,
      txFPS: patch?.txFPS != null ? Number(patch.txFPS) : undefined,
      rxFPS: patch?.rxFPS != null ? Number(patch.rxFPS) : undefined,
      inVolume: patch?.inVolume != null ? Number(patch.inVolume) : undefined,
      outVolume: patch?.outVolume != null ? Number(patch.outVolume) : undefined,
    });
    const { data } = await this.client.v1('PATCH', `/participant/${enc(confId)}/${enc(participantId)}/settings`, { body });
    return data?.settings ?? data ?? body;
  }

  async updateParticipantWatermark(confId: string, participantId: string, watermark: string) {
    const { data } = await this.client.v1('PATCH', `/watermark/${enc(confId)}/${enc(participantId)}`, {
      body: { watermark: String(watermark) },
    });
    return data ?? { ok: true, watermark };
  }

  async approveFloorRequest(confId: string, participantId: string) {
    try {
      await this.client.v2('PUT', `/conferences/${enc(confId)}/participations/${enc(participantId)}`, {
        body: {},
      });
    } catch (e: any) {
      if (e?.httpStatus !== 400 && e?.httpStatus !== 404 && e?.httpStatus !== 405 && e?.httpStatus !== 422) {
        throw e;
      }
    }
    return { ok: true, approved: participantId };
  }

  async dismissFloorRequests(confId: string, participantIds: string[]) {
    for (const rawId of participantIds) {
      const pid = String(rawId ?? '').trim();
      if (!pid) continue;
      try {
        await this.client.v2('DELETE', `/conferences/${enc(confId)}/participations/${enc(pid)}`);
      } catch (e: any) {
        if (e?.httpStatus !== 400 && e?.httpStatus !== 404 && e?.httpStatus !== 405 && e?.httpStatus !== 422) {
          throw e;
        }
      }
    }
    return { ok: true, dismissed: participantIds };
  }

  async showCaption(confId: string, participantId: string, opts: { text?: string; duration?: number } = {}) {
    await this.client.v1('POST', '/show_titer', {
      body: clean({
        conference: confStr(confId),
        participant: String(participantId),
        text: opts.text,
        duration: opts.duration,
      }),
    });
  }

  async showParticipantStatusBar(confId: string, participantId: string, body: any = {}) {
    const { data } = await this.client.v2('POST', `/conferences/${enc(confId)}/participants/${enc(participantId)}/status-bar`, {
      body,
    });
    return data ?? { ok: true };
  }

  async getParticipantAudioChannels(confId: string, participantId: string) {
    const { data } = await this.client.v2('GET', `/conference/${enc(confId)}/participant/${enc(participantId)}/audioChannels`);
    return data ?? {};
  }

  async updateParticipantAudioChannels(confId: string, participantId: string, body: any) {
    const { data } = await this.client.v2('PATCH', `/conference/${enc(confId)}/participant/${enc(participantId)}/audioChannels`, {
      body,
    });
    return data ?? body;
  }

  async moveParticipants(toConfId: string, moves: any[], { addAsParticipants, saveSettings }: any = {}) {
    await this.client.v1('POST', '/move', {
      body: clean({
        conference: confStr(toConfId),
        participants: moves.map((m) => ({ from: confStr(m.fromConfId), participant: String(m.participantId) })),
        addAsParticipants, saveSettings,
      }),
    });
  }

  async fetchSnapshot(confId: string, participantId: string, { direction = 'in' } = {}) {
    const dir = direction === 'out' ? 'out' : 'in';
    const ts = Math.floor(Date.now() / 1000);
    try {
      const bin = await this.client.binary(`/conferences/screenShot/${enc(confId)}/${enc(participantId)}/${dir}?${ts}.jpg`);
      if (bin?.buffer && bin.buffer.length > 0) return bin;
    } catch {
      // Safe SVG fallback when reverse proxy does not expose /conferences/screenShot/*
    }
    return { contentType: 'image/svg+xml; charset=utf-8', buffer: SAFE_SNAPSHOT_SVG };
  }

  // ---------- Layouts ----------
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
    const mapped = this.#mapLayout(data?.layout ?? data);
    return {
      ...mapped,
      hideSelf: toBool(data?.layout?.dontShowYourself ?? data?.dontShowYourself),
    };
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
        await this.client.v1('POST', '/participants', { body: { conference: confStr(confId), participants: [{ number: participantId }] } });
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
    await this.client.v1('POST', '/mosaic', { body: { conference: confStr(confId), mosaic: String(layout) } });
  }

  async setLecturer(confId: string, participantId: string, on = true) {
    await this.client.v1('POST', on ? '/appoint_lecturer' : '/disappoint_lecturer', {
      body: { conference: confStr(confId), participant: String(participantId) },
    });
  }

  async setLecturerMode(confId: string, on: boolean) {
    await this.#confAction(on ? '/enable_lecturer_mode' : '/disable_lecturer_mode', confId);
  }

  async setRecording(confId: string, on: boolean) { await this.#confAction(on ? '/start_recording' : '/stop_recording', confId); }
  async setPresentation(confId: string, on: boolean) { await this.#confAction(on ? '/enable_presentation' : '/disable_presentation', confId); }

  // ---------- Recording Config, Bulk Delete, Thumbnails, Conversions & Protocols ----------
  async getRecordingConfig(confId: string) {
    const { data } = await this.client.v1('GET', `/recording/${enc(confId)}`);
    return data?.recording ?? data ?? {};
  }

  async updateRecordingConfig(confId: string, body: any) {
    const { data } = await this.client.v1('PATCH', `/recording/${enc(confId)}`, { body });
    return data?.recording ?? data ?? body;
  }

  async listRecordings({ from, to, limit = 100, offset = 0, search }: any = {}) {
    const { data, total } = await this.client.v1('GET', '/records', { query: { from, to, limit, offset, search } });
    const rows = pickArray(data, 'records');
    return { items: rows, total: total ?? rows.length };
  }

  async getRecording(id: string) {
    const { data } = await this.client.v2('GET', `/recordings/${enc(id)}`);
    return data?.recording ?? data ?? null;
  }

  async resolveRecordingDownloadPath(id: string): Promise<string> {
    const fallback = `/api/v2/recordings/downloadSource/${enc(id)}`;
    try {
      const rec = await this.getRecording(id);
      if (rec && typeof rec === 'object') {
        const direct = rec.downloadLink ?? rec.link;
        if (typeof direct === 'string' && direct.trim() !== '') {
          const trimmed = direct.trim();
          return /^https?:\/\//i.test(trimmed) || trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
        }
        if (rec.downloadLink === null && rec.link === null) {
          throw new VinteoApiError('Tệp ghi hình không còn tồn tại trên máy chủ Vinteo MCU', {
            httpStatus: 404,
            method: 'GET',
            path: `/api/v2/recordings/${enc(id)}`,
          });
        }
      }
    } catch (e: any) {
      if (e instanceof VinteoApiError && e.httpStatus === 404 && /không còn tồn tại/.test(e.message)) {
        throw e;
      }
      // Older firmware or endpoints without GET /api/v2/recordings/{id}: fall back to downloadSource
    }
    return fallback;
  }

  async deleteRecording(id: string) { await this.client.v1('DELETE', `/record/${enc(id)}`); }

  async bulkDeleteRecordings(ids: string[]) {
    const recordings = ids
      .map((raw) => String(raw).trim())
      .filter(Boolean)
      .map((s) => (/^\d+$/.test(s) ? Number(s) : s));
    const { data } = await this.client.v2('POST', '/recordings/bulkDelete', { body: { recordings } });
    return data ?? { ok: true, deleted: recordings.length };
  }

  async fetchRecordingThumbnail(id: string) {
    try {
      const bin = await this.client.binary(`/api/v2/recordings/${enc(id)}/thumbnail`);
      if (bin?.buffer && bin.buffer.length > 0) return bin;
    } catch {
      // Safe fallback SVG
    }
    return { contentType: 'image/svg+xml; charset=utf-8', buffer: SAFE_SNAPSHOT_SVG };
  }

  async listRecordingConversions(id: string) {
    const { data } = await this.client.v2('GET', `/recordings/${enc(id)}/conversions`);
    const root =
      Array.isArray(data) &&
      data.length > 0 &&
      data[0] &&
      typeof data[0] === 'object' &&
      ('conversions' in data[0] || 'availableFormats' in data[0])
        ? data[0]
        : data;
    const rawConversions = Array.isArray(root?.conversions)
      ? root.conversions
      : pickArray(data, 'conversions');
    const conversions = rawConversions
      .filter((c: any) => c && typeof c === 'object' && c.id != null)
      .map((c: any) => {
        const pct = num(c.conversionPercentage ?? c.progress);
        const dl =
          c.downloadLink != null && String(c.downloadLink).trim() !== ''
            ? String(c.downloadLink).trim()
            : null;
        return {
          id: String(c.id),
          recordingId: String(id),
          format: String(c.format || c.extension || ''),
          extension: c.extension != null ? String(c.extension) : undefined,
          fileSize: num(c.fileSize ?? c.size) ?? undefined,
          status: c.status != null ? c.status : undefined,
          conversionPercentage: pct ?? undefined,
          progress: pct ?? undefined,
          downloadLink: dl,
          createdAt: c.createdAt ?? undefined,
        };
      });

    const rawFormats = root?.availableFormats;
    let availableFormats: any[] = [];
    if (Array.isArray(rawFormats)) {
      availableFormats = rawFormats
        .map((f: any) => {
          if (typeof f === 'string') {
            return { format: f, description: f };
          }
          if (!f || typeof f !== 'object') return null;
          const fmt = String(f.format ?? f.id ?? f.name ?? '').trim();
          if (!fmt) return null;
          return {
            id: f.id != null ? String(f.id) : fmt,
            format: fmt,
            name: f.name != null ? String(f.name) : undefined,
            description: f.description != null ? String(f.description) : undefined,
            extension: f.extension != null ? String(f.extension) : undefined,
            requiresVideoStream: f.requiresVideoStream !== undefined ? toBool(f.requiresVideoStream) : undefined,
          };
        })
        .filter(Boolean);
    } else if (rawFormats && typeof rawFormats === 'object') {
      availableFormats = Object.entries(rawFormats)
        .map(([key, val]: [string, any]) => {
          if (typeof val === 'string') return { format: key, description: val };
          if (val && typeof val === 'object') {
            const fmt = String(val.format ?? key).trim();
            return {
              id: val.id != null ? String(val.id) : fmt,
              format: fmt,
              name: val.name != null ? String(val.name) : undefined,
              description: val.description != null ? String(val.description) : fmt,
              extension: val.extension != null ? String(val.extension) : undefined,
              requiresVideoStream: val.requiresVideoStream !== undefined ? toBool(val.requiresVideoStream) : undefined,
            };
          }
          return { format: key, description: key };
        })
        .filter((x) => Boolean(x.format));
    }

    return { conversions, availableFormats };
  }

  async createRecordingConversion(id: string, body: any) {
    const format = String(body?.format ?? '').trim();
    const payload = format ? { format } : {};
    const { data } = await this.client.v2('POST', `/recordings/${enc(id)}/conversions`, { body: payload });
    return data ?? { ok: true };
  }

  async deleteRecordingConversion(conversionId: string) {
    await this.client.v2('DELETE', `/recordingConversions/${enc(conversionId)}`);
    return { ok: true };
  }

  async listRecordingProtocols(id: string) {
    const { data } = await this.client.v2('GET', `/recordings/${enc(id)}/protocols`);
    const rows = Array.isArray(data?.list) ? data.list : pickArray(data, 'protocols');
    return rows.map((p: any) => ({
      id: String(p.id ?? ''),
      recordingId: String(id),
      name: String(p.description || p.name || p.channel || p.id || ''),
      channel: p.channel != null ? String(p.channel) : undefined,
      description: p.description != null ? String(p.description) : undefined,
      type: p.type != null ? String(p.type) : (p.channel ? 'audio' : 'protocol'),
      startedAt: p.startedAt ?? p.createdAt,
      createdAt: p.createdAt ?? p.startedAt,
      fileSize: num(p.fileSize ?? p.size) ?? undefined,
      size: num(p.size ?? p.fileSize) ?? undefined,
      downloadLink: p.downloadLink != null ? String(p.downloadLink) : undefined,
    }));
  }

  // ---------- Moderator & Conference Chat ----------
  async getConferenceModerator(confId: string) {
    const { data } = await this.client.v2('GET', `/conferences/${enc(confId)}/moderator`);
    return data ?? { conference: String(confId), moderator: null, moderators: [] };
  }

  async setConferenceModerator(confId: string, body: any) {
    const { data } = await this.client.v2('PATCH', `/conferences/${enc(confId)}/moderator`, { body });
    return data ?? body;
  }

  async setParticipantRole(confId: string, participantIds: string[], role: 'chair' | 'participant') {
    const ids = participantIds.map(String).filter(Boolean);
    if (ids.length === 0) return;
    const cur = await this.getConferenceModerator(confId).catch(() => ({
      conference: String(confId),
      moderator: null as string | null,
      moderators: [] as string[],
    }));
    const modSet = new Set<string>(
      Array.isArray(cur?.moderators) ? cur.moderators.map(String) : []
    );
    if (cur?.moderator) modSet.add(String(cur.moderator));

    if (role === 'chair') {
      for (const id of ids) modSet.add(id);
    } else {
      for (const id of ids) modSet.delete(id);
    }

    const nextModerators = Array.from(modSet);
    const curPrimary = cur?.moderator ? String(cur.moderator) : null;
    const nextPrimary =
      curPrimary && modSet.has(curPrimary)
        ? curPrimary
        : nextModerators[0] ?? null;

    await this.setConferenceModerator(confId, {
      moderator: nextPrimary,
      moderators: nextModerators,
    });
  }

  async listChatMessages(confId: string, { limit = 100, offset = 0 } = {}) {
    const { data } = await this.client.v1('GET', `/messages/${enc(confId)}`, { query: { limit, offset } });
    return pickArray(data, 'messages');
  }

  async sendChatMessage(confId: string, message: string, sender?: string) {
    const { data } = await this.client.v1('POST', `/messages/${enc(confId)}`, {
      body: clean({ conference: confStr(confId), message: String(message), text: String(message), sender }),
    });
    return data?.message ?? data;
  }

  async deleteChatMessage(confId: string, messageId: string) {
    await this.client.v1('DELETE', `/messages/${enc(confId)}/${enc(messageId)}`);
    return { ok: true };
  }

  // ---------- Licenses & Diagnostic CDR ----------
  async getLicenses() {
    const { data } = await this.client.v2('GET', '/system/licenses');
    return data;
  }

  async listCdr({ from, to, search = '', limit = 50, offset = 0 }: any = {}) {
    const { data } = await this.client.v2('GET', '/cdr/records', { query: { from, to, search, limit, offset } });
    return data;
  }

  async getCdrByePacket(id: string) {
    const { data } = await this.client.v2('GET', `/cdr/bye-packets/${enc(id)}`);
    return data;
  }

  async listCdrReports() {
    const { data } = await this.client.v2('GET', '/cdr/reports');
    return pickArray(data, 'reports');
  }

  async createCdrReport(body: any) {
    const { data } = await this.client.v2('POST', '/cdr/reports', { body });
    return data;
  }

  async deleteCdrReport(id: string) {
    await this.client.v2('DELETE', `/cdr/reports/${enc(id)}`);
    return { ok: true };
  }

  // ---------- Purgatory & Spectators ----------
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
    const base = clean({ conference: confStr(confId), message: String(text), participants: participantIds?.map(String) });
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

  // ---------- Accounts, Account Groups & Address Book (MCU) ----------
  async listAccounts({ limit = 1000, offset = 0, search }: any = {}) {
    const { data, total } = await this.client.v1('GET', '/accounts', { query: { limit, offset, search } });
    const rows = pickArray(data, 'accounts');
    return {
      items: rows.map((a: any) => ({
        number: String(a.number),
        name: a.description || String(a.number),
        description: a.description || String(a.number),
        type: a.type ?? null,
        protocol: a.type ?? null,
        email: a.email || null,
        source: a.source ?? null,
        ldapInfo: a.ldapInfo || null,
        groups: a.groups ?? [],
        bandwidth: num(a.settings?.bandwidth ?? a.bandwidth) ?? undefined,
        status: a.status ?? null,
        online: a.status === 'online' || a.status === 1 || a.online === true,
      })),
      total: total ?? num(data?.total) ?? rows.length,
    };
  }

  async listAllAccounts({ pageSize = 500, maxTotal = 10_000, search }: any = {}) {
    const first = await this.listAccounts({ limit: pageSize, offset: 0, search });
    const items = [...first.items];
    const total = Math.min(Number.isFinite(first.total) ? first.total : items.length, maxTotal);
    let offset = items.length;
    while (items.length < total && first.items.length > 0) {
      const page = await this.listAccounts({ limit: pageSize, offset, search });
      if (!page.items.length) break;
      items.push(...page.items);
      offset += page.items.length;
    }
    return { items, total: Math.max(Number.isFinite(first.total) ? first.total : 0, items.length) };
  }

  async createAccount(body: any) {
    const { data } = await this.client.v1('POST', '/accounts', { body });
    return data?.account ?? data;
  }

  async updateAccount(number: string, body: any) {
    const { data } = await this.client.v1('PATCH', `/account/${enc(number)}`, { body });
    return data?.account ?? data;
  }

  async deleteAccounts(numbers: string[]) {
    const { data } = await this.client.v1('POST', '/delete_accounts', { body: { accounts: numbers.map(String) } });
    return data ?? { ok: true, deleted: numbers.length };
  }

  async listAccountGroups() {
    const { data } = await this.client.v2('GET', '/accounts/groups');
    return pickArray(data, 'groups');
  }

  async createAccountGroup(body: any) {
    const { data } = await this.client.v2('POST', '/accounts/groups', { body });
    return data;
  }

  async updateAccountGroup(id: string, body: any) {
    const { data } = await this.client.v2('PATCH', `/accounts/groups/${enc(id)}`, { body });
    return data;
  }

  async deleteAccountGroup(id: string) {
    await this.client.v2('DELETE', `/accounts/groups/${enc(id)}`);
    return { ok: true };
  }

  async listMcuAddressBook() {
    const { data } = await this.client.v2('GET', '/addressBook');
    return pickArray(data, 'contacts');
  }

  async createMcuAddressBookContact(body: any) {
    const { data } = await this.client.v2('POST', '/addressBook', { body });
    return data;
  }

  async updateMcuAddressBookContact(id: string, body: any) {
    const { data } = await this.client.v2('PATCH', `/addressBook/${enc(id)}`, { body });
    return data;
  }

  async deleteMcuAddressBookContact(id: string) {
    await this.client.v2('DELETE', `/addressBook/${enc(id)}`);
    return { ok: true };
  }

  // ---------- Gateways (MCU v1) ----------
  async listGateways() {
    const { data } = await this.client.v1('GET', '/gateways');
    return pickArray(data, 'gateways').map(mapGateway);
  }

  async createGateway(body: any) {
    const { data } = await this.client.v1('POST', '/gateways', { body });
    return mapGateway(data?.gateway ?? data);
  }

  async updateGateway(id: string, body: any) {
    const { data } = await this.client.v1('PATCH', `/gateway/${enc(id)}`, { body });
    return mapGateway(data?.gateway ?? data);
  }

  async deleteGateway(id: string) {
    await this.client.v1('DELETE', `/gateway/${enc(id)}`);
    return { ok: true };
  }

  // ---------- MCU Schedules (v1) ----------
  async listMcuSchedules(confId?: string) {
    const { data } = await this.client.v1('GET', '/schedules', { query: confId ? { conference: confId } : {} });
    return pickArray(data, 'schedules');
  }

  async createMcuSchedule(body: any) {
    const { data } = await this.client.v1('POST', '/schedules', { body });
    return data?.schedule ?? data;
  }

  async updateMcuSchedule(confId: string, scheduleId: string, body: any) {
    const { data } = await this.client.v1('PUT', `/schedules/${enc(confId)}/${enc(scheduleId)}`, { body });
    return data?.schedule ?? data;
  }

  async deleteMcuSchedules(ids: Array<string | number>) {
    const { data } = await this.client.v1('POST', '/delete_schedules', { body: { schedules: ids } });
    return data ?? { ok: true };
  }

  async scheduleTemporaryConference(body: any) {
    const { data } = await this.client.v1('POST', '/schedule_temporary_conference', { body });
    return data?.schedule ?? data?.conference ?? data;
  }

  // ---------- Webhooks (MCU v2) ----------
  async listWebhooks() {
    const { data } = await this.client.v2('GET', '/webhooks/subscribers');
    return pickArray(data, 'subscribers').map(mapWebhook);
  }

  async createWebhook(body: any) {
    const { data } = await this.client.v2('POST', '/webhooks/subscribers', { body });
    return mapWebhook(data);
  }

  async updateWebhook(id: string, body: any) {
    const { data } = await this.client.v2('PATCH', `/webhooks/subscribers/${enc(id)}`, { body });
    return mapWebhook(data);
  }

  async deleteWebhook(id: string) {
    await this.client.v2('DELETE', `/webhooks/subscribers/${enc(id)}`);
    return { ok: true };
  }

  async enableWebhook(id: string) {
    const { data } = await this.client.v2('POST', `/webhooks/subscribers/${enc(id)}/enable`, { body: {} });
    return data ?? { ok: true, enabled: true };
  }

  async disableWebhook(id: string) {
    const { data } = await this.client.v2('POST', `/webhooks/subscribers/${enc(id)}/disable`, { body: {} });
    return data ?? { ok: true, enabled: false };
  }

  async pingWebhook(id: string) {
    const { data } = await this.client.v2('POST', `/webhooks/subscribers/${enc(id)}/ping`, { body: {} });
    return data ?? { ok: true };
  }

  async getWebhookDaemonStatus() {
    const { data } = await this.client.v2('GET', '/webhooks/daemon');
    return data ?? { running: true };
  }

  async listWebhookEvents({ limit = 50, offset = 0 } = {}) {
    const { data } = await this.client.v2('GET', '/webhooks/events', { query: { limit, offset } });
    return pickArray(data, 'events');
  }

  async listWebhookEventTypes() {
    const { data } = await this.client.v2('GET', '/webhooks/events/types');
    return Array.isArray(data) ? data.map(String) : pickArray(data, 'types').map(String);
  }

  // ---------- MCU Users & API Keys (v2) ----------
  async listMcuUsers() {
    const { data } = await this.client.v2('GET', '/users');
    return pickArray(data, 'users');
  }

  async createMcuUser(body: any) {
    const { data } = await this.client.v2('POST', '/users', { body });
    return data;
  }

  async updateMcuUser(id: string, body: any) {
    const { data } = await this.client.v2('PATCH', `/users/${enc(id)}`, { body });
    return data;
  }

  async deleteMcuUser(id: string) {
    await this.client.v2('DELETE', `/users/${enc(id)}`);
    return { ok: true };
  }

  async listMcuApiKeys() {
    const { data } = await this.client.v2('GET', '/apiKeys');
    return pickArray(data, 'apiKeys');
  }

  async createMcuApiKey(body: any) {
    const { data } = await this.client.v2('POST', '/apiKeys', { body });
    return data;
  }

  async updateMcuApiKey(id: string, body: any) {
    const { data } = await this.client.v2('PATCH', `/apiKeys/${enc(id)}`, { body });
    return data;
  }

  async deleteMcuApiKey(id: string) {
    await this.client.v2('DELETE', `/apiKeys/${enc(id)}`);
    return { ok: true };
  }

  // ---------- Private helpers ----------
  async #confAction(path: string, confId: string) {
    await this.client.v1('POST', path, { body: { conference: confStr(confId) } });
  }

  async #bulk(path: string, confId: string, participantIds: string | string[]) {
    const ids = (Array.isArray(participantIds) ? participantIds : [participantIds]).map(String);
    if (ids.length === 0) return;
    await this.client.v1('POST', path, { body: { conference: confStr(confId), participants: ids } });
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

export function mapGateway(g: any = {}) {
  const enabled = g.enabled !== undefined ? toBool(g.enabled) : g.status !== 'inactive';
  return {
    id: String(g.id ?? g.gateway ?? g.name ?? ''),
    name: String(g.name ?? g.description ?? g.id ?? ''),
    protocol: (['SIP', 'H323', 'WebRTC', 'RTMP'].includes(g.protocol || g.type) ? (g.protocol || g.type) : 'SIP') as 'SIP' | 'H323' | 'WebRTC' | 'RTMP',
    address: String(g.address ?? g.host ?? g.ip ?? ''),
    port: num(g.port) ?? 5060,
    status: (g.status === 'error' ? 'error' : enabled ? 'active' : 'inactive') as 'active' | 'inactive' | 'error',
    enabled,
    prefix: g.prefix != null ? String(g.prefix) : undefined,
    bandwidth: num(g.bandwidth) ?? undefined,
    activeCalls: num(g.activeCalls) ?? 0,
    maxCalls: num(g.maxCalls) ?? 60,
    tls: toBool(g.tls),
  };
}

export function mapWebhook(w: any = {}) {
  return {
    id: String(w.id ?? ''),
    name: String(w.name ?? w.description ?? w.url ?? ''),
    url: String(w.url ?? ''),
    events: Array.isArray(w.events) ? w.events.map(String) : [],
    enabled: w.enabled !== undefined ? toBool(w.enabled) : true,
    secretMasked: w.secretMasked || (w.secret ? '••••••••' : undefined),
    lastTriggeredAt: w.lastTriggeredAt ?? null,
    lastStatus: w.lastStatus ?? null,
  };
}

export function mapConference(c: any = {}) {
  const s = c.settings || {};
  const onlineCount = num(c.participants?.online) ?? 0;
  const totalCount = num(c.participants?.total) ?? 0;
  const openConference = c.openConference !== undefined
    ? toBool(c.openConference)
    : s.openConference !== undefined
      ? toBool(s.openConference)
      : c.locked !== undefined
        ? !toBool(c.locked)
        : s.locked !== undefined
          ? !toBool(s.locked)
          : true;
  const allowAnonymousCalls = toBool(c.allowAnonymousCalls ?? s.allowAnonymousCalls, true);
  const pinRaw = s.pin ?? c.pin ?? null;
  const pin = pinRaw != null && String(pinRaw).trim() !== '' ? String(pinRaw) : null;
  const anonymousBandwidth = num(c.anonymousBandwidth ?? s.anonymousBandwidth ?? c.maxBandwidthTx ?? s.maxBandwidthTx) ?? undefined;
  return {
    id: String(c.number ?? c.id ?? ''),
    number: String(c.number ?? c.id ?? ''),
    name: c.description ?? '',
    active: toBool(c.active),
    openConference,
    locked: !openConference,
    allowAnonymousCalls,
    recording: toBool(c.recording),
    presentation: toBool(c.presentation),
    lecturerMode: toBool(c.lecturerMode),
    layout: s.mosaic != null ? String(s.mosaic) : (c.mosaic != null ? String(c.mosaic) : null),
    pin,
    anonymousBandwidth,
    anonymousResolution: (c.anonymousResolution ?? s.anonymousResolution ?? undefined) as string | undefined,
    anonymousFPS: num(c.anonymousFPS ?? s.anonymousFPS) ?? undefined,
    micOff: toBool(c.micOff ?? s.micOff),
    reCall: toBool(c.reCall ?? s.reCall),
    displayWatermark: toBool(c.displayWatermark ?? s.displayWatermark, true),
    showSelfVideo: toBool(c.showSelfVideo ?? s.showSelfVideo),
    recordingIndication: toBool(c.recordingIndication ?? s.recordingIndication, true),
    autoLayout: toBool(c.autoLayout ?? s.autoLayout, true),
    cropVideo: toBool(c.cropVideo ?? s.cropVideo),
    maxBandwidthTx: anonymousBandwidth,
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
    watermark: p.watermark || p.displayName || String(p.number ?? ''),
    protocol: p.type ?? null,
    online: toBool(p.isOnline),
    hidden: toBool(p.hidden ?? p.isHidden ?? prm.hidden),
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
    requestWordTs: num(p.requestWordTs),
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
      rxLossPct: pct(prm.rxLostPercent ?? prm.packetLoss),
      txLossPct: pct(prm.txLostPercent),
      jitterBuffer: prm.jBLen ?? prm.jitter ?? null,
      content: presenting ? { resolution: has(prm.txH239Resolution) ? String(prm.txH239Resolution) : null, bitrate: num(prm.txH239Bitrate), fps: num(prm.txH239FPS), codec: has(prm.txH239Codec ?? prm.rxH239Codec) ? (prm.txH239Codec ?? prm.rxH239Codec) : null } : null,
    } : null,
    raw: p,
  };
}

function pickArray(data: any, key: string): any[] {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data[key])) return data[key];
  if (data && Array.isArray(data.items)) return data.items;
  if (data && Array.isArray(data.data)) return data.data;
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

function confStr(id: string | number): string {
  return String(id).trim();
}

function enc(v: string | number): string { return encodeURIComponent(String(v)); }

function clean(o: Record<string, any>): Record<string, any> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
}
