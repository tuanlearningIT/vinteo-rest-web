import { useEffect, useRef, useState, type FC, type RefObject } from 'react';
import {
    ArrowLeft,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Menu,
    Moon,
    Search,
    Settings,
    SlidersHorizontal,
    Sun,
    X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { useOpsAuth } from '@/context';
import type {
    CalendarFilterState,
    CalendarSettings,
    CalendarViewMode,
    RoomLifecycleStatus,
    VmrResource,
} from '@/types/pexipCalendar';

interface CalendarHeaderProps {
    rangeTitle: string;
    viewMode: CalendarViewMode;
    sidebarOpen: boolean;
    filters: CalendarFilterState;
    settings: CalendarSettings;
    vmrs: VmrResource[];
    searchInputRef: RefObject<HTMLInputElement | null>;
    onToggleSidebar: () => void;
    onToday: () => void;
    onPrev: () => void;
    onNext: () => void;
    onChangeViewMode: (mode: CalendarViewMode) => void;
    onChangeFilters: (updater: (prev: CalendarFilterState) => CalendarFilterState) => void;
    onUpdateSettings: (patch: Partial<CalendarSettings>) => void;
    onOpenSettings: () => void;
    theme?: 'light' | 'dark';
    onToggleTheme?: () => void;
    onExitCalendar?: () => void;
}

const VIEW_OPTIONS: ReadonlyArray<{ mode: CalendarViewMode; labelKey: string; shortcut: string }> = [
    { mode: 'day', labelKey: 'calendar.views.day', shortcut: 'D' },
    { mode: 'week', labelKey: 'calendar.views.week', shortcut: 'W' },
    { mode: 'month', labelKey: 'calendar.views.month', shortcut: 'M' },
    { mode: 'year', labelKey: 'calendar.views.year', shortcut: 'Y' },
    { mode: 'schedule', labelKey: 'calendar.views.schedule', shortcut: 'A' },
    { mode: 'fourDays', labelKey: 'calendar.views.fourDays', shortcut: 'X' },
];

const VIEW_LABEL_KEY_MAP: Record<CalendarViewMode, string> = {
    day: 'calendar.views.day',
    week: 'calendar.views.week',
    month: 'calendar.views.month',
    year: 'calendar.views.year',
    schedule: 'calendar.views.schedule',
    fourDays: 'calendar.views.fourDays',
};

export const CalendarHeader: FC<CalendarHeaderProps> = ({
    rangeTitle,
    viewMode,
    sidebarOpen,
    filters,
    settings,
    vmrs,
    searchInputRef,
    onToggleSidebar,
    onToday,
    onPrev,
    onNext,
    onChangeViewMode,
    onChangeFilters,
    onUpdateSettings,
    onOpenSettings,
    theme,
    onToggleTheme,
    onExitCalendar,
}) => {
    const { t } = useTranslation();
    const { branding } = useOpsAuth();
    const [viewMenuOpen, setViewMenuOpen] = useState(false);
    const [advFilterOpen, setAdvFilterOpen] = useState(false);
    const viewMenuRef = useRef<HTMLDivElement | null>(null);
    const advFilterRef = useRef<HTMLDivElement | null>(null);

    const activeAdvFilterCount =
        (filters.statusFilter !== 'all' ? 1 : 0) +
        (filters.vmrFilterId !== 'all' ? 1 : 0) +
        (filters.dateFrom ? 1 : 0) +
        (filters.dateTo ? 1 : 0);

    useEffect(() => {
        if (!viewMenuOpen && !advFilterOpen) return;
        const onDocClick = (e: MouseEvent) => {
            if (viewMenuRef.current && e.target instanceof Node && !viewMenuRef.current.contains(e.target)) {
                setViewMenuOpen(false);
            }
            if (advFilterRef.current && e.target instanceof Node && !advFilterRef.current.contains(e.target)) {
                setAdvFilterOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setViewMenuOpen(false);
                setAdvFilterOpen(false);
            }
        };
        document.addEventListener('mousedown', onDocClick);
        window.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDocClick);
            window.removeEventListener('keydown', onKey);
        };
    }, [advFilterOpen, viewMenuOpen]);

    return (
        <header className="min-h-14 md:h-14 shrink-0 px-3 py-1.5 md:py-0 flex flex-wrap md:flex-nowrap items-center justify-between gap-2 md:gap-3 bg-[var(--cal-surface)] border-b border-[var(--cal-border)] select-none">
            {/* Left: Hamburger + Back + Brand + Today + Arrows + Title */}
            <div className="flex items-center gap-2 min-w-0">
                <button
                    type="button"
                    onClick={onToggleSidebar}
                    className="w-8 h-8 p-0 inline-flex items-center justify-center border border-[var(--cal-border)] bg-transparent text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] cursor-pointer shrink-0"
                    title={sidebarOpen ? t('calendar.header.toggleSidebarClose') : t('calendar.header.toggleSidebarOpen')}
                    aria-label={t('calendar.header.toggleSidebarAria')}
                >
                    <Menu size={16} color="var(--icon-sky)" />
                </button>

                {onExitCalendar && (
                    <button
                        type="button"
                        onClick={onExitCalendar}
                        className="h-8 px-2.5 inline-flex items-center gap-1.5 border border-[var(--cal-border)] bg-transparent text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] text-xs font-medium cursor-pointer shrink-0"
                        title={t('calendar.header.backToConsoleTitle', {
                            name: branding.appName || t('calendar.header.backToConsoleDefaultName'),
                        })}
                    >
                        <ArrowLeft size={13} color="var(--icon-sky)" />
                        <span className="hidden sm:inline">{t('calendar.header.backToConsole')}</span>
                    </button>
                )}


                <button
                    type="button"
                    onClick={onToday}
                    className="h-8 px-3 border border-[var(--cal-border)] bg-transparent text-[var(--cal-text)] hover:bg-[var(--cal-hover)] text-xs font-semibold cursor-pointer shrink-0"
                    title={t('calendar.header.todayTitle')}
                >
                    {t('calendar.header.today')}
                </button>

                <div className="inline-flex items-center shrink-0">
                    <button
                        type="button"
                        onClick={onPrev}
                        className="w-8 h-8 p-0 inline-flex items-center justify-center border border-[var(--cal-border)] bg-transparent text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] cursor-pointer"
                        title={t('calendar.header.prevPeriodTitle')}
                        aria-label={t('calendar.header.prevPeriodAria')}
                    >
                        <ChevronLeft size={15} />
                    </button>
                    <button
                        type="button"
                        onClick={onNext}
                        className="w-8 h-8 -ml-px p-0 inline-flex items-center justify-center border border-[var(--cal-border)] bg-transparent text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] cursor-pointer"
                        title={t('calendar.header.nextPeriodTitle')}
                        aria-label={t('calendar.header.nextPeriodAria')}
                    >
                        <ChevronRight size={15} />
                    </button>
                </div>

                <h1 className="m-0 text-sm sm:text-base font-bold text-[var(--cal-text)] truncate ml-1">
                    {rangeTitle}
                </h1>
            </div>

            {/* Right: Search + Advanced Filter + 6-Mode View Selector + Settings */}
            <div className="flex items-center gap-2 shrink-0 flex-wrap max-w-full">
                {/* Search + Advanced filter */}
                <div ref={advFilterRef} className="relative flex items-center">
                    <div className="flex items-center h-8 w-[160px] sm:w-[240px] md:w-[270px] px-2 gap-1.5 border border-[var(--cal-border)] bg-[var(--cal-cell)] focus-within:border-[var(--cal-accent-bg)]">
                        <Search size={13} color="var(--icon-sky)" className="shrink-0" />
                        <input
                            ref={searchInputRef}
                            type="text"
                            value={filters.searchQuery}
                            onChange={(e) =>
                                onChangeFilters((prev) => ({ ...prev, searchQuery: e.target.value }))
                            }
                            placeholder={t('calendar.header.searchPlaceholder')}
                            className="flex-1 min-w-0 bg-transparent border-0 outline-none text-xs text-[var(--cal-text)] placeholder:text-[var(--cal-text-dim)]"
                        />
                        {filters.searchQuery && (
                            <button
                                type="button"
                                onClick={() =>
                                    onChangeFilters((prev) => ({ ...prev, searchQuery: '' }))
                                }
                                className="p-0.5 border-0 bg-transparent text-[var(--cal-text-muted)] hover:text-[var(--cal-text)] cursor-pointer"
                                aria-label={t('calendar.header.clearSearchAria')}
                            >
                                <X size={12} color="var(--icon-red)" />
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setAdvFilterOpen((v) => !v)}
                            className={`p-1 border-0 bg-transparent cursor-pointer inline-flex items-center gap-0.5 ${activeAdvFilterCount > 0 || advFilterOpen
                                ? 'text-[var(--cal-accent-bg)]'
                                : 'text-[var(--cal-text-muted)] hover:text-[var(--cal-text)]'
                                }`}
                            title={t('calendar.header.advFilterTitle')}
                            aria-label={t('calendar.header.advFilterAria')}
                        >
                            <SlidersHorizontal
                                size={13}
                                color={activeAdvFilterCount > 0 || advFilterOpen ? 'var(--icon-sky)' : 'var(--icon-indigo)'}
                            />
                            {activeAdvFilterCount > 0 && (
                                <span className="text-[10px] font-bold tabular-nums">
                                    {activeAdvFilterCount}
                                </span>
                            )}
                        </button>
                    </div>

                    {advFilterOpen && (
                        <div className="absolute right-0 top-[calc(100%+4px)] w-[300px] max-w-[calc(100vw-16px)] p-3 bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl z-50 flex flex-col gap-2.5">
                            <div className="flex items-center justify-between pb-1.5 border-b border-[var(--cal-border)]">
                                <span className="text-xs font-bold text-[var(--cal-text)]">
                                    {t('calendar.header.advFilterTitle')}
                                </span>
                                {activeAdvFilterCount > 0 && (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            onChangeFilters((prev) => ({
                                                ...prev,
                                                statusFilter: 'all',
                                                vmrFilterId: 'all',
                                                dateFrom: '',
                                                dateTo: '',
                                            }))
                                        }
                                        className="text-[11px] text-[var(--cal-accent-bg)] bg-transparent border-0 cursor-pointer p-0"
                                    >
                                        {t('calendar.header.clearFilters')}
                                    </button>
                                )}
                            </div>

                            <label className="flex flex-col gap-1">
                                <span className="text-[11px] font-semibold text-[var(--cal-text-muted)]">
                                    {t('calendar.header.vmrLabel')}
                                </span>
                                <select
                                    value={filters.vmrFilterId}
                                    onChange={(e) =>
                                        onChangeFilters((prev) => ({
                                            ...prev,
                                            vmrFilterId: e.target.value,
                                        }))
                                    }
                                    className="h-8 px-2 text-xs bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] outline-none"
                                >
                                    <option value="all">{t('calendar.header.vmrAll')}</option>
                                    {vmrs.map((v) => (
                                        <option key={v.id} value={v.id}>
                                            {v.name} ({v.alias})
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <label className="flex flex-col gap-1">
                                <span className="text-[11px] font-semibold text-[var(--cal-text-muted)]">
                                    {t('calendar.header.statusLabel')}
                                </span>
                                <select
                                    value={filters.statusFilter}
                                    onChange={(e) =>
                                        onChangeFilters((prev) => ({
                                            ...prev,
                                            statusFilter: e.target.value as RoomLifecycleStatus | 'all',
                                        }))
                                    }
                                    className="h-8 px-2 text-xs bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] outline-none"
                                >
                                    <option value="all">{t('calendar.header.statusAll')}</option>
                                    <option value="scheduled">{t('calendar.header.statusScheduled')}</option>
                                    <option value="ready">{t('calendar.header.statusReady')}</option>
                                    <option value="live">{t('calendar.header.statusLive')}</option>
                                    <option value="ended">{t('calendar.header.statusEnded')}</option>
                                </select>
                            </label>

                            <div className="grid grid-cols-2 gap-2">
                                <label className="flex flex-col gap-1">
                                    <span className="text-[11px] font-semibold text-[var(--cal-text-muted)]">
                                        {t('calendar.header.dateFrom')}
                                    </span>
                                    <input
                                        type="date"
                                        value={filters.dateFrom}
                                        onChange={(e) =>
                                            onChangeFilters((prev) => ({
                                                ...prev,
                                                dateFrom: e.target.value,
                                            }))
                                        }
                                        className="h-8 px-2 text-xs bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] outline-none"
                                    />
                                </label>
                                <label className="flex flex-col gap-1">
                                    <span className="text-[11px] font-semibold text-[var(--cal-text-muted)]">
                                        {t('calendar.header.dateTo')}
                                    </span>
                                    <input
                                        type="date"
                                        value={filters.dateTo}
                                        onChange={(e) =>
                                            onChangeFilters((prev) => ({
                                                ...prev,
                                                dateTo: e.target.value,
                                            }))
                                        }
                                        className="h-8 px-2 text-xs bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] outline-none"
                                    />
                                </label>
                            </div>
                        </div>
                    )}
                </div>

                {/* 6-Mode View Selector Dropdown */}
                <div ref={viewMenuRef} className="relative">
                    <button
                        type="button"
                        onClick={() => setViewMenuOpen((v) => !v)}
                        className="h-8 px-3 inline-flex items-center gap-1.5 border border-[var(--cal-border)] bg-[var(--cal-cell)] hover:bg-[var(--cal-hover)] text-xs font-semibold text-[var(--cal-text)] cursor-pointer"
                    >
                        <span>{t(VIEW_LABEL_KEY_MAP[viewMode])}</span>
                        <ChevronDown size={13} className="text-[var(--cal-text-muted)]" />
                    </button>

                    {viewMenuOpen && (
                        <div className="absolute right-0 top-[calc(100%+4px)] w-60 py-1 bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl z-50 flex flex-col">
                            {VIEW_OPTIONS.map((opt) => (
                                <button
                                    key={opt.mode}
                                    type="button"
                                    onClick={() => {
                                        onChangeViewMode(opt.mode);
                                        setViewMenuOpen(false);
                                    }}
                                    className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between border-0 cursor-pointer ${viewMode === opt.mode
                                        ? 'bg-[var(--cal-selection-bg)] text-[var(--cal-text)] font-semibold'
                                        : 'bg-transparent text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)]'
                                        }`}
                                >
                                    <span>{t(opt.labelKey)}</span>
                                    <kbd className="text-[10px] font-mono text-[var(--cal-text-dim)]">
                                        {opt.shortcut}
                                    </kbd>
                                </button>
                            ))}

                            <div className="h-px bg-[var(--cal-border)] my-1" />

                            <label className="px-3 py-1.5 flex items-center gap-2 text-xs text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] cursor-pointer whitespace-nowrap">
                                <input
                                    type="checkbox"
                                    className="shrink-0"
                                    checked={settings.showWeekends}
                                    onChange={(e) =>
                                        onUpdateSettings({ showWeekends: e.target.checked })
                                    }
                                />
                                <span>{t('calendar.header.showWeekends')}</span>
                            </label>

                            <label className="px-3 py-1.5 flex items-center gap-2 text-xs text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] cursor-pointer whitespace-nowrap">
                                <input
                                    type="checkbox"
                                    className="shrink-0"
                                    checked={settings.showCancelled}
                                    onChange={(e) =>
                                        onUpdateSettings({ showCancelled: e.target.checked })
                                    }
                                />
                                <span>{t('calendar.header.showCancelled')}</span>
                            </label>
                        </div>
                    )}
                </div>

                <LanguageSwitcher variant="calendar" />

                {/* Theme Toggle Button */}
                {onToggleTheme && (
                    <button
                        type="button"
                        onClick={onToggleTheme}
                        className="w-8 h-8 p-0 inline-flex items-center justify-center border border-[var(--cal-border)] bg-transparent text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] cursor-pointer shrink-0"
                        title={
                            theme === 'dark'
                                ? t('calendar.header.themeToLight')
                                : t('calendar.header.themeToDark')
                        }
                        aria-label={t('calendar.header.themeToggleAria')}
                    >
                        {theme === 'dark' ? (
                            <Sun size={16} className="text-[var(--icon-sun)] shrink-0" />
                        ) : (
                            <Moon size={16} className="text-[var(--icon-moon)] shrink-0" />
                        )}
                    </button>
                )}

                {/* Settings Button */}
                <button
                    type="button"
                    onClick={onOpenSettings}
                    className="w-8 h-8 p-0 inline-flex items-center justify-center border border-[var(--cal-border)] bg-transparent text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] cursor-pointer shrink-0"
                    title={t('calendar.header.settingsTitle')}
                    aria-label={t('calendar.header.settingsAria')}
                >
                    <Settings size={16} color="var(--icon-sky)" className="shrink-0" />
                </button>
            </div>
        </header>
    );
};
