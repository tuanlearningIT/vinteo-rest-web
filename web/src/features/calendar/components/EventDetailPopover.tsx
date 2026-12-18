import { useEffect, useRef, useState, type FC } from 'react';
import {
    Check,
    Clock,
    Copy,
    CopyPlus,
    Edit3,
    ExternalLink,
    Play,
    PlusCircle,
    Radio,
    Repeat,
    Shield,
    Trash2,
    Users,
    X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useModalA11y } from '@/hooks/useModalA11y';
import { getIntlLocale } from '@/i18n';
import { buildConnectionDetails } from '@/services/pexipSchedulerApi';
import type { CalendarSettings, EndpointResource, PexipMeetingEvent } from '@/types/pexipCalendar';
import { formatTimeLabel } from '@/utils/dateGrid';
import { describeRecurrence } from '@/utils/recurrence';
import { isHolidayEvent } from '@/utils/vietnamHolidays';

interface EventDetailPopoverProps {
    event: PexipMeetingEvent;
    endpoints: EndpointResource[];
    settings: CalendarSettings;
    onClose: () => void;
    onOpenRoomNow: (ev: PexipMeetingEvent) => void;
    onOpenOpsConsole?: (vmrAlias: string) => void;
    onExtend15m: (ev: PexipMeetingEvent) => void;
    onEdit: (ev: PexipMeetingEvent) => void;
    onDuplicate: (ev: PexipMeetingEvent) => void;
    onDelete: (ev: PexipMeetingEvent) => void;
}

