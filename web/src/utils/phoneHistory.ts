import type { CdrRecord } from '@/types/vinteo';
import { canonicalCallTargetId } from '@/utils/participantList';

export type PhoneCallDirection = 'outgoing' | 'incoming' | 'missed';

export interface PhoneCallRecord {
  id: string;
  target: string;
  name: string;
  protocol: 'SIP' | 'H323';
  direction: PhoneCallDirection;
  ts: number;
  count: number;
  failed?: boolean;
}

const STORAGE_PREFIX = 'vinteo.phoneRecentCalls.v1:';
const HISTORY_EVENT = 'vinteo:phone-history-updated';
const MAX_HISTORY_ITEMS = 80;

function storageKey(mcuId: string): string {
  return `${STORAGE_PREFIX}${mcuId || 'default'}`;
}

export function normalizePhoneProtocol(proto?: string | null): 'SIP' | 'H323' {
  const upper = String(proto || '').trim().toUpperCase();
  return upper === 'H323' || upper === 'H.323' ? 'H323' : 'SIP';
}

export function normalizePhoneKey(target: string): string {
  const trimmed = String(target || '').trim();
  if (!trimmed) return '';
  const canon = canonicalCallTargetId(trimmed).toLowerCase();
  return canon || trimmed.toLowerCase();
}

export function loadPhoneHistory(mcuId: string): PhoneCallRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(storageKey(mcuId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is PhoneCallRecord => Boolean(item && typeof item === 'object' && item.target))
      .map((item): PhoneCallRecord => ({
        id: String(item.id || normalizePhoneKey(item.target)),
        target: String(item.target),
        name: String(item.name || item.target),
        protocol: normalizePhoneProtocol(item.protocol),
        direction:
          item.direction === 'incoming' || item.direction === 'missed'
            ? item.direction
            : ('outgoing' as PhoneCallDirection),
        ts: Number.isFinite(Number(item.ts)) ? Number(item.ts) : Date.now(),
        count: Math.max(1, Number(item.count) || 1),
        failed: Boolean(item.failed || item.direction === 'missed'),
      }))
      .sort((a, b) => b.ts - a.ts)
      .slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

function savePhoneHistory(mcuId: string, list: PhoneCallRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey(mcuId), JSON.stringify(list.slice(0, MAX_HISTORY_ITEMS)));
    window.dispatchEvent(new CustomEvent(HISTORY_EVENT, { detail: { mcuId } }));
  } catch {
    // ignore storage quota errors
  }
}

export function subscribePhoneHistory(mcuId: string, cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onEvent = (e: Event) => {
    const detail = (e as CustomEvent<{ mcuId?: string }>).detail;
    if (!detail?.mcuId || detail.mcuId === mcuId) cb();
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === storageKey(mcuId)) cb();
  };
  window.addEventListener(HISTORY_EVENT, onEvent);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(HISTORY_EVENT, onEvent);
    window.removeEventListener('storage', onStorage);
  };
}

export function recordPhoneCall(
  mcuId: string,
  entry: {
    target: string;
    name?: string;
    protocol?: string | null;
    direction?: PhoneCallDirection;
    failed?: boolean;
    ts?: number;
  }
): PhoneCallRecord[] {
  const target = String(entry.target || '').trim();
  if (!target) return loadPhoneHistory(mcuId);
  const key = normalizePhoneKey(target);
  const now = Number.isFinite(entry.ts) ? Number(entry.ts) : Date.now();
  const list = loadPhoneHistory(mcuId);
  const idx = list.findIndex((it) => it.id === key || normalizePhoneKey(it.target) === key);
  const protocol = normalizePhoneProtocol(entry.protocol);
  const direction: PhoneCallDirection = entry.failed
    ? 'missed'
    : entry.direction || 'outgoing';

  let next: PhoneCallRecord[];
  if (idx >= 0) {
    const prev = list[idx];
    const updated: PhoneCallRecord = {
      ...prev,
      target,
      name: entry.name && entry.name.trim() ? entry.name.trim() : prev.name || target,
      protocol: entry.protocol ? protocol : prev.protocol,
      direction,
      ts: Math.max(now, prev.ts),
      count: prev.count + 1,
      failed: Boolean(entry.failed || direction === 'missed'),
    };
    next = [updated, ...list.slice(0, idx), ...list.slice(idx + 1)];
  } else {
    const created: PhoneCallRecord = {
      id: key,
      target,
      name: entry.name && entry.name.trim() ? entry.name.trim() : target,
      protocol,
      direction,
      ts: now,
      count: 1,
      failed: Boolean(entry.failed || direction === 'missed'),
    };
    next = [created, ...list];
  }
  next.sort((a, b) => b.ts - a.ts);
  const trimmed = next.slice(0, MAX_HISTORY_ITEMS);
  savePhoneHistory(mcuId, trimmed);
  return trimmed;
}

