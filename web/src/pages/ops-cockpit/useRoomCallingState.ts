import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { opsApi } from '@/services/opsApi';
import type {
  ConferenceDetail,
  ConferenceSummary,
  DirectoryEntry,
  ParticipantInfo,
  SharedAddressbook,
} from '@/types/vinteo';
import { canonicalCallTargetId, isEphemeralBrowserParticipant, stripProtoPrefix } from '@/utils/participantList';
import { markPhoneCallFailed } from '@/utils/phoneHistory';

export { canonicalCallTargetId, stripProtoPrefix };

export interface CallingTargetEntry {
  confId: string;
  id: string;
  name: string;
  protocol: string;
}

export interface PendingSlotPin {
  confId: string;
  id: string;
  cellIdx: number;
  label?: string;
  expiresAt: number;
}

interface CancelledTargetGuard {
  expiresAt: number;
  disconnectSent: boolean;
}

const EMPTY_CALLING_TARGETS: CallingTargetEntry[] = [];
const EMPTY_CALLING_IDS: Set<string> = new Set();
const CANCEL_GUARD_MS = 15_000;

function matchesCallId(a: string, b: string): boolean {
  if (a === b) return true;
  if (stripProtoPrefix(a) === stripProtoPrefix(b)) return true;
  return canonicalCallTargetId(a) === canonicalCallTargetId(b);
}

interface UseRoomCallingStateParams {
  mcuId: string;
  activeConfId: string;
  effectiveConf: ConferenceSummary | null;
  detail: ConferenceDetail | null;
  parts: ParticipantInfo[];
  directory: DirectoryEntry[];
  sharedAddressbook: SharedAddressbook;
  place: (idx: number, source: Record<string, unknown>, label?: string) => Promise<void>;
  onOptimisticDisconnect?: (ids: string[]) => void;
  onScheduleRefresh?: (delayMs?: number) => void;
}

