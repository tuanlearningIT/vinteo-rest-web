import { useCallback, useDeferredValue, useEffect, useMemo, useState, type FC, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarDays,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Server,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import { useListVirtualizer } from '@/hooks';
import { useSchedulesQuery } from '@/queries/useSchedulesQuery';
import { queryClient } from '@/queries/queryClient';
import { queryKeys } from '@/queries/queryKeys';
import { opsApi } from '@/services/opsApi';
import { useOpsStore } from '@/stores/useOpsStore';
import {
  MOSAICS,
  type ConferenceSummary,
  type ScheduleItem,
  type ScheduleStatus,
  type VinteoScheduleItem,
} from '@/types/vinteo';
import { getIntlLocale } from '@/i18n';
import { getErrorMessage } from '@/utils/formatters';

export interface SchedulerViewProps {
  mcuId: string;
  confs: ConferenceSummary[];
  say: (msg: string, level?: 'info' | 'warn' | 'error') => void;
  onOpenCalendar?: () => void;
  onClose?: () => void;
}

const STATUS_BADGE: Record<ScheduleStatus, { labelKey: string; badge: string }> = {
  pending: { labelKey: 'admin.scheduler.statusScheduled', badge: 'ops-badge--sky' },
  running: { labelKey: 'admin.scheduler.statusRunning', badge: 'ops-badge--emerald' },
  completed: { labelKey: 'admin.scheduler.statusDone', badge: '' },
  missed: { labelKey: 'admin.scheduler.statusMissed', badge: 'ops-badge--amber' },
  error: { labelKey: 'admin.scheduler.statusFailed', badge: 'ops-badge--red' },
};

const REPEAT_KEY_MAP: Record<string, string> = {
  none: 'admin.scheduler.repeatNone',
  daily: 'admin.scheduler.repeatDaily',
  weekly: 'admin.scheduler.repeatWeekly',
  monthly: 'admin.scheduler.repeatMonthly',
};

function fmtDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(getIntlLocale(), {
    hour12: false,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtDuration(
  startIso: string | undefined,
  endIso: string | undefined,
  t: (key: string, opts?: Record<string, unknown>) => string
): string {
  if (!startIso || !endIso) return '';
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const mins = Math.round(ms / 60_000);
  if (mins < 60) return t('admin.scheduler.durationMinutes', { m: mins });
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0
    ? t('admin.scheduler.durationHoursMinutes', { h, m })
    : t('admin.scheduler.durationHours', { h });
}

function defaultStartLocal(offsetMin = 15): string {
  const d = new Date(Date.now() + offsetMin * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const SchedulerView: FC<SchedulerViewProps> = ({ mcuId, confs, say, onOpenCalendar, onClose }) => {
  const { t } = useTranslation();
  const [modeTab, setModeTab] = useState<'mcu' | 'console'>('mcu');

  // --- MCU Native Vinteo Schedules State ---
  const [mcuSchedules, setMcuSchedules] = useState<VinteoScheduleItem[]>([]);
  const [mcuSearch, setMcuSearch] = useState('');
  const deferredMcuSearch = useDeferredValue(mcuSearch);
  const [mcuLoading, setMcuLoading] = useState(false);
  const [mcuSaving, setMcuSaving] = useState(false);
  const [mcuEditing, setMcuEditing] = useState<VinteoScheduleItem | null>(null);
  const [mcuDeleteTarget, setMcuDeleteTarget] = useState<VinteoScheduleItem | null>(null);
  const [mcuForm, setMcuForm] = useState({
    conference: confs[0]?.number || confs[0]?.id || '1000',
    description: '',
    startTime: defaultStartLocal(15),
    endTime: defaultStartLocal(75),
    repeat: 'none',
    enabled: true,
  });
  const [showTempForm, setShowTempForm] = useState(false);
  const [tempForm, setTempForm] = useState({
    name: '',
    startTime: defaultStartLocal(20),
    endTime: defaultStartLocal(80),
    pin: '',
  });

  // --- Console Auto Schedules State ---
  const { data: schedules = [], isFetching, refetch } = useSchedulesQuery(true);
  const openRoom = useOpsStore((s) => s.openRoom);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [runningId, setRunningId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ScheduleItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { menuState, openMenu, closeMenu } = useContextMenu();

  const loadMcuSchedules = useCallback(async () => {
    if (!mcuId) return;
    setMcuLoading(true);
    setError(null);
    try {
      const items = await opsApi.mcuSchedules(mcuId);
      setMcuSchedules(Array.isArray(items) ? items : []);
    } catch (err) {
      setError(`${t('admin.scheduler.loadMcuError')}: ${getErrorMessage(err)}`);
    } finally {
      setMcuLoading(false);
    }
  }, [mcuId, t]);

  useEffect(() => {
    if (modeTab !== 'mcu' || !mcuId) return;
    const timer = window.setTimeout(() => {
      void loadMcuSchedules();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [modeTab, mcuId, loadMcuSchedules]);

  const submitMcuSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!mcuId || !mcuForm.conference.trim() || !mcuForm.startTime) return;
    setMcuSaving(true);
    setError(null);
    try {
      const payload: Partial<VinteoScheduleItem> = {
        conference: mcuForm.conference.trim(),
        description: mcuForm.description.trim() || t('admin.scheduler.defaultScheduleDesc', { conf: mcuForm.conference.trim() }),
        startTime: new Date(mcuForm.startTime).toISOString(),
        endTime: mcuForm.endTime ? new Date(mcuForm.endTime).toISOString() : undefined,
        repeat: mcuForm.repeat,
        enabled: mcuForm.enabled,
      };
      if (mcuEditing) {
        await opsApi.updateMcuSchedule(mcuId, mcuEditing.conference, mcuEditing.id, payload);
        say(t('admin.scheduler.mcuUpdated'));
      } else {
        await opsApi.createMcuSchedule(mcuId, payload);
        say(t('admin.scheduler.mcuCreated'));
      }
      setMcuEditing(null);
      setMcuForm((f) => ({ ...f, description: '', startTime: defaultStartLocal(15), endTime: defaultStartLocal(75) }));
      await loadMcuSchedules();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setMcuSaving(false);
    }
  };

  const submitTempConf = async (e: FormEvent) => {
    e.preventDefault();
    if (!mcuId || !tempForm.name.trim() || !tempForm.startTime) return;
    setMcuSaving(true);
    setError(null);
    try {
      await opsApi.scheduleTempConference(mcuId, {
        name: tempForm.name.trim(),
        description: tempForm.name.trim(),
        startTime: new Date(tempForm.startTime).toISOString(),
        endTime: tempForm.endTime ? new Date(tempForm.endTime).toISOString() : undefined,
        pin: tempForm.pin.trim() || undefined,
      });
      say(t('admin.scheduler.tempCreated', { name: tempForm.name.trim() }));
      setTempForm({ name: '', startTime: defaultStartLocal(20), endTime: defaultStartLocal(80), pin: '' });
      setShowTempForm(false);
      await loadMcuSchedules();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setMcuSaving(false);
    }
  };

  const deleteMcuScheduleItem = async (item: VinteoScheduleItem) => {
    if (!mcuId) return;
    setError(null);
    try {
      await opsApi.deleteMcuSchedules(mcuId, [item.id], item.conference);
      say(t('admin.scheduler.mcuDeleted', { name: item.description || item.title || item.id }));
      await loadMcuSchedules();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const confMap = useMemo(() => {
    const m = new Map<string, ConferenceSummary>();
    for (const c of confs) {
      m.set(String(c.id), c);
      if (c.number) m.set(String(c.number), c);
    }
    return m;
  }, [confs]);

  const filteredMcu = useMemo(() => {
    const q = deferredMcuSearch.trim().toLowerCase();
    if (!q) return mcuSchedules;
    return mcuSchedules.filter((s) =>
      `${s.description || ''} ${s.title || ''} ${s.conference || ''}`.toLowerCase().includes(q)
    );
  }, [mcuSchedules, deferredMcuSearch]);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return schedules.filter((s) => {
      if (statusFilter !== 'all' && (s.status || 'pending') !== statusFilter) return false;
      if (!q) return true;
      const confObj = confMap.get(String(s.conf));
      return `${s.title} ${s.conf} ${confObj?.name || ''}`.toLowerCase().includes(q);
    });
  }, [confMap, schedules, deferredSearch, statusFilter]);

  const {
    containerRef: mcuTableRef,
    isVirtualized: mcuIsVirtualized,
    handleScroll: mcuHandleScroll,
    visibleItems: mcuVisibleItems,
    topSpacerHeight: mcuTopSpacerHeight,
    bottomSpacerHeight: mcuBottomSpacerHeight,
    rowHeight: mcuRowHeight,
  } = useListVirtualizer(filteredMcu, {
    rowHeight: 56,
    threshold: 30,
    resetKey: `mcu:${mcuId}:${deferredMcuSearch}`,
  });

  const {
    containerRef: consoleTableRef,
    isVirtualized: consoleIsVirtualized,
    handleScroll: consoleHandleScroll,
    visibleItems: consoleVisibleItems,
    topSpacerHeight: consoleTopSpacerHeight,
    bottomSpacerHeight: consoleBottomSpacerHeight,
    rowHeight: consoleRowHeight,
  } = useListVirtualizer(filtered, {
    rowHeight: 56,
    threshold: 30,
    resetKey: `console:${statusFilter}:${deferredSearch}`,
  });

  const handleRunNow = useCallback(
    async (s: ScheduleItem) => {
      if (runningId) return;
      setError(null);
      setRunningId(s.id);
      try {
        await opsApi.runScheduleNow(s.id);
        say(t('admin.scheduler.consoleRunOk', { name: s.title }));
        void queryClient.invalidateQueries({ queryKey: queryKeys.schedules });
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setRunningId(null);
      }
    },
    [runningId, say, t]
  );

  const handleOpenRoom = useCallback(
    (s: ScheduleItem) => {
      const c = confMap.get(String(s.conf));
      if (c) openRoom(String(c.id));
      onClose?.();
    },
    [confMap, onClose, openRoom]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', flexShrink: 0 }}>
        <div className="ops-workbench-tabs">
          <button
            type="button"
            className={`ops-workbench-tab${modeTab === 'mcu' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setModeTab('mcu')}
          >
            <Server size={12} /> {t('admin.scheduler.tabMcu', { count: mcuSchedules.length })}
          </button>
          <button
            type="button"
            className={`ops-workbench-tab${modeTab === 'console' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setModeTab('console')}
          >
            <CalendarDays size={12} /> {t('admin.scheduler.tabConsole', { count: schedules.length })}
          </button>
        </div>

        {modeTab === 'mcu' && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="ops-search-box" style={{ width: 210 }}>
              <Search size={12} color="var(--text-dim)" />
              <input
                className="ops-bare-input"
                placeholder={t('admin.scheduler.mcuSearchPlaceholder')}
                value={mcuSearch}
                onChange={(e) => setMcuSearch(e.target.value)}
              />
            </div>
            <button
              type="button"
              className={`ops-btn ops-btn--sm ${showTempForm ? 'ops-btn--amber' : ''}`}
              onClick={() => setShowTempForm((v) => !v)}
            >
              <Sparkles size={12} /> {t('admin.scheduler.tempBtn')}
            </button>
            <button type="button" className="ops-btn ops-btn--sm" disabled={mcuLoading} onClick={() => void loadMcuSchedules()}>
              <RefreshCw size={12} className={mcuLoading ? 'ops-spin' : ''} /> {t('common.refresh')}
            </button>
          </div>
        )}
      </div>

      {error && <div className="ops-error-box" style={{ flexShrink: 0 }}>{error}</div>}

      {/* TAB 1: MCU VINTEO NATIVE SCHEDULES */}
      {modeTab === 'mcu' && (
        <>
          {showTempForm && (
            <form
              className="ops-subpanel"
              style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', borderColor: 'var(--status-warning)', flexShrink: 0 }}
              onSubmit={(e) => void submitTempConf(e)}
            >
              <div style={{ width: '100%', fontSize: 11.5, fontWeight: 700, color: 'var(--status-warning)' }}>
                {t('admin.scheduler.tempFormTitle')}
              </div>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 160 }}>
                {t('admin.scheduler.tempNameLabel')}
                <input
                  className="ops-input ops-input--sm"
                  value={tempForm.name}
                  onChange={(e) => setTempForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder={t('admin.scheduler.tempNamePlaceholder')}
                  required
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11 }}>
                {t('admin.scheduler.startLabel')}
                <input
                  type="datetime-local"
                  className="ops-input ops-input--sm"
                  value={tempForm.startTime}
                  onChange={(e) => setTempForm((f) => ({ ...f, startTime: e.target.value }))}
                  required
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11 }}>
                {t('admin.scheduler.endLabel')}
                <input
                  type="datetime-local"
                  className="ops-input ops-input--sm"
                  value={tempForm.endTime}
                  onChange={(e) => setTempForm((f) => ({ ...f, endTime: e.target.value }))}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 90 }}>
                {t('admin.scheduler.tempPinLabel')}
                <input
                  className="ops-input ops-input--sm"
                  value={tempForm.pin}
                  onChange={(e) => setTempForm((f) => ({ ...f, pin: e.target.value }))}
                  placeholder={t('admin.scheduler.tempPinPlaceholder')}
                />
              </label>
              <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={mcuSaving}>
                <Plus size={12} /> {t('admin.scheduler.createTempBtn')}
              </button>
            </form>
          )}

          <form
            className="ops-subpanel"
            style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', flexShrink: 0 }}
            onSubmit={(e) => void submitMcuSchedule(e)}
          >
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 150 }}>
              {t('admin.scheduler.mcuRoomLabel')}
              <select
                className="ops-select ops-select--sm"
                value={mcuForm.conference}
                onChange={(e) => setMcuForm((f) => ({ ...f, conference: e.target.value }))}
                disabled={!!mcuEditing}
              >
                {confs.map((c) => (
                  <option key={c.id} value={c.number || c.id}>
                    {c.name || c.id} (#{c.number || c.id})
                  </option>
                ))}
                {confs.length === 0 && <option value="1000">1000</option>}
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 160 }}>
              {t('admin.scheduler.mcuDescLabel')}
              <input
                className="ops-input ops-input--sm"
                value={mcuForm.description}
                onChange={(e) => setMcuForm((f) => ({ ...f, description: e.target.value }))}
                placeholder={t('admin.scheduler.mcuDescPlaceholder')}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11 }}>
              {t('admin.scheduler.startLabel')}
              <input
                type="datetime-local"
                className="ops-input ops-input--sm"
                value={mcuForm.startTime}
                onChange={(e) => setMcuForm((f) => ({ ...f, startTime: e.target.value }))}
                required
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11 }}>
              {t('admin.scheduler.endLabel')}
              <input
                type="datetime-local"
                className="ops-input ops-input--sm"
                value={mcuForm.endTime}
                onChange={(e) => setMcuForm((f) => ({ ...f, endTime: e.target.value }))}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 105 }}>
              {t('admin.scheduler.repeatLabel')}
              <select
                className="ops-select ops-select--sm"
                value={mcuForm.repeat}
                onChange={(e) => setMcuForm((f) => ({ ...f, repeat: e.target.value }))}
              >
                <option value="none">{t('admin.scheduler.repeatNone')}</option>
                <option value="daily">{t('admin.scheduler.repeatDaily')}</option>
                <option value="weekly">{t('admin.scheduler.repeatWeekly')}</option>
                <option value="monthly">{t('admin.scheduler.repeatMonthly')}</option>
              </select>
            </label>
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={mcuSaving}>
              {mcuEditing ? <Save size={12} /> : <Plus size={12} />} {mcuEditing ? t('admin.scheduler.saveSchedule') : t('admin.scheduler.addMcuSchedule')}
            </button>
            {mcuEditing && (
              <button
                type="button"
                className="ops-btn ops-btn--sm ops-btn--ghost"
                onClick={() => {
                  setMcuEditing(null);
                  setMcuForm((f) => ({ ...f, description: '' }));
                }}
              >
                <X size={12} /> {t('common.cancel')}
              </button>
            )}
          </form>

          <div
            ref={mcuTableRef}
            className="rmx-table-wrap"
            style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
            onScroll={mcuIsVirtualized ? mcuHandleScroll : undefined}
          >
            <table className="rmx-table rmx-grid rmx-table--vrow-56">
              <thead>
                <tr>
                  <th>{t('admin.scheduler.colTitleDesc')}</th>
                  <th>{t('admin.scheduler.colMcuRoom')}</th>
                  <th>{t('admin.scheduler.colTimeRange')}</th>
                  <th>{t('admin.scheduler.colRepeat')}</th>
                  <th>{t('admin.scheduler.colStatus')}</th>
                  <th style={{ width: 90, textAlign: 'right' }}>{t('admin.scheduler.colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredMcu.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {mcuLoading
                        ? t('admin.scheduler.mcuLoading')
                        : mcuSchedules.length === 0
                          ? t('admin.scheduler.emptyMcu')
                          : t('admin.scheduler.emptyMcuFiltered')}
                    </td>
                  </tr>
                ) : (
                  <>
                    <VirtualSpacerRow height={mcuTopSpacerHeight} colSpan={6} rowHeight={mcuRowHeight} />
                    {mcuVisibleItems.map((item) => {
                      const repeatKey = REPEAT_KEY_MAP[String(item.repeat || 'none')];
                      const itemTitle = item.description || item.title || t('admin.scheduler.defaultScheduleLabel', { id: item.id });
                      return (
                        <tr key={`${item.conference}_${item.id}`}>
                          <td style={{ fontWeight: 700 }}>
                            {itemTitle}
                            {item.temporary && (
                              <span className="ops-badge ops-badge--amber" style={{ marginLeft: 6 }}>
                                {t('admin.scheduler.tempBadge')}
                              </span>
                            )}
                          </td>
                          <td className="ops-mono">#{item.conference}</td>
                          <td className="ops-mono" style={{ fontSize: 11 }}>
                            <div>{fmtDateTime(item.startTime)}</div>
                            {item.endTime && <div style={{ color: 'var(--text-muted)' }}>→ {fmtDateTime(item.endTime)}</div>}
                          </td>
                          <td>{repeatKey ? t(repeatKey) : item.repeat || t('admin.scheduler.repeatNone')}</td>
                          <td>
                            <span className={`ops-badge ${item.enabled !== false ? 'ops-badge--emerald' : ''}`}>
                              {item.enabled !== false ? t('admin.scheduler.statusActive') : t('admin.scheduler.statusPaused')}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'inline-flex', gap: 4 }}>
                              <button
                                type="button"
                                className="ops-btn ops-btn--xs"
                                title={t('admin.scheduler.editMcuTitle')}
                                aria-label={t('admin.scheduler.editMcuAria', { name: itemTitle })}
                                onClick={() => {
                                  setMcuEditing(item);
                                  const toLocal = (iso?: string) => {
                                    if (!iso) return defaultStartLocal(15);
                                    const d = new Date(iso);
                                    if (Number.isNaN(d.getTime())) return defaultStartLocal(15);
                                    const pad = (n: number) => String(n).padStart(2, '0');
                                    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
                                  };
                                  setMcuForm({
                                    conference: String(item.conference),
                                    description: item.description || item.title || '',
                                    startTime: toLocal(item.startTime),
                                    endTime: item.endTime ? toLocal(item.endTime) : '',
                                    repeat: item.repeat || 'none',
                                    enabled: item.enabled !== false,
                                  });
                                }}
                              >
                                <Pencil size={11} />
                              </button>
                              <button
                                type="button"
                                className="ops-btn ops-btn--xs ops-btn--red-soft"
                                title={t('admin.scheduler.deleteMcuBtnTitle')}
                                aria-label={t('admin.scheduler.deleteMcuAria', { name: itemTitle })}
                                onClick={() => setMcuDeleteTarget(item)}
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    <VirtualSpacerRow height={mcuBottomSpacerHeight} colSpan={6} rowHeight={mcuRowHeight} />
                  </>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* TAB 2: CONSOLE AUTO SCHEDULES */}
      {modeTab === 'console' && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <div className="ops-search-box" style={{ width: 240 }}>
                <Search size={12} color="var(--text-dim)" />
                <input
                  className="ops-bare-input"
                  placeholder={t('admin.scheduler.searchConsolePlaceholder')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <select
                className="ops-select ops-select--sm"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label={t('admin.scheduler.filterStatusAria')}
              >
                <option value="all">{t('admin.scheduler.filterAllStatuses')}</option>
                <option value="pending">{t('admin.scheduler.statusScheduled')}</option>
                <option value="running">{t('admin.scheduler.statusRunning')}</option>
                <option value="completed">{t('admin.scheduler.statusDone')}</option>
                <option value="missed">{t('admin.scheduler.statusMissed')}</option>
                <option value="error">{t('admin.scheduler.statusFailed')}</option>
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="ops-btn ops-btn--sm"
                disabled={isFetching}
                onClick={() => void refetch()}
              >
                <RefreshCw size={12} className={isFetching ? 'ops-spin' : ''} /> {t('common.refresh')}
              </button>

              {onOpenCalendar && (
                <button
                  type="button"
                  className="ops-btn ops-btn--sm ops-btn--primary"
                  title={t('admin.scheduler.openCalendarTitle')}
                  onClick={() => {
                    onClose?.();
                    onOpenCalendar();
                  }}
                >
                  <CalendarDays size={13} /> {t('admin.scheduler.openCalendarBtn')}
                </button>
              )}
            </div>
          </div>

          <div
            ref={consoleTableRef}
            className="rmx-table-wrap"
            style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
            onScroll={consoleIsVirtualized ? consoleHandleScroll : undefined}
          >
            <table className="rmx-table rmx-grid rmx-table--vrow-56">
              <thead>
                <tr>
                  <th>{t('admin.scheduler.colConsoleName')}</th>
                  <th>{t('admin.scheduler.colConsoleRoom')}</th>
                  <th>{t('admin.scheduler.colConsoleTime')}</th>
                  <th>{t('admin.scheduler.colConsoleLayout')}</th>
                  <th>{t('admin.scheduler.colConsoleAutoMode')}</th>
                  <th>{t('admin.scheduler.colStatus')}</th>
                  <th style={{ textAlign: 'right' }}>{t('admin.scheduler.colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      {schedules.length === 0
                        ? t('admin.scheduler.emptyConsole')
                        : t('admin.scheduler.emptyConsoleFiltered')}
                    </td>
                  </tr>
                ) : (
                  <>
                    <VirtualSpacerRow height={consoleTopSpacerHeight} colSpan={7} rowHeight={consoleRowHeight} />
                    {consoleVisibleItems.map((s) => {
                      const st = STATUS_BADGE[(s.status || 'pending') as ScheduleStatus] || STATUS_BADGE.pending;
                      const confObj = confMap.get(String(s.conf));
                      const dur = fmtDuration(s.startAt, s.endAt, t);
                      const layoutLabel = s.mosaic ? MOSAICS[s.mosaic]?.label || s.mosaic : t('admin.scheduler.layoutAuto');
                      return (
                        <tr
                          key={s.id}
                          onContextMenu={(e) =>
                            openMenu(e, [
                              {
                                id: 'sch-run',
                                label: t('admin.scheduler.ctxRunNow'),
                                icon: <Play size={13} color="var(--text-success)" />,
                                disabled: runningId === s.id,
                                onSelect: () => void handleRunNow(s),
                              },
                              {
                                id: 'sch-open',
                                label: t('admin.scheduler.ctxOpenRoom'),
                                icon: <ExternalLink size={13} color="var(--text-accent)" />,
                                disabled: !confObj,
                                onSelect: () => handleOpenRoom(s),
                              },
                              {
                                id: 'sch-copy',
                                label: t('admin.scheduler.ctxCopy'),
                                icon: <Copy size={13} color="var(--text-muted)" />,
                                onSelect: () => void navigator.clipboard?.writeText(`${s.title} (${s.conf})`),
                              },
                              {
                                id: 'sch-del',
                                label: t('admin.scheduler.ctxDelete'),
                                icon: <Trash2 size={13} color="var(--status-danger)" />,
                                danger: true,
                                dividerBefore: true,
                                onSelect: () => setDeleteTarget(s),
                              },
                            ])
                          }
                        >
                          <td style={{ fontWeight: 700 }}>{s.title}</td>
                          <td>
                            <div style={{ fontWeight: 600 }}>{confObj?.name || s.conf}</div>
                            <div className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                              #{s.conf}
                            </div>
                          </td>
                          <td>
                            <div className="ops-mono" style={{ fontSize: 11 }}>{fmtDateTime(s.startAt)}</div>
                            {(s.endAt || dur) && (
                              <div className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                                <Clock size={10} />
                                {s.endAt ? fmtDateTime(s.endAt) : ''}
                                {dur ? ` (${dur})` : ''}
                              </div>
                            )}
                          </td>
                          <td>
                            <div>{layoutLabel}</div>
                            <div style={{ fontSize: 10.5, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                              <Users size={10} /> {t('admin.scheduler.participantsCount', { count: s.participants?.length ?? 0 })}
                            </div>
                          </td>
                          <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {s.autoEnd ? t('admin.scheduler.autoEndYes') : t('admin.scheduler.autoEndNo')}
                          </td>
                          <td>
                            <span className={`ops-badge ${st.badge}`}>{t(st.labelKey)}</span>
                          </td>
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'inline-flex', gap: 4 }}>
                              <button
                                type="button"
                                className="ops-btn ops-btn--xs ops-btn--emerald-soft"
                                disabled={runningId === s.id}
                                title={t('admin.scheduler.runNowTitle')}
                                aria-label={t('admin.scheduler.runNowAria', { name: s.title })}
                                onClick={() => void handleRunNow(s)}
                              >
                                {runningId === s.id ? <Loader2 size={11} className="ops-spin" /> : <Play size={11} />}
                              </button>
                              <button
                                type="button"
                                className="ops-btn ops-btn--xs ops-btn--red-soft"
                                title={t('admin.scheduler.deleteConsoleBtnTitle')}
                                aria-label={t('admin.scheduler.deleteConsoleAria', { name: s.title })}
                                onClick={() => setDeleteTarget(s)}
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    <VirtualSpacerRow height={consoleBottomSpacerHeight} colSpan={7} rowHeight={consoleRowHeight} />
                  </>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      <ContextMenu open={menuState.open} x={menuState.x} y={menuState.y} items={menuState.items} onClose={closeMenu} />

      {mcuDeleteTarget && (
        <ConfirmDialog
          title={t('admin.scheduler.deleteMcuTitle')}
          message={t('admin.scheduler.deleteMcuMsg', {
            name: mcuDeleteTarget.description || mcuDeleteTarget.title || mcuDeleteTarget.id,
          })}
          confirmLabel={t('admin.scheduler.deleteConfirmBtn')}
          danger
          onCancel={() => setMcuDeleteTarget(null)}
          onConfirm={async () => {
            const target = mcuDeleteTarget;
            setMcuDeleteTarget(null);
            await deleteMcuScheduleItem(target);
          }}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title={t('admin.scheduler.deleteConsoleTitle')}
          message={t('admin.scheduler.deleteConsoleMsg', { name: deleteTarget.title })}
          confirmLabel={t('admin.scheduler.deleteConfirmBtn')}
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            const target = deleteTarget;
            try {
              await opsApi.deleteSchedule(target.id);
              setDeleteTarget(null);
              void queryClient.invalidateQueries({ queryKey: queryKeys.schedules });
            } catch (err) {
              setDeleteTarget(null);
              setError(getErrorMessage(err));
            }
          }}
        />
      )}
    </div>
  );
};

export default SchedulerView;
