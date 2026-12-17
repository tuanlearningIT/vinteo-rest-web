import { useRef, useState, type FC } from 'react';
import { Save, Settings, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useModalA11y } from '@/hooks/useModalA11y';
import type { CalendarSettings } from '@/types/pexipCalendar';

const TIMEZONE_OPTIONS = [
    { value: 'Asia/Ho_Chi_Minh', labelKey: 'calendar.settingsModal.tzHoChiMinh' },
    { value: 'Asia/Singapore', labelKey: 'calendar.settingsModal.tzSingapore' },
    { value: 'Asia/Tokyo', labelKey: 'calendar.settingsModal.tzTokyo' },
    { value: 'UTC', labelKey: 'calendar.settingsModal.tzUtc' },
    { value: 'Europe/Oslo', labelKey: 'calendar.settingsModal.tzOslo' },
    { value: 'Europe/London', labelKey: 'calendar.settingsModal.tzLondon' },
    { value: 'America/New_York', labelKey: 'calendar.settingsModal.tzNewYork' },
] as const;

interface CalendarSettingsModalProps {
    settings: CalendarSettings;
    onSave: (patch: Partial<CalendarSettings>) => void;
    onClose: () => void;
}

export const CalendarSettingsModal: FC<CalendarSettingsModalProps> = ({
    settings,
    onSave,
    onClose,
}) => {
    const { t } = useTranslation();
    const [draft, setDraft] = useState<CalendarSettings>(settings);
    const dialogRef = useRef<HTMLDivElement>(null);
    useModalA11y(dialogRef, onClose, true);

    return (
        <div
            className="fixed inset-0 z-[var(--z-modal)] bg-[var(--surface-overlay)] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('calendar.settingsModal.title')}
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                className="w-full max-w-md bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="px-4 py-3 border-b border-[var(--cal-border)] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <Settings size={15} className="text-[var(--cal-accent-bg)]" aria-hidden="true" />
                        <strong className="text-sm text-[var(--cal-text)]">
                            {t('calendar.settingsModal.title')}
                        </strong>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label={t('calendar.settingsModal.closeAria')}
                        className="w-7 h-7 p-0 inline-flex items-center justify-center border border-[var(--cal-border)] bg-transparent text-[var(--cal-text-muted)] cursor-pointer"
                    >
                        <X size={14} aria-hidden="true" />
                    </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-3 text-xs">
                    <label className="flex flex-col gap-1">
                        <span className="font-semibold text-[var(--cal-text-secondary)]">
                            {t('calendar.settingsModal.primaryTzLabel')}
                        </span>
                        <select
                            value={draft.timezone}
                            onChange={(e) => setDraft({ ...draft, timezone: e.target.value })}
                            className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                        >
                            {TIMEZONE_OPTIONS.map((tz) => (
                                <option key={tz.value} value={tz.value}>
                                    {t(tz.labelKey)}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label className="flex flex-col gap-1">
                        <span className="font-semibold text-[var(--cal-text-secondary)]">
                            {t('calendar.settingsModal.secondaryTzLabel')}
                        </span>
                        <select
                            value={draft.secondaryTimezone}
                            onChange={(e) => setDraft({ ...draft, secondaryTimezone: e.target.value })}
                            className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                        >
                            <option value="">{t('calendar.settingsModal.noSecondaryTz')}</option>
                            {TIMEZONE_OPTIONS.map((tz) => (
                                <option key={tz.value} value={tz.value}>
                                    {t(tz.labelKey)}
                                </option>
                            ))}
                        </select>
                    </label>

                    <div className="grid grid-cols-2 gap-3">
                        <label className="flex flex-col gap-1">
                            <span className="font-semibold text-[var(--cal-text-secondary)]">
                                {t('calendar.settingsModal.weekStartsOnLabel')}
                            </span>
                            <select
                                value={draft.weekStartsOn}
                                onChange={(e) =>
                                    setDraft({ ...draft, weekStartsOn: Number(e.target.value) as 0 | 1 })
                                }
                                className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                            >
                                <option value={1}>{t('calendar.settingsModal.monday')}</option>
                                <option value={0}>{t('calendar.settingsModal.sunday')}</option>
                            </select>
                        </label>

                        <label className="flex flex-col gap-1">
                            <span className="font-semibold text-[var(--cal-text-secondary)]">
                                {t('calendar.settingsModal.timeFormatLabel')}
                            </span>
                            <select
                                value={draft.use24Hour ? '24' : '12'}
                                onChange={(e) => setDraft({ ...draft, use24Hour: e.target.value === '24' })}
                                className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                            >
                                <option value="24">{t('calendar.settingsModal.format24h')}</option>
                                <option value="12">{t('calendar.settingsModal.format12h')}</option>
                            </select>
                        </label>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <label className="flex flex-col gap-1">
                            <span className="font-semibold text-[var(--cal-text-secondary)]">
                                {t('calendar.settingsModal.earlyJoinLabel')}
                            </span>
                            <select
                                value={draft.defaultEarlyJoinMinutes}
                                onChange={(e) =>
                                    setDraft({
                                        ...draft,
                                        defaultEarlyJoinMinutes: Number(e.target.value) as CalendarSettings['defaultEarlyJoinMinutes'],
                                    })
                                }
                                className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                            >
                                {[0, 5, 10, 15, 30].map((m) => (
                                    <option key={m} value={m}>
                                        {m === 0
                                            ? t('calendar.settingsModal.earlyJoinOnTime')
                                            : t('calendar.settingsModal.earlyJoinBefore', { count: m })}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label className="flex flex-col gap-1">
                            <span className="font-semibold text-[var(--cal-text-secondary)]">
                                {t('calendar.settingsModal.bufferLabel')}
                            </span>
                            <select
                                value={draft.bufferMinutes}
                                onChange={(e) =>
                                    setDraft({
                                        ...draft,
                                        bufferMinutes: Number(e.target.value) as CalendarSettings['bufferMinutes'],
                                    })
                                }
                                className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                            >
                                {[0, 5, 10, 15, 30].map((m) => (
                                    <option key={m} value={m}>
                                        {m === 0
                                            ? t('calendar.settingsModal.bufferNone')
                                            : t('calendar.settingsModal.bufferMinutes', { count: m })}
                                    </option>
                                ))}
                            </select>
                        </label>
                    </div>
                </div>

                <div className="rmx-modal-footer justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="h-8 px-3 border border-[var(--cal-border)] bg-transparent text-xs text-[var(--cal-text-secondary)] cursor-pointer"
                    >
                        {t('calendar.settingsModal.cancelBtn')}
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            onSave(draft);
                            onClose();
                        }}
                        className="h-8 px-3 inline-flex items-center gap-1.5 bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)] border-0 text-xs font-bold cursor-pointer"
                    >
                        <Save size={12} /> {t('calendar.settingsModal.saveBtn')}
                    </button>
                </div>
            </div>
        </div>
    );
};
