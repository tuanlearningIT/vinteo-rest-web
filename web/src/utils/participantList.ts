// Pure, allocation-minimal helpers for managing 100-500+ conference participants without UI jank.
import type { ParticipantInfo } from '@/types/vinteo';

export type ParticipantFilterMode =
  | 'all'
  | 'connected'
  | 'disconnected'
  | 'unmuted'
  | 'muted'
  | 'onstage'
  | 'speaking'
  | 'weak'
  | 'selected';

export interface ParticipantListStats {
  all: number;
  connected: number;
  disconnected: number;
  unmuted: number;
  muted: number;
  onstage: number;
  speaking: number;
  weak: number;
}

const stripProtoPrefix = (s: string): string => s.replace(/^(?:SIP|H323)\//i, '');

/**
 * Produces a stable string key representing the set of currently online participant IDs.
 * Changes ONLY when a participant joins or leaves — never on media/telemetry/speaking ticks.
 */
export function computeOnlineIdKey(parts: readonly ParticipantInfo[]): string {
  const ids: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.online) ids.push(String(p.id));
  }
  ids.sort();
  return ids.join('\x1f');
}

/**
 * Reconstructs a lookup Set of online participant IDs (both full and protocol-stripped) from a key.
 */
export function buildOnlineIdSet(key: string): Set<string> {
  const out = new Set<string>();
  if (!key) return out;
  const ids = key.split('\x1f');
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (!id) continue;
    out.add(id);
    const bare = stripProtoPrefix(id);
    if (bare !== id) out.add(bare);
  }
  return out;
}

