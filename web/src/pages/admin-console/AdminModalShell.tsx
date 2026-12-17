import { Suspense, useEffect, useState, type ComponentType, type CSSProperties, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  BookUser,
  CalendarClock,
  ChevronRight,
  Code2,
  FileClock,
  FileText,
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

const SchedulerView = lazyWithRetry(() => import('@/features/admin/SchedulerView'));
const AddressBookAdminView = lazyWithRetry(() => import('@/features/admin/AddressBookAdminView'));
const TemplatesAdminView = lazyWithRetry(() => import('@/features/admin/TemplatesAdminView'));
const ConferencesAdminView = lazyWithRetry(() => import('@/features/admin/ConferencesAdminView'));
const AuditView = lazyWithRetry(() => import('@/features/admin/AuditView'));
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
}

const NAV_ITEMS: NavDef[] = [
  { key: 'conferences', group: 'mcu', labelKey: 'admin.shell.nav.conferences', titleKey: 'admin.shell.nav.conferencesTitle', perm: 'console', Icon: Server },
  { key: 'addressbook', group: 'mcu', labelKey: 'admin.shell.nav.addressbook', titleKey: 'admin.shell.nav.addressbookTitle', perm: 'console', Icon: BookUser },
  { key: 'schedule', group: 'mcu', labelKey: 'admin.shell.nav.schedule', titleKey: 'admin.shell.nav.scheduleTitle', perm: 'console', Icon: CalendarClock },
  { key: 'cdr', group: 'mcu', labelKey: 'admin.shell.nav.cdr', titleKey: 'admin.shell.nav.cdrTitle', perm: 'audit.view', Icon: History },
  { key: 'gateways', group: 'mcu', labelKey: 'admin.shell.nav.gateways', titleKey: 'admin.shell.nav.gatewaysTitle', perm: 'admin', Icon: Network },
  { key: 'webhooks', group: 'mcu', labelKey: 'admin.shell.nav.webhooks', titleKey: 'admin.shell.nav.webhooksTitle', perm: 'admin', Icon: Webhook },
  { key: 'system-status', group: 'mcu', labelKey: 'admin.shell.nav.systemStatus', titleKey: 'admin.shell.nav.systemStatusTitle', perm: 'admin', Icon: Activity },
  { key: 'licenses', group: 'mcu', labelKey: 'admin.shell.nav.licenses', titleKey: 'admin.shell.nav.licensesTitle', perm: 'admin', Icon: Key },
  { key: 'settings', group: 'mcu', labelKey: 'admin.shell.nav.settings', titleKey: 'admin.shell.nav.settingsTitle', perm: 'admin', Icon: Sliders },

  { key: 'users', group: 'console', labelKey: 'admin.shell.nav.users', titleKey: 'admin.shell.nav.usersTitle', perm: 'admin', Icon: Shield },
  { key: 'oauth-keys', group: 'console', labelKey: 'admin.shell.nav.oauthKeys', titleKey: 'admin.shell.nav.oauthKeysTitle', perm: 'admin', Icon: KeyRound },
  { key: 'templates', group: 'console', labelKey: 'admin.shell.nav.templates', titleKey: 'admin.shell.nav.templatesTitle', perm: 'console', Icon: FileText },
  { key: 'audit', group: 'console', labelKey: 'admin.shell.nav.audit', titleKey: 'admin.shell.nav.auditTitle', perm: 'audit.view', Icon: FileClock },
  { key: 'security-logs', group: 'console', labelKey: 'admin.shell.nav.securityLogs', titleKey: 'admin.shell.nav.securityLogsTitle', perm: 'audit.view', Icon: ShieldAlert },
  { key: 'developer-logs', group: 'console', labelKey: 'admin.shell.nav.developerLogs', titleKey: 'admin.shell.nav.developerLogsTitle', perm: 'audit.view', Icon: Code2 },
  { key: 'branding', group: 'console', labelKey: 'admin.shell.nav.branding', titleKey: 'admin.shell.nav.brandingTitle', perm: 'admin', Icon: Palette },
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
      if (e.key === 'Escape') {
        if (mobileNavOpen) setMobileNavOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileNavOpen, onClose]);

  const fallback = (
    <div style={{ padding: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--text-muted)', fontSize: 12 }}>
      <Loader2 size={15} className="ops-spin" /> {t('admin.shell.loadingModule')}
    </div>
  );

  const renderNavBtn = ({ key, labelKey, Icon }: NavDef) => {
    const active = key === activeKey;
    return (
      <button
        key={key}
        type="button"
        style={{ ...styles.navItem, ...(active ? styles.navItemActive : {}) }}
        title={t(labelKey)}
        onClick={() => {
          onSelectModule(key);
          setMobileNavOpen(false);
        }}
      >
        <Icon size={14} color={active ? 'var(--text-accent)' : 'var(--text-muted)'} />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t(labelKey)}</span>
      </button>
    );
  };

  const navContent = (
    <nav style={styles.navList}>
      {mcuNav.length > 0 && (
        <>
          <div style={styles.navSectionLabel}>{t('admin.shell.groupMcu')}</div>
          {mcuNav.map(renderNavBtn)}
        </>
      )}
      {consoleNav.length > 0 && (
        <>
          <div style={{ ...styles.navSectionLabel, marginTop: mcuNav.length > 0 ? 10 : 0 }}>
            {t('admin.shell.groupConsole')}
          </div>
          {consoleNav.map(renderNavBtn)}
        </>
      )}
    </nav>
  );

  return (
    <div className="ops-modal-overlay" role="dialog" aria-modal="true" aria-label={t('admin.shell.modalTitle')} data-testid="admin-modal">
      <div
        className="ops-panel"
        style={{
          ...styles.window,
          ...(isNarrowViewport ? { height: 'calc(94vh / var(--ui-zoom, 1))' } : {}),
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rmx-pane-header rmx-modal-header" style={styles.mainHeader} data-modal-drag-handle="true">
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
            <Settings size={14} style={{ flexShrink: 0 }} />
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
          <div style={styles.mobileBar}>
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
                <currentNav.Icon size={13} color="var(--text-accent)" />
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
          style={{
            ...styles.contentGrid,
            ...(isNarrowViewport ? { gridTemplateColumns: 'minmax(0, 1fr)', position: 'relative' } : {}),
          }}
        >
          {!isNarrowViewport && <aside style={styles.sidebar}>{navContent}</aside>}

          {isNarrowViewport && mobileNavOpen && (
            <>
              <div
                aria-hidden="true"
                style={styles.mobileBackdrop}
                onClick={() => setMobileNavOpen(false)}
              />
              <aside style={styles.mobileDrawer}>{navContent}</aside>
            </>
          )}

          <div style={styles.main}>
            <div className="ops-admin-body" style={{ ...styles.body, padding: isNarrowViewport ? 10 : 16 }}>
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

const styles: Record<string, CSSProperties> = {
  window: {
    width: '100%',
    maxWidth: 1280,
    height: 'calc(88vh / var(--ui-zoom, 1))',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    boxShadow: 'var(--shadow-popover)',
  },
  contentGrid: {
    flex: 1,
    minHeight: 0,
    display: 'grid',
    gridTemplateColumns: '236px minmax(0, 1fr)',
    overflow: 'hidden',
  },
  sidebar: {
    backgroundColor: 'var(--surface-rail)',
    borderRight: '1px solid var(--border-default)',
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
  },
  navList: { padding: 8, display: 'flex', flexDirection: 'column', gap: 2, overflowY: 'auto' },
  navSectionLabel: {
    fontSize: 10,
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    color: 'var(--text-dim)',
    padding: '4px 10px 3px',
  },
  navItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '7px 10px',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'transparent',
    backgroundColor: 'transparent',
    color: 'var(--text-secondary)',
    fontSize: 12,
    fontWeight: 500,
    cursor: 'pointer',
    textAlign: 'left',
  },
  navItemActive: {
    backgroundColor: 'var(--surface-tab-active)',
    borderColor: 'var(--badge-sky-border)',
    color: 'var(--text-primary)',
    fontWeight: 700,
  },
  main: { display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, backgroundColor: 'var(--surface-panel)' },
  mainHeader: {
    backgroundColor: 'var(--surface-sub)',
    borderBottom: '1px solid var(--border-default)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minWidth: 0,
    flexShrink: 0,
  },
  mobileBar: {
    display: 'flex',
    alignItems: 'center',
    padding: '4px 8px',
    backgroundColor: 'var(--surface-sub)',
    borderBottom: '1px solid var(--border-default)',
    flexShrink: 0,
  },
  mobileBackdrop: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(2, 6, 23, 0.36)',
    zIndex: 20,
  },
  mobileDrawer: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    width: 'min(268px, 86%)',
    backgroundColor: 'var(--surface-rail)',
    borderRight: '1px solid var(--border-strong)',
    boxShadow: 'var(--shadow-popover)',
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    zIndex: 25,
  },
  body: { flex: 1, minHeight: 0, minWidth: 0, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column' },
};
