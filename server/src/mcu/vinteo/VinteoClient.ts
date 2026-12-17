// Low-level HTTP client for the Vinteo VCS server API.
import https from 'node:https';
import http from 'node:http';

export class VinteoApiError extends Error {
  httpStatus?: number;
  vendorStatus?: string;
  fieldErrors?: Record<string, string>;
  method?: string;
  path?: string;
  constructor(
    message: string,
    { httpStatus, vendorStatus, fieldErrors, method, path }: {
      httpStatus?: number;
      vendorStatus?: string;
      fieldErrors?: Record<string, string>;
      method?: string;
      path?: string;
    } = {}
  ) {
    super(message);
    this.name = 'VinteoApiError';
    this.httpStatus = httpStatus;
    this.vendorStatus = vendorStatus;
    this.fieldErrors = fieldErrors;
    this.method = method;
    this.path = path;
  }
}

export interface VinteoClientOptions {
  baseUrl?: string;
  username?: string;
  password?: string;
  apiKey?: string;
  insecureTLS?: boolean;
  ca?: string | Buffer;
  timeoutMs?: number;
  logger?: (level: string, msg: string, meta?: any) => void;
}

export class VinteoClient {
  baseUrl: string;
  username?: string;
  password?: string;
  apiKey?: string;
  timeoutMs: number;
  log: (level: string, msg: string, meta?: any) => void;
  userAgent: string;
  _transport: typeof https | typeof http;
  _agent: https.Agent | http.Agent;
  _access: { token: string; expiresAt: number } | null;
  _refresh: string | null;
  _authPromise: Promise<void> | null;

  constructor({ baseUrl, username, password, apiKey, insecureTLS = false, ca, timeoutMs = 15000, logger }: VinteoClientOptions = {}) {
    if (!baseUrl) throw new Error('VinteoClient: baseUrl is required');
    if (!apiKey && !(username && password)) {
      throw new Error('VinteoClient: provide apiKey, or username + password');
    }
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.username = username;
    this.password = password;
    this.apiKey = apiKey;
    this.timeoutMs = timeoutMs;
    this.log = logger || (() => {});
    this.userAgent = 'Mozilla/5.0 (compatible; mcu-console/0.2)';

    const isHttps = this.baseUrl.startsWith('https:');
    this._transport = isHttps ? https : http;
    this._agent = isHttps
      ? new https.Agent({ keepAlive: true, maxSockets: 16, rejectUnauthorized: !insecureTLS, ...(ca ? { ca } : {}) })
      : new http.Agent({ keepAlive: true, maxSockets: 16 });

    this._access = null;
    this._refresh = null;
    this._authPromise = null;
  }

  async close(): Promise<void> {
    this._agent.destroy();
  }

  v1(method: string, path: string, opts: { body?: any; query?: Record<string, any> } = {}) {
    return this.request(method, `/api/v1${path}`, opts);
  }
  v2(method: string, path: string, opts: { body?: any; query?: Record<string, any> } = {}) {
    return this.request(method, `/api/v2${path}`, opts);
  }

