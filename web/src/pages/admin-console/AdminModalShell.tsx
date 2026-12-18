import { Suspense, useEffect, useRef, useState, type ComponentType, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  BookUser,
  CalendarClock,
  ChevronRight,
  Code2,
  FileClock,
  FileText,
  Film,
  History,
  Key,
  KeyRound,
  Loader2,
  Menu,
  Network,
  Palette,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  Sliders,
  Webhook,
  X,
} from 'lucide-react';
import { useViewportTier } from '@/hooks/useViewportTier';
import type { AdminModuleKey, AuthUser, BrandingConfig, ConferenceSummary, Permission } from '@/types/vinteo';
import { lazyWithRetry } from '@/utils/lazyWithRetry';
import { isTopmostModal } from '@/utils/modalStack';

const SchedulerView = lazyWithRetry(() => import('@/features/admin/SchedulerView'));
const AddressBookAdminView = lazyWithRetry(() => import('@/features/admin/AddressBookAdminView'));
const TemplatesAdminView = lazyWithRetry(() => import('@/features/admin/TemplatesAdminView'));
const ConferencesAdminView = lazyWithRetry(() => import('@/features/admin/ConferencesAdminView'));
const AuditView = lazyWithRetry(() => import('@/features/admin/AuditView'));
const RecordingsView = lazyWithRetry(() => import('@/features/admin/RecordingsView'));
const CdrHistoryView = lazyWithRetry(() => import('@/features/admin/CdrHistoryView'));
const UsersView = lazyWithRetry(() => import('@/features/admin/UsersView'));
const BrandingSettingsView = lazyWithRetry(() => import('@/features/admin/BrandingSettingsView'));
const LicensesDevView = lazyWithRetry(() => import('@/features/admin/LicensesDevView'));
const SecurityLogsView = lazyWithRetry(() => import('@/features/admin/SecurityLogsView'));
const DeveloperLogsView = lazyWithRetry(() => import('@/features/admin/DeveloperLogsView'));
const SystemStatusView = lazyWithRetry(() => import('@/features/admin/SystemStatusView'));
const GatewaysView = lazyWithRetry(() => import('@/features/admin/GatewaysView'));
const SystemSettingsView = lazyWithRetry(() => import('@/features/admin/SystemSettingsView'));
const WebhooksView = lazyWithRetry(() => import('@/features/admin/WebhooksView'));
const OAuthKeysView = lazyWithRetry(() => import('@/features/admin/OAuthKeysView'));

