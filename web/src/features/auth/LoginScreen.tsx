import { useState, type CSSProperties, type FC, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, LogIn, Radio, ShieldCheck, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import loginBgUrl from '@/assets/login-bg.jpg';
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return;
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

  const bgUrl = branding?.backgroundUrl || loginBgUrl;

  return (
    <div style={{ ...styles.backdrop, backgroundImage: `url(${bgUrl})` }}>
      <div style={styles.scrim} aria-hidden="true" />
      <form onSubmit={(e) => void handleSubmit(e)} className="ops-panel" style={styles.card}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: -6 }}>
          <LanguageSwitcher variant="surface" compact />
        </div>
        <div style={styles.brandBlock}>
          {branding?.logoUrl ? (
            <img src={branding.logoUrl} alt={appName} referrerPolicy="no-referrer" style={styles.logoImg} />
          ) : (
            <div style={styles.emblem}>
              <Radio size={18} color="var(--text-accent)" />
            </div>
          )}
          <h1 style={styles.title}>{appName}</h1>
          <div style={styles.subtitle}>{subtitle}</div>
        </div>

        <div style={styles.fieldsStack}>
          <div style={styles.field}>
            <label htmlFor="login-username" style={styles.label}>{t('auth.usernameLabel')}</label>
            <div className="ops-input-group" style={styles.inputWrap}>
              <User size={14} color="var(--text-dim)" />
              <input
                id="login-username"
                className="ops-bare-input"
                style={styles.bareInput}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t('auth.usernamePlaceholder')}
                autoComplete="username"
                autoFocus
              />
            </div>
          </div>

          <div style={styles.field}>
            <label htmlFor="login-password" style={styles.label}>{t('auth.passwordLabel')}</label>
            <div className="ops-input-group" style={styles.inputWrap}>
              <Lock size={14} color="var(--text-dim)" />
              <input
                id="login-password"
                className="ops-bare-input"
                style={styles.bareInput}
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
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

        {error && <div style={styles.errorBox}>{error}</div>}

        <button
          type="submit"
          className="ops-btn ops-btn--primary"
          style={styles.submitBtn}
          disabled={busy || !username.trim() || !password}
        >
          <LogIn size={14} />
          <span>{busy ? t('auth.signingIn') : t('auth.signIn')}</span>
        </button>

        <div style={styles.footerBadge}>
          <ShieldCheck size={12} color="var(--text-accent)" />
          <span>{t('auth.rbacBadge')}</span>
        </div>
      </form>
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
    backgroundColor: 'var(--bg-canvas)',
    backgroundImage: `url(${loginBgUrl})`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat',
    overflow: 'auto',
  },
  scrim: {
    position: 'absolute',
    inset: 0,
    background: 'radial-gradient(circle at center, transparent 35%, color-mix(in srgb, #000000 22%, transparent) 100%)',
    pointerEvents: 'none',
  },
  card: {
    position: 'relative',
    width: '100%',
    maxWidth: 330,
    padding: '20px 20px 16px',
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    backgroundColor: 'color-mix(in srgb, var(--surface-panel) 94%, transparent)',
    backdropFilter: 'blur(10px)',
    boxShadow: 'var(--shadow-popover)',
    borderRadius: 'var(--radius-xl)',
  },
  brandBlock: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    gap: 4,
  },
  logoImg: {
    width: 38,
    height: 38,
    objectFit: 'contain',
    borderRadius: 'var(--radius-lg)',
  },
  emblem: {
    width: 38,
    height: 38,
    borderRadius: 'var(--radius-lg)',
    backgroundColor: 'var(--badge-sky-bg)',
    border: '1px solid var(--badge-sky-border)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    margin: '2px 0 0',
    fontSize: 15.5,
    fontWeight: 800,
    letterSpacing: '-0.02em',
    color: 'var(--text-primary)',
  },
  subtitle: {
    fontSize: 11,
    color: 'var(--text-muted)',
    lineHeight: 1.35,
  },
  fieldsStack: {
    display: 'flex',
    flexDirection: 'column',
    gap: 9,
  },
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  },
  label: {
    fontSize: 11,
    fontWeight: 600,
    color: 'var(--text-secondary)',
  },
  inputWrap: {
    height: 'var(--ctrl-md)',
    padding: '0 9px',
    gap: 6,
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
    background: 'transparent',
    color: 'var(--text-dim)',
    padding: 2,
    display: 'inline-flex',
    cursor: 'pointer',
  },
  errorBox: {
    padding: '6px 9px',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--badge-red-bg)',
    border: '1px solid var(--badge-red-border)',
    color: 'var(--badge-red-text)',
    fontSize: 11.5,
  },
  submitBtn: {
    width: '100%',
    height: 33,
    fontSize: 12.5,
    justifyContent: 'center',
  },
  footerBadge: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingTop: 7,
    borderTop: '1px solid var(--border-subtle)',
    fontSize: 10.5,
    color: 'var(--text-dim)',
  },
};
