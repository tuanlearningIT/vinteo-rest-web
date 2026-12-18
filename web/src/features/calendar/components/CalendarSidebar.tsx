import { useEffect, useMemo, useRef, useState, type FC } from 'react';
import {
    Calendar,
    ChevronDown,
    ChevronRight,
    Copy,
    Cpu,
    ExternalLink,
    Eye,
    EyeOff,
    Focus,
    Layers,
    MoreVertical,
    Palette,
    Plus,
    Settings,
    Video,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ContextMenu } from '../context-menu/ContextMenu';
import type { ContextMenuEntry } from '../context-menu/contextMenuTypes';
import { useContextMenu } from '../context-menu/useContextMenu';
import { VMR_COLOR_PALETTE } from '@/services/pexipSchedulerApi';
import { useListVirtualizer } from '@/hooks';
import type { EndpointResource, VmrResource } from '@/types/pexipCalendar';
import { HOLIDAY_CALENDAR_COLOR } from '@/utils/vietnamHolidays';
import { MiniMonthPicker } from './MiniMonthPicker';

interface CalendarSidebarProps {
    open: boolean;
    anchorDate: Date;
    activeDateKeys: ReadonlySet<string>;
    weekStartsOn: 0 | 1;
    vmrs: VmrResource[];
    endpoints: EndpointResource[];
    visibleVmrIds: string[];
    visibleEndpointIds: string[];
    showHolidays: boolean;
    onScheduleNew: () => void;
    onSelectDate: (date: Date) => void;
    onSelectRange: (dates: Date[]) => void;
    onToggleVmr: (vmrId: string) => void;
    onSoloVmr: (vmrId: string) => void;
    onChangeVmrColor: (vmrId: string, color: string) => void;
    onConfigureVmr: (vmr: VmrResource) => void;
    onOpenOpsConsole?: (vmrAlias: string) => void;
    onToggleEndpoint: (epId: string) => void;
    onToggleHolidays: () => void;
}

type SidebarMenuTarget =
    | { kind: 'vmr'; vmr: VmrResource }
    | { kind: 'endpoint'; endpoint: EndpointResource };

