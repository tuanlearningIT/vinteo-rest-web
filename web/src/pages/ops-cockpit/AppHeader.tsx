import { useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import {
  BookUser,
  CalendarClock,
  ChevronDown,
  FileClock,
  FileText,
  Film,
  Hand,
  HelpCircle,
  History,
  KeyRound,
  LogOut,
  Moon,
  Palette,
  PanelLeft,
  Radio,
  RotateCcw,
  Server,
  Shield,
  Sun,
  ZoomIn,
} from 'lucide-react';
import { Z_INDEX } from '@/styles/zIndex';
import { STORAGE_KEYS, type AdminModuleKey, type AuthUser, type BrandingConfig, type Permission, type ThemeMode } from '@/types/vinteo';
import { readStorage, writeStorage } from '@/utils/formatters';

type MenuKey = 'view' | 'admin' | 'help' | 'user' | null;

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
  onOpenChangePassword?: () => void;
  onLogout?: () => void;
  activeMcuHost?: string;
}

export const AppHeader: FC<AppHeaderProps> = ({
  branding,
  user,
  theme,
  onToggleTheme,
  touchMode = false,
  onToggleTouch,
  leftCollapsed,
  onToggleLeft,
  onResetLayout,
  onOpenModule,
  onOpenChangePassword,
  onLogout,
  activeMcuHost,
}) => {
  const [openMenu, setOpenMenu] = useState<MenuKey>(null);
  const [zoom, setZoom] = useState<string>(loadSavedZoom);
  const barRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    applyZoom(zoom);
  }, [zoom]);

  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e: MouseEvent) => {
      if (barRef.current && e.target instanceof Node && !barRef.current.contains(e.target)) setOpenMenu(null);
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
  const appName = branding?.appName || 'Vinteo Operations Console';
  const displayName = user?.displayName || user?.username || 'Quản trị hệ thống';
  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || 'QT';

  const openAdmin = (key: AdminModuleKey) => {
    setOpenMenu(null);
    onOpenModule?.(key);
  };

  return (
    <header ref={barRef} style={styles.bar}>
      <div style={styles.zone}>
        <button
          type="button"
          style={styles.iconTrigger}
          onClick={onToggleLeft}
          title={leftCollapsed ? 'Mở thanh MCU & Hội nghị' : 'Thu gọn thanh MCU & Hội nghị'}
        >
          <PanelLeft size={14} />
        </button>

        <div style={styles.brand}>
          {branding?.logoUrl ? (
            <img src={branding.logoUrl} alt="" style={styles.brandLogo} />
          ) : (
            <div style={styles.brandEmblem}>
              <Radio size={13} color="var(--rmx-brandbar-emblem-fg)" />
            </div>
          )}
          <span style={styles.brandTitle}>{appName}</span>
        </div>

        <span style={styles.divider} />

        {/* Menu: Hiển thị */}
        <div style={styles.menuWrap}>
          <button
            type="button"
            className={`rmx-menu-trigger${openMenu === 'view' ? ' rmx-menu-trigger--open' : ''}`}
            onClick={() => setOpenMenu((m) => (m === 'view' ? null : 'view'))}
          >
            Hiển thị
          </button>
          {openMenu === 'view' && (
            <div className="ops-popover" style={styles.dropdown}>
              <div style={styles.zoomRow}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <ZoomIn size={13} color="var(--text-accent)" /> Tỉ lệ hiển thị
                </span>
                <select className="ops-select ops-select--sm" value={zoom} onChange={(e) => setZoom(e.target.value)}>
                  {ZOOM_OPTIONS.map((z) => (
                    <option key={z} value={z}>{z}</option>
                  ))}
                </select>
              </div>
              <div style={styles.dropDivider} />
              <button
                type="button"
                className="ops-menu-item"
                style={styles.dropItem}
                onClick={() => {
                  setZoom('100%');
                  onResetLayout?.();
                  setOpenMenu(null);
                }}
              >
                <RotateCcw size={13} color="var(--text-muted)" />
                Khôi phục mặc định hiển thị
              </button>
            </div>
          )}
        </div>

        {/* Menu: Quản trị */}
        <div style={styles.menuWrap}>
          <button
            type="button"
            className={`rmx-menu-trigger${openMenu === 'admin' ? ' rmx-menu-trigger--open' : ''}`}
            onClick={() => setOpenMenu((m) => (m === 'admin' ? null : 'admin'))}
          >
            Quản trị
          </button>
          {openMenu === 'admin' && (
            <div className="ops-popover" style={styles.dropdown}>
              {hasPerm('recordings.view') && (
                <button type="button" className="ops-menu-item" style={styles.dropItem} onClick={() => openAdmin('recordings')}>
                  <Film size={13} color="var(--text-accent)" /> Bản ghi hội nghị
                </button>
              )}
              {hasPerm('console') && (
                <button type="button" className="ops-menu-item" style={styles.dropItem} onClick={() => openAdmin('schedule')}>
                  <CalendarClock size={13} color="var(--text-accent)" /> Lịch họp tự động
                </button>
              )}
              {hasPerm('console') && (
                <button type="button" className="ops-menu-item" style={styles.dropItem} onClick={() => openAdmin('addressbook')}>
                  <BookUser size={13} color="var(--text-accent)" /> Danh bạ dùng chung
                </button>
              )}
              {hasPerm('console') && (
                <button type="button" className="ops-menu-item" style={styles.dropItem} onClick={() => openAdmin('templates')}>
                  <FileText size={13} color="var(--text-accent)" /> Mẫu cuộc họp
                </button>
              )}
              {hasPerm('console') && (
                <button type="button" className="ops-menu-item" style={styles.dropItem} onClick={() => openAdmin('conferences')}>
                  <Server size={13} color="var(--text-accent)" /> Quản trị Hội nghị (MCU)
                </button>
              )}
              <div style={styles.dropDivider} />
              {hasPerm('audit.view') && (
                <button type="button" className="ops-menu-item" style={styles.dropItem} onClick={() => openAdmin('audit')}>
                  <FileClock size={13} color="var(--text-muted)" /> Nhật ký kiểm toán (Audit)
                </button>
              )}
              {hasPerm('audit.view') && (
                <button type="button" className="ops-menu-item" style={styles.dropItem} onClick={() => openAdmin('cdr')}>
                  <History size={13} color="var(--text-muted)" /> Lịch sử cuộc gọi (CDR)
                </button>
              )}
              {hasPerm('admin') && (
                <>
                  <div style={styles.dropDivider} />
                  <button type="button" className="ops-menu-item" style={styles.dropItem} onClick={() => openAdmin('users')}>
                    <Shield size={13} color="var(--status-warning-end)" /> Người dùng & Phân quyền
                  </button>
                  <button type="button" className="ops-menu-item" style={styles.dropItem} onClick={() => openAdmin('branding')}>
                    <Palette size={13} color="var(--status-pinned)" /> Thương hiệu & Giao diện
                  </button>
                </>
              )}
              {hasPerm('console') && activeMcuHost && (
                <>
                  <div style={styles.dropDivider} />
                  <a
                    className="ops-menu-item"
                    style={{ ...styles.dropItem, textDecoration: 'none', color: 'var(--text-accent)' }}
                    href={`https://${activeMcuHost}`}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setOpenMenu(null)}
                  >
                    <Server size={13} /> Mở trang quản trị Vinteo ↗
                  </a>
                </>
              )}
            </div>
          )}
        </div>

        {/* Menu: Trợ giúp */}
        <div style={styles.menuWrap}>
          <button
            type="button"
            className={`rmx-menu-trigger${openMenu === 'help' ? ' rmx-menu-trigger--open' : ''}`}
            onClick={() => setOpenMenu((m) => (m === 'help' ? null : 'help'))}
          >
            Trợ giúp
          </button>
          {openMenu === 'help' && (
            <div className="ops-popover" style={{ ...styles.dropdown, minWidth: 270, padding: 10 }}>
              <div style={styles.helpTitle}>
                <HelpCircle size={13} color="var(--text-accent)" /> Phím tắt & Thao tác nhanh
              </div>
              <div style={styles.shortcutList}>
                <div style={styles.shortcutRow}><span>Tìm điểm cầu</span><kbd style={styles.kbd}>Ctrl+F</kbd></div>
                <div style={styles.shortcutRow}><span>Mời điểm cầu nhanh</span><kbd style={styles.kbd}>Ctrl+I</kbd></div>
                <div style={styles.shortcutRow}><span>Ghim điểm cầu vào ô</span><kbd style={styles.kbd}>Kéo thả</kbd></div>
                <div style={styles.shortcutRow}><span>Hoán đổi 2 ô bố cục</span><kbd style={styles.kbd}>Kéo ô ↔ ô</kbd></div>
                <div style={styles.shortcutRow}><span>Đóng hộp thoại / Menu</span><kbd style={styles.kbd}>Esc</kbd></div>
              </div>
            </div>
          )}
        </div>
      </div>

      <div style={styles.zone}>
        <button
          type="button"
          className={`ops-btn ops-btn--xs${touchMode ? ' ops-btn--amber' : ''}`}
          style={{ height: 24, gap: 5 }}
          onClick={onToggleTouch}
          title="Chế độ cảm ứng: nút lớn, chạm để chọn, giữ tay để mở thao tác, chạm ô để đặt người"
        >
          <Hand size={12} color={touchMode ? '#ffffff' : 'var(--status-warning-end)'} />
          <span>Cảm ứng: {touchMode ? 'Bật' : 'Tắt'}</span>
        </button>

        {hasPerm('recordings.view') && (
          <button type="button" className="rmx-menu-trigger" style={{ opacity: 1 }} onClick={() => openAdmin('recordings')}>
            <Film size={13} color="var(--text-accent)" />
            <span>Bản ghi</span>
          </button>
        )}

        <span style={styles.divider} />

        <button
          type="button"
          style={styles.iconTrigger}
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Chuyển sang Light Precision' : 'Chuyển sang Dark Studio'}
        >
          {theme === 'dark' ? <Sun size={14} color="var(--icon-sun)" /> : <Moon size={14} color="var(--icon-moon)" />}
        </button>

        <div style={styles.menuWrap}>
          <button
            type="button"
            style={styles.userTrigger}
            onClick={() => setOpenMenu((m) => (m === 'user' ? null : 'user'))}
          >
            <span style={styles.avatar}>{initials}</span>
            <span style={{ maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {displayName}
            </span>
            <ChevronDown size={12} color="var(--rmx-brandbar-muted)" />
          </button>
          {openMenu === 'user' && (
            <div className="ops-popover" style={{ ...styles.dropdown, right: 0, left: 'auto', minWidth: 210 }}>
              <div style={styles.userHeader}>
                <div style={{ fontWeight: 700, fontSize: 12, color: 'var(--text-primary)' }}>{displayName}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                  @{user?.username || 'admin'} · <span className="ops-badge ops-badge--sky">{user?.roleLabel || user?.role || 'Admin'}</span>
                </div>
              </div>
              <button
                type="button"
                className="ops-menu-item"
                style={styles.dropItem}
                onClick={() => {
                  setOpenMenu(null);
                  onOpenChangePassword?.();
                }}
              >
                <KeyRound size={13} color="var(--text-muted)" /> Đổi mật khẩu
              </button>
              <button
                type="button"
                className="ops-menu-item"
                style={{ ...styles.dropItem, color: 'var(--badge-red-text)' }}
                onClick={() => {
                  setOpenMenu(null);
                  onLogout?.();
                }}
              >
                <LogOut size={13} /> Đăng xuất
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

const styles: Record<string, CSSProperties> = {
  bar: {
    height: 'var(--topbar-h)',
    background: 'var(--rmx-brandbar-bg)',
    borderBottom: '1px solid var(--rmx-brandbar-border)',
    padding: '0 8px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    position: 'relative',
    zIndex: Z_INDEX.topbar,
    userSelect: 'none',
  },
  zone: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 },
  iconTrigger: {
    width: 24,
    height: 24,
    padding: 0,
    border: '1px solid var(--rmx-brandbar-btn-border)',
    backgroundColor: 'var(--rmx-brandbar-btn-bg)',
    color: 'var(--rmx-brandbar-fg)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    flexShrink: 0,
  },
  brand: { display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 },
  brandLogo: { width: 22, height: 22, objectFit: 'contain' },
  brandEmblem: {
    width: 22,
    height: 22,
    backgroundColor: 'var(--rmx-brandbar-emblem-bg)',
    border: '1px solid var(--rmx-brandbar-emblem-border)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  brandTitle: { fontSize: 12.5, fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--rmx-brandbar-fg)', whiteSpace: 'nowrap' },
  divider: { width: 1, height: 16, backgroundColor: 'var(--rmx-brandbar-divider)', flexShrink: 0, margin: '0 2px' },
  menuWrap: { position: 'relative' },
  dropdown: {
    position: 'absolute',
    top: 'calc(100% + 4px)',
    left: 0,
    minWidth: 248,
    padding: 4,
    zIndex: Z_INDEX.popover,
    display: 'flex',
    flexDirection: 'column',
    gap: 1,
  },
  dropItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '6px 9px',
    border: 'none',
    background: 'transparent',
    color: 'var(--text-primary)',
    fontSize: 12,
    fontWeight: 500,
    cursor: 'pointer',
    textAlign: 'left',
    width: '100%',
  },
  dropDivider: { height: 1, backgroundColor: 'var(--border-subtle)', margin: '4px 5px' },
  zoomRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: '5px 9px',
    fontSize: 12,
    fontWeight: 500,
    color: 'var(--text-primary)',
  },
  userTrigger: {
    height: 24,
    padding: '0 7px 0 4px',
    border: '1px solid var(--rmx-brandbar-btn-border)',
    backgroundColor: 'var(--rmx-brandbar-btn-bg)',
    color: 'var(--rmx-brandbar-fg)',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 11.5,
    fontWeight: 600,
    cursor: 'pointer',
  },
  avatar: {
    width: 18,
    height: 18,
    fontSize: 9.5,
    fontWeight: 800,
    backgroundColor: 'var(--rmx-brandbar-avatar-bg)',
    border: '1px solid var(--rmx-brandbar-avatar-border)',
    color: 'var(--rmx-brandbar-avatar-fg)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userHeader: { padding: '6px 9px 8px', borderBottom: '1px solid var(--border-subtle)', marginBottom: 4 },
  helpTitle: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 12,
    fontWeight: 700,
    color: 'var(--text-primary)',
    paddingBottom: 6,
    marginBottom: 6,
    borderBottom: '1px solid var(--border-subtle)',
  },
  shortcutList: { display: 'flex', flexDirection: 'column', gap: 5, fontSize: 11.5, color: 'var(--text-secondary)' },
  shortcutRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  kbd: {
    fontFamily: 'var(--font-mono)',
    fontSize: 10.5,
    padding: '1px 5px',
    backgroundColor: 'var(--surface-sub)',
    border: '1px solid var(--border-default)',
    color: 'var(--text-primary)',
  },
};
