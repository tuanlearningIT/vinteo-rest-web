import { useMemo, type FC } from 'react';
import { Calendar, CalendarPlus, ExternalLink, Radio, Users } from 'lucide-react';
import { ContextMenu } from '../context-menu/ContextMenu';
import type { ContextMenuEntry } from '../context-menu/contextMenuTypes';
import { useContextMenu } from '../context-menu/useContextMenu';
import { useTranslation } from 'react-i18next';
import { useListVirtualizer } from '@/hooks';
import { getIntlLocale } from '@/i18n';
import type { CalendarSettings, PexipMeetingEvent } from '@/types/pexipCalendar';
import {
    formatTimeLabel,
    getDayNamesShortSun,
    getMonthNamesShort,
    isToday,
    toDateKey,
} from '@/utils/dateGrid';
import { isHolidayEvent } from '@/utils/vietnamHolidays';

interface ScheduleViewProps {
    events: PexipMeetingEvent[];
    settings: CalendarSettings;
    onSelectEvent: (ev: PexipMeetingEvent, rect: DOMRect) => void;
    onContextMenuEvent?: (ev: PexipMeetingEvent, x: number, y: number) => void;
    onCreateOnDate?: (date: Date) => void;
    onScheduleNew?: () => void;
    onJumpToDay?: (date: Date) => void;
    onOpenOpsConsole?: (vmrAlias: string) => void;
}

const STATUS_BADGE: Record<PexipMeetingEvent['status'], { labelKey: string; cls: string }> = {
    live: { labelKey: 'calendar.grid.scheduleView.badgeLive', cls: 'bg-[var(--badge-red-bg)] text-[var(--badge-red-text)] border border-[var(--badge-red-border)]' },
    ready: { labelKey: 'calendar.grid.scheduleView.badgeReady', cls: 'bg-[var(--badge-amber-bg)] text-[var(--badge-amber-text)] border border-[var(--badge-amber-border)]' },
    scheduled: { labelKey: 'calendar.grid.scheduleView.badgeScheduled', cls: 'bg-[var(--badge-sky-bg)] text-[var(--badge-sky-text)] border border-[var(--badge-sky-border)]' },
    ended: { labelKey: 'calendar.grid.scheduleView.badgeEnded', cls: 'bg-[var(--surface-sub)] text-[var(--cal-text-muted)] border border-[var(--border-subtle)]' },
    cancelled: { labelKey: 'calendar.grid.scheduleView.badgeCancelled', cls: 'bg-[var(--badge-red-bg)] text-[var(--badge-red-text)] line-through opacity-80' },
};

