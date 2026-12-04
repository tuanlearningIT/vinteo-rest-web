import { lazy, Suspense, useState, type FC } from 'react';
import { FileClock, Film, History, KeyRound, Loader2, LogOut, Moon, Radio, Sun } from 'lucide-react';
import { useOpsAuth, useOpsInfra } from '@/context';
import type { ThemeMode } from '@/types/vinteo';

const RecordingsView = lazy(() => import('@/features/admin/RecordingsView'));
const AuditView = lazy(() => import('@/features/admin/AuditView'));
const CdrHistoryView = lazy(() => import('@/features/admin/CdrHistoryView'));

type PortalTab = 'recordings' | 'audit' | 'cdr';

export interface PortalViewProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenChangePassword: () => void;
}

export const PortalView: FC<PortalViewProps> = ({ theme, onToggleTheme, onOpenChangePassword }) => {
  const { user, branding, hasPerm, logout } = useOpsAuth();
  const { mcus, selectedMcu, setSelectedMcu } = useOpsInfra();
  const canRecordings = hasPerm('recordings.view');
  const canAudit = hasPerm('audit.view');
  const defaultTab: PortalTab = canRecordings ? 'recordings' : 'audit';
  const [tab, setTab] = useState<PortalTab>(defaultTab);
  const activeTab: PortalTab =
    tab === 'recordings' && !canRecordings ? (canAudit ? 'audit' : 'recordings') : tab;

  const appName = branding?.appName || 'Vinteo Operations Console';

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--bg-canvas)' }}>
      <header
        style={{
          height: 44,
          padding: '0 16px',
          background: 'var(--rmx-brandbar-bg)',
          borderBottom: '1px solid var(--rmx-brandbar-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {branding?.logoUrl ? (
            <img src={branding.logoUrl} alt="" style={{ width: 24, height: 24, objectFit: 'contain' }} />
          ) : (
            <Radio size={16} color="var(--rmx-brandbar-emblem-fg)" />
          )}
          <span style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--rmx-brandbar-fg)' }}>{appName}</span>
          <span className="ops-badge ops-badge--sky">{user?.roleLabel || user?.role}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {mcus.length > 1 && (
            <select
              className="ops-select ops-select--sm"
              aria-label="Chọn máy chủ MCU"
              value={selectedMcu}
              onChange={(e) => setSelectedMcu(e.target.value)}
            >
              {mcus.map((m) => (
                <option key={m.id} value={m.id}>{m.name || m.id}</option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="ops-btn ops-btn--xs"
            onClick={onToggleTheme}
            title="Đổi giao diện Sáng / Tối"
            aria-label="Đổi giao diện Sáng / Tối"
          >
            {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
          </button>
          <button type="button" className="ops-btn ops-btn--xs" onClick={onOpenChangePassword}>
            <KeyRound size={12} /> Đổi mật khẩu
          </button>
          <button type="button" className="ops-btn ops-btn--xs ops-btn--red-soft" onClick={() => void logout()}>
            <LogOut size={12} /> Đăng xuất
          </button>
        </div>
      </header>

      <main style={{ flex: 1, maxWidth: 1200, width: '100%', margin: '0 auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="ops-panel" style={{ overflow: 'hidden' }}>
          <div className="ops-workbench-tabs" role="tablist" aria-label="Phân hệ cổng thông tin">
            {canRecordings && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'recordings'}
                className={`ops-workbench-tab${activeTab === 'recordings' ? ' ops-workbench-tab--active' : ''}`}
                onClick={() => setTab('recordings')}
              >
                <Film size={13} /> Bản ghi hội nghị
              </button>
            )}
            {canAudit && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'audit'}
                className={`ops-workbench-tab${activeTab === 'audit' ? ' ops-workbench-tab--active' : ''}`}
                onClick={() => setTab('audit')}
              >
                <FileClock size={13} /> Nhật ký kiểm toán (Audit)
              </button>
            )}
            {canAudit && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'cdr'}
                className={`ops-workbench-tab${activeTab === 'cdr' ? ' ops-workbench-tab--active' : ''}`}
                onClick={() => setTab('cdr')}
              >
                <History size={13} /> Lịch sử cuộc gọi (CDR)
              </button>
            )}
          </div>

          <div className="ops-admin-body" style={{ padding: 18 }}>
            <Suspense
              fallback={
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
                  <Loader2 size={15} className="ops-spin" /> Đang tải dữ liệu...
                </div>
              }
            >
              {activeTab === 'recordings' && canRecordings && (
                <RecordingsView mcuId={selectedMcu} canDelete={hasPerm('recordings.delete')} />
              )}
              {activeTab === 'audit' && canAudit && <AuditView />}
              {activeTab === 'cdr' && canAudit && <CdrHistoryView mcuId={selectedMcu} />}
            </Suspense>
          </div>
        </div>
      </main>
    </div>
  );
};

export default PortalView;
