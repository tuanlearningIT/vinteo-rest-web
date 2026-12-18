import { useMemo, type FC, type KeyboardEvent, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useListVirtualizer } from '@/hooks';
import type {
    EndpointResource,
    PexipMeetingEvent,
    VmrResource,
} from '@/types/pexipCalendar';
import { endOfDay, pad2, parseDateKey, startOfDay } from '@/utils/dateGrid';
import { expandEventsInRange } from '@/utils/recurrence';

interface FindATimeTimelineProps {
    dateKey: string;
    selectedStartMin: number;
    selectedEndMin: number;
    selectedVmrId: string;
    selectedEndpointIds: string[];
    events: PexipMeetingEvent[];
    vmrs: VmrResource[];
    endpoints: EndpointResource[];
    excludeEventId?: string;
    onPickSlot: (startMin: number, endMin: number, vmrId?: string) => void;
}

type TimelineRow =
    | { kind: 'section'; key: string; title: string }
    | {
          kind: 'track';
          key: string;
          label: string;
          subLabel: string;
          color: string;
          isSelected: boolean;
          busyEvents: PexipMeetingEvent[];
          pickVmrId?: string;
      };

const TIMELINE_START_HOUR = 7;
const TIMELINE_END_HOUR = 21;
const TIMELINE_HOURS = Array.from(
    { length: TIMELINE_END_HOUR - TIMELINE_START_HOUR },
    (_, i) => TIMELINE_START_HOUR + i
);
const HOUR_COUNT = TIMELINE_HOURS.length;
const TOTAL_SPAN_MIN = HOUR_COUNT * 60;
const TRACK_ROW_HEIGHT = 40;
const EMPTY_EVENTS: PexipMeetingEvent[] = [];

function toPct(mins: number): number {
    const clamped = Math.max(TIMELINE_START_HOUR * 60, Math.min(TIMELINE_END_HOUR * 60, mins));
    return ((clamped - TIMELINE_START_HOUR * 60) / TOTAL_SPAN_MIN) * 100;
}

