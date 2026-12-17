import { HttpError, need, type ApiRouter } from '../router.ts';
import type { ApiDeps } from './types.ts';

export function registerBrandingRoutes(r: ApiRouter, { jsonStore, auditService, userOf }: ApiDeps) {
  r.get('/api/branding', () => jsonStore.getBranding());

  r.put('/api/branding', { perm: 'admin' }, async ({ req, body }) => {
    const out = await jsonStore.updateBranding(body || {});
    await auditService.write(userOf(req), 'branding.update', out);
    return out;
  });

  r.post('/api/branding/logo', { perm: 'admin' }, async ({ req, body }) => {
    need(body, 'data');
    try {
      const m = /^data:image\/([a-z0-9+.-]+);base64,(.+)$/i.exec(String(body.data));
      const base64 = m ? m[2] : String(body.data);
      let ext = '.png';
      if (m) {
        const sub = m[1].toLowerCase();
        if (sub.includes('svg')) ext = '.svg';
        else if (sub.includes('jpeg') || sub.includes('jpg')) ext = '.jpg';
        else if (sub.includes('webp')) ext = '.webp';
      } else if (body.ext) {
        ext = body.ext;
      }
      const out = await jsonStore.saveLogo(base64, ext);
      await auditService.write(userOf(req), 'branding.logoUpload', { ext });
      return out;
    } catch (e: any) {
      throw new HttpError(400, e.message);
    }
  });

  r.delete('/api/branding/logo', { perm: 'admin' }, async ({ req }) => {
    const out = await jsonStore.deleteLogo();
    await auditService.write(userOf(req), 'branding.logoDelete', {});
    return out;
  });

  r.get('/api/branding/logo', async ({ res }) => {
    const file = await jsonStore.readLogo();
    if (!file) {
      res.writeHead(404);
      res.end();
      return;
    }
    const headers: Record<string, string> = {
      'Content-Type': file.mime,
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    };
    if (file.isSvg) headers['Content-Security-Policy'] = "default-src 'none'; sandbox";
    res.writeHead(200, headers);
    res.end(file.buf);
  });

  r.post('/api/branding/background', { perm: 'admin', maxBodyBytes: 4 * 1024 * 1024 }, async ({ req, body }) => {
    need(body, 'data');
    try {
      const m = /^data:image\/([a-z0-9+.-]+);base64,(.+)$/i.exec(String(body.data));
      const base64 = m ? m[2] : String(body.data);
      let ext = '.jpg';
      if (m) {
        const sub = m[1].toLowerCase();
        if (sub.includes('png')) ext = '.png';
        else if (sub.includes('webp')) ext = '.webp';
        else if (sub.includes('jpeg') || sub.includes('jpg')) ext = '.jpg';
        else throw new Error('Chỉ hỗ trợ định dạng JPG, PNG hoặc WEBP cho hình nền');
      } else if (body.ext) {
        ext = body.ext;
      }
      const out = await jsonStore.saveBackground(base64, ext);
      await auditService.write(userOf(req), 'branding.backgroundUpload', { ext });
      return out;
    } catch (e: any) {
      throw new HttpError(400, e.message);
    }
  });

  r.delete('/api/branding/background', { perm: 'admin' }, async ({ req }) => {
    const out = await jsonStore.deleteBackground();
    await auditService.write(userOf(req), 'branding.backgroundDelete', {});
    return out;
  });

  r.get('/api/branding/background', async ({ res }) => {
    const file = await jsonStore.readBackground();
    if (!file) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': file.mime,
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(file.buf);
  });
}
