import { MOSAIC_LIST } from '../../../../shared/mosaics.ts';
import type { ApiRouter } from '../router.ts';
import { mcuOf, type ApiDeps } from './types.ts';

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

  r.get('/api/mcus/:mcu/cdr', { perm: 'audit.view' }, ({ params, query }) =>
    mcuOf(hub, params).adapter.listCdr({
      from: query.from || new Date(Date.now() - 7 * 86400e3).toISOString().slice(0, 10),
      to: query.to || new Date().toISOString().slice(0, 10),
      search: query.search || '',
      limit: Number(query.limit) || 50,
      offset: Number(query.offset) || 0,
    })
  );

  r.get('/api/mcus/:mcu/recordings', { perm: 'recordings.view' }, ({ params, query }) =>
    mcuOf(hub, params).adapter.listRecordings({
      limit: Number(query.limit) || 50,
      offset: Number(query.offset) || 0,
      search: query.search || '',
      from: query.from || undefined,
      to: query.to || undefined,
    })
  );

  r.get('/api/mcus/:mcu/recordings/:id/download', { perm: 'recordings.view' }, async ({ params, res }) => {
    const adapter = mcuOf(hub, params).adapter;
    const { contentType, contentLength, stream } = await adapter.client.streamBinary(
      `/api/v2/recordings/downloadSource/${encodeURIComponent(params.id)}`
    );
    const safeId = String(params.id).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'file';
    const headers: Record<string, string> = {
      'Content-Type': contentType || 'application/octet-stream',
      'Content-Disposition': `attachment; filename="recording-${safeId}.mp4"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    if (contentLength) headers['Content-Length'] = contentLength;
    res.writeHead(200, headers);
    res.on('close', () => { if (!stream.destroyed) stream.destroy(); });
    stream.on('error', () => { if (!res.writableEnded) res.destroy(); });
    stream.pipe(res);
  });

  r.delete('/api/mcus/:mcu/recordings/:id', { perm: 'recordings.delete' }, ({ req, params }) =>
    hub.act(
      { mcu: params.mcu, action: 'recording.delete', detail: { id: params.id }, user: userOf(req) },
      (a) => a.deleteRecording(params.id)
    )
  );
}
