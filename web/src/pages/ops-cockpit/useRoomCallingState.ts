import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { opsApi } from '@/services/opsApi';
import type {
  ConferenceDetail,
  ConferenceSummary,
  DirectoryEntry,
  ParticipantInfo,
  SharedAddressbook,
} from '@/types/vinteo';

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

const EMPTY_CALLING_TARGETS: CallingTargetEntry[] = [];
const EMPTY_CALLING_IDS: Set<string> = new Set();

export const stripProtoPrefix = (s: string): string => s.replace(/^(?:SIP|H323)\//i, '');

interface UseRoomCallingStateParams {
  mcuId: string;
  activeConfId: string;
  effectiveConf: ConferenceSummary | null;
  detail: ConferenceDetail | null;
  parts: ParticipantInfo[];
  directory: DirectoryEntry[];
  sharedAddressbook: SharedAddressbook;
  place: (idx: number, source: Record<string, unknown>, label?: string) => Promise<void>;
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
}: UseRoomCallingStateParams) {
  const [callingMap, setCallingMap] = useState<Record<string, CallingTargetEntry>>({});

  const callingTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const autoClearingCellsRef = useRef<Map<string, number>>(new Map());
  const pendingSlotPinsRef = useRef<PendingSlotPin[]>([]);

  const partsRef = useRef(parts);
  const detailCellsRef = useRef(detail?.layout?.cells);

  useEffect(() => {
    partsRef.current = parts;
    detailCellsRef.current = detail?.layout?.cells;
  });

  useEffect(() => {
    const timers = callingTimersRef.current;
    const clearMap = autoClearingCellsRef.current;
    return () => {
      for (const t of Object.values(timers)) clearTimeout(t);
      clearMap.clear();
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

  const markCalling = useCallback(
    (targets: Array<{ id: string; name?: string; protocol?: string }>) => {
      if (!activeConfId || targets.length === 0) return;
      const entries: Array<{ key: string; entry: CallingTargetEntry }> = [];
      for (const t of targets) {
        const id = String(t.id).trim();
        if (!id) continue;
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

      for (const { key } of entries) {
        if (callingTimersRef.current[key]) clearTimeout(callingTimersRef.current[key]);
        callingTimersRef.current[key] = setTimeout(() => {
          delete callingTimersRef.current[key];
          setCallingMap((cur) => {
            if (!(key in cur)) return cur;
            const copy = { ...cur };
            delete copy[key];
            return copy;
          });
        }, 22_000);
      }
    },
    [activeConfId, dirMap, abMap]
  );

  const activeCallingTargets = useMemo(() => {
    const vals = Object.values(callingMap);
    if (vals.length === 0) return EMPTY_CALLING_TARGETS;
    const onlineSet = new Set<string>();
    for (const p of parts) {
      if (!p.online) continue;
      const pid = String(p.id);
      onlineSet.add(pid);
      onlineSet.add(stripProtoPrefix(pid));
    }
    const filtered = vals.filter(
      (entry) =>
        entry.confId === activeConfId &&
        !onlineSet.has(entry.id) &&
        !onlineSet.has(stripProtoPrefix(entry.id))
    );
    return filtered.length > 0 ? filtered : EMPTY_CALLING_TARGETS;
  }, [callingMap, activeConfId, parts]);

  const activeCallingIds = useMemo(() => {
    if (activeCallingTargets.length === 0) return EMPTY_CALLING_IDS;
    const s = new Set<string>();
    for (const t of activeCallingTargets) {
      s.add(t.id);
      s.add(stripProtoPrefix(t.id));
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
            !(item.confId === activeConfId && (item.id === id || item.cellIdx === cellIdx))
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
      const bareId = stripProtoPrefix(id);
      const keysToRemove = new Set<string>([`${activeConfId}:${id}`, `${activeConfId}:${bareId}`]);
      for (const k of Object.keys(callingTimersRef.current)) {
        if (k.startsWith(`${activeConfId}:`)) {
          const kId = k.slice(activeConfId.length + 1);
          if (kId === id || stripProtoPrefix(kId) === bareId) keysToRemove.add(k);
        }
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
            (k.startsWith(`${activeConfId}:`) && stripProtoPrefix(k.slice(activeConfId.length + 1)) === bareId)
          ) {
            delete copy[k];
            changed = true;
          }
        }
        return changed ? copy : cur;
      });
      pendingSlotPinsRef.current = pendingSlotPinsRef.current.filter(
        (item) => !(item.confId === activeConfId && (item.id === id || stripProtoPrefix(item.id) === bareId))
      );
      const matched = partsRef.current.find((p) => String(p.id) === id || stripProtoPrefix(String(p.id)) === bareId);
      const disconnectId = matched ? String(matched.id) : id;
      if (mcuId) {
        void opsApi.action(mcuId, activeConfId, 'disconnect', [disconnectId], false).catch(() => {});
        const pinnedCells = detailCellsRef.current || [];
        const indicesToClear: number[] = [];
        pinnedCells.forEach((cellPid, idx) => {
          if (!cellPid) return;
          const s = String(cellPid);
          if (s === id || s === disconnectId || stripProtoPrefix(s) === bareId) {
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
    [activeConfId, mcuId]
  );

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
      const bareItem = stripProtoPrefix(item.id);
      const found = onlineParts.find(
        (p) => String(p.id) === item.id || stripProtoPrefix(String(p.id)) === bareItem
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
      const bare = stripProtoPrefix(id);
      if (!byId.has(id) || p.online) byId.set(id, p);
      if (!byId.has(bare) || p.online) byId.set(bare, p);
    }

    const toClear: number[] = [];
    for (let idx = 0; idx < pinnedCells.length; idx++) {
      const rawPid = pinnedCells[idx];
      if (!rawPid) continue;
      const pid = String(rawPid);
      const barePid = stripProtoPrefix(pid);
      const p = byId.get(pid) ?? byId.get(barePid);
      if (p?.online) continue;
      if (activeCallingIds.has(pid) || activeCallingIds.has(barePid)) continue;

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
    cancelCalling,
    queuePendingPin,
  };
}
