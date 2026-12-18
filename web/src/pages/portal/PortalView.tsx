import { Suspense, useState, type FC } from 'react';
import { FileClock, Film, History, KeyRound, Loader2, LogOut, Moon, Radio, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { useOpsAuth, useOpsInfra } from '@/context';
import { translateRole } from '@/i18n';
import type { ThemeMode } from '@/types/vinteo';
import { lazyWithRetry } from '@/utils/lazyWithRetry';

const AuditView = lazyWithRetry(() => import('@/features/admin/AuditView'));
const CdrHistoryView = lazyWithRetry(() => import('@/features/admin/CdrHistoryView'));
const RecordingsView = lazyWithRetry(() => import('@/features/admin/RecordingsView'));

type PortalTab = 'recordings' | 'audit' | 'cdr';

export interface PortalViewProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenChangePassword: () => void;
}

export const PortalView: FC<PortalViewProps> = ({ theme, onToggleTheme, onOpenChangePassword }) => {
  const { t } = useTranslation();
  const { user, branding, hasPerm, logout } = useOpsAuth();
  const { mcus, selectedMcu, setSelectedMcu } = useOpsInfra();
  const canRecordings = hasPerm('recordings.view');
  const canDeleteRecordings = hasPerm('recordings.delete');
  const canAudit = hasPerm('audit.view');
  const [tab, setTab] = useState<PortalTab>(() => (canRecordings ? 'recordings' : 'audit'));
  const activeTab: PortalTab =
    tab === 'recordings' && !canRecordings
      ? 'audit'
      : (tab === 'audit' || tab === 'cdr') && !canAudit && canRecordings
        ? 'recordings'
        : tab;

  const appName = branding?.appName || t('app.defaultName');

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
          <span className="ops-badge ops-badge--sky">{translateRole(user?.role, user?.roleLabel)}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {mcus.length > 1 && (
            <select
              className="ops-select ops-select--sm"
              aria-label={t('portal.selectMcuAria')}
              value={selectedMcu}
              onChange={(e) => setSelectedMcu(e.target.value)}
            >
              {mcus.map((m) => (
                <option key={m.id} value={m.id}>{m.name || m.id}</option>
              ))}
            </select>
          )}
          <LanguageSwitcher variant="brandbar" />
          <button
            type="button"
            className="ops-btn ops-btn--xs"
            onClick={onToggleTheme}
            title={t('portal.toggleTheme')}
            aria-label={t('portal.toggleTheme')}
          >
            {theme === 'dark' ? <Sun size={13} color="var(--icon-amber)" /> : <Moon size={13} color="var(--icon-indigo)" />}
          </button>
          <button type="button" className="ops-btn ops-btn--xs" onClick={onOpenChangePassword}>
            <KeyRound size={12} color="var(--icon-amber)" /> {t('header.changePassword')}
          </button>
          <button type="button" className="ops-btn ops-btn--xs ops-btn--red-soft" onClick={() => void logout()}>
            <LogOut size={12} /> {t('header.logout')}
          </button>
        </div>
      </header>

      <main style={{ flex: 1, maxWidth: 1200, width: '100%', margin: '0 auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="ops-panel" style={{ overflow: 'hidden' }}>
          <div className="ops-workbench-tabs" role="tablist" aria-label={t('portal.tabsAria')}>
            {canRecordings && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'recordings'}
                className={`ops-workbench-tab${activeTab === 'recordings' ? ' ops-workbench-tab--active' : ''}`}
                onClick={() => setTab('recordings')}
              >
                <Film size={13} color="var(--icon-teal)" /> {t('portal.recordingsTab')}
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
                <FileClock size={13} color="var(--icon-indigo)" /> {t('portal.auditTab')}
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
                <History size={13} color="var(--icon-orange)" /> {t('portal.cdrTab')}
              </button>
            )}
          </div>

          <div className="ops-admin-body" style={{ padding: 18 }}>
            <Suspense
              fallback={
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
                  <Loader2 size={15} className="ops-spin" color="var(--icon-sky)" /> {t('app.loadingData')}
                </div>
              }
            >
              {activeTab === 'recordings' && canRecordings && (
                <RecordingsView mcuId={selectedMcu} canDelete={canDeleteRecordings} />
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