export const CalendarSidebar: FC<CalendarSidebarProps> = ({
    open,
    anchorDate,
    activeDateKeys,
    weekStartsOn,
    vmrs,
    endpoints,
    visibleVmrIds,
    visibleEndpointIds,
    showHolidays,
    onScheduleNew,
    onSelectDate,
    onSelectRange,
    onToggleVmr,
    onSoloVmr,
    onChangeVmrColor,
    onConfigureVmr,
    onOpenOpsConsole,
    onToggleEndpoint,
    onToggleHolidays,
}) => {
    const { t } = useTranslation();
    const [staticOpen, setStaticOpen] = useState(true);
    const [poolOpen, setPoolOpen] = useState(true);
    const [endpointsOpen, setEndpointsOpen] = useState(true);
    const [otherCalOpen, setOtherCalOpen] = useState(true);
    const [menuVmrId, setMenuVmrId] = useState<string | null>(null);
    const menuRef = useRef<HTMLDivElement | null>(null);
    const {
        menu: resourceMenu,
        menuDomRef: resourceMenuRef,
        openMenu: openResourceMenu,
        closeMenu: closeResourceMenu,
    } = useContextMenu<SidebarMenuTarget>();

    const staticVmrs = useMemo(() => vmrs.filter((v) => v.type === 'static'), [vmrs]);
    const poolVmrs = useMemo(() => vmrs.filter((v) => v.type === 'dynamic_pool'), [vmrs]);
    const vmrVisibleSet = useMemo(() => new Set(visibleVmrIds), [visibleVmrIds]);
    const epVisibleSet = useMemo(() => new Set(visibleEndpointIds), [visibleEndpointIds]);
    const {
        containerRef: epListRef,
        isVirtualized: epIsVirtualized,
        handleScroll: handleEpScroll,
        visibleItems: visibleEndpoints,
        topSpacerHeight: epTopSpacer,
        bottomSpacerHeight: epBottomSpacer,
    } = useListVirtualizer(endpoints, {
        rowHeight: 38,
        threshold: 30,
        resetKey: endpointsOpen ? 'open' : 'closed',
    });

    const resourceMenuItems = useMemo<ContextMenuEntry[]>(() => {
        if (!resourceMenu) return [];
        if (resourceMenu.target.kind === 'endpoint') {
            const ep = resourceMenu.target.endpoint;
            const visible = epVisibleSet.has(ep.id);
            return [
                { kind: 'header', id: 'hdr-ep', label: `${ep.name} (${ep.protocol.toUpperCase()})` },
                {
                    id: 'toggle-ep',
                    label: visible ? t('calendar.sidebar.hideEndpoint') : t('calendar.sidebar.showEndpoint'),
                    icon: visible ? <EyeOff size={13} color="var(--icon-amber)" /> : <Eye size={13} color="var(--icon-sky)" />,
                    onSelect: () => onToggleEndpoint(ep.id),
                },
                {
                    id: 'copy-ep-addr',
                    label: t('calendar.sidebar.copyEndpointAddr'),
                    icon: <Copy size={13} color="var(--icon-indigo)" />,
                    hint: ep.address,
                    onSelect: () => void navigator.clipboard?.writeText(ep.address),
                },
            ];
        }

        const vmr = resourceMenu.target.vmr;
        const visible = vmrVisibleSet.has(vmr.id);
        const isStatic = vmr.type === 'static';
        const colorChildren: ContextMenuEntry[] = VMR_COLOR_PALETTE.map((c) => ({
            id: `vmr-color-${c}`,
            label: vmr.color.toLowerCase() === c.toLowerCase() ? t('calendar.sidebar.colorInUse', { color: c }) : c,
            icon: (
                <span
                    className="w-3 h-3 inline-block border border-black/20"
                    style={{ backgroundColor: c }}
                />
            ),
            onSelect: () => onChangeVmrColor(vmr.id, c),
        }));

        return [
            { kind: 'header', id: 'hdr-vmr', label: `${vmr.name} · ${vmr.alias}` },
            {
                id: 'solo-vmr',
                label: t('calendar.sidebar.soloVmr'),
                icon: <Focus size={13} color="var(--icon-sky)" />,
                onSelect: () => onSoloVmr(vmr.id),
            },
            {
                id: 'toggle-vmr',
                label: visible ? t('calendar.sidebar.hideVmr') : t('calendar.sidebar.showVmr'),
                icon: visible ? <EyeOff size={13} color="var(--icon-amber)" /> : <Eye size={13} color="var(--icon-sky)" />,
                onSelect: () => onToggleVmr(vmr.id),
            },
            ...(isStatic && onOpenOpsConsole
                ? [
                      {
                          id: 'open-vmr-ops',
                          label: t('calendar.sidebar.openInConsole'),
                          icon: <ExternalLink size={13} color="var(--icon-sky)" />,
                          onSelect: () => onOpenOpsConsole(vmr.alias),
                      } satisfies ContextMenuEntry,
                  ]
                : []),
            {
                id: 'copy-vmr-alias',
                label: t('calendar.sidebar.copyVmrAlias'),
                icon: <Copy size={13} color="var(--icon-indigo)" />,
                hint: vmr.alias,
                onSelect: () => void navigator.clipboard?.writeText(vmr.alias),
            },
            { kind: 'divider', id: 'div-vmr-cfg' },
            {
                id: 'vmr-color-sub',
                label: t('calendar.sidebar.changeColor'),
                icon: <Palette size={13} color="var(--icon-indigo)" />,
                children: colorChildren,
            },
            ...(isStatic
                ? [
                      {
                          id: 'cfg-vmr',
                          label: t('calendar.sidebar.configureVmr'),
                          icon: <Settings size={13} color="var(--icon-indigo)" />,
                          onSelect: () => onConfigureVmr(vmr),
                      } satisfies ContextMenuEntry,
                  ]
                : []),
        ];
    }, [
        epVisibleSet,
        onChangeVmrColor,
        onConfigureVmr,
        onOpenOpsConsole,
        onSoloVmr,
        onToggleEndpoint,
        onToggleVmr,
        resourceMenu,
        t,
        vmrVisibleSet,
    ]);

    useEffect(() => {
        if (!menuVmrId) return;
        const onDocClick = (e: MouseEvent) => {
            if (menuRef.current && e.target instanceof Node && !menuRef.current.contains(e.target)) {
                setMenuVmrId(null);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setMenuVmrId(null);
        };
        document.addEventListener('mousedown', onDocClick);
        window.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDocClick);
            window.removeEventListener('keydown', onKey);
        };
    }, [menuVmrId]);

    return (
        <aside
            className={`shrink-0 flex flex-col bg-[var(--cal-surface)] border-r border-[var(--cal-border)] transition-[width] duration-200 overflow-hidden ${
                open ? 'w-[264px]' : 'w-0 border-r-0'
            }`}
            aria-hidden={!open}
        >
            <div className="w-[264px] h-full flex flex-col min-h-0">
                {/* Primary CTA */}
                <div className="p-2.5 border-b border-[var(--cal-border)]">
                    <button
                        type="button"
                        onClick={onScheduleNew}
                        className="w-full h-9 px-3 inline-flex items-center justify-center gap-2 bg-[var(--cal-accent-bg)] hover:bg-[var(--cal-accent-hover)] text-[var(--cal-accent-fg)] border-0 text-xs font-bold cursor-pointer"
                        title={t('calendar.sidebar.createBtnTitle')}
                    >
                        <Plus size={15} />
                        <span>{t('calendar.sidebar.createBtn')}</span>
                    </button>
                </div>

                {/* Mini Calendar */}
                <MiniMonthPicker
                    anchorDate={anchorDate}
                    activeDateKeys={activeDateKeys}
                    weekStartsOn={weekStartsOn}
                    onSelectDate={onSelectDate}
                    onSelectRange={onSelectRange}
                />

                {/* Scrollable Vinteo Resource Lists */}
                <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2 flex flex-col gap-3">
                    {/* Static VMRs */}
                    <div>
                        <button
                            type="button"
                            onClick={() => setStaticOpen((v) => !v)}
                            className="w-full flex items-center justify-between px-1 py-1 bg-transparent border-0 text-[11px] font-bold uppercase tracking-wider text-[var(--cal-text-muted)] cursor-pointer hover:text-[var(--cal-text)]"
                        >
                            <span className="inline-flex items-center gap-1.5">
                                <Video size={12} color="var(--icon-teal)" /> {t('calendar.sidebar.staticVmrs', { count: staticVmrs.length })}
                            </span>
                            {staticOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        </button>

                        {staticOpen && (
                            <div className="mt-1 flex flex-col gap-0.5">
                                {staticVmrs.map((vmr) => {
                                    const checked = vmrVisibleSet.has(vmr.id);
                                    return (
                                        <div
                                            key={vmr.id}
                                            onContextMenu={(e) => {
                                                setMenuVmrId(null);
                                                openResourceMenu(e, { kind: 'vmr', vmr });
                                            }}
                                            className="group relative flex items-center gap-2 px-1.5 py-1 hover:bg-[var(--cal-hover)]"
                                        >
                                            <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={() => onToggleVmr(vmr.id)}
                                                    className="w-3.5 h-3.5 shrink-0 cursor-pointer"
                                                    style={{ accentColor: vmr.color }}
                                                />
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-1.5 min-w-0">
                                                        <span className="text-xs font-medium text-[var(--cal-text)] truncate">
                                                            {vmr.name}
                                                        </span>
                                                        <span
                                                            className={`w-2 h-2 shrink-0 cal-round ${
                                                                vmr.liveStatus === 'live'
                                                                    ? 'bg-[var(--status-success)]'
                                                                    : vmr.liveStatus === 'ready'
                                                                        ? 'bg-[var(--status-warning)]'
                                                                        : 'bg-zinc-500/50'
                                                            }`}
                                                            title={
                                                                vmr.liveStatus === 'live'
                                                                    ? t('calendar.sidebar.vmrStatusLiveTitle', { count: vmr.activeParticipants })
                                                                    : vmr.liveStatus === 'ready'
                                                                        ? t('calendar.sidebar.vmrStatusReady')
                                                                        : t('calendar.sidebar.vmrStatusIdle')
                                                            }
                                                        />
                                                    </div>
                                                    <div className="flex items-center gap-1.5 text-[10px] font-mono tabular-nums text-[var(--cal-text-dim)]">
                                                        <span>{vmr.alias}</span>
                                                        {vmr.liveStatus === 'live' && (
                                                            <span className="text-[var(--badge-emerald-text)] font-semibold">
                                                                {t('calendar.sidebar.vmrStatusLiveInline', { count: vmr.activeParticipants })}
                                                            </span>
                                                        )}
                                                        {vmr.liveStatus === 'ready' && (
                                                            <span className="text-[var(--badge-amber-text)] font-semibold">
                                                                {t('calendar.sidebar.vmrStatusReady')}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </label>

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setMenuVmrId((cur) => (cur === vmr.id ? null : vmr.id))
                                                }
                                                className="w-5 h-5 inline-flex items-center justify-center border-0 bg-transparent text-[var(--cal-text-muted)] opacity-50 group-hover:opacity-100 focus:opacity-100 hover:text-[var(--cal-text)] cursor-pointer shrink-0"
                                                title={t('calendar.sidebar.vmrOptionsTitle')}
                                                aria-label={t('calendar.sidebar.vmrOptionsAria', { name: vmr.name })}
                                            >
                                                <MoreVertical size={12} />
                                            </button>

                                            {menuVmrId === vmr.id && (
                                                <div
                                                    ref={menuRef}
                                                    className="absolute right-1 top-full mt-0.5 w-48 py-1 bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-xl z-40 flex flex-col"
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            onSoloVmr(vmr.id);
                                                            setMenuVmrId(null);
                                                        }}
                                                        className="px-2.5 py-1.5 text-left text-xs text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] bg-transparent border-0 cursor-pointer"
                                                    >
                                                        {t('calendar.sidebar.soloVmr')}
                                                    </button>
                                                    {onOpenOpsConsole && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                onOpenOpsConsole(vmr.alias);
                                                                setMenuVmrId(null);
                                                            }}
                                                            className="px-2.5 py-1.5 text-left text-xs text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] bg-transparent border-0 cursor-pointer"
                                                        >
                                                            {t('calendar.sidebar.openInConsole')}
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            onConfigureVmr(vmr);
                                                            setMenuVmrId(null);
                                                        }}
                                                        className="px-2.5 py-1.5 text-left text-xs text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] bg-transparent border-0 cursor-pointer"
                                                    >
                                                        {t('calendar.sidebar.configureVmrShort')}
                                                    </button>
                                                    <div className="h-px bg-[var(--cal-border)] my-1" />
                                                    <div className="px-2.5 py-1">
                                                        <div className="text-[10px] text-[var(--cal-text-muted)] mb-1">
                                                            {t('calendar.sidebar.changeColor')}
                                                        </div>
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            {VMR_COLOR_PALETTE.map((c) => (
                                                                <button
                                                                    key={c}
                                                                    type="button"
                                                                    onClick={() => {
                                                                        onChangeVmrColor(vmr.id, c);
                                                                        setMenuVmrId(null);
                                                                    }}
                                                                    className={`w-4 h-4 border cursor-pointer ${
                                                                        vmr.color === c
                                                                            ? 'border-white ring-1 ring-[var(--cal-accent-bg)]'
                                                                            : 'border-transparent'
                                                                    }`}
                                                                    style={{ backgroundColor: c }}
                                                                    aria-label={t('calendar.sidebar.pickColorAria', { color: c })}
                                                                />
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Dynamic VMR Pool */}
                    <div>
                        <button
                            type="button"
                            onClick={() => setPoolOpen((v) => !v)}
                            className="w-full flex items-center justify-between px-1 py-1 bg-transparent border-0 text-[11px] font-bold uppercase tracking-wider text-[var(--cal-text-muted)] cursor-pointer hover:text-[var(--cal-text)]"
                        >
                            <span className="inline-flex items-center gap-1.5">
                                <Layers size={12} color="var(--icon-indigo)" /> {t('calendar.sidebar.dynamicPool')}
                            </span>
                            {poolOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        </button>

                        {poolOpen && (
                            <div className="mt-1 flex flex-col gap-0.5">
                                {poolVmrs.map((vmr) => (
                                    <label
                                        key={vmr.id}
                                        onContextMenu={(e) => {
                                            setMenuVmrId(null);
                                            openResourceMenu(e, { kind: 'vmr', vmr });
                                        }}
                                        className="flex items-center gap-2 px-1.5 py-1 hover:bg-[var(--cal-hover)] cursor-pointer"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={vmrVisibleSet.has(vmr.id)}
                                            onChange={() => onToggleVmr(vmr.id)}
                                            className="w-3.5 h-3.5 shrink-0 cursor-pointer"
                                            style={{ accentColor: vmr.color }}
                                        />
                                        <div className="min-w-0 flex-1">
                                            <div className="text-xs font-medium text-[var(--cal-text)] truncate">
                                                {vmr.name}
                                            </div>
                                            <div className="text-[10px] font-mono text-[var(--cal-text-dim)]">
                                                {t('calendar.sidebar.autoProvision', { alias: vmr.alias })}
                                            </div>
                                        </div>
                                    </label>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Hardware Endpoints */}
                    <div>
                        <button
                            type="button"
                            onClick={() => setEndpointsOpen((v) => !v)}
                            className="w-full flex items-center justify-between px-1 py-1 bg-transparent border-0 text-[11px] font-bold uppercase tracking-wider text-[var(--cal-text-muted)] cursor-pointer hover:text-[var(--cal-text)]"
                        >
                            <span className="inline-flex items-center gap-1.5">
                                <Cpu size={12} color="var(--icon-sky)" /> {t('calendar.sidebar.endpoints', { count: endpoints.length })}
                            </span>
                            {endpointsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        </button>

                        {endpointsOpen && (
                            <div
                                ref={epListRef}
                                onScroll={handleEpScroll}
                                className={`mt-1 flex flex-col ${epIsVirtualized ? 'max-h-[260px] overflow-y-auto' : 'gap-0.5'}`}
                            >
                                {epTopSpacer > 0 && (
                                    <div style={{ height: epTopSpacer, flexShrink: 0 }} aria-hidden="true" />
                                )}
                                {visibleEndpoints.map((ep) => (
                                    <label
                                        key={ep.id}
                                        onContextMenu={(e) => {
                                            setMenuVmrId(null);
                                            openResourceMenu(e, { kind: 'endpoint', endpoint: ep });
                                        }}
                                        className="flex items-center gap-2 px-1.5 py-1 h-[38px] shrink-0 hover:bg-[var(--cal-hover)] cursor-pointer"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={epVisibleSet.has(ep.id)}
                                            onChange={() => onToggleEndpoint(ep.id)}
                                            className="w-3.5 h-3.5 shrink-0 cursor-pointer"
                                            style={{ accentColor: ep.color }}
                                        />
                                        <div className="min-w-0 flex-1">
                                            <div className="text-xs font-medium text-[var(--cal-text)] truncate">
                                                {ep.name}
                                            </div>
                                            <div className="flex items-center gap-1.5 text-[10px] font-mono text-[var(--cal-text-dim)] truncate">
                                                <span className="uppercase">{ep.protocol}</span>
                                                <span>·</span>
                                                <span className="truncate">{ep.address}</span>
                                            </div>
                                        </div>
                                    </label>
                                ))}
                                {epBottomSpacer > 0 && (
                                    <div style={{ height: epBottomSpacer, flexShrink: 0 }} aria-hidden="true" />
                                )}
                            </div>
                        )}
                    </div>

                    {/* Other Calendars / Holidays */}
                    <div>
                        <button
                            type="button"
                            onClick={() => setOtherCalOpen((v) => !v)}
                            className="w-full flex items-center justify-between px-1 py-1 bg-transparent border-0 text-[11px] font-bold uppercase tracking-wider text-[var(--cal-text-muted)] cursor-pointer hover:text-[var(--cal-text)]"
                        >
                            <span className="inline-flex items-center gap-1.5">
                                <Calendar size={12} color="var(--icon-emerald)" /> {t('calendar.sidebar.otherCalendars')}
                            </span>
                            {otherCalOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        </button>

                        {otherCalOpen && (
                            <div className="mt-1 flex flex-col gap-0.5">
                                <label className="flex items-center gap-2 px-1.5 py-1 hover:bg-[var(--cal-hover)] cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={showHolidays}
                                        onChange={onToggleHolidays}
                                        className="w-3.5 h-3.5 shrink-0 cursor-pointer"
                                        style={{ accentColor: HOLIDAY_CALENDAR_COLOR }}
                                    />
                                    <span className="text-xs font-medium text-[var(--cal-text)] truncate">
                                        {t('calendar.sidebar.holidaysLabel')}
                                    </span>
                                </label>
                            </div>
                        )}
                    </div>
                </div>

                {/* Bottom Status Bar */}
                <div className="px-2.5 py-2 border-t border-[var(--cal-border)] bg-[var(--cal-cell-muted)] flex items-center gap-2 text-[11px] text-[var(--cal-text-muted)]">
                    <span className="w-2 h-2 bg-[var(--status-success)] cal-round shrink-0" />
                    <span className="truncate">{t('calendar.sidebar.engineLabel')}</span>
                </div>
            </div>

            {resourceMenu && (
                <ContextMenu
                    x={resourceMenu.x}
                    y={resourceMenu.y}
                    items={resourceMenuItems}
                    menuRef={resourceMenuRef}
                    onClose={closeResourceMenu}
                    ariaLabel={t('calendar.sidebar.contextMenuAria')}
                />
            )}
        </aside>
    );
};