function shallowEqualParticipant(a: ParticipantInfo, b: ParticipantInfo): boolean {
  if (a === b) return true;
  if (
    a.id !== b.id ||
    a.name !== b.name ||
    a.watermark !== b.watermark ||
    a.online !== b.online ||
    a.hidden !== b.hidden ||
    a.speaking !== b.speaking ||
    a.protocol !== b.protocol ||
    a.isLecturer !== b.isLecturer ||
    a.isModerator !== b.isModerator ||
    a.role !== b.role ||
    a.isAnonymous !== b.isAnonymous ||
    a.spectator !== b.spectator ||
    a.clientType !== b.clientType ||
    a.presenting !== b.presenting ||
    a.requestingFloor !== b.requestingFloor
  ) {
    return false;
  }
  const ma = a.media;
  const mb = b.media;
  if (ma !== mb) {
    if (!ma || !mb) return false;
    if (
      ma.mic !== mb.mic ||
      ma.camera !== mb.camera ||
      ma.audioOut !== mb.audioOut ||
      ma.videoOut !== mb.videoOut ||
      ma.micBlocked !== mb.micBlocked
    ) {
      return false;
    }
  }
  const sa = a.stats;
  const sb = b.stats;
  if (sa !== sb) {
    if (!sa || !sb) return false;
    if (
      sa.rxResolution !== sb.rxResolution ||
      sa.txResolution !== sb.txResolution ||
      sa.rxBitrate !== sb.rxBitrate ||
      sa.txBitrate !== sb.txBitrate ||
      sa.rxLossPct !== sb.rxLossPct ||
      sa.txLossPct !== sb.txLossPct ||
      sa.jitterMs !== sb.jitterMs ||
      sa.videoCodec !== sb.videoCodec ||
      sa.audioCodec !== sb.audioCodec
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Reuses existing ParticipantInfo object references for unchanged entries so memoized rows
 * (React.memo) skip reconciliation during SSE updates in 100-500+ participant rooms.
 */
export function mergeParticipantsWithStructuralSharing(
  prev: readonly ParticipantInfo[] | undefined,
  next: readonly ParticipantInfo[]
): ParticipantInfo[] {
  if (!prev || prev.length === 0) return next.slice();
  const prevById = new Map<string, ParticipantInfo>();
  for (let i = 0; i < prev.length; i++) {
    prevById.set(String(prev[i].id), prev[i]);
  }
  let anyChanged = prev.length !== next.length;
  const merged = new Array<ParticipantInfo>(next.length);
  for (let i = 0; i < next.length; i++) {
    const incoming = next[i];
    const existing = prevById.get(String(incoming.id));
    if (existing && shallowEqualParticipant(existing, incoming)) {
      merged[i] = existing;
      if (!anyChanged && prev[i] !== existing) anyChanged = true;
    } else {
      merged[i] = incoming;
      anyChanged = true;
    }
  }
  return anyChanged ? merged : (prev as ParticipantInfo[]);
}

export function applyParticipantsDelta(
  prev: readonly ParticipantInfo[],
  delta: {
    added?: readonly ParticipantInfo[];
    updated?: readonly ParticipantInfo[];
    removed?: readonly string[];
    order?: readonly string[];
  }
): ParticipantInfo[] {
  const byId = new Map<string, ParticipantInfo>();
  for (let i = 0; i < prev.length; i++) {
    byId.set(String(prev[i].id), prev[i]);
  }
  let changed = false;

  if (delta.removed && delta.removed.length > 0) {
    for (let i = 0; i < delta.removed.length; i++) {
      if (byId.delete(String(delta.removed[i]))) changed = true;
    }
  }
  if (delta.updated && delta.updated.length > 0) {
    for (let i = 0; i < delta.updated.length; i++) {
      const incoming = delta.updated[i];
      const pid = String(incoming.id);
      const existing = byId.get(pid);
      if (existing && shallowEqualParticipant(existing, incoming)) continue;
      byId.set(pid, incoming);
      changed = true;
    }
  }
  const appended: ParticipantInfo[] = [];
  if (delta.added && delta.added.length > 0) {
    for (let i = 0; i < delta.added.length; i++) {
      const incoming = delta.added[i];
      const pid = String(incoming.id);
      const existing = byId.get(pid);
      if (existing && shallowEqualParticipant(existing, incoming)) continue;
      if (!existing) appended.push(incoming);
      byId.set(pid, incoming);
      changed = true;
    }
  }

  let next: ParticipantInfo[];
  if (delta.order && delta.order.length > 0) {
    next = [];
    for (let i = 0; i < delta.order.length; i++) {
      const item = byId.get(String(delta.order[i]));
      if (item) next.push(item);
    }
  } else {
    next = [];
    for (let i = 0; i < prev.length; i++) {
      const item = byId.get(String(prev[i].id));
      if (item) next.push(item);
    }
    for (let i = 0; i < appended.length; i++) {
      next.push(appended[i]);
    }
  }

  if (!changed && next.length === prev.length && next.every((p, i) => p === prev[i])) {
    return prev as ParticipantInfo[];
  }
  return next;
}

export function isWeakParticipant(p: ParticipantInfo): boolean {
  if (!p.online) return false;
  const st = p.stats;
  if (!st) return false;
  const loss = Math.max(st.rxLossPct ?? 0, st.txLossPct ?? 0, st.loss ?? 0);
  return loss >= 2 || (st.jitterMs != null && st.jitterMs >= 30);
}

/**
 * Single O(N) pass to compute all filter badge counts.
 */
export function computeParticipantStats(
  parts: readonly ParticipantInfo[],
  cellIdxMap: ReadonlyMap<string, number>
): ParticipantListStats {
  let connected = 0;
  let disconnected = 0;
  let unmuted = 0;
  let muted = 0;
  let onstage = 0;
  let speaking = 0;
  let weak = 0;

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.online) {
      connected++;
      if (p.media?.mic) unmuted++;
      else muted++;
      if (p.speaking) speaking++;
      if (isWeakParticipant(p)) weak++;
    } else {
      disconnected++;
    }
    if (cellIdxMap.has(p.id)) onstage++;
  }

  return {
    all: parts.length,
    connected,
    disconnected,
    unmuted,
    muted,
    onstage,
    speaking,
    weak,
  };
}

export interface ResolvedStageSlot {
  pid: string | null;
  pinned: boolean;
  source: 'pinned' | 'mcu' | 'auto' | 'empty';
}

export interface ResolvedStageResult {
  resolvedSlots: ResolvedStageSlot[];
  overflowParts: ParticipantInfo[];
  onlineCount: number;
}

/**
 * Single source of truth for mapping participants onto mosaic stage slots (#1..#N):
 * 1. Pinned cells take top priority.
 * 2. Actual MCU nowOnScreen positions fill unpinned slots.
 * 3. Remaining slots auto-fill in O(N) priority order (lecturer -> speaking -> online order).
 */
export function resolveStageSlots(
  parts: readonly ParticipantInfo[],
  cells: readonly (string | null | undefined)[],
  onScreen: readonly (string | null | undefined)[],
  totalSlots: number
): ResolvedStageResult {
  let onlineCount = 0;
  const byId = new Map<string, ParticipantInfo>();
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    byId.set(p.id, p);
    if (p.online) onlineCount++;
  }

  if (totalSlots <= 0) {
    return {
      resolvedSlots: [],
      overflowParts: [],
      onlineCount,
    };
  }

  const used = new Set<string>();
  const resolvedSlots: ResolvedStageSlot[] = Array.from({ length: totalSlots }, () => ({
    pid: null,
    pinned: false,
    source: 'empty' as const,
  }));

  // 1. Pinned cells
  for (let i = 0; i < totalSlots; i++) {
    const pid = cells[i] || null;
    if (pid) {
      resolvedSlots[i] = { pid, pinned: true, source: 'pinned' };
      used.add(pid);
    }
  }

  // 2. Actual MCU nowOnScreen positions for unpinned cells
  for (let i = 0; i < totalSlots; i++) {
    if (resolvedSlots[i].pid) continue;
    const pid = onScreen[i] || null;
    const existing = pid ? byId.get(pid) : undefined;
    if (pid && !used.has(pid) && (!existing || existing.online)) {
      resolvedSlots[i] = { pid, pinned: false, source: 'mcu' };
      used.add(pid);
    }
  }

  // 3. O(N) 3-bucket auto-fill (lecturer -> speaking -> online order)
  const lecturers: ParticipantInfo[] = [];
  const speakers: ParticipantInfo[] = [];
  const others: ParticipantInfo[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p.online || used.has(p.id)) continue;
    if (p.isLecturer) lecturers.push(p);
    else if (p.speaking) speakers.push(p);
    else others.push(p);
  }
  const remaining = [...lecturers, ...speakers, ...others];
  let nextIdx = 0;
  for (let i = 0; i < totalSlots && nextIdx < remaining.length; i++) {
    if (resolvedSlots[i].pid) continue;
    const p = remaining[nextIdx++];
    resolvedSlots[i] = { pid: p.id, pinned: false, source: 'auto' };
    used.add(p.id);
  }

  return {
    resolvedSlots,
    overflowParts: remaining.slice(nextIdx),
    onlineCount,
  };
}