export function markPhoneCallFailed(mcuId: string, target: string): void {
  const key = normalizePhoneKey(target);
  if (!key) return;
  const list = loadPhoneHistory(mcuId);
  const idx = list.findIndex((it) => it.id === key || normalizePhoneKey(it.target) === key);
  if (idx < 0) return;
  const prev = list[idx];
  if (prev.failed && prev.direction === 'missed') return;
  const next = [...list];
  next[idx] = { ...prev, direction: 'missed', failed: true };
  savePhoneHistory(mcuId, next);
}

export function removePhoneCall(mcuId: string, id: string): PhoneCallRecord[] {
  const next = loadPhoneHistory(mcuId).filter((it) => it.id !== id);
  savePhoneHistory(mcuId, next);
  return next;
}

export function clearPhoneHistory(mcuId: string): void {
  savePhoneHistory(mcuId, []);
}

function parseCdrTimestamp(rec: CdrRecord): number {
  const raw = rec.endTime || rec.startTime || rec.callDate || rec.eventDate;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 1e12 ? raw : raw * 1000;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0) return num > 1e12 ? num : num * 1000;
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return ms;
  }
  return Date.now();
}

function isCdrFailed(rec: CdrRecord): boolean {
  const cause = String(rec.disconnectCause || rec.status || '').toLowerCase();
  if (/(timeout|busy|reject|fail|error|unreach|no answer|cancel|unavailable|refused|404|408|480|486|487|503)/.test(cause)) {
    return true;
  }
  const code = rec.hangupCode !== undefined && rec.hangupCode !== null ? Number(rec.hangupCode) : null;
  if (code !== null && Number.isFinite(code) && code !== 0 && code !== 16) {
    return true;
  }
  return false;
}

export function mergeCdrIntoHistory(local: PhoneCallRecord[], cdrs: CdrRecord[]): PhoneCallRecord[] {
  const map = new Map<string, PhoneCallRecord>();
  for (const item of local) {
    map.set(item.id, { ...item });
  }

  const cdrBuckets = new Map<
    string,
    {
      id: string;
      target: string;
      name: string;
      protocol: 'SIP' | 'H323';
      ts: number;
      count: number;
      failed: boolean;
    }
  >();

  for (const rec of cdrs) {
    const target = String(rec.number || rec.callerNumber || '').trim();
    if (!target) continue;
    const key = normalizePhoneKey(target);
    const ts = parseCdrTimestamp(rec);
    const failed = isCdrFailed(rec);
    const name = String(rec.name || rec.callerName || target).trim() || target;
    const protocol = normalizePhoneProtocol(rec.protocol);
    const existing = cdrBuckets.get(key);
    if (!existing) {
      cdrBuckets.set(key, { id: key, target, name, protocol, ts, count: 1, failed });
    } else {
      existing.count += 1;
      if (ts >= existing.ts) {
        existing.ts = ts;
        existing.failed = failed;
        if (name && name !== target) existing.name = name;
      }
    }
  }

  for (const [key, cdr] of cdrBuckets) {
    const localHit = map.get(key);
    if (!localHit) {
      map.set(key, {
        id: key,
        target: cdr.target,
        name: cdr.name,
        protocol: cdr.protocol,
        direction: cdr.failed ? 'missed' : 'incoming',
        ts: cdr.ts,
        count: cdr.count,
        failed: cdr.failed,
      });
    } else {
      const useCdrStatus = cdr.ts > localHit.ts;
      map.set(key, {
        ...localHit,
        name: localHit.name === localHit.target && cdr.name !== cdr.target ? cdr.name : localHit.name,
        ts: Math.max(localHit.ts, cdr.ts),
        count: Math.max(localHit.count, cdr.count),
        direction: useCdrStatus ? (cdr.failed ? 'missed' : 'incoming') : localHit.direction,
        failed: useCdrStatus ? cdr.failed : localHit.failed,
      });
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.ts - a.ts)
    .slice(0, MAX_HISTORY_ITEMS);
}

export function formatPhoneCallTime(ts: number, locale: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const hours24 = d.getHours();
  const mins = String(d.getMinutes()).padStart(2, '0');
  const day = d.getDate();
  const month = d.getMonth() + 1;
  const h12 = hours24 % 12 || 12;
  if (locale.startsWith('vi')) {
    const meridiem = hours24 < 12 ? 'SA' : 'CH';
    return `${h12}:${mins} ${meridiem} ${day}/${month}`;
  }
  const meridiem = hours24 < 12 ? 'AM' : 'PM';
  return `${h12}:${mins} ${meridiem} ${month}/${day}`;
}
