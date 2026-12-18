import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  type FC,
} from 'react';
import {
  Loader2,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { StatusDot } from '@/components/StatusDot';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import type { ContextMenuItem } from '@/components/context-menu/contextMenuTypes';
import { useListVirtualizer } from '@/hooks';
import { opsApi } from '@/services';
import type {
  CdrRecord,
  ConferenceSummary,
  DirectoryEntry,
  DragPayload,
  McuInfo,
} from '@/types/vinteo';
import { setDrag } from '@/utils/dnd';
import { canonicalCallTargetId } from '@/utils/participantList';
import {
  clearPhoneHistory,
  formatPhoneCallTime,
  loadPhoneHistory,
  mergeCdrIntoHistory,
  removePhoneCall,
  subscribePhoneHistory,
} from '@/utils/phoneHistory';

export interface UngroupedPhonePanelProps {
  mcuId: string;
  activeMcu: McuInfo | null;
  conf: ConferenceSummary | null;
  query: string;
  onlineIdSet: Set<string>;
  callingIds?: Set<string>;
  directory: DirectoryEntry[];
  touchMode?: boolean;
  touchPick?: DragPayload | null;
  onTouchPick?: (payload: DragPayload | null) => void;
  onDialTarget: (target: string, protocol: 'SIP' | 'H323', name?: string) => void;
  onCancelCalling?: (id: string) => void;
}

const UngroupedPhonePanelComponent: FC<UngroupedPhonePanelProps> = ({
  mcuId,
  activeMcu: _activeMcu,
  conf,
  query,
  onlineIdSet,
  callingIds,
  directory,
  touchMode = false,
  touchPick = null,
  onTouchPick,
  onDialTarget,
  onCancelCalling,
}) => {
  const { t, i18n } = useTranslation();
  const [selectedId, setSelectedId] = useState('');
  const [historyVersion, setHistoryVersion] = useState(0);
  const [cdrRecords, setCdrRecords] = useState<CdrRecord[]>([]);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const { menuState, openMenu, closeMenu } = useContextMenu();

  const localHistory = useMemo(
    () => loadPhoneHistory(mcuId),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- historyVersion triggers reload on localStorage/custom-event updates
    [mcuId, historyVersion]
  );

  useEffect(() => {
    return subscribePhoneHistory(mcuId, () => {
      setHistoryVersion((v) => v + 1);
    });
  }, [mcuId]);

  const refreshCdr = useCallback(async () => {
    if (!mcuId) {
      setCdrRecords([]);
      return;
    }
    try {
      const res = await opsApi.cdr(mcuId, { limit: '40' });
      const items = Array.isArray(res) ? res : res?.data || res?.items || [];
      setCdrRecords(Array.isArray(items) ? items : []);
    } catch {
      // keep local history if CDR endpoint is unavailable
    }
  }, [mcuId]);

  useEffect(() => {
    let cancelled = false;
    if (!mcuId) return;
    void opsApi
      .cdr(mcuId, { limit: '40' })
      .then((res) => {
        if (cancelled) return;
        const items = Array.isArray(res) ? res : res?.data || res?.items || [];
        setCdrRecords(Array.isArray(items) ? items : []);
      })
      .catch(() => {
        if (!cancelled) setCdrRecords([]);
      });
    return () => {
      cancelled = true;
    };
  }, [mcuId]);

  const dirByNumber = useMemo(() => {
    const map = new Map<string, DirectoryEntry>();
    for (const d of directory) map.set(String(d.number), d);
    return map;
  }, [directory]);

  const deferredQuery = useDeferredValue(query);
  const mergedRecentCalls = useMemo(() => {
    const merged = mergeCdrIntoHistory(localHistory, cdrRecords);
    const q = deferredQuery.trim().toLowerCase();
    if (!q) return merged;
    return merged.filter((item) =>
      `${item.name} ${item.target} ${item.protocol}`.toLowerCase().includes(q)
    );
  }, [localHistory, cdrRecords, deferredQuery]);

  const {
    containerRef: tableRef,
    isVirtualized,
    handleScroll,
    visibleItems: visibleRecentCalls,
    topSpacerHeight,
    bottomSpacerHeight,
    rowHeight,
  } = useListVirtualizer(mergedRecentCalls, {
    rowHeight: 26,
    threshold: 30,
    resetKey: `${mcuId}:${deferredQuery}`,
  });

  const isTargetOnline = useCallback(
    (target: string) => {
      const canon = canonicalCallTargetId(target);
      return onlineIdSet.has(target) || onlineIdSet.has(canon);
    },
    [onlineIdSet]
  );

  const isTargetCalling = useCallback(
    (target: string) => {
      if (!callingIds) return false;
      const canon = canonicalCallTargetId(target);
      return callingIds.has(target) || callingIds.has(canon);
    },
    [callingIds]
  );

  return (
    <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      {/* Header matching DirectoryTreePanel right pane */}
      <div
        style={{
          padding: '4px 6px',
          fontSize: 10.5,
          fontWeight: 700,
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 4,
          flexShrink: 0,
        }}
      >
        <span
          style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          title={`${t('directory.phone.recentTitle')} (${mergedRecentCalls.length})`}
        >
          {t('directory.phone.recentTitle')} ({mergedRecentCalls.length})
        </span>
      </div>

      {/* Table matching DirectoryTreePanel right table */}
      <div
        ref={tableRef}
        className="rmx-table-wrap"
        style={{ flex: 1, minHeight: 0, overflow: 'auto' }}
        onScroll={isVirtualized ? handleScroll : undefined}
        onContextMenu={(e) => {
          if ((e.target as HTMLElement).closest('tbody tr[data-recent-row="true"]')) return;
          e.stopPropagation();
          const bgItems: ContextMenuItem[] = [
            {
              id: 'rec-refresh',
              label: t('directory.phone.refreshHistory'),
              icon: <RefreshCw size={13} color="var(--icon-sky)" />,
              onSelect: () => void refreshCdr(),
            },
            ...(localHistory.length > 0
              ? [
                {
                  id: 'rec-clear-all',
                  label: t('directory.phone.clearHistory'),
                  icon: <Trash2 size={13} color="var(--icon-red)" />,
                  danger: true,
                  dividerBefore: true,
                  onSelect: () => setConfirmClearHistory(true),
                },
              ]
              : []),
          ];
          openMenu(e, bgItems);
        }}
      >
        <table className="rmx-table rmx-grid rmx-table--vrow-26">
          <thead>
            <tr>
              <th style={{ width: 28 }}>{t('directory.colType')}</th>
              <th>{t('directory.colName')}</th>
              <th>{t('directory.colAddress')}</th>
              <th>{t('directory.colTime')}</th>
              <th style={{ width: 42, textAlign: 'center' }}>{t('directory.colCount')}</th>
            </tr>
          </thead>
          <tbody>
            {mergedRecentCalls.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: 12, textAlign: 'center', color: 'var(--text-muted)', fontSize: 11 }}>
                  {t('directory.phone.emptyRecent')}
                </td>
              </tr>
            ) : (
              <>
              <VirtualSpacerRow height={topSpacerHeight} colSpan={5} rowHeight={rowHeight} />
              {visibleRecentCalls.map((item) => {
                const onlineInRoom = isTargetOnline(item.target);
                const calling = isTargetCalling(item.target);
                const isMissed = Boolean(item.failed || item.direction === 'missed');
                const dirHit = dirByNumber.get(item.target);
                const canDrag = !!conf?.active && !touchMode && !onlineInRoom && !calling;
                const isPicked =
                  touchMode &&
                  ((dirHit && touchPick?.kind === 'account' && touchPick.number === String(dirHit.number)) ||
                    (!dirHit && touchPick?.kind === 'address' && touchPick.address === item.target));
                const isSelected = selectedId === item.id;
                const timeStr = formatPhoneCallTime(item.ts, i18n.language);

                return (
                  <tr
                    key={item.id}
                    data-recent-row="true"
                    className={isSelected ? 'rmx-row--selected' : undefined}
                    draggable={canDrag}
                    style={{
                      cursor: canDrag ? 'grab' : conf?.active ? 'pointer' : 'default',
                      backgroundColor: isPicked ? 'var(--surface-tab-active)' : undefined,
                    }}
                    title={conf?.active ? t('directory.rowTitleActive', { name: item.name }) : item.name}
                    onClick={() => {
                      setSelectedId(item.id);
                      if (!touchMode || !conf?.active) return;
                      if (isPicked) onTouchPick?.(null);
                      else if (dirHit) {
                        onTouchPick?.({ kind: 'account', number: String(dirHit.number), label: item.name });
                      } else {
                        onTouchPick?.({
                          kind: 'address',
                          address: item.target,
                          protocol: item.protocol,
                          label: item.name,
                        });
                      }
                    }}
                    onDoubleClick={() => {
                      if (calling && onCancelCalling) {
                        onCancelCalling(item.target);
                        return;
                      }
                      if (!conf?.active || onlineInRoom) return;
                      onDialTarget(item.target, item.protocol, item.name);
                    }}
                    onDragStart={(e) => {
                      if (!canDrag) {
                        e.preventDefault();
                        return;
                      }
                      if (dirHit) {
                        setDrag(e, { kind: 'account', number: String(dirHit.number), label: item.name });
                      } else {
                        setDrag(e, {
                          kind: 'address',
                          address: item.target,
                          protocol: item.protocol,
                          label: item.name,
                        });
                      }
                    }}
                    onContextMenu={(e) => {
                      e.stopPropagation();
                      setSelectedId(item.id);
                      const menuItems: ContextMenuItem[] = [
                        {
                          id: 'rec-dial',
                          label: t('directory.phone.ctxDialNow', { name: item.name }),
                          icon: <PhoneOutgoing size={13} color="var(--icon-emerald)" />,
                          disabled: !conf?.active || onlineInRoom || calling,
                          onSelect: () => onDialTarget(item.target, item.protocol, item.name),
                        },
                        ...(localHistory.some((h) => h.id === item.id)
                          ? [
                            {
                              id: 'rec-del',
                              label: t('directory.phone.ctxRemoveHistory'),
                              icon: <Trash2 size={13} color="var(--icon-red)" />,
                              danger: true,
                              dividerBefore: true,
                              onSelect: () => {
                                removePhoneCall(mcuId, item.id);
                                setHistoryVersion((v) => v + 1);
                              },
                            },
                          ]
                          : []),
                      ];
                      openMenu(e, menuItems);
                    }}
                  >
                    <td style={{ textAlign: 'center' }}>
                      {calling ? (
                        <Loader2 size={10} className="ops-spin" color="var(--icon-sky)" />
                      ) : onlineInRoom ? (
                        <StatusDot state="online" size={6} title={t('directory.statusInRoomDot')} />
                      ) : isMissed ? (
                        <PhoneMissed size={11} color="var(--icon-red)" />
                      ) : item.direction === 'incoming' ? (
                        <PhoneIncoming size={11} color="var(--icon-teal)" />
                      ) : (
                        <PhoneOutgoing size={11} color="var(--icon-emerald)" />
                      )}
                    </td>
                    <td
                      style={{
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                        color: isMissed ? 'var(--status-danger)' : undefined,
                      }}
                    >
                      {item.name}
                    </td>
                    <td className="ops-mono" style={{ fontSize: 10, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                      {item.target}
                    </td>
                    <td className="ops-mono" style={{ fontSize: 10, color: 'var(--text-dim)', whiteSpace: 'nowrap' }}>
                      {timeStr}
                    </td>
                    <td
                      className="ops-mono ops-tabular"
                      style={{
                        fontSize: 10,
                        fontWeight: 600,
                        textAlign: 'center',
                        whiteSpace: 'nowrap',
                        color: isMissed ? 'var(--status-danger)' : 'var(--text-dim)',
                      }}
                    >
                      ({item.count})
                    </td>
                  </tr>
                );
              })}
              <VirtualSpacerRow height={bottomSpacerHeight} colSpan={5} rowHeight={rowHeight} />
              </>
            )}
          </tbody>
        </table>
      </div>

      <ContextMenu open={menuState.open} x={menuState.x} y={menuState.y} items={menuState.items} onClose={closeMenu} />

      {confirmClearHistory && (
        <ConfirmDialog
          title={t('directory.phone.clearHistoryTitle')}
          message={t('directory.phone.clearHistoryMsg')}
          confirmLabel={t('common.delete')}
          danger
          onCancel={() => setConfirmClearHistory(false)}
          onConfirm={() => {
            clearPhoneHistory(mcuId);
            setHistoryVersion((v) => v + 1);
            setConfirmClearHistory(false);
          }}
        />
      )}
    </div>
  );
};

export const UngroupedPhonePanel = memo(UngroupedPhonePanelComponent);
