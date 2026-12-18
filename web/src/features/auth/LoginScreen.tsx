import { useState, type FC, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, LogIn, Moon, Radio, ShieldCheck, Sun, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import type { BrandingConfig, ThemeMode } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

export interface LoginScreenProps {
  branding?: BrandingConfig;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  onLogin: (username: string, password: string) => Promise<void>;
}

export const LoginScreen: FC<LoginScreenProps> = ({ branding, theme = 'light', onToggleTheme, onLogin }) => {
  const { t } = useTranslation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const appName = branding?.appName || t('app.defaultName');
  const subtitle = branding?.subtitle || t('app.defaultSubtitle');
  const customBg = branding?.backgroundUrl?.trim();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError(t('auth.credentialsRequired'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onLogin(username.trim(), password);
    } catch (err) {
      setError(getErrorMessage(err, t('auth.loginFailed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`relative w-full h-full flex items-center justify-center p-4 overflow-auto ${customBg ? 'bg-[#0b1220]' : 'ops-login-screen'}`}
      style={
        customBg
          ? {
              backgroundColor: '#0b1220',
              backgroundImage: `url("${customBg}")`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
            }
          : undefined
      }
    >
      {customBg && (
        <div
          className="absolute inset-0 pointer-events-none bg-[linear-gradient(135deg,rgba(11,18,32,0.14)_0%,rgba(15,23,42,0.24)_100%)]"
          aria-hidden="true"
        />
      )}

      <div className="ops-login-card">
        <header className="ops-login-brand">
          <div className="flex items-center gap-[11px] min-w-0 flex-1">
            {branding?.logoUrl ? (
              <img
                src={branding.logoUrl}
                alt={appName}
                referrerPolicy="no-referrer"
                className="w-[38px] h-[38px] object-contain rounded-[8px] bg-[var(--surface-panel)] border border-[var(--border-subtle)] p-[3px] shrink-0"
              />
            ) : (
              <div className="w-[38px] h-[38px] rounded-[8px] bg-[var(--badge-sky-bg)] border border-[var(--badge-sky-border)] flex items-center justify-center shrink-0">
                <Radio size={18} color="var(--brand-accent, var(--accent-primary))" />
              </div>
            )}
            <div className="flex flex-col gap-0.5 min-w-0">
              <h1 className="m-0 text-base font-extrabold tracking-[-0.02em] leading-[1.2] text-[var(--text-primary)] truncate">
                {appName}
              </h1>
              <p className="m-0 text-[11.5px] text-[var(--text-muted)] leading-[1.35] truncate">{subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'dark' ? t('calendar.header.themeToLight') : t('calendar.header.themeToDark')}
                title={theme === 'dark' ? t('calendar.header.themeToLight') : t('calendar.header.themeToDark')}
                className="w-7 h-7 inline-flex items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-panel)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] cursor-pointer shrink-0"
              >
                {theme === 'dark' ? (
                  <Sun size={14} color="var(--icon-amber)" aria-hidden="true" />
                ) : (
                  <Moon size={14} color="var(--icon-indigo)" aria-hidden="true" />
                )}
              </button>
            )}
            <LanguageSwitcher variant="surface" compact />
          </div>
        </header>

        <form onSubmit={(e) => void handleSubmit(e)} className="ops-login-form" noValidate>
          <div className="flex flex-col gap-[11px]">
            <div className="flex flex-col gap-[5px]">
              <label htmlFor="login-username" className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                {t('auth.usernameLabel')}
              </label>
              <div className="ops-input-group !h-9 !px-2.5 !gap-2 !rounded-[8px]">
                <User size={14} color="var(--icon-sky)" className="shrink-0" />
                <input
                  id="login-username"
                  className="ops-bare-input flex-1 border-0 outline-none bg-transparent text-[var(--text-primary)] text-[12.5px] min-w-0"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={t('auth.usernamePlaceholder')}
                  autoComplete="username"
                  autoFocus
                />
              </div>
            </div>

            <div className="flex flex-col gap-[5px]">
              <label htmlFor="login-password" className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                {t('auth.passwordLabel')}
              </label>
              <div className="ops-input-group !h-9 !px-2.5 !gap-2 !rounded-[8px]">
                <Lock size={14} color="var(--icon-amber)" className="shrink-0" />
                <input
                  id="login-password"
                  className="ops-bare-input flex-1 border-0 outline-none bg-transparent text-[var(--text-primary)] text-[12.5px] min-w-0"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={t('auth.passwordPlaceholder')}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="border-0 rounded-[6px] bg-transparent text-[var(--text-dim)] p-1 inline-flex items-center justify-center cursor-pointer"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                  title={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                >
                  {showPassword ? <EyeOff size={14} color="var(--icon-sky)" /> : <Eye size={14} color="var(--icon-sky)" />}
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="px-2.5 py-2 rounded-[8px] bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-[11.5px] leading-[1.4]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            className="ops-btn ops-btn--primary !w-full !h-[38px] !rounded-[8px] !text-[13px] !font-bold !justify-center !gap-[7px]"
            disabled={busy}
          >
            <LogIn size={14} />
            <span>{busy ? t('auth.signingIn') : t('auth.signIn')}</span>
          </button>

          <div className="flex items-center justify-center gap-1.5 pt-2.5 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
            <ShieldCheck size={13} color="var(--icon-emerald)" className="shrink-0" />
            <span>{t('auth.rbacBadge')}</span>
          </div>
        </form>
      </div>
    </div>
  );
};


