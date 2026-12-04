import { lazy, Suspense, useEffect, useState, type ComponentType, type CSSProperties, type FC } from 'react';
import {
  BookUser,
  CalendarClock,
  FileClock,
  FileText,
  Film,
  History,
  Loader2,
  Palette,
  RefreshCw,
  Server,
  Settings,
  Shield,
  X,
} from 'lucide-react';
import type { AdminModuleKey, AuthUser, BrandingConfig, ConferenceSummary, Permission } from '@/types/vinteo';

const RecordingsView = lazy(() => import('@/features/admin/RecordingsView'));
const SchedulerView = lazy(() => import('@/features/admin/SchedulerView'));
const AddressBookAdminView = lazy(() => import('@/features/admin/AddressBookAdminView'));
const TemplatesAdminView = lazy(() => import('@/features/admin/TemplatesAdminView'));
const ConferencesAdminView = lazy(() => import('@/features/admin/ConferencesAdminView'));
const AuditView = lazy(() => import('@/features/admin/AuditView'));
const CdrHistoryView = lazy(() => import('@/features/admin/CdrHistoryView'));
const UsersView = lazy(() => import('@/features/admin/UsersView'));
const BrandingSettingsView = lazy(() => import('@/features/admin/BrandingSettingsView'));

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
  say: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

interface NavDef {
  key: AdminModuleKey;
  label: string;
  title: string;
  perm?: Permission;
  Icon: ComponentType<{ size?: number; color?: string }>;
}

const NAV_ITEMS: NavDef[] = [
  { key: 'recordings', label: 'Bản ghi hình', title: 'Thư viện Bản ghi hình Hội nghị (Vinteo)', perm: 'recordings.view', Icon: Film },
  { key: 'schedule', label: 'Lịch họp tự động', title: 'Đăng ký Lịch họp & Tự động Mở phòng (Scheduler)', perm: 'console', Icon: CalendarClock },
  { key: 'addressbook', label: 'Danh bạ dùng chung', title: 'Quản trị Danh bạ Điểm cầu Dùng chung', perm: 'console', Icon: BookUser },
  { key: 'templates', label: 'Mẫu cuộc họp', title: 'Quản trị Mẫu cuộc họp Dùng chung', perm: 'console', Icon: FileText },
  { key: 'conferences', label: 'Quản trị Hội nghị', title: 'Quản trị Phòng họp trên MCU Vinteo', perm: 'console', Icon: Server },
  { key: 'audit', label: 'Nhật ký kiểm toán', title: 'Nhật ký Kiểm toán Hoạt động (Audit Log)', perm: 'audit.view', Icon: FileClock },
  { key: 'cdr', label: 'Lịch sử CDR', title: 'Lịch sử Cuộc họp & Báo cáo CDR', perm: 'audit.view', Icon: History },
  { key: 'users', label: 'Người dùng & RBAC', title: 'Quản lý Người dùng & Phân quyền (RBAC)', perm: 'admin', Icon: Shield },
  { key: 'branding', label: 'Nhận diện thương hiệu', title: 'Nhận diện Thương hiệu Khách hàng (Branding)', perm: 'admin', Icon: Palette },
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
  say,
}) => {
  const [refreshSignal, setRefreshSignal] = useState(0);
  const perms = user?.perms || [];
  const hasPerm = (p?: Permission) => !p || perms.includes(p);
  const visibleNav = NAV_ITEMS.filter((n) => hasPerm(n.perm));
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

  return (
    <div className="ops-modal-overlay" role="dialog" aria-modal="true" aria-label="Trung tâm Quản trị" data-testid="admin-modal" onClick={onClose}>
      <div className="ops-panel" style={styles.window} onClick={(e) => e.stopPropagation()}>
        <aside style={styles.sidebar}>
          <div className="rmx-pane-header rmx-pane-header--crimson" style={{ height: 42, padding: '0 12px', fontSize: 12 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <Settings size={14} /> Trung tâm Quản trị
            </span>
          </div>
          <nav style={styles.navList}>
            {visibleNav.map(({ key, label, Icon }) => {
              const active = key === activeKey;
              return (
                <button
                  key={key}
                  type="button"
                  style={{ ...styles.navItem, ...(active ? styles.navItemActive : {}) }}
                  onClick={() => onSelectModule(key)}
                >
                  <Icon size={14} color={active ? 'var(--text-accent)' : 'var(--text-muted)'} />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <div style={styles.main}>
          <div style={styles.mainHeader}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14 }}>
              {currentNav && <currentNav.Icon size={16} color="var(--text-accent)" />}
              <span>{currentNav?.title || currentNav?.label || 'Quản trị'}</span>
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="ops-btn ops-btn--xs"
                onClick={() => {
                  setRefreshSignal((s) => s + 1);
                  onRefreshData();
                }}
              >
                <RefreshCw size={11} /> Làm mới
              </button>
              <button type="button" className="ops-btn ops-btn--xs" onClick={onClose}>
                <X size={12} /> Esc
              </button>
            </div>
          </div>

          <div className="ops-admin-body" style={styles.body}>
            <Suspense fallback={fallback}>
              {activeKey === 'recordings' && (
                <RecordingsView mcuId={mcuId} canDelete={hasPerm('recordings.delete')} refreshSignal={refreshSignal} />
              )}
              {activeKey === 'schedule' && (
                <SchedulerView mcuId={mcuId} confs={confs} say={say} refreshSignal={refreshSignal} />
              )}
              {activeKey === 'addressbook' && (
                <AddressBookAdminView onRefreshData={onRefreshData} refreshSignal={refreshSignal} />
              )}
              {activeKey === 'templates' && (
                <TemplatesAdminView mcuId={mcuId} confs={confs} onRefreshData={onRefreshData} refreshSignal={refreshSignal} />
              )}
              {activeKey === 'conferences' && (
                <ConferencesAdminView mcuId={mcuId} confs={confs} onRefreshData={onRefreshData} say={say} />
              )}
              {activeKey === 'audit' && <AuditView refreshSignal={refreshSignal} />}
              {activeKey === 'cdr' && <CdrHistoryView mcuId={mcuId} refreshSignal={refreshSignal} />}
              {activeKey === 'users' && (
                <UsersView currentUserId={user?.id} say={say} refreshSignal={refreshSignal} />
              )}
              {activeKey === 'branding' && (
                <BrandingSettingsView branding={branding} onBrandingChange={onBrandingChange} say={say} />
              )}
            </Suspense>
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
    display: 'grid',
    gridTemplateColumns: '220px minmax(0, 1fr)',
    overflow: 'hidden',
    boxShadow: 'var(--shadow-popover)',
  },
  sidebar: {
    backgroundColor: 'var(--surface-rail)',
    borderRight: '1px solid var(--border-default)',
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
  },
  navList: { padding: 8, display: 'flex', flexDirection: 'column', gap: 3, overflowY: 'auto' },
  navItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 9,
    padding: '9px 12px',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'transparent',
    backgroundColor: 'transparent',
    color: 'var(--text-secondary)',
    fontSize: 12.5,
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
    height: 46,
    padding: '0 20px',
    backgroundColor: 'var(--surface-sub)',
    borderBottom: '1px solid var(--border-default)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexShrink: 0,
  },
  body: { flex: 1, minHeight: 0, overflowY: 'auto', padding: '18px 22px' },
};
