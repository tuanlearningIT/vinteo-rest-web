import { lazy, Suspense, useEffect, type ComponentType, type CSSProperties, type FC } from 'react';
import {
  Activity,
  BookUser,
  CalendarClock,
  Code2,
  FileClock,
  FileText,
  History,
  Key,
  KeyRound,
  Loader2,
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
import type { AdminModuleKey, AuthUser, BrandingConfig, ConferenceSummary, Permission } from '@/types/vinteo';

const SchedulerView = lazy(() => import('@/features/admin/SchedulerView'));
const AddressBookAdminView = lazy(() => import('@/features/admin/AddressBookAdminView'));
const TemplatesAdminView = lazy(() => import('@/features/admin/TemplatesAdminView'));
const ConferencesAdminView = lazy(() => import('@/features/admin/ConferencesAdminView'));
const AuditView = lazy(() => import('@/features/admin/AuditView'));
const CdrHistoryView = lazy(() => import('@/features/admin/CdrHistoryView'));
const UsersView = lazy(() => import('@/features/admin/UsersView'));
const BrandingSettingsView = lazy(() => import('@/features/admin/BrandingSettingsView'));
const LicensesDevView = lazy(() => import('@/features/admin/LicensesDevView'));
const SecurityLogsView = lazy(() => import('@/features/admin/SecurityLogsView'));
const DeveloperLogsView = lazy(() => import('@/features/admin/DeveloperLogsView'));
const SystemStatusView = lazy(() => import('@/features/admin/SystemStatusView'));
const GatewaysView = lazy(() => import('@/features/admin/GatewaysView'));
const SystemSettingsView = lazy(() => import('@/features/admin/SystemSettingsView'));
const WebhooksView = lazy(() => import('@/features/admin/WebhooksView'));
const OAuthKeysView = lazy(() => import('@/features/admin/OAuthKeysView'));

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
  label: string;
  title: string;
  perm?: Permission;
  Icon: ComponentType<{ size?: number; color?: string }>;
}

