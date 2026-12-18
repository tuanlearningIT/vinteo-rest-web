import { MOSAIC_LIST } from '../../../../shared/mosaics.ts';
import { HttpError, need, type ApiRouter } from '../router.ts';
import { mcuOf, type ApiDeps } from './types.ts';

function sanitizeFileSegment(raw: unknown, fallback = 'file'): string {
  return String(raw ?? '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || fallback;
}

function inferExtFromContentType(ct: string): string {
  const mime = String(ct || '').split(';')[0].trim().toLowerCase();
  const map: Record<string, string> = {
    'video/mp4': '.mp4',
    'video/x-matroska': '.mkv',
    'video/webm': '.webm',
    'video/quicktime': '.mov',
    'video/x-msvideo': '.avi',
    'audio/mpeg': '.mp3',
    'audio/mp3': '.mp3',
    'audio/mp4': '.m4a',
    'audio/ogg': '.ogg',
    'audio/wav': '.wav',
    'audio/x-wav': '.wav',
    'audio/webm': '.weba',
    'application/zip': '.zip',
    'application/pdf': '.pdf',
    'text/csv': '.csv',
    'text/plain': '.txt',
  };
  return map[mime] || '';
}

function extractFilenameFromDisposition(disp?: string): string | null {
  if (!disp) return null;
  const star = /filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\r\n]+)/i.exec(disp);
  if (star) {
    try {
      const decoded = decodeURIComponent(star[1].trim().replace(/^["']|["']$/g, ''));
      const clean = sanitizeFileSegment(decoded, '');
      if (clean) return clean;
    } catch {
      /* ignore malformed */
    }
  }
  const plain = /filename\s*=\s*"?([^";\r\n]+)"?/i.exec(disp);
  if (plain) {
    const clean = sanitizeFileSegment(plain[1].trim(), '');
    if (clean) return clean;
  }
  return null;
}

async function openRecordingStream(adapter: any, id: string, range?: string) {
  const fallback = `/api/v2/recordings/downloadSource/${encodeURIComponent(id)}`;
  const primary = typeof adapter.resolveRecordingDownloadPath === 'function'
    ? await adapter.resolveRecordingDownloadPath(id)
    : fallback;
  try {
    return await adapter.client.streamBinary(primary, { range });
  } catch (e: any) {
    if (primary !== fallback && (e?.httpStatus === 404 || e?.httpStatus === 405)) {
      return await adapter.client.streamBinary(fallback, { range });
    }
    throw e;
  }
}

