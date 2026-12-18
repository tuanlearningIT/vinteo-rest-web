import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ParticipantInfo } from '../types/vinteo.ts';
import {
  buildOnlineIdSet,
  canonicalCallTargetId,
  computeOnlineIdKey,
  computeParticipantStats,
  filterAndSortParticipants,
  mergeParticipantsWithStructuralSharing,
  resolveStageSlots,
} from './participantList.ts';

function makePart(i: number, overrides: Partial<ParticipantInfo> = {}): ParticipantInfo {
  return {
    id: `SIP/ep-${String(i).padStart(3, '0')}`,
    name: `Điểm cầu ${String(i).padStart(3, '0')}`,
    online: i % 5 !== 0,
    speaking: i === 2,
    protocol: i % 2 === 0 ? 'SIP' : 'H323',
    media: { mic: i % 3 !== 0, camera: true, audioOut: true, videoOut: true, micBlocked: false },
    stats: {
      rxLossPct: i === 7 ? 3.5 : 0.1,
      txLossPct: 0,
      jitterMs: i === 8 ? 45 : 4,
      rxBitrate: 1024,
      txBitrate: 1024,
    },
    ...overrides,
  };
}

describe('participantList pure helpers', () => {
  it('mergeParticipantsWithStructuralSharing reuses identical object references and returns same array when unchanged', () => {
    const initial = Array.from({ length: 120 }, (_, i) => makePart(i + 1));
    const cloned = initial.map((p) => ({
      ...p,
      media: p.media ? { ...p.media } : undefined,
      stats: p.stats ? { ...p.stats } : null,
    }));

    const same = mergeParticipantsWithStructuralSharing(initial, cloned);
    assert.strictEqual(same, initial, 'Unchanged list should keep exact array identity');

    // Mutate only one participant
    const oneChanged = initial.map((p) => ({
      ...p,
      media: p.media ? { ...p.media } : undefined,
      stats: p.stats ? { ...p.stats } : null,
    }));
    oneChanged[42].speaking = !oneChanged[42].speaking;

    const merged = mergeParticipantsWithStructuralSharing(initial, oneChanged);
    assert.notStrictEqual(merged, initial);
    assert.strictEqual(merged[0], initial[0], 'Unchanged row 0 keeps identity');
    assert.strictEqual(merged[41], initial[41], 'Unchanged row 41 keeps identity');
    assert.notStrictEqual(merged[42], initial[42], 'Changed row 42 gets new reference');
    assert.strictEqual(merged[43], initial[43], 'Unchanged row 43 keeps identity');
  });

  it('computeOnlineIdKey & buildOnlineIdSet ignore telemetry changes and include protocol-stripped IDs', () => {
    const list1 = [makePart(1, { online: true }), makePart(2, { online: false }), makePart(3, { online: true })];
    const list2 = [
      makePart(1, { online: true, speaking: true, stats: { rxBitrate: 2048 } }),
      makePart(2, { online: false }),
      makePart(3, { online: true, stats: { jitterMs: 12 } }),
    ];

    const key1 = computeOnlineIdKey(list1);
    const key2 = computeOnlineIdKey(list2);
    assert.strictEqual(key1, key2);

    const set = buildOnlineIdSet(key1);
    assert.equal(set.has('SIP/ep-001'), true);
    assert.equal(set.has('ep-001'), true);
    assert.equal(set.has('SIP/ep-002'), false);
    assert.equal(set.has('ep-003'), true);
  });

  it('computeParticipantStats computes all counts accurately in a single pass', () => {
    const parts = Array.from({ length: 20 }, (_, i) => makePart(i + 1));
    const cellIdxMap = new Map<string, number>([
      [parts[0].id, 0],
      [parts[1].id, 1],
    ]);
    const stats = computeParticipantStats(parts, cellIdxMap);
    assert.equal(stats.all, 20);
    assert.equal(stats.connected + stats.disconnected, 20);
    assert.equal(stats.unmuted + stats.muted, stats.connected);
    assert.equal(stats.onstage, 2);
    assert.equal(stats.speaking, 1);
    assert.equal(stats.weak, 2);
  });

  it('resolveStageSlots prioritizes pinned -> mcu onScreen -> lecturer -> speaking -> online order', () => {
    const parts = [
      makePart(1, { name: 'Alpha', online: true }),
      makePart(2, { name: 'Beta', online: true, speaking: true }),
      makePart(3, { name: 'Gamma', online: true, isLecturer: true }),
      makePart(4, { name: 'Delta', online: true }),
      makePart(5, { name: 'Offline', online: false }),
    ];
    const res = resolveStageSlots(parts, [null, parts[3].id], [parts[0].id], 4);
    assert.equal(res.onlineCount, 4);
    assert.deepEqual(
      res.resolvedSlots.map((s) => ({ pid: s.pid, source: s.source })),
      [
        { pid: parts[0].id, source: 'mcu' },
        { pid: parts[3].id, source: 'pinned' },
        { pid: parts[2].id, source: 'auto' },
        { pid: parts[1].id, source: 'auto' },
      ]
    );
    assert.equal(res.overflowParts.length, 0);
  });

  it('filterAndSortParticipants keeps on-stage participants in exact #1..#N slot order before off-stage online and offline', () => {
    const parts = Array.from({ length: 260 }, (_, i) =>
      makePart(i + 1, {
        name:
          i === 20
            ? 'Zeta Slot 1'
            : i === 3
              ? 'Alpha Slot 2'
              : i === 7
                ? 'Mid Slot 3'
                : `Điểm cầu ${String(i + 1).padStart(3, '0')}`,
        isLecturer: i === 50,
        speaking: i === 12,
      })
    );
    const cellIdxMap = new Map<string, number>([
      [parts[20].id, 0],
      [parts[3].id, 1],
      [parts[7].id, 2],
    ]);

    const t0 = performance.now();
    const sorted = filterAndSortParticipants(parts, {
      filter: 'all',
      search: '',
      cellIdxMap,
    });
    const elapsed = performance.now() - t0;

    assert.equal(sorted.length, 260);
    assert.equal(sorted[0].id, parts[20].id);
    assert.equal(sorted[1].id, parts[3].id);
    assert.equal(sorted[2].id, parts[7].id);
    assert.equal(sorted[3].isLecturer, true);
    assert.equal(sorted[4].speaking, true);
    assert.equal(sorted[sorted.length - 1].online, false);
    assert.ok(elapsed < 50, `Expected <50ms for 260 participants, took ${elapsed.toFixed(2)}ms`);

    const searched = filterAndSortParticipants(parts, {
      filter: 'connected',
      search: 'ep-051',
      cellIdxMap,
    });
    assert.equal(searched.length, 1);
    assert.equal(searched[0].id, 'SIP/ep-051');
  });

  it('canonicalCallTargetId normalizes protocol prefixes and ephemeral Vinteo suffixes without mangling room names', () => {
    assert.equal(canonicalCallTargetId('1001'), '1001');
    assert.equal(canonicalCallTargetId('SIP/1001'), '1001');
    assert.equal(canonicalCallTargetId('H323/192.168.1.50'), '192.168.1.50');
    assert.equal(canonicalCallTargetId('SIP/192.168.1.50-12345'), '192.168.1.50');
    assert.equal(canonicalCallTargetId('H323/10.20.30.40-9876'), '10.20.30.40');
    assert.equal(canonicalCallTargetId('SIP/guest-0x7f1a'), 'guest');
    assert.equal(canonicalCallTargetId('room-hn-01'), 'room-hn-01');

    const onlineKey = computeOnlineIdKey([
      makePart(1, { id: 'SIP/192.168.1.50-12345', online: true }),
      makePart(2, { id: 'SIP/guest-0x7f1a', online: true }),
    ]);
    const onlineSet = buildOnlineIdSet(onlineKey);
    assert.equal(onlineSet.has('SIP/192.168.1.50-12345'), true);
    assert.equal(onlineSet.has('192.168.1.50'), true);
    assert.equal(onlineSet.has('guest'), true);
  });

  it('Live Monitor WS session sharing operator IP does not mark H323/SIP directory endpoint as online', () => {
    const wsMonitor = makePart(1, {
      id: 'SIP/192.168.100.71-0x14cac7157c00',
      name: 'Giám sát 01',
      protocol: 'WS',
      online: true,
    });
    const offlineH323 = makePart(2, {
      id: 'H323/192.168.100.71',
      name: 'TUANNV',
      protocol: 'H323',
      online: false,
    });
    const onlineSet = buildOnlineIdSet(computeOnlineIdKey([wsMonitor, offlineH323]));
    assert.equal(onlineSet.has('SIP/192.168.100.71-0x14cac7157c00'), false);
    assert.equal(onlineSet.has('192.168.100.71'), false);
    assert.equal(onlineSet.has('H323/192.168.100.71'), false);

    const onlineH323 = { ...offlineH323, online: true };
    const onlineSetWithH323 = buildOnlineIdSet(computeOnlineIdKey([wsMonitor, onlineH323]));
    assert.equal(onlineSetWithH323.has('192.168.100.71'), true);
    assert.equal(onlineSetWithH323.has('H323/192.168.100.71'), true);
  });
});