const NAV_ITEMS: NavDef[] = [
  // Quản trị MCU Vinteo (Native Vinteo 2.42.4 APIs)
  { key: 'conferences', group: 'mcu', label: 'Phòng họp (MCU)', title: 'Quản trị Phòng họp trên MCU Vinteo', perm: 'console', Icon: Server },
  { key: 'addressbook', group: 'mcu', label: 'Tài khoản & Danh bạ', title: 'Tài khoản MCU, Nhóm, Sổ địa chỉ & Danh bạ Dùng chung', perm: 'console', Icon: BookUser },
  { key: 'schedule', group: 'mcu', label: 'Lịch họp (MCU & Auto)', title: 'Lịch họp MCU Vinteo & Lịch tự động Console', perm: 'console', Icon: CalendarClock },
  { key: 'cdr', group: 'mcu', label: 'Chẩn đoán CDR & Báo cáo', title: 'Lịch sử Cuộc gọi Chẩn đoán, SIP BYE & Báo cáo CDR', perm: 'audit.view', Icon: History },
  { key: 'gateways', group: 'mcu', label: 'Cổng kết nối (Gateways)', title: 'Cổng kết nối MCU Vinteo (SIP / H.323 / WebRTC)', perm: 'admin', Icon: Network },
  { key: 'webhooks', group: 'mcu', label: 'Webhooks v2 (MCU)', title: 'Quản lý Webhooks v2, Daemon & Sự kiện MCU', perm: 'admin', Icon: Webhook },
  { key: 'system-status', group: 'mcu', label: 'Trạng thái hệ thống', title: 'Trạng thái Hệ thống & Cụm MCU', perm: 'admin', Icon: Activity },
  { key: 'licenses', group: 'mcu', label: 'Bản quyền (Licenses)', title: 'Chi tiết Bản quyền (Licenses)', perm: 'admin', Icon: Key },
  { key: 'settings', group: 'mcu', label: 'Cấu hình hệ thống', title: 'Cấu hình Hệ thống Vinteo', perm: 'admin', Icon: Sliders },

  // Quản trị Console (Local Ops Console + Dual MCU tabs where relevant)
  { key: 'users', group: 'console', label: 'Người dùng (Console/MCU)', title: 'Quản lý Tài khoản Console (RBAC) & Người dùng MCU Vinteo', perm: 'admin', Icon: Shield },
  { key: 'oauth-keys', group: 'console', label: 'API Keys (Console/MCU)', title: 'Quản lý OAuth 2.0 / API Keys Console & MCU Vinteo', perm: 'admin', Icon: KeyRound },
  { key: 'templates', group: 'console', label: 'Mẫu cuộc họp', title: 'Quản trị Mẫu cuộc họp Dùng chung', perm: 'console', Icon: FileText },
  { key: 'audit', group: 'console', label: 'Nhật ký thao tác', title: 'Nhật ký Hội nghị & Thao tác (Audit)', perm: 'audit.view', Icon: FileClock },
  { key: 'security-logs', group: 'console', label: 'Nhật ký bảo mật', title: 'Nhật ký Bảo mật (Security)', perm: 'audit.view', Icon: ShieldAlert },
  { key: 'developer-logs', group: 'console', label: 'Nhật ký API/Webhook', title: 'Nhật ký API & Webhook (Developer)', perm: 'audit.view', Icon: Code2 },
  { key: 'branding', group: 'console', label: 'Thương hiệu & Giao diện', title: 'Nhận diện Thương hiệu (Branding)', perm: 'admin', Icon: Palette },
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
  const perms = user?.perms || [];
  const hasPerm = (p?: Permission) => !p || perms.includes(p);
  const visibleNav = NAV_ITEMS.filter((n) => hasPerm(n.perm));
  const mcuNav = visibleNav.filter((n) => n.group === 'mcu');
  const consoleNav = visibleNav.filter((n) => n.group === 'console');
  const currentNav = visibleNav.find((n) => n.key === moduleKey) || visibleNav[0];
  const activeKey = currentNav?.key ?? moduleKey;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fallback = (
    <div style={{ padding: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--text-muted)', fontSize: 12 }}>
      <Loader2 size={15} className="ops-spin" /> Đang tải phân hệ...
    </div>
  );

  const renderNavBtn = ({ key, label, Icon }: NavDef) => {
    const active = key === activeKey;
    return (
      <button
        key={key}
        type="button"
        style={{ ...styles.navItem, ...(active ? styles.navItemActive : {}) }}
        onClick={() => onSelectModule(key)}
      >
        <Icon size={14} color={active ? 'var(--text-accent)' : 'var(--text-muted)'} />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      </button>
    );
  };

  return (
    <div className="ops-modal-overlay" role="dialog" aria-modal="true" aria-label="Trung tâm Quản trị" data-testid="admin-modal">
      <div className="ops-panel" style={styles.window} onClick={(e) => e.stopPropagation()}>
        <div className="rmx-modal-header" style={styles.mainHeader} data-modal-drag-handle="true">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 12.5 }}>
            <Settings size={14} />
            <span>Trung tâm Quản trị</span>
            {currentNav && (
              <>
                <span style={{ opacity: 0.55 }}>·</span>
                <span>{currentNav.title || currentNav.label}</span>
              </>
            )}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button type="button" className="ops-btn ops-btn--xs" onClick={onClose} title="Đóng cửa sổ" aria-label="Đóng cửa sổ">
              <X size={13} />
            </button>
          </div>
        </div>

        <div style={styles.contentGrid}>
          <aside style={styles.sidebar}>
            <nav style={styles.navList}>
              {mcuNav.length > 0 && (
                <>
                  <div style={styles.navSectionLabel}>Quản trị MCU Vinteo</div>
                  {mcuNav.map(renderNavBtn)}
                </>
              )}
              {consoleNav.length > 0 && (
                <>
                  <div style={{ ...styles.navSectionLabel, marginTop: mcuNav.length > 0 ? 10 : 0 }}>
                    Quản trị Console
                  </div>
                  {consoleNav.map(renderNavBtn)}
                </>
              )}
            </nav>
          </aside>

          <div style={styles.main}>
            <div className="ops-admin-body" style={styles.body}>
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
    flexShrink: 0,
  },
  body: { flex: 1, minHeight: 0, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column' },
};