export const ScheduleView: FC<ScheduleViewProps> = ({
    events,
    settings,
    onSelectEvent,
    onContextMenuEvent,
    onCreateOnDate,
    onScheduleNew,
    onJumpToDay,
    onOpenOpsConsole,
}) => {
    const { t, i18n } = useTranslation();
    const intlLocale = getIntlLocale(i18n.language === 'en' ? 'en' : 'vi');
    const dayNamesShortSun = getDayNamesShortSun();
    const monthNamesShort = getMonthNamesShort();
    const {
        menu: areaMenu,
        menuDomRef: areaMenuRef,
        openMenu: openAreaMenu,
        closeMenu: closeAreaMenu,
    } = useContextMenu<Date | null>();

    const areaMenuItems = useMemo<ContextMenuEntry[]>(() => {
        if (!areaMenu) return [];
        const date = areaMenu.target;
        if (!date) {
            return [
                {
                    id: 'sched-new-meeting',
                    label: t('calendar.grid.scheduleView.newMeeting'),
                    icon: <CalendarPlus size={13} color="var(--icon-emerald)" />,
                    disabled: !onScheduleNew,
                    onSelect: () => onScheduleNew?.(),
                },
            ];
        }
        const label = date.toLocaleDateString(intlLocale, {
            weekday: 'short',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
        });
        return [
            { kind: 'header', id: 'hdr-sched-day', label },
            ...(onCreateOnDate
                ? [
                      {
                          id: 'sched-create-on-date',
                          label: t('calendar.grid.scheduleView.createOnDate'),
                          icon: <CalendarPlus size={13} color="var(--icon-emerald)" />,
                          onSelect: () => onCreateOnDate(date),
                      } satisfies ContextMenuEntry,
                  ]
                : []),
            ...(onJumpToDay
                ? [
                      {
                          id: 'sched-jump-day',
                          label: t('calendar.grid.scheduleView.openDayView'),
                          icon: <Calendar size={13} color="var(--icon-sky)" />,
                          onSelect: () => onJumpToDay(date),
                      } satisfies ContextMenuEntry,
                  ]
                : []),
        ];
    }, [areaMenu, intlLocale, onCreateOnDate, onJumpToDay, onScheduleNew, t]);
    const grouped = useMemo(() => {
        const map = new Map<string, { date: Date; items: PexipMeetingEvent[] }>();
        const sorted = [...events].sort((a, b) => {
            const aHol = isHolidayEvent(a) ? 0 : 1;
            const bHol = isHolidayEvent(b) ? 0 : 1;
            if (a.startAt !== b.startAt) return a.startAt - b.startAt;
            return bHol - aHol;
        });
        for (const ev of sorted) {
            const d = new Date(ev.startAt);
            const key = toDateKey(d);
            const bucket = map.get(key);
            if (bucket) bucket.items.push(ev);
            else map.set(key, { date: d, items: [ev] });
        }
        return Array.from(map.entries());
    }, [events]);

    const flatRows = useMemo(() => {
        const rows: Array<{
            key: string;
            dateKey: string;
            date: Date;
            ev: PexipMeetingEvent;
            isFirstOfDay: boolean;
            isFirstOverall: boolean;
        }> = [];
        grouped.forEach(([dateKey, bucket], gIdx) => {
            bucket.items.forEach((ev, idx) => {
                rows.push({
                    key: `${dateKey}:${ev.id}`,
                    dateKey,
                    date: bucket.date,
                    ev,
                    isFirstOfDay: idx === 0,
                    isFirstOverall: gIdx === 0 && idx === 0,
                });
            });
        });
        return rows;
    }, [grouped]);

    const {
        containerRef: agendaScrollRef,
        isVirtualized,
        handleScroll,
        visibleItems: visibleRows,
        topSpacerHeight,
        bottomSpacerHeight,
    } = useListVirtualizer(flatRows, {
        rowHeight: 36,
        threshold: 35,
        resetKey: String(flatRows.length),
    });

    if (flatRows.length === 0) {
        return (
            <div
                onContextMenu={(e) => openAreaMenu(e, null)}
                className="flex-1 flex items-center justify-center text-sm text-[var(--cal-text-muted)] bg-[var(--cal-cell)]"
            >
                {t('calendar.grid.noEvents')}
                {areaMenu && (
                    <ContextMenu
                        x={areaMenu.x}
                        y={areaMenu.y}
                        items={areaMenuItems}
                        menuRef={areaMenuRef}
                        onClose={closeAreaMenu}
                        ariaLabel={t('calendar.grid.scheduleView.contextAria')}
                    />
                )}
            </div>
        );
    }

    return (
        <div
            ref={agendaScrollRef}
            onScroll={isVirtualized ? handleScroll : undefined}
            onContextMenu={(e) => openAreaMenu(e, null)}
            className="flex-1 min-h-0 overflow-y-auto bg-[var(--cal-cell)]"
        >
            <div className="flex flex-col">
                {topSpacerHeight > 0 && <div style={{ height: topSpacerHeight, flexShrink: 0 }} aria-hidden="true" />}
                {visibleRows.map((row) => {
                    const { ev, date, isFirstOfDay, isFirstOverall } = row;
                    const todayFlag = isToday(date);
                    const monthShort = monthNamesShort[date.getMonth()].toUpperCase();
                    const dowShort = dayNamesShortSun[date.getDay()];
                    const holiday = isHolidayEvent(ev);
                    const badge = STATUS_BADGE[ev.status];

                    return (
                        <div
                            key={row.key}
                            onContextMenu={(e) => openAreaMenu(e, date)}
                            className={`h-9 shrink-0 flex items-center px-3 hover:bg-[var(--cal-hover)]/20 ${
                                isFirstOfDay && !isFirstOverall ? 'border-t border-[var(--cal-border)]' : ''
                            }`}
                        >
                            {/* Left Date Column (Google Calendar Agenda Style) */}
                            <div className="w-32 shrink-0 flex items-center gap-2.5 select-none">
                                {isFirstOfDay && (
                                    <>
                                        <span
                                            className={`w-6 h-6 inline-flex items-center justify-center text-[13px] font-semibold tabular-nums ${
                                                todayFlag
                                                    ? 'bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)] font-bold'
                                                    : 'text-[var(--cal-text)]'
                                            }`}
                                        >
                                            {date.getDate()}
                                        </span>
                                        <span
                                            className={`text-[11px] font-semibold tracking-wide ${
                                                todayFlag
                                                    ? 'text-[var(--cal-accent-bg)]'
                                                    : 'text-[var(--cal-text-muted)]'
                                            }`}
                                        >
                                            {monthShort}, {dowShort}
                                        </span>
                                    </>
                                )}
                            </div>

                            {/* Event Row */}
                            <div
                                onClick={(e) => onSelectEvent(ev, e.currentTarget.getBoundingClientRect())}
                                onContextMenu={(e) => {
                                    if (holiday) return;
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onContextMenuEvent?.(ev, e.clientX, e.clientY);
                                }}
                                className="group flex-1 min-w-0 h-full flex items-center gap-3 px-2.5 hover:bg-[var(--cal-hover)] cursor-pointer"
                            >
                                <span
                                    className="w-2.5 h-2.5 shrink-0 cal-round"
                                    style={{ backgroundColor: ev.color }}
                                />

                                <div className="w-28 shrink-0 text-xs tabular-nums text-[var(--cal-text-secondary)]">
                                    {ev.allDay
                                        ? t('calendar.grid.allDay')
                                        : `${formatTimeLabel(ev.startAt, settings.use24Hour)} – ${formatTimeLabel(ev.endAt, settings.use24Hour)}`}
                                </div>

                                <div className="flex-1 min-w-0 flex items-center gap-2">
                                    <span
                                        className={`text-xs font-medium text-[var(--cal-text)] truncate ${
                                            ev.cancelled ? 'line-through opacity-60' : ''
                                        }`}
                                    >
                                        {ev.title}
                                    </span>

                                    {!holiday && (
                                        <>
                                            <span
                                                className={`px-1.5 py-[1px] text-[10px] font-bold inline-flex items-center gap-1 shrink-0 ${badge.cls}`}
                                            >
                                                {ev.status === 'live' && <Radio size={9} />}
                                                {t(badge.labelKey)}
                                                {ev.status === 'live' &&
                                                    ` (${ev.liveParticipantCount})`}
                                            </span>
                                            <span className="hidden sm:inline text-[11px] font-mono text-[var(--cal-text-dim)] truncate">
                                                {ev.vmrAlias}
                                            </span>
                                            {ev.endpointIds.length > 0 && (
                                                <span className="hidden md:inline-flex items-center gap-0.5 text-[11px] text-[var(--cal-text-dim)] shrink-0">
                                                    · <Users size={10} color="var(--icon-amber)" /> {ev.endpointIds.length}
                                                </span>
                                            )}
                                        </>
                                    )}
                                </div>

                                {onOpenOpsConsole && !ev.cancelled && !holiday && (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onOpenOpsConsole(ev.vmrAlias);
                                        }}
                                        className="h-6 px-2 inline-flex items-center gap-1 border border-[var(--cal-border)] bg-[var(--cal-surface)] hover:bg-[var(--cal-accent-bg)] hover:text-[var(--cal-accent-fg)] text-[11px] font-semibold text-[var(--cal-text)] cursor-pointer shrink-0 opacity-85 group-hover:opacity-100"
                                    >
                                        <ExternalLink size={10} /> {t('calendar.grid.scheduleView.openOpsConsole')}
                                    </button>
                                )}
                            </div>
                        </div>
                    );
                })}
                {bottomSpacerHeight > 0 && <div style={{ height: bottomSpacerHeight, flexShrink: 0 }} aria-hidden="true" />}
            </div>
            {areaMenu && (
                <ContextMenu
                    x={areaMenu.x}
                    y={areaMenu.y}
                    items={areaMenuItems}
                    menuRef={areaMenuRef}
                    onClose={closeAreaMenu}
                    ariaLabel={t('calendar.grid.scheduleView.contextAria')}
                />
            )}
        </div>
    );
};