export function useRoomCallingState({
  mcuId,
  activeConfId,
  effectiveConf,
  detail,
  parts,
  directory,
  sharedAddressbook,
  place,
  onOptimisticDisconnect,
  onScheduleRefresh,
}: UseRoomCallingStateParams) {
  const [callingMap, setCallingMap] = useState<Record<string, CallingTargetEntry>>({});

  const callingTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const autoClearingCellsRef = useRef<Map<string, number>>(new Map());
  const pendingSlotPinsRef = useRef<PendingSlotPin[]>([]);
  const cancelledTargetsRef = useRef<Map<string, CancelledTargetGuard>>(new Map());

  const partsRef = useRef(parts);
  const detailCellsRef = useRef(detail?.layout?.cells);

  useEffect(() => {
    partsRef.current = parts;
    detailCellsRef.current = detail?.layout?.cells;
  });

  useEffect(() => {
    const timers = callingTimersRef.current;
    const clearMap = autoClearingCellsRef.current;
    const cancelledMap = cancelledTargetsRef.current;
    return () => {
      for (const t of Object.values(timers)) clearTimeout(t);
      clearMap.clear();
      cancelledMap.clear();
    };
  }, []);

  const dirMap = useMemo(() => {
    const m = new Map<string, DirectoryEntry>();
    for (const d of directory) m.set(d.number, d);
    return m;
  }, [directory]);

  const abMap = useMemo(() => {
    const m = new Map<string, (typeof sharedAddressbook.entries)[number]>();
    for (const e of sharedAddressbook.entries) m.set(e.address, e);
    return m;
  }, [sharedAddressbook]);

  const clearCalling = useCallback(
    (rawIds: string[]) => {
      if (!activeConfId || rawIds.length === 0) return;
      const cleaned = rawIds.map((r) => String(r).trim()).filter(Boolean);
      if (cleaned.length === 0) return;
      const prefix = `${activeConfId}:`;
      const keysToRemove = new Set<string>();
      for (const id of cleaned) {
        keysToRemove.add(`${prefix}${id}`);
        keysToRemove.add(`${prefix}${stripProtoPrefix(id)}`);
        keysToRemove.add(`${prefix}${canonicalCallTargetId(id)}`);
      }
      for (const k of Object.keys(callingTimersRef.current)) {
        if (!k.startsWith(prefix)) continue;
        const kId = k.slice(prefix.length);
        if (cleaned.some((id) => matchesCallId(kId, id))) keysToRemove.add(k);
      }
      for (const k of keysToRemove) {
        if (callingTimersRef.current[k]) {
          clearTimeout(callingTimersRef.current[k]);
          delete callingTimersRef.current[k];
        }
      }
      setCallingMap((cur) => {
        let changed = false;
        const copy = { ...cur };
        for (const k of Object.keys(copy)) {
          if (
            keysToRemove.has(k) ||
            (k.startsWith(prefix) && cleaned.some((id) => matchesCallId(k.slice(prefix.length), id)))
          ) {
            delete copy[k];
            changed = true;
          }
        }
        return changed ? copy : cur;
      });
      pendingSlotPinsRef.current = pendingSlotPinsRef.current.filter(
        (item) => !(item.confId === activeConfId && cleaned.some((id) => matchesCallId(item.id, id)))
      );
    },
    [activeConfId]
  );

  const markCalling = useCallback(
    (targets: Array<{ id: string; name?: string; protocol?: string }>) => {
      if (!activeConfId || targets.length === 0) return;
      const entries: Array<{ key: string; entry: CallingTargetEntry }> = [];
      for (const t of targets) {
        const id = String(t.id).trim();
        if (!id) continue;
        cancelledTargetsRef.current.delete(`${activeConfId}:${canonicalCallTargetId(id)}`);
        const key = `${activeConfId}:${id}`;
        const dirHit = dirMap.get(id);
        const abHit = abMap.get(id);
        entries.push({
          key,
          entry: {
            confId: activeConfId,
            id,
            name: t.name || dirHit?.name || abHit?.name || id,
            protocol: t.protocol || dirHit?.protocol || abHit?.protocol || 'SIP',
          },
        });
      }
      if (entries.length === 0) return;

      setCallingMap((prev) => {
        const next = { ...prev };
        for (const { key, entry } of entries) next[key] = entry;
        return next;
      });

      for (const { key, entry } of entries) {
        if (callingTimersRef.current[key]) clearTimeout(callingTimersRef.current[key]);
        callingTimersRef.current[key] = setTimeout(() => {
          delete callingTimersRef.current[key];
          if (mcuId) markPhoneCallFailed(mcuId, entry.id);
          setCallingMap((cur) => {
            if (!(key in cur)) return cur;
            const copy = { ...cur };
            delete copy[key];
            return copy;
          });
        }, 22_000);
      }
    },
    [activeConfId, dirMap, abMap, mcuId]
  );

  // Permanently clear callingMap entries once a matching participant connects so a later disconnect
  // never resurrects a stale "Đang gọi..." row.
  useEffect(() => {
    if (!activeConfId) return;
    const onlineExact = new Set<string>();
    const onlineBare = new Set<string>();
    const onlineCanon = new Set<string>();
    for (const p of parts) {
      if (!p.online || isEphemeralBrowserParticipant(p)) continue;
      const pid = String(p.id);
      onlineExact.add(pid);
      onlineBare.add(stripProtoPrefix(pid));
      onlineCanon.add(canonicalCallTargetId(pid));
    }
    if (onlineExact.size === 0) return;
    const prefix = `${activeConfId}:`;
    setCallingMap((cur) => {
      let changed = false;
      const copy = { ...cur };
      for (const [k, entry] of Object.entries(copy)) {
        if (!k.startsWith(prefix)) continue;
        const eid = entry.id;
        if (
          onlineExact.has(eid) ||
          onlineBare.has(stripProtoPrefix(eid)) ||
          onlineCanon.has(canonicalCallTargetId(eid))
        ) {
          delete copy[k];
          if (callingTimersRef.current[k]) {
            clearTimeout(callingTimersRef.current[k]);
            delete callingTimersRef.current[k];
          }
          changed = true;
        }
      }
      return changed ? copy : cur;
    });
  }, [activeConfId, parts]);

  const activeCallingTargets = useMemo(() => {
    const vals = Object.values(callingMap);
    if (vals.length === 0) return EMPTY_CALLING_TARGETS;
    const onlineSet = new Set<string>();
    for (const p of parts) {
      if (!p.online || isEphemeralBrowserParticipant(p)) continue;
      const pid = String(p.id);
      onlineSet.add(pid);
      onlineSet.add(stripProtoPrefix(pid));
      onlineSet.add(canonicalCallTargetId(pid));
    }
    const filtered = vals.filter(
      (entry) =>
        entry.confId === activeConfId &&
        !onlineSet.has(entry.id) &&
        !onlineSet.has(stripProtoPrefix(entry.id)) &&
        !onlineSet.has(canonicalCallTargetId(entry.id))
    );
    return filtered.length > 0 ? filtered : EMPTY_CALLING_TARGETS;
  }, [callingMap, activeConfId, parts]);

  const activeCallingIds = useMemo(() => {
    if (activeCallingTargets.length === 0) return EMPTY_CALLING_IDS;
    const s = new Set<string>();
    for (const t of activeCallingTargets) {
      s.add(t.id);
      s.add(stripProtoPrefix(t.id));
      s.add(canonicalCallTargetId(t.id));
    }
    return s;
  }, [activeCallingTargets]);

  const activeCallingIdsRef = useRef(activeCallingIds);
  useEffect(() => {
    activeCallingIdsRef.current = activeCallingIds;
  });

  const queuePendingPin = useCallback(
    (id: string, cellIdx: number, label?: string) => {
      if (!activeConfId) return;
      const now = Date.now();
      pendingSlotPinsRef.current = [
        ...pendingSlotPinsRef.current.filter(
          (item) =>
            item.expiresAt > now &&
            !(item.confId === activeConfId && (matchesCallId(item.id, id) || item.cellIdx === cellIdx))
        ),
        { confId: activeConfId, id, cellIdx, label, expiresAt: now + 30_000 },
      ];
    },
    [activeConfId]
  );

  const cancelCalling = useCallback(
    (rawId: string) => {
      if (!activeConfId) return;
      const id = String(rawId).trim();
      if (!id) return;
      clearCalling([id]);
      const canonId = canonicalCallTargetId(id);
      cancelledTargetsRef.current.set(`${activeConfId}:${canonId}`, {
        expiresAt: Date.now() + CANCEL_GUARD_MS,
        disconnectSent: false,
      });

      const matched = partsRef.current.find(
        (p) => String(p.id) === id || (!isEphemeralBrowserParticipant(p) && matchesCallId(String(p.id), id))
      );
      const disconnectId = matched ? String(matched.id) : id;
      if (matched?.online) {
        onOptimisticDisconnect?.([disconnectId]);
      } else if (mcuId) {
        markPhoneCallFailed(mcuId, id);
      }
      if (mcuId) {
        void opsApi
          .action(mcuId, activeConfId, 'disconnect', [disconnectId], false)
          .catch(() => {})
          .finally(() => onScheduleRefresh?.(700));
        const pinnedCells = detailCellsRef.current || [];
        const indicesToClear: number[] = [];
        pinnedCells.forEach((cellPid, idx) => {
          if (!cellPid) return;
          const s = String(cellPid);
          if (matchesCallId(s, id) || matchesCallId(s, disconnectId)) {
            indicesToClear.push(idx);
          }
        });
        if (indicesToClear.length > 0) {
          void (async () => {
            for (const idx of indicesToClear) {
              await opsApi.clear(mcuId, activeConfId, idx).catch(() => {});
            }
          })();
        }
      }
    },
    [activeConfId, clearCalling, mcuId, onOptimisticDisconnect, onScheduleRefresh]
  );

  // If a cancelled dial-out arrives late from Vinteo as online, immediately tear it down once.
  useEffect(() => {
    if (!mcuId || !activeConfId || cancelledTargetsRef.current.size === 0) return;
    const now = Date.now();
    for (const [k, guard] of cancelledTargetsRef.current) {
      if (guard.expiresAt <= now) cancelledTargetsRef.current.delete(k);
    }
    if (cancelledTargetsRef.current.size === 0) return;

    const toDisconnect: string[] = [];
    for (const p of parts) {
      if (!p.online || isEphemeralBrowserParticipant(p)) continue;
      const key = `${activeConfId}:${canonicalCallTargetId(String(p.id))}`;
      const guard = cancelledTargetsRef.current.get(key);
      if (guard && !guard.disconnectSent && guard.expiresAt > now) {
        guard.disconnectSent = true;
        toDisconnect.push(String(p.id));
      }
    }
    if (toDisconnect.length === 0) return;
    onOptimisticDisconnect?.(toDisconnect);
    void opsApi
      .action(mcuId, activeConfId, 'disconnect', toDisconnect, false)
      .catch(() => {})
      .finally(() => onScheduleRefresh?.(700));
  }, [activeConfId, mcuId, onOptimisticDisconnect, onScheduleRefresh, parts]);

  // Auto-pin endpoints queued for a stage slot once they connect
  useEffect(() => {
    if (!activeConfId || !effectiveConf?.active) return;
    const pending = pendingSlotPinsRef.current;
    if (pending.length === 0) return;
    const now = Date.now();
    const onlineParts = parts.filter((p) => p.online);
    const remaining: PendingSlotPin[] = [];
    const matched: Array<{ cellIdx: number; pid: string; label?: string }> = [];

    for (const item of pending) {
      if (item.expiresAt <= now) continue;
      if (item.confId !== activeConfId) {
        remaining.push(item);
        continue;
      }
      const found = onlineParts.find(
        (p) => String(p.id) === item.id || (!isEphemeralBrowserParticipant(p) && matchesCallId(String(p.id), item.id))
      );
      if (found) {
        matched.push({ cellIdx: item.cellIdx, pid: String(found.id), label: item.label || found.name });
      } else {
        remaining.push(item);
      }
    }
    pendingSlotPinsRef.current = remaining;
    if (matched.length === 0) return;
    let cancelled = false;
    void (async () => {
      for (const m of matched) {
        if (cancelled) break;
        await place(m.cellIdx, { kind: 'participant', id: m.pid }, m.label);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [place, activeConfId, effectiveConf?.active, parts]);

  // Auto-clear pinned stage cells whose participant went offline (and isn't currently redialing)
  useEffect(() => {
    if (!mcuId || !activeConfId || !effectiveConf?.active) return;
    if (detail?.id && String(detail.id) !== String(activeConfId)) return;
    const pinnedCells = detail?.layout?.cells || [];
    if (!pinnedCells.length) return;
    const now = Date.now();
    for (const [k, ts] of autoClearingCellsRef.current) {
      if (now - ts > 30_000) autoClearingCellsRef.current.delete(k);
    }
    const byId = new Map<string, ParticipantInfo>();
    for (const p of parts) {
      const id = String(p.id);
      if (!byId.has(id) || p.online) byId.set(id, p);
      if (isEphemeralBrowserParticipant(p)) continue;
      const bare = stripProtoPrefix(id);
      const canon = canonicalCallTargetId(id);
      if (!byId.has(bare) || p.online) byId.set(bare, p);
      if (!byId.has(canon) || p.online) byId.set(canon, p);
    }

    const toClear: number[] = [];
    for (let idx = 0; idx < pinnedCells.length; idx++) {
      const rawPid = pinnedCells[idx];
      if (!rawPid) continue;
      const pid = String(rawPid);
      const barePid = stripProtoPrefix(pid);
      const canonPid = canonicalCallTargetId(pid);
      const p = byId.get(pid) ?? byId.get(barePid) ?? byId.get(canonPid);
      if (p?.online) continue;
      if (activeCallingIds.has(pid) || activeCallingIds.has(barePid) || activeCallingIds.has(canonPid)) continue;

      const clearKey = `${mcuId}:${activeConfId}:${idx}:${pid}`;
      const lastAttempt = autoClearingCellsRef.current.get(clearKey) ?? 0;
      if (now - lastAttempt < 4000) continue;
      autoClearingCellsRef.current.set(clearKey, now);
      toClear.push(idx);
    }
    if (toClear.length === 0) return;
    let cancelled = false;
    void (async () => {
      for (const idx of toClear) {
        if (cancelled) break;
        await opsApi.clear(mcuId, activeConfId, idx).catch(() => {});
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeCallingIds, activeConfId, effectiveConf?.active, detail?.id, detail?.layout?.cells, mcuId, parts]);

  return {
    partsRef,
    activeCallingTargets,
    activeCallingIds,
    activeCallingIdsRef,
    markCalling,
    clearCalling,
    cancelCalling,
    queuePendingPin,
  };
}

export type RoomCallingState = ReturnType<typeof useRoomCallingState>;