  async request(method: string, path: string, { body, query }: { body?: any; query?: Record<string, any> } = {}, _retried = false): Promise<{ data: any; total?: number; httpStatus: number }> {
    const url = new URL(this.baseUrl + path);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
      }
    }

    const usedToken = this._access?.token ?? null;
    const headers = { Accept: 'application/json', ...(await this._authHeaders()) };
    const sentToken = this._access?.token ?? usedToken;
    const res = await this._send(method, url, headers, body, path);

    if (res.status === 401 && !this.apiKey && !_retried) {
      this.log('debug', 'vinteo: 401, re-authenticating', { path });
      if (!sentToken || this._access?.token === sentToken) {
        this._access = null;
        await this._ensureAuth({ forceRefresh: true });
      }
      return this.request(method, path, { body, query }, true);
    }

    const json = parseJson(res.text);
    const ok = res.status >= 200 && res.status < 300;
    const isJsendFail = Boolean(json && typeof json === 'object' && (json.status === 'fail' || json.status === 'error'));
    if (!ok || isJsendFail) {
      const vendorStatus = json?.status;
      const fieldErrors = vendorStatus === 'fail' && json?.data && typeof json.data === 'object' ? json.data : undefined;
      const msg = json?.message || (fieldErrors && Object.values(fieldErrors).join('; ')) || snippet(res.text) || `HTTP ${res.status}`;
      throw new VinteoApiError(`Vinteo ${method} ${path} -> ${res.status}: ${msg}`, {
        httpStatus: res.status, vendorStatus, fieldErrors, method, path,
      });
    }

    const totalHeader = res.headers['x-total-count'];
    const parsedTotal = totalHeader != null && String(totalHeader).trim() !== '' ? Number(totalHeader) : NaN;
    const isJsendSuccess = Boolean(json && typeof json === 'object' && json.status === 'success' && 'data' in json);
    return {
      data: isJsendSuccess ? json.data : json,
      total: Number.isFinite(parsedTotal) ? parsedTotal : undefined,
      httpStatus: res.status,
    };
  }

  async binary(path: string, _retried = false): Promise<{ contentType: string; buffer: Buffer }> {
    const usedToken = this._access?.token ?? null;
    const headers = { Accept: 'image/*,*/*', ...(await this._authHeaders()) };
    const sentToken = this._access?.token ?? usedToken;
    const res = await this._send('GET', new URL(this.baseUrl + path), headers, undefined, path, { asBinary: true });
    if (res.status === 401 && !this.apiKey && !_retried) {
      if (!sentToken || this._access?.token === sentToken) {
        this._access = null;
        await this._ensureAuth({ forceRefresh: true });
      }
      return this.binary(path, true);
    }
    if (res.status < 200 || res.status >= 300) {
      throw new VinteoApiError(`Vinteo GET ${path} -> ${res.status}`, { httpStatus: res.status, method: 'GET', path });
    }
    return { contentType: String(res.headers['content-type'] || 'application/octet-stream'), buffer: res.buffer };
  }

  async streamBinary(path: string, _retried = false): Promise<{ contentType: string; contentLength?: string; stream: http.IncomingMessage }> {
    const headers: Record<string, string> = { 'User-Agent': this.userAgent, Accept: '*/*', ...(await this._authHeaders()) };
    const url = new URL(this.baseUrl + path);

    const upstream = await new Promise<http.IncomingMessage>((resolve, reject) => {
      const req = this._transport.request(url, { method: 'GET', headers, agent: this._agent }, (res) => resolve(res));
      req.setTimeout(this.timeoutMs, () => req.destroy(new Error(`timeout after ${this.timeoutMs} ms`)));
      req.on('error', (err) => reject(new VinteoApiError(`Network error calling GET ${path}: ${err.message}`, { method: 'GET', path })));
      req.end();
    });

    const status = upstream.statusCode || 0;
    if (status === 401 && !this.apiKey && !_retried) {
      upstream.resume();
      this._access = null;
      await this._ensureAuth({ forceRefresh: true });
      return this.streamBinary(path, true);
    }
    if (status < 200 || status >= 300) {
      upstream.resume();
      throw new VinteoApiError(`Vinteo GET ${path} -> ${status}`, { httpStatus: status, method: 'GET', path });
    }
    return {
      contentType: String(upstream.headers['content-type'] || 'application/octet-stream'),
      contentLength: typeof upstream.headers['content-length'] === 'string' ? upstream.headers['content-length'] : undefined,
      stream: upstream,
    };
  }

  _send(
    method: string,
    url: URL,
    headers: Record<string, any>,
    body: any,
    pathForErrors: string,
    { asBinary = false }: { asBinary?: boolean } = {}
  ): Promise<{ status: number; headers: http.IncomingHttpHeaders; buffer: Buffer; text: string }> {
    const payload = body !== undefined ? Buffer.from(JSON.stringify(body)) : null;
    const h: Record<string, any> = { 'User-Agent': this.userAgent, ...headers };
    if (payload) { h['Content-Type'] = 'application/json'; h['Content-Length'] = payload.length; }

    return new Promise((resolve, reject) => {
      const req = this._transport.request(url, { method, headers: h, agent: this._agent }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => {
          const buffer = Buffer.concat(chunks);
          resolve({ status: res.statusCode || 0, headers: res.headers, buffer, text: asBinary ? '' : buffer.toString('utf8') });
        });
        res.on('error', reject);
      });
      req.setTimeout(this.timeoutMs, () => req.destroy(new Error(`timeout after ${this.timeoutMs} ms`)));
      req.on('error', (err) => reject(new VinteoApiError(`Network error calling ${method} ${pathForErrors}: ${err.message}`, { method, path: pathForErrors })));
      if (payload) req.write(payload);
      req.end();
    });
  }

  async _authHeaders(): Promise<Record<string, string>> {
    if (this.apiKey) return { 'X-API-KEY': this.apiKey };
    await this._ensureAuth();
    return { Authorization: `Bearer ${this._access!.token}` };
  }

  async _ensureAuth({ forceRefresh = false } = {}): Promise<void> {
    const fresh = this._access && this._access.expiresAt - Date.now() > 60_000;
    if (fresh && !forceRefresh) return;
    if (!this._authPromise) {
      this._authPromise = (async () => {
        try {
          if (this._refresh) {
            try { await this._doRefresh(); return; }
            catch (e: any) { this.log('warn', 'vinteo: refresh failed, logging in again', { err: e.message }); }
          }
          await this._doLogin();
        } finally {
          this._authPromise = null;
        }
      })();
    }
    await this._authPromise;
  }

  async _doLogin(): Promise<void> {
    const data = await this._authCall('POST', '/api/v1/auth/jwt', null, { username: this.username, password: this.password });
    this._storeTokens(data);
    this.log('info', 'vinteo: logged in', { user: this.username });
  }

  async _doRefresh(): Promise<void> {
    const data = await this._authCall('GET', '/api/v1/auth/refresh', this._refresh, undefined);
    this._storeTokens(data);
    this.log('debug', 'vinteo: token refreshed');
  }

  async _authCall(method: string, path: string, bearer: string | null, body: any): Promise<any> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (bearer) headers.Authorization = `Bearer ${bearer}`;
    const res = await this._send(method, new URL(this.baseUrl + path), headers, body, path);
    const json = parseJson(res.text);
    if (res.status < 200 || res.status >= 300 || json?.status !== 'success') {
      const why = json?.message || snippet(res.text) || 'no response body';
      throw new VinteoApiError(`Vinteo auth ${path} failed (${res.status}): ${why}`, {
        httpStatus: res.status, vendorStatus: json?.status, method, path,
      });
    }
    return json.data;
  }

  _storeTokens(data: any): void {
    const token = data?.token ?? data?.accessToken ?? data?.access_token;
    const refresh = data?.refresh ?? data?.refreshToken ?? data?.refresh_token;
    if (!token) throw new VinteoApiError('Vinteo auth response has no token field');
    this._access = { token, expiresAt: jwtExpiry(token) ?? Date.now() + 55 * 60_000 };
    if (refresh) this._refresh = refresh;
  }
}

function snippet(text: string): string {
  if (!text) return '';
  return String(text).replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
}

function parseJson(text: string): any {
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

function jwtExpiry(token: string): number | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}