export const FindATimeTimeline: FC<FindATimeTimelineProps> = ({
    dateKey,
    selectedStartMin,
    selectedEndMin,
    selectedVmrId,
    selectedEndpointIds,
    events,
    vmrs,
    endpoints,
    excludeEventId,
    onPickSlot,
}) => {
    const { t } = useTranslation();
    const dayStartMs = useMemo(() => startOfDay(parseDateKey(dateKey)).getTime(), [dateKey]);
    const dayEndMs = useMemo(() => endOfDay(parseDateKey(dateKey)).getTime(), [dateKey]);

    const dayEvents = useMemo(() => {
        return expandEventsInRange(events, dayStartMs, dayEndMs).filter(
            (ev) => !ev.cancelled && ev.id !== excludeEventId && ev.seriesId !== excludeEventId
        );
    }, [dayEndMs, dayStartMs, events, excludeEventId]);

    const { eventsByVmrId, eventsByEndpointId } = useMemo(() => {
        const byVmr = new Map<string, PexipMeetingEvent[]>();
        const byEp = new Map<string, PexipMeetingEvent[]>();
        for (let i = 0; i < dayEvents.length; i++) {
            const ev = dayEvents[i];
            if (ev.vmrId) {
                const list = byVmr.get(ev.vmrId);
                if (list) list.push(ev);
                else byVmr.set(ev.vmrId, [ev]);
            }
            for (let j = 0; j < ev.endpointIds.length; j++) {
                const epId = ev.endpointIds[j];
                const list = byEp.get(epId);
                if (list) list.push(ev);
                else byEp.set(epId, [ev]);
            }
        }
        return { eventsByVmrId: byVmr, eventsByEndpointId: byEp };
    }, [dayEvents]);

    const selectedEndpointSet = useMemo(() => new Set(selectedEndpointIds), [selectedEndpointIds]);
    const staticVmrs = useMemo(() => vmrs.filter((v) => v.type === 'static'), [vmrs]);

    const selectedLeftPct = toPct(selectedStartMin);
    const selectedWidthPct = Math.max(2, toPct(selectedEndMin) - selectedLeftPct);
    const durationMin = Math.max(30, selectedEndMin - selectedStartMin);

    const rows = useMemo<TimelineRow[]>(() => {
        const list: TimelineRow[] = [
            { kind: 'section', key: 'sec-vmrs', title: t('calendar.findTime.staticVmrsGroup') },
        ];
        for (let i = 0; i < staticVmrs.length; i++) {
            const v = staticVmrs[i];
            list.push({
                kind: 'track',
                key: `vmr:${v.id}`,
                label: v.name,
                subLabel: v.alias,
                color: v.color,
                isSelected: selectedVmrId === v.id,
                busyEvents: eventsByVmrId.get(v.id) ?? EMPTY_EVENTS,
                pickVmrId: v.id,
            });
        }
        list.push({ kind: 'section', key: 'sec-eps', title: t('calendar.findTime.endpointsGroup') });
        for (let i = 0; i < endpoints.length; i++) {
            const ep = endpoints[i];
            list.push({
                kind: 'track',
                key: `ep:${ep.id}`,
                label: ep.name,
                subLabel: ep.address,
                color: ep.color,
                isSelected: selectedEndpointSet.has(ep.id),
                busyEvents: eventsByEndpointId.get(ep.id) ?? EMPTY_EVENTS,
            });
        }
        return list;
    }, [endpoints, eventsByEndpointId, eventsByVmrId, selectedEndpointSet, selectedVmrId, staticVmrs, t]);

    const {
        containerRef: scrollRef,
        isVirtualized,
        handleScroll,
        visibleItems: visibleRows,
        topSpacerHeight,
        bottomSpacerHeight,
    } = useListVirtualizer(rows, {
        rowHeight: TRACK_ROW_HEIGHT,
        threshold: 24,
        overscan: 8,
        resetKey: `${dateKey}:${rows.length}`,
    });

    const handleTrackClick = (e: MouseEvent<HTMLDivElement>, pickVmrId?: string) => {
        const rect = e.currentTarget.getBoundingClientRect();
        if (rect.width <= 0) return;
        const ratio = Math.max(0, Math.min(0.9999, (e.clientX - rect.left) / rect.width));
        const clickedHour = TIMELINE_START_HOUR + Math.floor(ratio * HOUR_COUNT);
        onPickSlot(clickedHour * 60, Math.min(24 * 60, clickedHour * 60 + durationMin), pickVmrId);
    };

    const handleTrackKeyDown = (e: KeyboardEvent<HTMLDivElement>, pickVmrId?: string) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            const startMin = Math.max(TIMELINE_START_HOUR * 60, Math.min((TIMELINE_END_HOUR - 1) * 60, selectedStartMin));
            onPickSlot(startMin, Math.min(24 * 60, startMin + durationMin), pickVmrId);
        }
    };

    return (
        <div className="flex flex-col gap-2">
            <div className="text-[11px] text-[var(--cal-text-muted)] flex items-center justify-between flex-wrap gap-2">
                <span>
                    {t('calendar.findTime.hintPrefix')}{' '}
                    <strong className="text-[var(--cal-text)]">{dateKey}</strong>.
                </span>
                <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                        <span className="w-3 h-2.5 bg-[var(--cal-selection-bg)] border border-[var(--cal-selection-border)] inline-block" />
                        {t('calendar.findTime.legendSelected')}
                    </span>
                    <span className="inline-flex items-center gap-1">
                        <span className="w-3 h-2.5 bg-sky-600 inline-block" />
                        {t('calendar.findTime.legendBusy')}
                    </span>
                </div>
            </div>

            <div
                ref={scrollRef}
                onScroll={isVirtualized ? handleScroll : undefined}
                className="border border-[var(--cal-border)] bg-[var(--cal-cell)] overflow-auto max-h-[380px]"
            >
                <div className="min-w-[620px]">
                    {/* Sticky Hour Header */}
                    <div className="sticky top-0 z-30 flex border-b border-[var(--cal-border)] bg-[var(--cal-surface)]">
                        <div className="w-44 shrink-0 px-2 py-1.5 border-r border-[var(--cal-border)] text-[10px] font-bold uppercase text-[var(--cal-text-muted)]">
                            {t('calendar.findTime.resourceHeader')}
                        </div>
                        <div className="flex-1 flex">
                            {TIMELINE_HOURS.map((h) => (
                                <div
                                    key={h}
                                    className="flex-1 py-1.5 text-center text-[10px] font-mono tabular-nums text-[var(--cal-text-dim)] border-r border-[var(--cal-hour-line)] last:border-r-0"
                                >
                                    {pad2(h)}
                                </div>
                            ))}
                        </div>
                    </div>

                    {topSpacerHeight > 0 && <div style={{ height: topSpacerHeight, flexShrink: 0 }} aria-hidden="true" />}

                    {visibleRows.map((row) => {
                        if (row.kind === 'section') {
                            return (
                                <div
                                    key={row.key}
                                    style={{ height: TRACK_ROW_HEIGHT }}
                                    className="px-2 flex items-center bg-[var(--cal-cell-muted)] border-b border-[var(--cal-border)] text-[10px] font-bold uppercase tracking-wider text-[var(--cal-text-muted)] box-border"
                                >
                                    {row.title}
                                </div>
                            );
                        }

                        return (
                            <div
                                key={row.key}
                                style={{ height: TRACK_ROW_HEIGHT }}
                                className={`flex items-center border-b border-[var(--cal-border)] box-border ${
                                    row.isSelected ? 'bg-[var(--cal-selection-bg)]/20' : ''
                                }`}
                            >
                                <div className="w-44 shrink-0 h-full px-2 flex flex-col justify-center border-r border-[var(--cal-border)] min-w-0">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="w-2 h-2 shrink-0 cal-round" style={{ backgroundColor: row.color }} />
                                        <span className="text-[11px] font-semibold text-[var(--cal-text)] truncate">
                                            {row.label}
                                        </span>
                                    </div>
                                    <div className="text-[10px] font-mono text-[var(--cal-text-dim)] truncate">
                                        {row.subLabel}
                                    </div>
                                </div>

                                <div
                                    role="button"
                                    tabIndex={0}
                                    aria-label={t('calendar.findTime.pickSlotTitle', {
                                        hour: pad2(TIMELINE_START_HOUR),
                                        label: row.label,
                                    })}
                                    title={row.label}
                                    onClick={(e) => handleTrackClick(e, row.pickVmrId)}
                                    onKeyDown={(e) => handleTrackKeyDown(e, row.pickVmrId)}
                                    className="flex-1 h-full relative cursor-pointer hover:bg-[var(--cal-hover)]/35"
                                    style={{
                                        backgroundImage:
                                            'linear-gradient(to right, var(--cal-hour-line) 1px, transparent 1px)',
                                        backgroundSize: `calc(100% / ${HOUR_COUNT}) 100%`,
                                    }}
                                >
                                    {/* Current Selected Time Band */}
                                    <div
                                        className="absolute top-0 bottom-0 pointer-events-none bg-[var(--cal-selection-bg)] border-x border-[var(--cal-selection-border)] z-10"
                                        style={{ left: `${selectedLeftPct}%`, width: `${selectedWidthPct}%` }}
                                    />

                                    {/* Busy Blocks */}
                                    {row.busyEvents.map((ev) => {
                                        const s = new Date(ev.startAt);
                                        const e = new Date(ev.endAt);
                                        const sMin = ev.allDay
                                            ? TIMELINE_START_HOUR * 60
                                            : s.getHours() * 60 + s.getMinutes();
                                        const eMin = ev.allDay
                                            ? TIMELINE_END_HOUR * 60
                                            : e.getHours() * 60 + e.getMinutes();
                                        const left = toPct(sMin);
                                        const width = Math.max(1.5, toPct(eMin) - left);
                                        return (
                                            <div
                                                key={ev.id}
                                                className="absolute top-1.5 bottom-1.5 z-20 px-1 text-[9.5px] font-semibold text-white truncate flex items-center pointer-events-none"
                                                style={{ left: `${left}%`, width: `${width}%`, backgroundColor: ev.color }}
                                                title={`${ev.title} (${pad2(s.getHours())}:${pad2(s.getMinutes())} – ${pad2(e.getHours())}:${pad2(e.getMinutes())})`}
                                            >
                                                {ev.title}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}

                    {bottomSpacerHeight > 0 && <div style={{ height: bottomSpacerHeight, flexShrink: 0 }} aria-hidden="true" />}
                </div>
            </div>
        </div>
    );
};
