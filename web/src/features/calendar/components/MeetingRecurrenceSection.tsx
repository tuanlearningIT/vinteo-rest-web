import type { FC } from 'react';
import { Repeat } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { RecurrenceFrequency } from '@/types/pexipCalendar';

interface MeetingRecurrenceSectionProps {
    recFreq: RecurrenceFrequency;
    onRecFreqChange: (val: RecurrenceFrequency) => void;
    recInterval: number;
    onRecIntervalChange: (val: number) => void;
    recUntil: string;
    onRecUntilChange: (val: string) => void;
    recWeekDays: number[];
    onToggleWeekDay: (idx: number) => void;
    description: string;
    onDescriptionChange: (val: string) => void;
}

export const MeetingRecurrenceSection: FC<MeetingRecurrenceSectionProps> = ({
    recFreq,
    onRecFreqChange,
    recInterval,
    onRecIntervalChange,
    recUntil,
    onRecUntilChange,
    recWeekDays,
    onToggleWeekDay,
    description,
    onDescriptionChange,
}) => {
    const { t } = useTranslation();
    const weekdayChips = t('calendar.modal.recurrence.weekdayChips', {
        returnObjects: true,
    }) as Array<{ idx: number; label: string }>;

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-2.5 bg-[var(--cal-cell-muted)] border border-[var(--cal-border)] flex flex-col gap-2">
                <span className="font-bold text-[var(--cal-text)] inline-flex items-center gap-1.5">
                    <Repeat size={12} className="text-[var(--cal-accent-bg)]" aria-hidden="true" />
                    {t('calendar.modal.recurrence.sectionTitle')}
                </span>
                <select
                    value={recFreq}
                    onChange={(e) => onRecFreqChange(e.target.value as RecurrenceFrequency)}
                    aria-label={t('calendar.modal.recurrence.frequencyAria')}
                    className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                >
                    <option value="none">{t('calendar.modal.recurrence.none')}</option>
                    <option value="daily">{t('calendar.modal.recurrence.daily')}</option>
                    <option value="weekdays">{t('calendar.modal.recurrence.weekdays')}</option>
                    <option value="weekly">{t('calendar.modal.recurrence.weekly')}</option>
                    <option value="monthly">{t('calendar.modal.recurrence.monthly')}</option>
                    <option value="custom">{t('calendar.modal.recurrence.custom')}</option>
                </select>
                {recFreq !== 'none' && (
                    <div className="flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                            <span className="text-[11px] text-[var(--cal-text-muted)]">
                                {t('calendar.modal.recurrence.intervalLabel')}
                            </span>
                            <input
                                type="number"
                                min={1}
                                max={12}
                                value={recInterval}
                                onChange={(e) => onRecIntervalChange(Number(e.target.value) || 1)}
                                aria-label={t('calendar.modal.recurrence.intervalAria')}
                                className="w-16 h-7 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                            />
                            <span className="text-[11px] text-[var(--cal-text-muted)]">
                                {t('calendar.modal.recurrence.untilLabel')}
                            </span>
                            <input
                                type="date"
                                value={recUntil}
                                onChange={(e) => onRecUntilChange(e.target.value)}
                                aria-label={t('calendar.modal.recurrence.untilAria')}
                                className="flex-1 h-7 px-1.5 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                            />
                        </div>
                        {recFreq === 'custom' && Array.isArray(weekdayChips) && (
                            <div className="flex items-center gap-1 flex-wrap">
                                {weekdayChips.map((wd) => {
                                    const active = recWeekDays.includes(wd.idx);
                                    return (
                                        <button
                                            key={wd.idx}
                                            type="button"
                                            onClick={() => onToggleWeekDay(wd.idx)}
                                            className={`w-7 h-6 text-[10.5px] font-bold border cursor-pointer ${
                                                active
                                                    ? 'bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)] border-transparent'
                                                    : 'bg-[var(--cal-cell)] text-[var(--cal-text-muted)] border-[var(--cal-border)]'
                                            }`}
                                        >
                                            {wd.label}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}
            </div>

            <label className="flex flex-col gap-1">
                <span className="font-semibold text-[var(--cal-text-muted)]">
                    {t('calendar.modal.recurrence.agendaLabel')}
                </span>
                <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => onDescriptionChange(e.target.value)}
                    placeholder={t('calendar.modal.recurrence.agendaPlaceholder')}
                    className="flex-1 p-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] resize-none outline-none"
                />
            </label>
        </div>
    );
};
