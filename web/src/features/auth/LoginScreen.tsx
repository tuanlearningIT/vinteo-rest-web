import { useState, type CSSProperties, type FC, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, LogIn, Radio, ShieldCheck, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import type { BrandingConfig } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

export interface LoginScreenProps {
  branding?: BrandingConfig;
  onLogin: (username: string, password: string) => Promise<void>;
}

export const LoginScreen: FC<LoginScreenProps> = ({ branding, onLogin }) => {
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
      style={
        customBg
          ? {
              ...styles.backdrop,
              backgroundImage: `url("${customBg}")`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
            }
          : styles.backdrop
      }
    >
      <div style={customBg ? styles.customScrim : styles.scrim} aria-hidden="true" />

      <div className="ops-login-card">
        <header className="ops-login-brand">
          <div style={styles.brandRow}>
            {branding?.logoUrl ? (
              <img src={branding.logoUrl} alt={appName} referrerPolicy="no-referrer" style={styles.logoImg} />
            ) : (
              <div style={styles.emblem}>
                <Radio size={18} color="var(--brand-accent, var(--accent-primary))" />
              </div>
            )}
            <div style={styles.brandCopy}>
              <h1 style={styles.title}>{appName}</h1>
              <p style={styles.subtitle}>{subtitle}</p>
            </div>
          </div>
          <LanguageSwitcher variant="surface" compact />
        </header>

        <form onSubmit={(e) => void handleSubmit(e)} className="ops-login-form" noValidate>
          <div style={styles.fieldsStack}>
            <div style={styles.field}>
              <label htmlFor="login-username" style={styles.label}>
                {t('auth.usernameLabel')}
              </label>
              <div className="ops-input-group" style={styles.inputWrap}>
                <User size={14} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                <input
                  id="login-username"
                  className="ops-bare-input"
                  style={styles.bareInput}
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

            <div style={styles.field}>
              <label htmlFor="login-password" style={styles.label}>
                {t('auth.passwordLabel')}
              </label>
              <div className="ops-input-group" style={styles.inputWrap}>
                <Lock size={14} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                <input
                  id="login-password"
                  className="ops-bare-input"
                  style={styles.bareInput}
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
                  style={styles.eyeBtn}
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                  title={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div role="alert" style={styles.errorBox}>
              {error}
            </div>
          )}

          <button type="submit" className="ops-btn ops-btn--primary" style={styles.submitBtn} disabled={busy}>
            <LogIn size={14} />
            <span>{busy ? t('auth.signingIn') : t('auth.signIn')}</span>
          </button>

          <div style={styles.footerBadge}>
            <ShieldCheck size={13} color="var(--brand-accent, var(--accent-primary))" style={{ flexShrink: 0 }} />
            <span>{t('auth.rbacBadge')}</span>
          </div>
        </form>
      </div>
    </div>
  );
};

const styles: Record<string, CSSProperties> = {
  backdrop: {
    position: 'relative',
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    backgroundColor: '#0b1220',
    backgroundImage:
      'radial-gradient(circle at 20% 20%, rgba(14, 165, 233, 0.14), transparent 45%), radial-gradient(circle at 80% 80%, rgba(37, 99, 235, 0.14), transparent 45%)',
    overflow: 'auto',
  },
  scrim: {
    position: 'absolute',
    inset: 0,
    backgroundImage:
      'linear-gradient(to right, rgba(148, 163, 184, 0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.04) 1px, transparent 1px)',
    backgroundSize: '32px 32px',
    pointerEvents: 'none',
  },
  customScrim: {
    position: 'absolute',
    inset: 0,
    background: 'linear-gradient(135deg, rgba(11, 18, 32, 0.14) 0%, rgba(15, 23, 42, 0.24) 100%)',
    pointerEvents: 'none',
  },
  brandRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 11,
    minWidth: 0,
    flex: 1,
  },
  logoImg: {
    width: 38,
    height: 38,
    objectFit: 'contain',
    borderRadius: 8,
    backgroundColor: 'var(--surface-panel)',
    border: '1px solid var(--border-subtle)',
    padding: 3,
    flexShrink: 0,
  },
  emblem: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: 'var(--badge-sky-bg)',
    border: '1px solid var(--badge-sky-border)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  brandCopy: {
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    minWidth: 0,
  },
  title: {
    margin: 0,
    fontSize: 16,
    fontWeight: 800,
    letterSpacing: '-0.02em',
    lineHeight: 1.2,
    color: 'var(--text-primary)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  subtitle: {
    margin: 0,
    fontSize: 11.5,
    color: 'var(--text-muted)',
    lineHeight: 1.35,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  fieldsStack: {
    display: 'flex',
    flexDirection: 'column',
    gap: 11,
  },
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: 5,
  },
  label: {
    fontSize: 11.5,
    fontWeight: 600,
    color: 'var(--text-secondary)',
  },
  inputWrap: {
    height: 36,
    padding: '0 10px',
    gap: 8,
    borderRadius: 8,
  },
  bareInput: {
    flex: 1,
    border: 'none',
    outline: 'none',
    background: 'transparent',
    color: 'var(--text-primary)',
    fontSize: 12.5,
    minWidth: 0,
  },
  eyeBtn: {
    border: 'none',
    borderRadius: 6,
    background: 'transparent',
    color: 'var(--text-dim)',
    padding: 4,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
  },
  errorBox: {
    padding: '8px 10px',
    borderRadius: 8,
    backgroundColor: 'var(--badge-red-bg)',
    border: '1px solid var(--badge-red-border)',
    color: 'var(--badge-red-text)',
    fontSize: 11.5,
    lineHeight: 1.4,
  },
  submitBtn: {
    width: '100%',
    height: 38,
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 700,
    justifyContent: 'center',
    gap: 7,
  },
  footerBadge: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 10,
    borderTop: '1px solid var(--border-subtle)',
    fontSize: 11,
    color: 'var(--text-muted)',
  },
};