function sendBinaryMedia(
  res: any,
  bin: {
    status?: number;
    contentType: string;
    contentLength?: string;
    contentRange?: string;
    acceptRanges?: string;
    contentDisposition?: string;
    stream: any;
  },
  { fallbackBase, defaultExt, inline, probe }: { fallbackBase: string; defaultExt: string; inline: boolean; probe: boolean }
) {
  const inferredExt = inferExtFromContentType(bin.contentType) || defaultExt;
  const upstreamName = extractFilenameFromDisposition(bin.contentDisposition);
  const filename = upstreamName || `${fallbackBase}${inferredExt}`;

  if (probe) {
    if (bin.stream && !bin.stream.destroyed) bin.stream.destroy();
    return {
      ok: true,
      contentType: bin.contentType || 'application/octet-stream',
      contentLength: bin.contentLength ?? null,
      filename,
    };
  }

  const headers: Record<string, string> = {
    'Content-Type': bin.contentType || 'application/octet-stream',
    'Content-Disposition': inline ? `inline; filename="${filename}"` : `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': bin.acceptRanges || 'bytes',
  };
  if (bin.contentLength) headers['Content-Length'] = bin.contentLength;
  if (bin.contentRange) headers['Content-Range'] = bin.contentRange;

  res.writeHead(bin.status || 200, headers);
  res.on('close', () => { if (bin.stream && !bin.stream.destroyed) bin.stream.destroy(); });
  bin.stream.on('error', () => { if (!res.writableEnded) res.destroy(); });
  bin.stream.pipe(res);
  return undefined;
}

export function registerMcuRoutes(r: ApiRouter, { hub, userOf }: ApiDeps) {
  r.get('/api/mosaics', { perm: 'login' }, () => MOSAIC_LIST);
  r.get('/api/mcus', { perm: 'login' }, () => hub.listMcus());

  r.get('/api/mcus/:mcu/directory', { perm: 'console' }, async ({ params, query }) => {
    mcuOf(hub, params);
    return hub.directory(params.mcu, { force: !!query.refresh });
  });

  r.get('/api/mcus/:mcu/licenses', { perm: 'console' }, ({ params }) =>
    mcuOf(hub, params).adapter.getLicenses()
  );

  // ---------- Diagnostic CDR & Server CDR Reports ----------
  r.get('/api/mcus/:mcu/cdr', { perm: 'audit.view' }, ({ params, query }) =>
    mcuOf(hub, params).adapter.listCdr({
      from: query.from || new Date(Date.now() - 7 * 86400e3).toISOString().slice(0, 10),
      to: query.to || new Date().toISOString().slice(0, 10),
      search: query.search || '',
      limit: Number(query.limit) || 50,
      offset: Number(query.offset) || 0,
    })
  );

  r.get('/api/mcus/:mcu/cdr/bye-packets/:id', { perm: 'audit.view' }, ({ params }) =>
    mcuOf(hub, params).adapter.getCdrByePacket(params.id)
  );

  r.get('/api/mcus/:mcu/cdr/reports', { perm: 'audit.view' }, ({ params }) =>
    mcuOf(hub, params).adapter.listCdrReports()
  );

  r.post('/api/mcus/:mcu/cdr/reports', { perm: 'audit.view' }, ({ req, params, body }) =>
    hub.act(
      { mcu: params.mcu, action: 'cdr.report.create', detail: body, user: userOf(req) },
      (a) => a.createCdrReport(body || {})
    )
  );

  r.get('/api/mcus/:mcu/cdr/reports/:id/download', { perm: 'audit.view' }, async ({ params, res }) => {
    const adapter = mcuOf(hub, params).adapter;
    const { contentType, contentLength, stream } = await adapter.client.streamBinary(
      `/api/v2/cdr/reports/${encodeURIComponent(params.id)}/download`
    );
    const safeId = sanitizeFileSegment(params.id, 'report');
    const headers: Record<string, string> = {
      'Content-Type': contentType || 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="cdr-report-${safeId}.csv"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    if (contentLength) headers['Content-Length'] = contentLength;
    res.writeHead(200, headers);
    res.on('close', () => { if (!stream.destroyed) stream.destroy(); });
    stream.on('error', () => { if (!res.writableEnded) res.destroy(); });
    stream.pipe(res);
  });

  r.delete('/api/mcus/:mcu/cdr/reports/:id', { perm: 'audit.view' }, ({ req, params }) =>
    hub.act(
      { mcu: params.mcu, action: 'cdr.report.delete', detail: { id: params.id }, user: userOf(req) },
      (a) => a.deleteCdrReport(params.id)
    )
  );

  // ---------- Recordings: List, Bulk Delete, Download, Thumbnail, Conversions, Protocols ----------
  r.get('/api/mcus/:mcu/recordings', { perm: 'recordings.view' }, ({ params, query }) =>
    mcuOf(hub, params).adapter.listRecordings({
      limit: Number(query.limit) || 50,
      offset: Number(query.offset) || 0,
      search: query.search || '',
      from: query.from || undefined,
      to: query.to || undefined,
    })
  );

  r.post('/api/mcus/:mcu/recordings/bulk-delete', { perm: 'recordings.delete' }, ({ req, params, body }) => {
    const ids = (Array.isArray(body?.ids) ? body.ids : []).map(String).filter(Boolean);
    if (!ids.length) throw new HttpError(400, 'Chưa chọn bản ghi nào để xóa');
    return hub.act(
      { mcu: params.mcu, action: 'recording.bulkDelete', detail: { count: ids.length, ids }, user: userOf(req) },
      (a) => a.bulkDeleteRecordings(ids)
    );
  });

  r.get('/api/mcus/:mcu/recordings/:id/stream', { perm: 'recordings.view' }, async ({ req, params, res }) => {
    const adapter = mcuOf(hub, params).adapter;
    const range = typeof req.headers.range === 'string' ? req.headers.range : undefined;
    const bin = await openRecordingStream(adapter, params.id, range);
    return sendBinaryMedia(res, bin, {
      fallbackBase: `recording-${sanitizeFileSegment(params.id)}`,
      defaultExt: '.mp4',
      inline: true,
      probe: false,
    });
  });

  r.get('/api/mcus/:mcu/recordings/:id/download', { perm: 'recordings.view' }, async ({ req, params, query, res }) => {
    const adapter = mcuOf(hub, params).adapter;
    const probe = query.probe === '1' || query.probe === 'true';
    const range = probe ? 'bytes=0-0' : (typeof req.headers.range === 'string' ? req.headers.range : undefined);
    const bin = await openRecordingStream(adapter, params.id, range);
    return sendBinaryMedia(res, bin, {
      fallbackBase: `recording-${sanitizeFileSegment(params.id)}`,
      defaultExt: '.mp4',
      inline: false,
      probe,
    });
  });

  r.get('/api/mcus/:mcu/recordings/:id/thumbnail', { perm: 'recordings.view' }, async ({ params, res }) => {
    const adapter = mcuOf(hub, params).adapter;
    const { contentType, buffer } = await adapter.fetchRecordingThumbnail(params.id);
    res.writeHead(200, {
      'Content-Type': contentType || 'image/jpeg',
      'Cache-Control': 'private, max-age=60',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(buffer);
  });

  r.get('/api/mcus/:mcu/recordings/:id/conversions', { perm: 'recordings.view' }, ({ params }) =>
    mcuOf(hub, params).adapter.listRecordingConversions(params.id)
  );

  r.post('/api/mcus/:mcu/recordings/:id/conversions', { perm: 'recordings.view' }, ({ req, params, body }) => {
    const format = String(body?.format ?? '').trim();
    if (!format) throw new HttpError(400, 'Thiếu định dạng chuyển đổi (format)');
    return hub.act(
      { mcu: params.mcu, action: 'recording.conversion.create', detail: { id: params.id, format }, user: userOf(req) },
      (a) => a.createRecordingConversion(params.id, { format })
    );
  });

  r.delete('/api/mcus/:mcu/recording-conversions/:conversionId', { perm: 'recordings.delete' }, ({ req, params }) =>
    hub.act(
      { mcu: params.mcu, action: 'recording.conversion.delete', detail: { conversionId: params.conversionId }, user: userOf(req) },
      (a) => a.deleteRecordingConversion(params.conversionId)
    )
  );

  r.get('/api/mcus/:mcu/recording-conversions/:conversionId/download', { perm: 'recordings.view' }, async ({ req, params, query, res }) => {
    const adapter = mcuOf(hub, params).adapter;
    const probe = query.probe === '1' || query.probe === 'true';
    const range = probe ? 'bytes=0-0' : (typeof req.headers.range === 'string' ? req.headers.range : undefined);
    let bin: any;
    try {
      bin = await adapter.client.streamBinary(
        `/api/v2/recordingConversions/${encodeURIComponent(params.conversionId)}/download`,
        { range }
      );
    } catch (e: any) {
      if (e?.httpStatus === 404) {
        bin = await adapter.client.streamBinary(
          `/api/v2/recordings/downloadConversion/${encodeURIComponent(params.conversionId)}`,
          { range }
        );
      } else {
        throw e;
      }
    }
    return sendBinaryMedia(res, bin, {
      fallbackBase: `conversion-${sanitizeFileSegment(params.conversionId, 'conversion')}`,
      defaultExt: '',
      inline: false,
      probe,
    });
  });

  r.get('/api/mcus/:mcu/recordings/:id/protocols', { perm: 'recordings.view' }, async ({ params }) => {
    try {
      return await mcuOf(hub, params).adapter.listRecordingProtocols(params.id);
    } catch (e: any) {
      if (e?.httpStatus === 403) {
        throw new HttpError(403, 'Tính năng ghi âm tách kênh (Protocol) chưa được bật trên máy chủ Vinteo MCU');
      }
      throw e;
    }
  });

  r.get('/api/mcus/:mcu/recordings/:id/protocols/:pid/download', { perm: 'recordings.view' }, async ({ req, params, query, res }) => {
    const adapter = mcuOf(hub, params).adapter;
    const probe = query.probe === '1' || query.probe === 'true';
    const range = probe ? 'bytes=0-0' : (typeof req.headers.range === 'string' ? req.headers.range : undefined);
    let bin: any;
    try {
      bin = await adapter.client.streamBinary(
        `/api/v2/recordingProtocols/${encodeURIComponent(params.pid)}/download`,
        { range }
      );
    } catch (e: any) {
      if (e?.httpStatus === 404) {
        bin = await adapter.client.streamBinary(
          `/api/v2/recordings/${encodeURIComponent(params.id)}/protocols/${encodeURIComponent(params.pid)}/download`,
          { range }
        );
      } else {
        throw e;
      }
    }
    return sendBinaryMedia(res, bin, {
      fallbackBase: `protocol-${sanitizeFileSegment(`${params.id}-${params.pid}`, 'protocol')}`,
      defaultExt: '',
      inline: false,
      probe,
    });
  });

  r.delete('/api/mcus/:mcu/recordings/:id', { perm: 'recordings.delete' }, ({ req, params }) =>
    hub.act(
      { mcu: params.mcu, action: 'recording.delete', detail: { id: params.id }, user: userOf(req) },
      (a) => a.deleteRecording(params.id)
    )
  );

  // ---------- MCU Accounts, Account Groups & Address Book (Part 2.4) ----------
  r.get('/api/mcus/:mcu/accounts', { perm: 'console' }, async ({ params, query }) => {
    const adapter = mcuOf(hub, params).adapter;
    const { items } = await adapter.listAllAccounts({ search: query.search || undefined });
    return items;
  });

  r.post('/api/mcus/:mcu/accounts', { perm: 'admin' }, async ({ req, params, body }) => {
    need(body, 'number');
    const res = await hub.act(
      { mcu: params.mcu, action: 'mcu.account.create', detail: { number: body.number }, user: userOf(req) },
      (a) => a.createAccount(body)
    );
    hub.invalidateDirectory(params.mcu);
    return res;
  });

  r.patch('/api/mcus/:mcu/accounts/:number', { perm: 'admin' }, async ({ req, params, body }) => {
    const res = await hub.act(
      { mcu: params.mcu, action: 'mcu.account.update', detail: { number: params.number }, user: userOf(req) },
      (a) => a.updateAccount(params.number, body || {})
    );
    hub.invalidateDirectory(params.mcu);
    return res;
  });

  r.post('/api/mcus/:mcu/accounts/delete', { perm: 'admin' }, async ({ req, params, body }) => {
    const numbers = (Array.isArray(body?.numbers) ? body.numbers : Array.isArray(body?.accounts) ? body.accounts : [])
      .map(String)
      .filter(Boolean);
    if (!numbers.length) throw new HttpError(400, 'Chưa chọn tài khoản để xóa');
    const res = await hub.act(
      { mcu: params.mcu, action: 'mcu.account.delete', detail: { numbers }, user: userOf(req) },
      (a) => a.deleteAccounts(numbers)
    );
    hub.invalidateDirectory(params.mcu);
    return res;
  });

  r.get('/api/mcus/:mcu/account-groups', { perm: 'console' }, ({ params }) =>
    mcuOf(hub, params).adapter.listAccountGroups()
  );

  r.post('/api/mcus/:mcu/account-groups', { perm: 'admin' }, ({ req, params, body }) => {
    need(body, 'name');
    return hub.act(
      { mcu: params.mcu, action: 'mcu.accountGroup.create', detail: { name: body.name }, user: userOf(req) },
      (a) => a.createAccountGroup(body)
    );
  });

  r.patch('/api/mcus/:mcu/account-groups/:id', { perm: 'admin' }, ({ req, params, body }) =>
    hub.act(
      { mcu: params.mcu, action: 'mcu.accountGroup.update', detail: { id: params.id }, user: userOf(req) },
      (a) => a.updateAccountGroup(params.id, body || {})
    )
  );

  r.delete('/api/mcus/:mcu/account-groups/:id', { perm: 'admin' }, ({ req, params }) =>
    hub.act(
      { mcu: params.mcu, action: 'mcu.accountGroup.delete', detail: { id: params.id }, user: userOf(req) },
      (a) => a.deleteAccountGroup(params.id)
    )
  );

  r.get('/api/mcus/:mcu/address-book', { perm: 'console' }, ({ params }) =>
    mcuOf(hub, params).adapter.listMcuAddressBook()
  );

  r.post('/api/mcus/:mcu/address-book', { perm: 'admin' }, ({ req, params, body }) => {
    need(body, 'name', 'number');
    return hub.act(
      { mcu: params.mcu, action: 'mcu.addressBook.create', detail: { name: body.name, number: body.number }, user: userOf(req) },
      (a) => a.createMcuAddressBookContact(body)
    );
  });

  r.patch('/api/mcus/:mcu/address-book/:id', { perm: 'admin' }, ({ req, params, body }) =>
    hub.act(
      { mcu: params.mcu, action: 'mcu.addressBook.update', detail: { id: params.id }, user: userOf(req) },
      (a) => a.updateMcuAddressBookContact(params.id, body || {})
    )
  );

  r.delete('/api/mcus/:mcu/address-book/:id', { perm: 'admin' }, ({ req, params }) =>
    hub.act(
      { mcu: params.mcu, action: 'mcu.addressBook.delete', detail: { id: params.id }, user: userOf(req) },
      (a) => a.deleteMcuAddressBookContact(params.id)
    )
  );

  // ---------- MCU Schedules (Part 2.2) ----------
  r.get('/api/mcus/:mcu/schedules', { perm: 'console' }, ({ params, query }) =>
    mcuOf(hub, params).adapter.listMcuSchedules(query.conference || undefined)
  );

  r.post('/api/mcus/:mcu/schedules', { perm: 'console' }, ({ req, params, body }) => {
    need(body, 'conference', 'startTime');
    return hub.act(
      { mcu: params.mcu, conf: String(body.conference), action: 'mcu.schedule.create', detail: body, user: userOf(req) },
      (a) => a.createMcuSchedule(body)
    );
  });

  r.put('/api/mcus/:mcu/schedules/:conf/:id', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(
      { mcu: params.mcu, conf: params.conf, action: 'mcu.schedule.update', detail: { id: params.id, ...body }, user: userOf(req) },
      (a) => a.updateMcuSchedule(params.conf, params.id, body || {})
    )
  );

  r.post('/api/mcus/:mcu/schedules/delete', { perm: 'console' }, ({ req, params, body }) => {
    const ids = (Array.isArray(body?.ids) ? body.ids : Array.isArray(body?.schedules) ? body.schedules : [])
      .map(String)
      .filter(Boolean);
    if (!ids.length) throw new HttpError(400, 'Chưa chọn lịch họp để xóa');
    return hub.act(
      { mcu: params.mcu, action: 'mcu.schedule.delete', detail: { ids }, user: userOf(req) },
      (a) => a.deleteMcuSchedules(ids)
    );
  });

  r.post('/api/mcus/:mcu/schedules/temporary', { perm: 'console' }, ({ req, params, body }) => {
    need(body, 'description', 'startTime');
    return hub.act(
      { mcu: params.mcu, action: 'mcu.schedule.temporary', detail: body, user: userOf(req) },
      (a) => a.scheduleTemporaryConference(body)
    );
  });

  // ---------- MCU Users & API Keys v2 (Part 2.5) ----------
  r.get('/api/mcus/:mcu/vinteo-users', { perm: 'admin' }, ({ params }) =>
    mcuOf(hub, params).adapter.listMcuUsers()
  );

  r.post('/api/mcus/:mcu/vinteo-users', { perm: 'admin' }, ({ req, params, body }) => {
    need(body, 'username');
    return hub.act(
      { mcu: params.mcu, action: 'mcu.user.create', detail: { username: body.username, role: body.role }, user: userOf(req) },
      (a) => a.createMcuUser(body)
    );
  });

  r.patch('/api/mcus/:mcu/vinteo-users/:id', { perm: 'admin' }, ({ req, params, body }) =>
    hub.act(
      { mcu: params.mcu, action: 'mcu.user.update', detail: { id: params.id }, user: userOf(req) },
      (a) => a.updateMcuUser(params.id, body || {})
    )
  );

  r.delete('/api/mcus/:mcu/vinteo-users/:id', { perm: 'admin' }, ({ req, params }) =>
    hub.act(
      { mcu: params.mcu, action: 'mcu.user.delete', detail: { id: params.id }, user: userOf(req) },
      (a) => a.deleteMcuUser(params.id)
    )
  );

  r.get('/api/mcus/:mcu/vinteo-api-keys', { perm: 'admin' }, ({ params }) =>
    mcuOf(hub, params).adapter.listMcuApiKeys()
  );

  r.post('/api/mcus/:mcu/vinteo-api-keys', { perm: 'admin' }, ({ req, params, body }) => {
    need(body, 'name');
    return hub.act(
      { mcu: params.mcu, action: 'mcu.apiKey.create', detail: { name: body.name }, user: userOf(req) },
      (a) => a.createMcuApiKey(body)
    );
  });

  r.patch('/api/mcus/:mcu/vinteo-api-keys/:id', { perm: 'admin' }, ({ req, params, body }) =>
    hub.act(
      { mcu: params.mcu, action: 'mcu.apiKey.update', detail: { id: params.id }, user: userOf(req) },
      (a) => a.updateMcuApiKey(params.id, body || {})
    )
  );

  r.delete('/api/mcus/:mcu/vinteo-api-keys/:id', { perm: 'admin' }, ({ req, params }) =>
    hub.act(
      { mcu: params.mcu, action: 'mcu.apiKey.delete', detail: { id: params.id }, user: userOf(req) },
      (a) => a.deleteMcuApiKey(params.id)
    )
  );
}