export const EventDetailPopover: FC<EventDetailPopoverProps> = ({
    event,
    endpoints,
    settings,
    onClose,
    onOpenRoomNow,
    onOpenOpsConsole,
    onExtend15m,
    onEdit,
    onDuplicate,
    onDelete,
}) => {
    const { t } = useTranslation();
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const copyTimerRef = useRef<number | null>(null);
    const dialogRef = useRef<HTMLDivElement>(null);
    useModalA11y(dialogRef, onClose, true);
    const holiday = isHolidayEvent(event);
    const conn = buildConnectionDetails(event);
    const bookedEndpoints = endpoints.filter((e) => event.endpointIds.includes(e.id));

    useEffect(() => {
        return () => {
            if (copyTimerRef.current !== null) {
                window.clearTimeout(copyTimerRef.current);
            }
        };
    }, []);

    const handleCopy = (key: string, val: string) => {
        void navigator.clipboard?.writeText(val);
        setCopiedKey(key);
        if (copyTimerRef.current !== null) {
            window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => {
            setCopiedKey((cur) => (cur === key ? null : cur));
            copyTimerRef.current = null;
        }, 1500);
    };

    const statusBadge =
        event.status === 'live'
            ? { text: t('calendar.eventPopover.statusLive', { count: event.liveParticipantCount }), cls: 'ops-badge ops-badge--red' }
            : event.status === 'ready'
                ? { text: t('calendar.eventPopover.statusReady'), cls: 'ops-badge ops-badge--amber' }
                : event.status === 'ended'
                    ? { text: t('calendar.eventPopover.statusEnded'), cls: 'ops-badge' }
                    : event.status === 'cancelled'
                        ? { text: t('calendar.eventPopover.statusCancelled'), cls: 'ops-badge ops-badge--red' }
                        : { text: t('calendar.eventPopover.statusScheduled'), cls: 'ops-badge ops-badge--sky' };

    const dateStr = new Date(event.startAt).toLocaleDateString(getIntlLocale(), {
        weekday: 'long',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });

    const copyRows: Array<{ key: string; label: string; value: string }> = [
        { key: 'webrtc', label: t('calendar.eventPopover.webrtcUrl'), value: conn.webrtcUrl },
        { key: 'sip', label: t('calendar.eventPopover.sipUri'), value: conn.sipUri },
        { key: 'h323', label: t('calendar.eventPopover.h323Alias'), value: conn.h323Alias },
        { key: 'hostPin', label: t('calendar.eventPopover.hostPin'), value: conn.hostPin },
        { key: 'guestPin', label: t('calendar.eventPopover.guestPin'), value: conn.guestPin },
    ];

    if (holiday) {
        return (
            <div
                className="fixed inset-0 z-[var(--z-modal)] bg-transparent flex items-center justify-center p-4"
                role="dialog"
                aria-modal="true"
                aria-label={event.title}
            >
                <div
                    ref={dialogRef}
                    tabIndex={-1}
                    className="w-full max-w-[380px] bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl flex flex-col overflow-hidden"
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="h-1.5 w-full" style={{ backgroundColor: event.color }} />
                    <div className="p-4 flex flex-col gap-2.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                            <div>
                                <span className="ops-badge ops-badge--emerald mb-1">
                                    {t('calendar.eventPopover.holidayBadge')}
                                </span>
                                <h3 className="m-0 text-base font-bold text-[var(--cal-text)]">
                                    {event.title}
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={onClose}
                                aria-label={t('calendar.eventPopover.closeHolidayAria')}
                                className="w-7 h-7 p-0 inline-flex items-center justify-center border-0 bg-transparent text-[var(--cal-text-muted)] hover:bg-[var(--cal-hover)] cursor-pointer"
                            >
                                <X size={15} aria-hidden="true" />
                            </button>
                        </div>
                        <div className="flex items-center gap-2 text-[var(--cal-text-secondary)]">
                            <Clock size={13} color="var(--icon-orange)" className="shrink-0" />
                            <span className="capitalize">{dateStr} · {t('calendar.eventPopover.allDayLabel')}</span>
                        </div>
                        {event.description && (
                            <div className="p-2 bg-[var(--cal-surface)] border border-[var(--cal-border)] text-[var(--cal-text-secondary)]">
                                {event.description}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div
            className="fixed inset-0 z-[var(--z-modal)] bg-transparent flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={event.title}
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                className="w-full max-w-[490px] bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl flex flex-col overflow-hidden"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Top Color Strip + Actions */}
                <div
                    className="px-4 py-3 border-b border-[var(--cal-border)] flex items-start justify-between gap-3"
                    style={{ borderTop: `3px solid ${event.color}` }}
                >
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className={`px-1.5 py-0.5 text-[10px] font-bold inline-flex items-center gap-1 ${statusBadge.cls}`}>
                                {event.status === 'live' && <Radio size={9} />}
                                {statusBadge.text}
                            </span>
                            <span className="text-[11px] font-mono text-[var(--cal-text-muted)]">
                                {event.vmrMode === 'dynamic'
                                    ? t('calendar.eventPopover.dynamicVmr')
                                    : t('calendar.eventPopover.staticVmr')} · {event.vmrAlias}
                            </span>
                        </div>
                        <h3 className="m-0 text-sm font-bold text-[var(--cal-text)] leading-snug">
                            {event.title}
                        </h3>
                        <div className="text-xs text-[var(--cal-text-muted)] mt-1 flex items-center gap-1.5 flex-wrap">
                            <Clock size={12} color="var(--icon-orange)" />
                            <span>{dateStr}</span>
                            <span>·</span>
                            <span className="tabular-nums font-medium text-[var(--cal-text-secondary)]">
                                {event.allDay
                                    ? t('calendar.eventPopover.allDayLabel')
                                    : `${formatTimeLabel(event.startAt, settings.use24Hour)} – ${formatTimeLabel(event.endAt, settings.use24Hour)}`}
                            </span>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        className="w-7 h-7 p-0 inline-flex items-center justify-center border border-[var(--cal-border)] bg-transparent text-[var(--cal-text-muted)] hover:bg-[var(--cal-hover)] cursor-pointer shrink-0"
                        aria-label={t('calendar.eventPopover.closeAria')}
                    >
                        <X size={14} />
                    </button>
                </div>

                {/* Body */}
                <div className="p-4 flex flex-col gap-3 max-h-[68vh] overflow-y-auto text-xs">
                    {event.description && (
                        <p className="m-0 text-[var(--cal-text-secondary)] leading-relaxed">
                            {event.description}
                        </p>
                    )}

                    {/* Lifecycle & VMR Specs */}
                    <div className="grid grid-cols-2 gap-2 p-2.5 bg-[var(--cal-cell-muted)] border border-[var(--cal-border)] text-[11px]">
                        <div>
                            <span className="text-[var(--cal-text-dim)]">{t('calendar.eventPopover.autoOpenLabel')} </span>
                            <strong className="text-[var(--cal-text)]">
                                {t('calendar.eventPopover.autoOpenBefore', { count: event.lifecycle.autoOpenBeforeMinutes })}
                            </strong>
                        </div>
                        <div>
                            <span className="text-[var(--cal-text-dim)]">{t('calendar.eventPopover.autoCloseLabel')} </span>
                            <strong className="text-[var(--cal-text)]">
                                {t('calendar.eventPopover.autoCloseMinutes', { count: event.lifecycle.autoCloseAfterMinutes })}
                                {event.lifecycle.keepOpenWhileActive ? t('calendar.eventPopover.keepOpenSuffix') : ''}
                            </strong>
                        </div>
                        <div>
                            <span className="text-[var(--cal-text-dim)]">{t('calendar.eventPopover.layoutLocationLabel')} </span>
                            <strong className="text-[var(--cal-text)]">
                                {event.vmrConfig.defaultLayout} · {event.vmrConfig.systemLocation}
                            </strong>
                        </div>
                        <div className="flex items-center gap-1">
                            <Shield size={11} color="var(--icon-amber)" />
                            <span className="text-[var(--cal-text-dim)]">{t('calendar.eventPopover.lobbyLabel')} </span>
                            <strong className="text-[var(--cal-text)]">
                                {event.lifecycle.lobbyEnabled
                                    ? t('calendar.eventPopover.lobbyEnabled')
                                    : t('calendar.eventPopover.lobbyDisabled')}
                            </strong>
                        </div>
                    </div>

                    {event.recurrence.frequency !== 'none' && (
                        <div className="flex items-center gap-1.5 text-[11px] text-[var(--cal-text-muted)]">
                            <Repeat size={12} color="var(--icon-indigo)" />
                            <span>{t('calendar.eventPopover.recurrencePrefix', { summary: describeRecurrence(event.recurrence) })}</span>
                        </div>
                    )}

                    {bookedEndpoints.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                            <Users size={12} color="var(--icon-amber)" className="shrink-0" />
                            <span className="text-[var(--cal-text-muted)]">{t('calendar.eventPopover.bookedEndpoints')}</span>
                            {bookedEndpoints.map((ep) => (
                                <span
                                    key={ep.id}
                                    className="px-1.5 py-0.5 bg-[var(--cal-cell-muted)] border border-[var(--cal-border)] text-[var(--cal-text-secondary)]"
                                >
                                    {ep.name}
                                </span>
                            ))}
                        </div>
                    )}

                    {/* 1-Touch Connection Info */}
                    <div className="border border-[var(--cal-border)] divide-y divide-[var(--cal-border)]">
                        {copyRows.map((row) => (
                            <div
                                key={row.key}
                                className="px-2.5 py-1.5 flex items-center justify-between gap-2 bg-[var(--cal-cell)]"
                            >
                                <div className="min-w-0 flex-1">
                                    <div className="text-[10px] font-semibold text-[var(--cal-text-dim)]">
                                        {row.label}
                                    </div>
                                    <div className="text-[11.5px] font-mono tabular-nums text-[var(--cal-text)] truncate">
                                        {row.value}
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => handleCopy(row.key, row.value)}
                                    className="h-6 px-2 inline-flex items-center gap-1 border border-[var(--cal-border)] bg-[var(--cal-surface)] hover:bg-[var(--cal-hover)] text-[10.5px] text-[var(--cal-text-secondary)] cursor-pointer shrink-0"
                                >
                                    {copiedKey === row.key ? (
                                        <>
                                            <Check size={10} color="var(--icon-emerald)" /> {t('calendar.eventPopover.copied')}
                                        </>
                                    ) : (
                                        <>
                                            <Copy size={10} color="var(--icon-indigo)" /> {t('calendar.eventPopover.copy')}
                                        </>
                                    )}
                                </button>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Ops Action Footer */}
                <div className="px-4 py-3 border-t border-[var(--cal-border)] bg-[var(--cal-surface)] flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                        {event.status === 'scheduled' && (
                            <button
                                type="button"
                                onClick={() => onOpenRoomNow(event)}
                                className="h-8 px-2.5 inline-flex items-center gap-1 bg-[var(--status-success-end)] hover:opacity-90 text-white border-0 text-xs font-semibold cursor-pointer"
                            >
                                <Play size={12} /> {t('calendar.eventPopover.openRoomNow')}
                            </button>
                        )}
                        {onOpenOpsConsole && !event.cancelled && (
                            <button
                                type="button"
                                onClick={() => onOpenOpsConsole(event.vmrAlias)}
                                className="h-8 px-2.5 inline-flex items-center gap-1 bg-[var(--cal-accent-bg)] hover:bg-[var(--cal-accent-hover)] text-[var(--cal-accent-fg)] border-0 text-xs font-semibold cursor-pointer"
                            >
                                <ExternalLink size={12} /> {t('calendar.eventPopover.opsConsole')}
                            </button>
                        )}
                        {(event.status === 'live' || event.status === 'ready') && (
                            <button
                                type="button"
                                onClick={() => onExtend15m(event)}
                                className="h-8 px-2.5 inline-flex items-center gap-1 border border-[var(--cal-border)] bg-[var(--cal-cell)] hover:bg-[var(--cal-hover)] text-xs font-semibold text-[var(--cal-text)] cursor-pointer"
                            >
                                <PlusCircle size={12} color="var(--icon-emerald)" /> {t('calendar.eventPopover.extend15m')}
                            </button>
                        )}
                    </div>

                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={() => onEdit(event)}
                            className="h-8 px-2 inline-flex items-center gap-1 border border-[var(--cal-border)] bg-transparent hover:bg-[var(--cal-hover)] text-xs text-[var(--cal-text-secondary)] cursor-pointer"
                            title={t('calendar.eventPopover.editTitle')}
                        >
                            <Edit3 size={12} color="var(--icon-amber)" /> {t('calendar.eventPopover.edit')}
                        </button>
                        <button
                            type="button"
                            onClick={() => onDuplicate(event)}
                            className="h-8 px-2 inline-flex items-center gap-1 border border-[var(--cal-border)] bg-transparent hover:bg-[var(--cal-hover)] text-xs text-[var(--cal-text-secondary)] cursor-pointer"
                            title={t('calendar.eventPopover.duplicateTitle')}
                        >
                            <CopyPlus size={12} color="var(--icon-indigo)" />
                        </button>
                        <button
                            type="button"
                            onClick={() => onDelete(event)}
                            className="h-8 px-2 inline-flex items-center gap-1 border border-[var(--badge-red-border)] bg-[var(--badge-red-bg)] hover:opacity-90 text-xs text-[var(--badge-red-text)] cursor-pointer"
                            title={t('calendar.eventPopover.deleteTitle')}
                        >
                            <Trash2 size={12} />
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
