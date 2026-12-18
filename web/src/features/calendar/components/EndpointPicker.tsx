import { useDeferredValue, useMemo, useState, type FC, type ReactNode } from 'react';
import { Check, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useListVirtualizer } from '@/hooks';
import type { EndpointResource } from '@/types/pexipCalendar';

interface EndpointPickerProps {
    endpoints: EndpointResource[];
    selectedIds: string[];
    onToggle: (id: string) => void;
    onSelectMany: (ids: string[]) => void;
    onClear: () => void;
    heading: ReactNode;
    maxHeightClass?: string;
    testId?: string;
}

export const EndpointPicker: FC<EndpointPickerProps> = ({
    endpoints,
    selectedIds,
    onToggle,
    onSelectMany,
    onClear,
    heading,
    maxHeightClass = 'max-h-[184px]',
    testId,
}) => {
    const { t } = useTranslation();
    const [query, setQuery] = useState('');
    const deferredQuery = useDeferredValue(query);
    const [tab, setTab] = useState<'all' | 'selected'>('all');

    const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

    const selectedCount = useMemo(
        () => endpoints.reduce((acc, ep) => acc + (selectedSet.has(ep.id) ? 1 : 0), 0),
        [endpoints, selectedSet]
    );

    const filteredEndpoints = useMemo(() => {
        const q = deferredQuery.trim().toLowerCase();
        const out: EndpointResource[] = [];
        for (let i = 0; i < endpoints.length; i++) {
            const ep = endpoints[i];
            if (tab === 'selected' && !selectedSet.has(ep.id)) continue;
            if (
                q &&
                !ep.name.toLowerCase().includes(q) &&
                !ep.address.toLowerCase().includes(q) &&
                !ep.protocol.toLowerCase().includes(q)
            ) {
                continue;
            }
            out.push(ep);
        }
        return out;
    }, [endpoints, deferredQuery, tab, selectedSet]);

    const filteredUnselectedIds = useMemo(() => {
        const ids: string[] = [];
        for (let i = 0; i < filteredEndpoints.length; i++) {
            const id = filteredEndpoints[i].id;
            if (!selectedSet.has(id)) ids.push(id);
        }
        return ids;
    }, [filteredEndpoints, selectedSet]);

    const endpointRows = useMemo(() => {
        const rows: EndpointResource[][] = [];
        for (let i = 0; i < filteredEndpoints.length; i += 2) {
            rows.push(filteredEndpoints.slice(i, i + 2));
        }
        return rows;
    }, [filteredEndpoints]);

    const {
        containerRef: listRef,
        isVirtualized,
        handleScroll,
        visibleItems: visibleRows,
        topSpacerHeight: topPad,
        bottomSpacerHeight: bottomPad,
    } = useListVirtualizer(endpointRows, {
        rowHeight: 32,
        threshold: 16,
        resetKey: `${tab}:${deferredQuery}`,
    });

    const handleClearAll = () => {
        onClear();
        if (tab === 'selected') setTab('all');
    };

    const handleSelectAllFiltered = () => {
        if (filteredUnselectedIds.length === 0) return;
        onSelectMany(filteredUnselectedIds);
    };

    return (
        <div className="flex flex-col gap-1.5 min-w-0">
            <div className="flex items-center justify-between flex-wrap gap-1.5">
                <span className="text-[11px] font-semibold text-[var(--cal-text-muted)] inline-flex items-center gap-1.5 min-w-0">
                    {heading}
                </span>
                <div className="inline-flex items-center gap-1.5 flex-wrap">
                    <div className="inline-flex border border-[var(--cal-border)] bg-[var(--cal-cell)]">
                        <button
                            type="button"
                            onClick={() => setTab('all')}
                            className={`h-6 px-2 text-[10.5px] font-semibold border-0 cursor-pointer ${
                                tab === 'all'
                                    ? 'bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)]'
                                    : 'bg-transparent text-[var(--cal-text-muted)] hover:text-[var(--cal-text)]'
                            }`}
                        >
                            {t('calendar.modal.vmr.tabAll', { count: endpoints.length })}
                        </button>
                        <button
                            type="button"
                            onClick={() => setTab('selected')}
                            className={`h-6 px-2 text-[10.5px] font-semibold border-0 cursor-pointer ${
                                tab === 'selected'
                                    ? 'bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)]'
                                    : 'bg-transparent text-[var(--cal-text-muted)] hover:text-[var(--cal-text)]'
                            }`}
                        >
                            {t('calendar.modal.vmr.tabSelected', { count: selectedCount })}
                        </button>
                    </div>
                    {tab === 'all' && filteredEndpoints.length > 0 && (
                        <button
                            type="button"
                            disabled={filteredUnselectedIds.length === 0}
                            onClick={handleSelectAllFiltered}
                            title={t('calendar.modal.vmr.selectAllTitle')}
                            className={`h-6 px-2 text-[10.5px] border border-[var(--cal-border)] bg-[var(--cal-cell)] ${
                                filteredUnselectedIds.length > 0
                                    ? 'text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] hover:text-[var(--cal-text)] cursor-pointer'
                                    : 'text-[var(--cal-text-dim)] opacity-50 cursor-default'
                            }`}
                        >
                            {t('calendar.modal.vmr.selectAllBtn')}
                        </button>
                    )}
                    <button
                        type="button"
                        disabled={selectedCount === 0}
                        onClick={handleClearAll}
                        title={t('calendar.modal.vmr.clearAllTitle')}
                        className={`h-6 px-2 text-[10.5px] border border-[var(--cal-border)] bg-[var(--cal-cell)] ${
                            selectedCount > 0
                                ? 'text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] hover:text-[var(--cal-text)] cursor-pointer'
                                : 'text-[var(--cal-text-dim)] opacity-50 cursor-default'
                        }`}
                    >
                        {t('calendar.modal.vmr.clearAllBtn')}
                    </button>
                </div>
            </div>

            <div className="flex items-center gap-1.5 h-7 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] focus-within:border-[var(--cal-accent-bg)]">
                <Search size={12} color="var(--icon-sky)" className="shrink-0" aria-hidden="true" />
                <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('calendar.modal.vmr.searchPlaceholder', { count: endpoints.length })}
                    aria-label={t('calendar.modal.vmr.searchAria')}
                    className="ops-bare-input flex-1 min-w-0 text-[11.5px] bg-transparent text-[var(--cal-text)]"
                />
                {query && (
                    <button
                        type="button"
                        onClick={() => setQuery('')}
                        aria-label={t('calendar.modal.vmr.clearSearchAria')}
                        className="border-0 bg-transparent p-0 text-[var(--cal-text-muted)] hover:text-[var(--cal-text)] cursor-pointer inline-flex"
                    >
                        <X size={11} color="var(--icon-red)" aria-hidden="true" />
                    </button>
                )}
            </div>

            <div
                ref={listRef}
                onScroll={isVirtualized ? handleScroll : undefined}
                data-testid={testId}
                className={`${maxHeightClass} overflow-y-auto border border-[var(--cal-border)] bg-[var(--cal-cell)] p-1.5`}
            >
                {filteredEndpoints.length === 0 ? (
                    <div className="py-5 text-center text-[11px] text-[var(--cal-text-muted)]">
                        {tab === 'selected'
                            ? t('calendar.modal.vmr.emptySelected')
                            : t('calendar.modal.vmr.emptySearch')}
                    </div>
                ) : (
                    <div className="flex flex-col">
                        {topPad > 0 && <div style={{ height: topPad, flexShrink: 0 }} aria-hidden="true" />}
                        {visibleRows.map((row, rowIdx) => (
                            <div key={row[0]?.id ?? rowIdx} className="grid grid-cols-1 sm:grid-cols-2 gap-1 h-8 pb-1 shrink-0">
                                {row.map((ep) => {
                                    const picked = selectedSet.has(ep.id);
                                    return (
                                        <button
                                            key={ep.id}
                                            type="button"
                                            onClick={() => onToggle(ep.id)}
                                            title={`${ep.name} (${ep.address} · ${ep.protocol})`}
                                            className={`h-7 px-2 text-[11px] border cursor-pointer flex items-center justify-between gap-1.5 min-w-0 text-left ${
                                                picked
                                                    ? 'bg-[var(--cal-selection-bg)] border-[var(--cal-selection-border)] text-[var(--cal-text)] font-semibold'
                                                    : 'bg-[var(--cal-surface)] border-[var(--cal-border)] text-[var(--cal-text-muted)] hover:bg-[var(--cal-hover)]'
                                            }`}
                                        >
                                            <span className="inline-flex items-center gap-1 min-w-0 flex-1">
                                                {picked && (
                                                    <Check
                                                        size={11}
                                                        color="var(--icon-emerald)"
                                                        className="shrink-0"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                <span className="truncate">{ep.name}</span>
                                            </span>
                                            <span className="font-mono text-[9.5px] opacity-70 shrink-0">
                                                {ep.address}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        ))}
                        {bottomPad > 0 && <div style={{ height: bottomPad, flexShrink: 0 }} aria-hidden="true" />}
                    </div>
                )}
            </div>
        </div>
    );
};