export interface AdminModalShellProps {
  moduleKey: AdminModuleKey;
  onSelectModule: (key: AdminModuleKey) => void;
  onClose: () => void;
  mcuId: string;
  confs: ConferenceSummary[];
  user: AuthUser | null;
  branding: BrandingConfig;
  onBrandingChange: (b: BrandingConfig) => void;
  onRefreshData: () => void;
  onOpenCalendar?: () => void;
  say: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

interface NavDef {
  key: AdminModuleKey;
  group: 'mcu' | 'console';
  labelKey: string;
  titleKey: string;
  perm?: Permission;
  Icon: ComponentType<{ size?: number; color?: string }>;
  iconColor: string;
}

const NAV_ITEMS: NavDef[] = [
  { key: 'conferences', group: 'mcu', labelKey: 'admin.shell.nav.conferences', titleKey: 'admin.shell.nav.conferencesTitle', perm: 'console', Icon: Server, iconColor: 'var(--icon-sky)' },
  { key: 'addressbook', group: 'mcu', labelKey: 'admin.shell.nav.addressbook', titleKey: 'admin.shell.nav.addressbookTitle', perm: 'console', Icon: BookUser, iconColor: 'var(--icon-teal)' },
  { key: 'schedule', group: 'mcu', labelKey: 'admin.shell.nav.schedule', titleKey: 'admin.shell.nav.scheduleTitle', perm: 'console', Icon: CalendarClock, iconColor: 'var(--icon-indigo)' },
  { key: 'recordings', group: 'mcu', labelKey: 'admin.shell.nav.recordings', titleKey: 'admin.shell.nav.recordingsTitle', perm: 'recordings.view', Icon: Film, iconColor: 'var(--icon-teal)' },
  { key: 'cdr', group: 'mcu', labelKey: 'admin.shell.nav.cdr', titleKey: 'admin.shell.nav.cdrTitle', perm: 'audit.view', Icon: History, iconColor: 'var(--icon-orange)' },
  { key: 'gateways', group: 'mcu', labelKey: 'admin.shell.nav.gateways', titleKey: 'admin.shell.nav.gatewaysTitle', perm: 'admin', Icon: Network, iconColor: 'var(--icon-teal)' },
  { key: 'webhooks', group: 'mcu', labelKey: 'admin.shell.nav.webhooks', titleKey: 'admin.shell.nav.webhooksTitle', perm: 'admin', Icon: Webhook, iconColor: 'var(--icon-orange)' },
  { key: 'system-status', group: 'mcu', labelKey: 'admin.shell.nav.systemStatus', titleKey: 'admin.shell.nav.systemStatusTitle', perm: 'admin', Icon: Activity, iconColor: 'var(--icon-emerald)' },
  { key: 'licenses', group: 'mcu', labelKey: 'admin.shell.nav.licenses', titleKey: 'admin.shell.nav.licensesTitle', perm: 'admin', Icon: Key, iconColor: 'var(--icon-amber)' },
  { key: 'settings', group: 'mcu', labelKey: 'admin.shell.nav.settings', titleKey: 'admin.shell.nav.settingsTitle', perm: 'admin', Icon: Sliders, iconColor: 'var(--icon-sky)' },

  { key: 'users', group: 'console', labelKey: 'admin.shell.nav.users', titleKey: 'admin.shell.nav.usersTitle', perm: 'admin', Icon: Shield, iconColor: 'var(--icon-amber)' },
  { key: 'oauth-keys', group: 'console', labelKey: 'admin.shell.nav.oauthKeys', titleKey: 'admin.shell.nav.oauthKeysTitle', perm: 'admin', Icon: KeyRound, iconColor: 'var(--icon-indigo)' },
  { key: 'templates', group: 'console', labelKey: 'admin.shell.nav.templates', titleKey: 'admin.shell.nav.templatesTitle', perm: 'console', Icon: FileText, iconColor: 'var(--icon-sky)' },
  { key: 'audit', group: 'console', labelKey: 'admin.shell.nav.audit', titleKey: 'admin.shell.nav.auditTitle', perm: 'audit.view', Icon: FileClock, iconColor: 'var(--icon-indigo)' },
  { key: 'security-logs', group: 'console', labelKey: 'admin.shell.nav.securityLogs', titleKey: 'admin.shell.nav.securityLogsTitle', perm: 'audit.view', Icon: ShieldAlert, iconColor: 'var(--icon-red)' },
  { key: 'developer-logs', group: 'console', labelKey: 'admin.shell.nav.developerLogs', titleKey: 'admin.shell.nav.developerLogsTitle', perm: 'audit.view', Icon: Code2, iconColor: 'var(--icon-indigo)' },
  { key: 'branding', group: 'console', labelKey: 'admin.shell.nav.branding', titleKey: 'admin.shell.nav.brandingTitle', perm: 'admin', Icon: Palette, iconColor: 'var(--icon-indigo)' },
];

export const AdminModalShell: FC<AdminModalShellProps> = ({
  moduleKey,
  onSelectModule,
  onClose,
  mcuId,
  confs,
  user,
  branding,
  onBrandingChange,
  onRefreshData,
  onOpenCalendar,
  say,
}) => {
  const { t } = useTranslation();
  const { isNarrowViewport } = useViewportTier();
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const perms = user?.perms || [];
  const hasPerm = (p?: Permission) => !p || perms.includes(p);
  const visibleNav = NAV_ITEMS.filter((n) => hasPerm(n.perm));
  const mcuNav = visibleNav.filter((n) => n.group === 'mcu');
  const consoleNav = visibleNav.filter((n) => n.group === 'console');
  const currentNav = visibleNav.find((n) => n.key === moduleKey) || visibleNav[0];
  const activeKey = currentNav?.key ?? moduleKey;

  const currentNavLabel = currentNav ? (t(currentNav.titleKey) || t(currentNav.labelKey)) : '';
  const fullHeaderTitle = currentNavLabel
    ? `${t('admin.shell.modalTitle')} · ${currentNavLabel}`
    : t('admin.shell.modalTitle');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopmostModal(overlayRef.current)) {
        if (mobileNavOpen) setMobileNavOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileNavOpen, onClose]);

  const fallback = (
    <div style={{ padding: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--text-muted)', fontSize: 12 }}>
      <Loader2 size={15} className="ops-spin" color="var(--icon-sky)" /> {t('admin.shell.loadingModule')}
    </div>
  );

  const renderNavBtn = ({ key, labelKey, Icon, iconColor }: NavDef) => {
    const active = key === activeKey;
    return (
      <button
        key={key}
        type="button"
        className={`flex items-center gap-2 px-2.5 py-[7px] border text-xs cursor-pointer text-left ${
          active
            ? 'bg-[var(--surface-tab-active)] border-[var(--badge-sky-border)] text-[var(--text-primary)] font-bold'
            : 'border-transparent bg-transparent text-[var(--text-secondary)] font-medium'
        }`}
        title={t(labelKey)}
        onClick={() => {
          onSelectModule(key);
          setMobileNavOpen(false);
        }}
      >
        <Icon size={14} color={iconColor} />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t(labelKey)}</span>
      </button>
    );
  };

  const navContent = (
    <nav className="p-2 flex flex-col gap-0.5 overflow-y-auto">
      {mcuNav.length > 0 && (
        <>
          <div className="text-[10px] font-extrabold uppercase tracking-[0.06em] text-[var(--text-dim)] px-2.5 pt-1 pb-[3px]">
            {t('admin.shell.groupMcu')}
          </div>
          {mcuNav.map(renderNavBtn)}
        </>
      )}
      {consoleNav.length > 0 && (
        <>
          <div
            className={`text-[10px] font-extrabold uppercase tracking-[0.06em] text-[var(--text-dim)] px-2.5 pt-1 pb-[3px] ${
              mcuNav.length > 0 ? 'mt-2.5' : ''
            }`}
          >
            {t('admin.shell.groupConsole')}
          </div>
          {consoleNav.map(renderNavBtn)}
        </>
      )}
    </nav>
  );

  return (
    <div ref={overlayRef} className="ops-modal-overlay" role="dialog" aria-modal="true" aria-label={t('admin.shell.modalTitle')} data-testid="admin-modal">
      <div
        className={`ops-panel w-full max-w-[1280px] flex flex-col overflow-hidden !shadow-[var(--shadow-popover)] ${
          isNarrowViewport ? 'h-[calc(94vh/var(--ui-zoom,1))]' : 'h-[calc(88vh/var(--ui-zoom,1))]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="rmx-pane-header rmx-modal-header bg-[var(--surface-sub)] border-b border-[var(--border-default)] flex items-center justify-between gap-2 min-w-0 shrink-0"
          data-modal-drag-handle="true"
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flex: 1,
              minWidth: 0,
              overflow: 'hidden',
              fontWeight: 700,
              fontSize: 12.5,
            }}
          >
            {isNarrowViewport && (
              <button
                type="button"
                className="ops-btn ops-btn--xs"
                aria-expanded={mobileNavOpen}
                aria-label={currentNav ? t(currentNav.labelKey) : t('admin.shell.modalTitle')}
                title={currentNav ? t(currentNav.labelKey) : t('admin.shell.modalTitle')}
                style={{ flexShrink: 0 }}
                onClick={(e) => {
                  e.stopPropagation();
                  setMobileNavOpen((v) => !v);
                }}
              >
                <Menu size={14} />
              </button>
            )}
            <Settings size={14} color="var(--icon-sky)" style={{ flexShrink: 0 }} />
            <span
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                minWidth: 0,
              }}
              title={fullHeaderTitle}
            >
              {fullHeaderTitle}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="ops-btn ops-btn--xs"
              onClick={onClose}
              title={t('admin.shell.closeWindowAria')}
              aria-label={t('admin.shell.closeWindowAria')}
            >
              <X size={13} />
            </button>
          </div>
        </div>

        {isNarrowViewport && currentNav && (
          <div className="flex items-center py-1 px-2 bg-[var(--surface-sub)] border-b border-[var(--border-default)] shrink-0">
            <button
              type="button"
              className="ops-btn ops-btn--xs ops-btn--ghost"
              style={{
                flex: 1,
                minWidth: 0,
                justifyContent: 'space-between',
                padding: '0 6px',
                height: 26,
                color: 'var(--text-primary)',
                fontWeight: 700,
              }}
              onClick={() => setMobileNavOpen((v) => !v)}
              title={t(currentNav.labelKey)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, overflow: 'hidden' }}>
                <currentNav.Icon size={13} color={currentNav.iconColor} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {t(currentNav.labelKey)}
                </span>
              </span>
              <ChevronRight
                size={13}
                color="var(--text-muted)"
                style={{
                  flexShrink: 0,
                  transform: mobileNavOpen ? 'rotate(90deg)' : undefined,
                  transition: 'transform 0.14s ease',
                }}
              />
            </button>
          </div>
        )}

        <div
          className={`flex-1 min-h-0 grid overflow-hidden ${
            isNarrowViewport ? 'grid-cols-[minmax(0,1fr)] relative' : 'grid-cols-[236px_minmax(0,1fr)]'
          }`}
        >
          {!isNarrowViewport && (
            <aside className="bg-[var(--surface-rail)] border-r border-[var(--border-default)] flex flex-col min-h-0">
              {navContent}
            </aside>
          )}

          {isNarrowViewport && mobileNavOpen && (
            <>
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-[rgba(2,6,23,0.36)] z-20"
                onClick={() => setMobileNavOpen(false)}
              />
              <aside className="absolute inset-y-0 left-0 w-[min(268px,86%)] bg-[var(--surface-rail)] border-r border-[var(--border-strong)] shadow-[var(--shadow-popover)] flex flex-col min-h-0 z-[25]">
                {navContent}
              </aside>
            </>
          )}

          <div className="flex flex-col min-w-0 min-h-0 bg-[var(--surface-panel)]">
            <div className={`ops-admin-body flex-1 min-h-0 min-w-0 overflow-y-auto flex flex-col ${isNarrowViewport ? 'p-2.5' : 'p-4'}`}>
              <Suspense fallback={fallback}>
                {activeKey === 'schedule' && (
                  <SchedulerView mcuId={mcuId} confs={confs} say={say} onOpenCalendar={onOpenCalendar} onClose={onClose} />
                )}
                {activeKey === 'addressbook' && (
                  <AddressBookAdminView mcuId={mcuId} say={say} onRefreshData={onRefreshData} />
                )}
                {activeKey === 'templates' && (
                  <TemplatesAdminView mcuId={mcuId} confs={confs} onRefreshData={onRefreshData} />
                )}
                {activeKey === 'conferences' && (
                  <ConferencesAdminView mcuId={mcuId} confs={confs} onRefreshData={onRefreshData} say={say} />
                )}
                {activeKey === 'audit' && <AuditView />}
                {activeKey === 'recordings' && (
                  <RecordingsView mcuId={mcuId} canDelete={hasPerm('recordings.delete')} say={say} />
                )}
                {activeKey === 'cdr' && <CdrHistoryView mcuId={mcuId} say={say} />}
                {activeKey === 'security-logs' && <SecurityLogsView />}
                {activeKey === 'developer-logs' && <DeveloperLogsView />}
                {activeKey === 'system-status' && <SystemStatusView mcuId={mcuId} />}
                {activeKey === 'gateways' && <GatewaysView mcuId={mcuId} say={say} />}
                {activeKey === 'licenses' && <LicensesDevView mcuId={mcuId} />}
                {activeKey === 'settings' && <SystemSettingsView mcuId={mcuId} say={say} />}
                {activeKey === 'webhooks' && <WebhooksView mcuId={mcuId} say={say} />}
                {activeKey === 'oauth-keys' && <OAuthKeysView mcuId={mcuId} say={say} />}
                {activeKey === 'users' && <UsersView mcuId={mcuId} currentUserId={user?.id} say={say} />}
                {activeKey === 'branding' && (
                  <BrandingSettingsView branding={branding} onBrandingChange={onBrandingChange} say={say} />
                )}
              </Suspense>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminModalShell;
