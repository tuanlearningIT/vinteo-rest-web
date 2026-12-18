import { memo, useEffect, useRef, useState, type FC } from 'react';
import {
  Activity,
  Bell,
  BookUser,
  Calendar,
  CalendarClock,
  ChevronDown,
  Code2,
  FileClock,
  FileText,
  Film,
  HelpCircle,
  History,
  Key,
  KeyRound,
  LogOut,
  Moon,
  Network,
  Palette,
  Radio,
  RotateCcw,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  Sun,
  Trash2,
  Webhook,
  X,
  ZoomIn,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { useListVirtualizer } from '@/hooks';
import { useViewportTier } from '@/hooks/useViewportTier';
import { translateRole } from '@/i18n';
import { STORAGE_KEYS, type AdminModuleKey, type AlertItem, type AuthUser, type BrandingConfig, type Permission, type ThemeMode } from '@/types/vinteo';
import { formatTimeVi, readStorage, writeStorage } from '@/utils/formatters';

type MenuKey = 'view' | 'admin' | 'help' | 'user' | 'alerts' | null;

const ZOOM_OPTIONS = ['50%', '60%', '70%', '75%', '80%', '90%', '100%', '110%', '125%', '140%', '150%'] as const;

function loadSavedZoom(): string {
  const val = readStorage(STORAGE_KEYS.zoom);
  if (val && (ZOOM_OPTIONS as readonly string[]).includes(val)) return val;
  return '100%';
}

function applyZoom(z: string): void {
  const num = parseFloat(z) / 100 || 1;
  document.documentElement.style.setProperty('zoom', z);
  document.documentElement.style.setProperty('--ui-zoom', String(num));
  writeStorage(STORAGE_KEYS.zoom, z);
}

export interface AppHeaderProps {
  branding?: BrandingConfig;
  user: AuthUser | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  touchMode?: boolean;
  onToggleTouch?: () => void;
  leftCollapsed: boolean;
  onToggleLeft: () => void;
  onResetLayout?: () => void;
  onOpenModule?: (key: AdminModuleKey) => void;
  onOpenCalendar?: () => void;
  onOpenChangePassword?: () => void;
  onLogout?: () => void;
  activeMcuHost?: string;
  activeMcuBaseUrl?: string;
  alerts?: AlertItem[];
  unreadAlerts?: number;
  onMarkAlertsRead?: () => void;
  onClearAlerts?: () => void;
}

const AppHeaderComponent: FC<AppHeaderProps> = ({
  branding,
  user,
  theme,
  onToggleTheme,
  onResetLayout,
  onOpenModule,
  onOpenCalendar,
  onOpenChangePassword,
  onLogout,
  activeMcuHost,
  activeMcuBaseUrl,
  alerts = [],
  unreadAlerts = 0,
  onMarkAlertsRead,
  onClearAlerts,
}) => {
  const { t } = useTranslation();
  const { isNarrowViewport, isCompactViewport } = useViewportTier();
  const [openMenu, setOpenMenu] = useState<MenuKey>(null);
  const [zoom, setZoom] = useState<string>(loadSavedZoom);
  const barRef = useRef<HTMLElement | null>(null);

  const {
    containerRef: alertsListRef,
    isVirtualized: alertsVirtualized,
    handleScroll: handleAlertsScroll,
    visibleItems: visibleAlerts,
    topSpacerHeight: alertsTopPad,
    bottomSpacerHeight: alertsBottomPad,
  } = useListVirtualizer(alerts, {
    rowHeight: 54,
    threshold: 25,
    resetKey: openMenu === 'alerts' ? 'open' : 'closed',
  });

  useEffect(() => {
    applyZoom(zoom);
  }, [zoom]);

  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e: MouseEvent) => {
      const wrap = e.target instanceof Element ? e.target.closest('[data-header-menu]') : null;
      if (!wrap || wrap.getAttribute('data-header-menu') !== openMenu) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  const perms = user?.perms || [];
  const hasPerm = (p?: Permission) => !p || perms.includes(p);
  const appName = branding?.appName || t('app.defaultName');
  const displayName = user?.displayName || user?.username || t('header.defaultAdminName');
  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || 'AD';

  const openAdmin = (key: AdminModuleKey) => {
    setOpenMenu(null);
    onOpenModule?.(key);
  };

  const brandEl = (
    <div className="flex items-center gap-[7px] min-w-[22px] overflow-hidden">
      {branding?.logoUrl ? (
        <img src={branding.logoUrl} alt="" referrerPolicy="no-referrer" className="w-[22px] h-[22px] object-contain shrink-0" />
      ) : (
        <div className="w-[22px] h-[22px] bg-[var(--rmx-brandbar-emblem-bg)] border border-[var(--rmx-brandbar-emblem-border)] inline-flex items-center justify-center shrink-0">
          <Radio size={13} color="var(--rmx-brandbar-emblem-fg)" />
        </div>
      )}
      <span
        className="text-xs font-extrabold tracking-[-0.02em] text-[var(--rmx-brandbar-fg)] whitespace-nowrap overflow-hidden text-ellipsis"
        title={appName}
      >
        {appName}
      </span>
    </div>
  );

  const menuDropdownCls = isNarrowViewport
    ? 'ops-popover !absolute top-[calc(100%+4px)] left-1.5 min-w-0 w-[min(300px,calc(100vw/var(--ui-zoom,1)-12px))] max-w-[calc(100vw/var(--ui-zoom,1)-12px)] max-h-[calc(72vh/var(--ui-zoom,1))] overflow-y-auto !p-1 z-[var(--z-popover)] flex flex-col gap-px'
    : 'ops-popover !absolute top-[calc(100%+4px)] left-0 min-w-[248px] !p-1 z-[var(--z-popover)] flex flex-col gap-px';

  const dropItemCls =
    'ops-menu-item !flex !items-center !gap-2 !px-[9px] !py-1.5 !border-0 !bg-transparent text-[var(--text-primary)] !text-xs !font-medium cursor-pointer text-left w-full';
  const menuWrapCls = isNarrowViewport ? 'static shrink-0' : 'relative shrink-0';

  const viewMenuEl = (
    <div className={menuWrapCls} data-header-menu="view">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={openMenu === 'view'}
            className={`rmx-menu-trigger${openMenu === 'view' ? ' rmx-menu-trigger--open' : ''}`}
            onClick={() => setOpenMenu((m) => (m === 'view' ? null : 'view'))}
          >
            {t('header.viewMenu')}
          </button>
          {openMenu === 'view' && (
            <div className={menuDropdownCls}>
              <div className="flex items-center justify-between gap-2 px-[9px] py-[5px] text-xs font-medium text-[var(--text-primary)]">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <ZoomIn size={13} color="var(--icon-sky)" /> {t('header.zoomScale')}
                </span>
                <select className="ops-select ops-select--sm" value={zoom} onChange={(e) => setZoom(e.target.value)}>
                  {ZOOM_OPTIONS.map((z) => (
                    <option key={z} value={z}>{z}</option>
                  ))}
                </select>
              </div>
              <div className="h-px bg-[var(--border-subtle)] my-1 mx-[5px]" />
              <button
                type="button"
                className={dropItemCls}
                onClick={() => {
                  setZoom('100%');
                  onResetLayout?.();
                  setOpenMenu(null);
                }}
              >
                <RotateCcw size={13} color="var(--icon-orange)" />
                {t('header.resetViewLayout')}
              </button>
            </div>
          )}
    </div>
  );

  const adminMenuEl = (
    <div className={menuWrapCls} data-header-menu="admin">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={openMenu === 'admin'}
            className={`rmx-menu-trigger${openMenu === 'admin' ? ' rmx-menu-trigger--open' : ''}`}
            onClick={() => setOpenMenu((m) => (m === 'admin' ? null : 'admin'))}
          >
            {t('header.adminMenu')}
          </button>
          {openMenu === 'admin' && (
            <div className={menuDropdownCls}>
              {hasPerm('console') && (
                <button type="button" className={dropItemCls} onClick={() => openAdmin('schedule')}>
                  <CalendarClock size={13} color="var(--icon-indigo)" /> {t('header.adminItems.schedule')}
                </button>
              )}
              {hasPerm('console') && (
                <button type="button" className={dropItemCls} onClick={() => openAdmin('addressbook')}>
                  <BookUser size={13} color="var(--icon-teal)" /> {t('header.adminItems.addressbook')}
                </button>
              )}
              {hasPerm('console') && (
                <button type="button" className={dropItemCls} onClick={() => openAdmin('templates')}>
                  <FileText size={13} color="var(--icon-sky)" /> {t('header.adminItems.templates')}
                </button>
              )}
              {hasPerm('console') && (
                <button type="button" className={dropItemCls} onClick={() => openAdmin('conferences')}>
                  <Server size={13} color="var(--icon-sky)" /> {t('header.adminItems.conferences')}
                </button>
              )}
              {hasPerm('recordings.view') && (
                <button type="button" className={dropItemCls} onClick={() => openAdmin('recordings')}>
                  <Film size={13} color="var(--icon-teal)" /> {t('header.adminItems.recordings')}
                </button>
              )}
              <div className="h-px bg-[var(--border-subtle)] my-1 mx-[5px]" />
              {hasPerm('audit.view') && (
                <button type="button" className={dropItemCls} onClick={() => openAdmin('audit')}>
                  <FileClock size={13} color="var(--icon-indigo)" /> {t('header.adminItems.audit')}
                </button>
              )}
              {hasPerm('audit.view') && (
                <button type="button" className={dropItemCls} onClick={() => openAdmin('cdr')}>
                  <History size={13} color="var(--icon-orange)" /> {t('header.adminItems.cdr')}
                </button>
              )}
              {hasPerm('audit.view') && (
                <>
                  <button type="button" className={dropItemCls} onClick={() => openAdmin('security-logs')}>
                    <ShieldAlert size={13} color="var(--icon-red)" /> {t('header.adminItems.securityLogs')}
                  </button>
                  <button type="button" className={dropItemCls} onClick={() => openAdmin('developer-logs')}>
                    <Code2 size={13} color="var(--icon-indigo)" /> {t('header.adminItems.developerLogs')}
                  </button>
                </>
              )}
              {hasPerm('admin') && (
                <>
                  <div className="h-px bg-[var(--border-subtle)] my-1 mx-[5px]" />
                  <button type="button" className={dropItemCls} onClick={() => openAdmin('system-status')}>
                    <Activity size={13} color="var(--icon-emerald)" /> {t('header.adminItems.systemStatus')}
                  </button>
                  <button type="button" className={dropItemCls} onClick={() => openAdmin('gateways')}>
                    <Network size={13} color="var(--icon-teal)" /> {t('header.adminItems.gateways')}
                  </button>
                  <button type="button" className={dropItemCls} onClick={() => openAdmin('licenses')}>
                    <Key size={13} color="var(--icon-amber)" /> {t('header.adminItems.licenses')}
                  </button>
                  <button type="button" className={dropItemCls} onClick={() => openAdmin('settings')}>
                    <Settings size={13} color="var(--icon-sky)" /> {t('header.adminItems.settings')}
                  </button>
                  <button type="button" className={dropItemCls} onClick={() => openAdmin('webhooks')}>
                    <Webhook size={13} color="var(--icon-orange)" /> {t('header.adminItems.webhooks')}
                  </button>
                  <button type="button" className={dropItemCls} onClick={() => openAdmin('oauth-keys')}>
                    <KeyRound size={13} color="var(--icon-indigo)" /> {t('header.adminItems.oauthKeys')}
                  </button>
                  <button type="button" className={dropItemCls} onClick={() => openAdmin('users')}>
                    <Shield size={13} color="var(--icon-amber)" /> {t('header.adminItems.users')}
                  </button>
                  <button type="button" className={dropItemCls} onClick={() => openAdmin('branding')}>
                    <Palette size={13} color="var(--icon-indigo)" /> {t('header.adminItems.branding')}
                  </button>
                </>
              )}
              {hasPerm('console') && (activeMcuBaseUrl || activeMcuHost) && (
                <>
                  <div className="h-px bg-[var(--border-subtle)] my-1 mx-[5px]" />
                  <a
                    className={`${dropItemCls} !no-underline !text-[var(--text-accent)]`}
                    href={activeMcuBaseUrl || `https://${activeMcuHost}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setOpenMenu(null)}
                  >
                    <Server size={13} color="var(--icon-sky)" /> {t('header.adminItems.openVinteoWeb')}
                  </a>
                </>
              )}
            </div>
          )}
    </div>
  );

  const helpMenuEl = (
    <div className={menuWrapCls} data-header-menu="help">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={openMenu === 'help'}
            className={`rmx-menu-trigger${openMenu === 'help' ? ' rmx-menu-trigger--open' : ''}`}
            onClick={() => setOpenMenu((m) => (m === 'help' ? null : 'help'))}
          >
            {t('header.helpMenu')}
          </button>
          {openMenu === 'help' && (
            <div className={`${menuDropdownCls} ${isNarrowViewport ? '!p-2.5' : '!min-w-[270px] !p-2.5'}`}>
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)] pb-1.5 mb-1.5 border-b border-[var(--border-subtle)]">
                <HelpCircle size={13} color="var(--icon-sky)" /> {t('header.shortcutsTitle')}
              </div>
              <div className="flex flex-col gap-[5px] text-[11.5px] text-[var(--text-secondary)]">
                <div className="flex items-center justify-between gap-2.5"><span>{t('header.shortcuts.searchParticipants')}</span><kbd className="font-mono text-[10.5px] px-[5px] py-px bg-[var(--surface-sub)] border border-[var(--border-default)] text-[var(--text-primary)]">Ctrl+F</kbd></div>
                <div className="flex items-center justify-between gap-2.5"><span>{t('header.shortcuts.quickInvite')}</span><kbd className="font-mono text-[10.5px] px-[5px] py-px bg-[var(--surface-sub)] border border-[var(--border-default)] text-[var(--text-primary)]">Ctrl+I</kbd></div>
                <div className="flex items-center justify-between gap-2.5"><span>{t('header.shortcuts.pinToSlot')}</span><kbd className="font-mono text-[10.5px] px-[5px] py-px bg-[var(--surface-sub)] border border-[var(--border-default)] text-[var(--text-primary)]">{t('header.shortcuts.pinToSlotKey')}</kbd></div>
                <div className="flex items-center justify-between gap-2.5"><span>{t('header.shortcuts.swapSlots')}</span><kbd className="font-mono text-[10.5px] px-[5px] py-px bg-[var(--surface-sub)] border border-[var(--border-default)] text-[var(--text-primary)]">{t('header.shortcuts.swapSlotsKey')}</kbd></div>
                <div className="flex items-center justify-between gap-2.5"><span>{t('header.shortcuts.closeDialog')}</span><kbd className="font-mono text-[10.5px] px-[5px] py-px bg-[var(--surface-sub)] border border-[var(--border-default)] text-[var(--text-primary)]">Esc</kbd></div>
              </div>
            </div>
          )}
    </div>
  );

  const iconTriggerCls =
    'w-[26px] h-[26px] p-0 border border-[var(--rmx-brandbar-btn-border)] bg-[var(--rmx-brandbar-btn-bg)] text-[var(--rmx-brandbar-fg)] inline-flex items-center justify-center cursor-pointer shrink-0';

  const utilityZoneEl = (
    <div className={isNarrowViewport ? 'flex items-center gap-1 shrink-0' : 'flex items-center gap-1.5 shrink-0'}>
        <div className={menuWrapCls} data-header-menu="alerts">
          <button
            type="button"
            aria-label={t('header.alertsAria')}
            aria-expanded={openMenu === 'alerts'}
            className={`${iconTriggerCls} relative`}
            onClick={() => {
              const next = openMenu === 'alerts' ? null : 'alerts';
              setOpenMenu(next);
              if (next === 'alerts') onMarkAlertsRead?.();
            }}
            title={t('header.alertsAria')}
          >
            <Bell size={13} color="var(--icon-amber)" />
            {unreadAlerts > 0 && (
              <span className="ops-badge ops-badge--red" style={{ fontSize: 9, padding: '0 3px', height: 13, position: 'absolute', top: -3, right: -3 }}>
                {unreadAlerts}
              </span>
            )}
          </button>
          {openMenu === 'alerts' && (
            <div className="ops-popover !absolute top-[calc(100%+4px)] right-0 left-auto !w-[440px] max-w-[calc(100vw/var(--ui-zoom,1)-24px)] !p-3 z-[var(--z-popover)] flex flex-col gap-2">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid var(--border-subtle)' }}>
                <span style={{ fontSize: 12, fontWeight: 700 }}>{t('header.alertsPanelTitle', { count: alerts.length })}</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  {alerts.length > 0 && (
                    <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" onClick={onClearAlerts}>
                      <Trash2 size={11} color="var(--icon-red)" /> {t('header.clearAlerts')}
                    </button>
                  )}
                  <button type="button" aria-label={t('header.closeAlertsAria')} className="ops-btn ops-btn--xs ops-btn--ghost" onClick={() => setOpenMenu(null)}>
                    <X size={12} />
                  </button>
                </div>
              </div>
              <div
                ref={alertsListRef}
                onScroll={alertsVirtualized ? handleAlertsScroll : undefined}
                style={{ display: 'flex', flexDirection: 'column', maxHeight: 300, overflowY: 'auto' }}
              >
                {alerts.length === 0 ? (
                  <div style={{ padding: '18px 8px', textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                    {t('header.noAlerts')}
                  </div>
                ) : (
                  <>
                    {alertsTopPad > 0 && <div style={{ height: alertsTopPad, flexShrink: 0 }} aria-hidden="true" />}
                    {visibleAlerts.map((al) => (
                      <div key={al.id} style={{ height: 54, paddingBottom: 4, boxSizing: 'border-box', flexShrink: 0 }}>
                        <div
                          style={{
                            height: '100%',
                            boxSizing: 'border-box',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '5px 9px',
                            backgroundColor: 'var(--surface-sub)',
                            borderLeft: `3px solid ${
                              al.level === 'error'
                                ? 'var(--status-danger)'
                                : al.level === 'warn'
                                  ? 'var(--status-warning)'
                                  : 'var(--status-info)'
                            }`,
                          }}
                        >
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                              title={al.text}
                            >
                              {al.text}
                            </div>
                            <div className="ops-mono" style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 2 }}>
                              {formatTimeVi(al.ts)}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                    {alertsBottomPad > 0 && <div style={{ height: alertsBottomPad, flexShrink: 0 }} aria-hidden="true" />}
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {hasPerm('console') && (
          <button
            type="button"
            aria-label={t('header.openCalendarTitle')}
            className={iconTriggerCls}
            onClick={() => (onOpenCalendar ? onOpenCalendar() : openAdmin('schedule'))}
            title={t('header.openCalendarTitle')}
          >
            <Calendar size={13} color="var(--icon-indigo)" />
          </button>
        )}

        {hasPerm('recordings.view') && (
          <button
            type="button"
            aria-label={t('header.openRecordingsTitle')}
            className={iconTriggerCls}
            onClick={() => openAdmin('recordings')}
            title={t('header.openRecordingsTitle')}
          >
            <Film size={13} color="var(--icon-teal)" />
          </button>
        )}

        {!isNarrowViewport && <span className="w-px h-4 bg-[var(--rmx-brandbar-divider)] shrink-0 mx-0.5" />}

        <LanguageSwitcher variant="brandbar" compact={isCompactViewport} />

        <button
          type="button"
          aria-label={theme === 'dark' ? t('header.switchToLight') : t('header.switchToDark')}
          className={iconTriggerCls}
          onClick={onToggleTheme}
          title={theme === 'dark' ? t('header.switchToLight') : t('header.switchToDark')}
        >
          {theme === 'dark' ? <Sun size={14} color="var(--icon-sun)" /> : <Moon size={14} color="var(--icon-moon)" />}
        </button>

        <div className="relative shrink-0" data-header-menu="user">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={openMenu === 'user'}
            className={`h-[26px] border border-[var(--rmx-brandbar-btn-border)] bg-[var(--rmx-brandbar-btn-bg)] text-[var(--rmx-brandbar-fg)] inline-flex items-center text-[11.5px] font-semibold cursor-pointer ${
              isNarrowViewport ? 'pl-1 pr-[5px] gap-1' : 'pl-1 pr-[7px] gap-1.5'
            }`}
            onClick={() => setOpenMenu((m) => (m === 'user' ? null : 'user'))}
            title={displayName}
          >
            <span className="w-[18px] h-[18px] text-[9.5px] font-extrabold bg-[var(--rmx-brandbar-avatar-bg)] border border-[var(--rmx-brandbar-avatar-border)] text-[var(--rmx-brandbar-avatar-fg)] inline-flex items-center justify-center">
              {initials}
            </span>
            {!isNarrowViewport && (
              <span style={{ maxWidth: isCompactViewport ? 80 : 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {displayName}
              </span>
            )}
            <ChevronDown size={12} color="var(--rmx-brandbar-muted)" />
          </button>
          {openMenu === 'user' && (
            <div className="ops-popover !absolute top-[calc(100%+4px)] right-0 left-auto min-w-[210px] max-w-[calc(100vw/var(--ui-zoom,1)-16px)] !p-1 z-[var(--z-popover)] flex flex-col gap-px">
              <div className="px-[9px] pt-1.5 pb-2 border-b border-[var(--border-subtle)] mb-1">
                <div style={{ fontWeight: 700, fontSize: 12, color: 'var(--text-primary)' }}>{displayName}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                  @{user?.username || 'admin'} · <span className="ops-badge ops-badge--sky">{translateRole(user?.role, user?.roleLabel || 'Admin')}</span>
                </div>
              </div>
              <button
                type="button"
                className={dropItemCls}
                onClick={() => {
                  setOpenMenu(null);
                  onOpenChangePassword?.();
                }}
              >
                <KeyRound size={13} color="var(--icon-amber)" /> {t('header.changePassword')}
              </button>
              <button
                type="button"
                className={`${dropItemCls} !text-[var(--badge-red-text)]`}
                onClick={() => {
                  setOpenMenu(null);
                  onLogout?.();
                }}
              >
                <LogOut size={13} color="var(--icon-red)" /> {t('header.logout')}
              </button>
            </div>
          )}
        </div>
    </div>
  );

  if (isNarrowViewport) {
    return (
      <header
        ref={barRef}
        className="bg-[var(--rmx-brandbar-bg)] border-b border-[var(--rmx-brandbar-border)] flex flex-col relative z-[var(--z-topbar)] select-none"
      >
        <div className="min-h-[var(--topbar-h)] py-1 px-2 flex items-center justify-between gap-2 relative">
          {brandEl}
          {utilityZoneEl}
        </div>
        <nav
          aria-label={t('header.adminMenu')}
          className="h-7 px-1.5 border-t border-[var(--rmx-brandbar-border)] flex items-center gap-1 relative"
        >
          {viewMenuEl}
          {adminMenuEl}
          {helpMenuEl}
        </nav>
      </header>
    );
  }

  return (
    <header
      ref={barRef}
      className="h-[var(--topbar-h)] bg-[var(--rmx-brandbar-bg)] border-b border-[var(--rmx-brandbar-border)] px-2 flex items-center justify-between gap-2 relative z-[var(--z-topbar)] select-none"
    >
      <div className="flex items-center gap-1.5 flex-[1_1_auto] min-w-[22px]">
        {brandEl}
        <span className="w-px h-4 bg-[var(--rmx-brandbar-divider)] shrink-0 mx-0.5" />
        {viewMenuEl}
        {adminMenuEl}
        {helpMenuEl}
      </div>
      {utilityZoneEl}
    </header>
  );
};

export const AppHeader = memo(AppHeaderComponent);