export interface FilterAndSortOptions {
  filter: ParticipantFilterMode;
  search: string;
  filterSelSet?: ReadonlySet<string> | null;
  cellIdxMap: ReadonlyMap<string, number>;
}

/**
 * Filters and sorts participants without calling localeCompare in the hot loop.
 * Online participants currently shown on the mosaic stage ALWAYS appear first in exact slot order (#1 -> #2 -> ... -> #N),
 * followed by off-stage online participants (lecturer -> speaking -> alphabetical), then disconnected participants.
 */
export function filterAndSortParticipants(
  parts: readonly ParticipantInfo[],
  opts: FilterAndSortOptions
): ParticipantInfo[] {
  const { filter, search, filterSelSet, cellIdxMap } = opts;
  const q = search.trim().toLowerCase();
  const filtered: ParticipantInfo[] = [];

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (filter === 'connected' && !p.online) continue;
    if (filter === 'disconnected' && p.online) continue;
    if (filter === 'unmuted' && (!p.online || !p.media?.mic)) continue;
    if (filter === 'muted' && (!p.online || p.media?.mic)) continue;
    if (filter === 'onstage' && !cellIdxMap.has(p.id)) continue;
    if (filter === 'speaking' && (!p.online || !p.speaking)) continue;
    if (filter === 'weak' && !isWeakParticipant(p)) continue;
    if (filter === 'selected' && (!filterSelSet || !filterSelSet.has(p.id))) continue;

    if (q) {
      const nameHit = (p.name || '').toLowerCase().includes(q);
      const idHit = !nameHit && String(p.id).toLowerCase().includes(q);
      const protoHit = !nameHit && !idHit && (p.protocol || '').toLowerCase().includes(q);
      const wmHit = !nameHit && !idHit && !protoHit && (p.watermark || '').toLowerCase().includes(q);
      if (!nameHit && !idHit && !protoHit && !wmHit) continue;
    }
    filtered.push(p);
  }

  // Precompute sort keys once per surviving item (Schwartzian transform)
  const keyed = filtered.map((p) => {
    const slotIdx = cellIdxMap.get(p.id);
    const hasSlot = slotIdx !== undefined;
    const tier = p.online
      ? hasSlot
        ? 0
        : p.isLecturer
          ? 1
          : p.speaking
            ? 2
            : 3
      : hasSlot
        ? 4
        : 5;
    const slotOrder = hasSlot ? slotIdx : 999999;
    const label = (p.name || p.id || '').toLowerCase();
    return { p, tier, slotOrder, label };
  });

  keyed.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.slotOrder !== b.slotOrder) return a.slotOrder - b.slotOrder;
    if (a.label < b.label) return -1;
    if (a.label > b.label) return 1;
    return 0;
  });

  return keyed.map((k) => k.p);
}
