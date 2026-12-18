import { memo, useMemo, useState, type FC } from 'react';
import { Check, FileText, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import { buildTemplateMenuItems } from '@/components/context-menu/contextMenuActions';
import { DirectoryTreePanel } from '@/features/directory';
import { LiveMonitorPanel } from '@/features/monitor';
import { useListVirtualizer, usePaneHeight } from '@/hooks';
import { translateMosaic } from '@/i18n';
import {
  MONITOR_RESIZE_BOUNDS,
  STORAGE_KEYS,
  type ConferenceGroupNode,
  type ConferenceSummary,
  type DirectoryEntry,
  type DragPayload,
  type ParticipantInfo,
  type SharedAddressbook,
  type TemplateItem,
} from '@/types/vinteo';

const EMPTY_CONFS: ConferenceSummary[] = [];
const EMPTY_DIR: DirectoryEntry[] = [];
const EMPTY_GROUPS: ConferenceGroupNode[] = [];
const EMPTY_SHARED_AB: SharedAddressbook = { groups: [], entries: [] };
const EMPTY_TEMPLATES: TemplateItem[] = [];

export interface RightStudioRailProps {
  mcuId: string;
  confId: string;
  conf: ConferenceSummary | null;
  confs?: ConferenceSummary[];
  parts?: ParticipantInfo[];
  onlineIdSet?: Set<string>;
  callingIds?: Set<string>;
  directory?: DirectoryEntry[];
  groups?: ConferenceGroupNode[];
  onGroupsChanged?: () => Promise<void>;
  sharedAddressbook?: SharedAddressbook;
  templates?: TemplateItem[];
  touchMode?: boolean;
  touchPick?: DragPayload | null;
  onTouchPick?: (payload: DragPayload | null) => void;
  onInviteNumber?: (num: string) => void;
  onInviteGroup?: (groupId: string, label?: string) => void;
  onDialAddress?: (addr: string, proto: string) => void;
  onCancelCalling?: (id: string) => void;
  onRunTemplate?: (tpl: TemplateItem) => void | Promise<void>;
  onCloseRightRail?: () => void;
  backgroundUrl?: string;
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | null>;
}

const RightStudioRailComponent: FC<RightStudioRailProps> = ({
  mcuId,
  confId,
  conf,
  confs = EMPTY_CONFS,
  parts,
  onlineIdSet,
  callingIds,
  directory = EMPTY_DIR,
  groups = EMPTY_GROUPS,
  sharedAddressbook = EMPTY_SHARED_AB,
  templates = EMPTY_TEMPLATES,
  touchMode = false,
  touchPick = null,
  onTouchPick,
  onInviteNumber,
  onInviteGroup,
  onDialAddress,
  onCancelCalling,
  onRunTemplate,
  backgroundUrl,
  run,
}) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'directory' | 'templates'>('directory');
  const [runningTplId, setRunningTplId] = useState<string | null>(null);
  const { height: monitorHeight, reset: resetMonitorHeight, onPointerDown: onMonitorResizeDown } = usePaneHeight(
    STORAGE_KEYS.monitorHeight,
    MONITOR_RESIZE_BOUNDS
  );
  const { menuState, openMenu, closeMenu } = useContextMenu();

  const totalContacts = (sharedAddressbook?.entries?.length || 0) + directory.length + groups.length;

  const confById = useMemo(() => {
    const map = new Map<string, ConferenceSummary>();
    for (let i = 0; i < confs.length; i++) {
      map.set(String(confs[i].id), confs[i]);
    }
    return map;
  }, [confs]);

  const {
    containerRef: tplListRef,
    isVirtualized: tplVirtualized,
    handleScroll: handleTplScroll,
    visibleItems: visibleTemplates,
    topSpacerHeight: tplTopPad,
    bottomSpacerHeight: tplBottomPad,
  } = useListVirtualizer(templates, {
    rowHeight: 46,
    threshold: 30,
    resetKey: `${mcuId}:${tab}`,
  });

  return (
    <aside className="cockpit-right">
      <LiveMonitorPanel mcuId={mcuId} confId={confId} conf={conf} videoHeight={monitorHeight ?? undefined} backgroundUrl={backgroundUrl} run={run} />

      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={t('room.rightRailResizeAria')}
        title={t('app.resizeHeightTitle')}
        className="rmx-h-resizer"
        onDoubleClick={resetMonitorHeight}
        onPointerDown={onMonitorResizeDown}
      >
        <div className="rmx-h-resizer-pill" />
      </div>

      <div data-rmx-pane="directory" style={{ flex: 1, minHeight: 160, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div className="rmx-pane-header">
          <span
            style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            title={t('room.rightRailHeader')}
          >
            {t('room.rightRailHeader')}
          </span>
        </div>

        <div className="ops-workbench-tabs" style={{ padding: '0 4px', overflow: 'hidden' }}>
          <button
            type="button"
            className={`ops-workbench-tab${tab === 'directory' ? ' ops-workbench-tab--active' : ''}`}
            style={{ flex: '1 1 0', minWidth: 0, flexShrink: 1, justifyContent: 'center', height: 26, padding: '0 4px', fontSize: 11.5 }}
            title={t('room.rightRailTabs.directory', { count: totalContacts })}
            onClick={() => setTab('directory')}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
              {t('room.rightRailTabs.directory', { count: totalContacts })}
            </span>
          </button>
          <button
            type="button"
            className={`ops-workbench-tab${tab === 'templates' ? ' ops-workbench-tab--active' : ''}`}
            style={{ flex: '1 1 0', minWidth: 0, flexShrink: 1, justifyContent: 'center', height: 26, padding: '0 4px', fontSize: 11.5 }}
            title={t('room.rightRailTabs.templates', { count: templates.length })}
            onClick={() => setTab('templates')}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
              {t('room.rightRailTabs.templates', { count: templates.length })}
            </span>
          </button>
        </div>

        {tab === 'directory' && (
          <DirectoryTreePanel
            mcuId={mcuId}
            conf={conf}
            parts={parts}
            onlineIdSet={onlineIdSet}
            callingIds={callingIds}
            directory={directory}
            groups={groups}
            sharedAddressbook={sharedAddressbook}
            touchMode={touchMode}
            touchPick={touchPick}
            onTouchPick={onTouchPick}
            onInviteNumber={onInviteNumber}
            onInviteGroup={onInviteGroup}
            onDialAddress={onDialAddress}
            onCancelCalling={onCancelCalling}
          />
        )}

        {tab === 'templates' && (
          <div
            ref={tplListRef}
            onScroll={tplVirtualized ? handleTplScroll : undefined}
            style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 6, display: 'flex', flexDirection: 'column' }}
          >
            {templates.length === 0 ? (
              <div style={{ padding: '18px 10px', textAlign: 'center', fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                {t('room.emptyTemplatesHint')}
              </div>
            ) : (
              <>
                {tplTopPad > 0 && <div style={{ height: tplTopPad, flexShrink: 0 }} aria-hidden="true" />}
                {visibleTemplates.map((tpl) => {
                  const layoutLabel = translateMosaic(tpl.mosaic);
                  const targetConfId = tpl.conf || confId;
                  const sameMcu = !tpl.mcu || tpl.mcu === mcuId;
                  const targetConf = sameMcu
                    ? confById.get(String(targetConfId)) ||
                      (String(targetConfId) === String(confId) ? conf : null)
                    : null;
                  const isRoomRunning = !!targetConf?.active;
                  const isStarting = runningTplId === tpl.id;
                  const disabled = isRoomRunning || isStarting;
                  return (
                    <div
                      key={tpl.id}
                      className="rmx-entry-row"
                      style={{ height: 46, boxSizing: 'border-box', padding: '0 8px' }}
                      onContextMenu={(e) => {
                        openMenu(
                          e,
                          buildTemplateMenuItems(tpl, !disabled && !!onRunTemplate, {
                            onApply: () => {
                              if (disabled || !onRunTemplate) return;
                              setRunningTplId(tpl.id);
                              void Promise.resolve(onRunTemplate(tpl)).finally(() =>
                                setRunningTplId((cur) => (cur === tpl.id ? null : cur))
                              );
                            },
                          })
                        );
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1 }}>
                        <FileText size={12} color="var(--icon-indigo)" style={{ flexShrink: 0 }} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                            <span
                              style={{ fontSize: 11.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                              title={tpl.name}
                            >
                              {tpl.name}
                            </span>
                          </div>
                          <div
                            className="ops-mono"
                            style={{ fontSize: 10, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                            title={t('room.templateRoomLine', { room: tpl.conf || t('room.templateRoomCurrent'), layout: layoutLabel })}
                          >
                            {t('room.templateRoomLine', { room: tpl.conf || t('room.templateRoomCurrent'), layout: layoutLabel })}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`ops-btn ops-btn--xs ${isRoomRunning ? 'ops-btn--emerald-soft' : 'ops-btn--primary'}`}
                        disabled={disabled}
                        title={
                          isRoomRunning
                            ? t('room.templateRunningTitle', { room: targetConf?.number || targetConfId })
                            : t('room.templateRunTitle', { name: tpl.name })
                        }
                        onClick={async () => {
                          if (disabled || !onRunTemplate) return;
                          setRunningTplId(tpl.id);
                          try {
                            await onRunTemplate(tpl);
                          } finally {
                            setRunningTplId((cur) => (cur === tpl.id ? null : cur));
                          }
                        }}
                      >
                        {isRoomRunning ? (
                          <>
                            <Check size={10} /> {t('room.templateRunningBtn')}
                          </>
                        ) : (
                          <>
                            <Play size={10} /> {isStarting ? t('room.templateStartingBtn') : t('room.templateRunBtn')}
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
                {tplBottomPad > 0 && <div style={{ height: tplBottomPad, flexShrink: 0 }} aria-hidden="true" />}
              </>
            )}
          </div>
        )}
      </div>
      <ContextMenu open={menuState.open} x={menuState.x} y={menuState.y} items={menuState.items} onClose={closeMenu} />
    </aside>
  );
};

export const RightStudioRail = memo(RightStudioRailComponent);
