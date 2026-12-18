import { memo, useState, type FC } from 'react';
import { KeyRound, Loader2, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RmxModal } from '@/components/RmxModal';
import { opsApi, type LockConferenceOptions } from '@/services/opsApi';

export interface ConferenceLockModalProps {
  mcuId: string;
  openConf: boolean;
  pin: string;
  allowAnon: boolean;
  busy?: boolean;
  onChangeOpenConf: (v: boolean) => void;
  onChangePin: (v: string) => void;
  onChangeAllowAnon: (v: boolean) => void;
  onClose: () => void;
  onApply: (opts: LockConferenceOptions) => Promise<void> | void;
  say?: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

const ConferenceLockModalComponent: FC<ConferenceLockModalProps> = ({
  mcuId,
  openConf,
  pin,
  allowAnon,
  busy = false,
  onChangeOpenConf,
  onChangePin,
  onChangeAllowAnon,
  onClose,
  onApply,
  say,
}) => {
  const { t } = useTranslation();
  const [genPinBusy, setGenPinBusy] = useState(false);

  return (
    <RmxModal
      title={
        <>
          <KeyRound size={14} color="var(--icon-amber)" />
          {t('room.securityModalTitle')}
        </>
      }
      ariaLabel={t('room.securityModalAria')}
      width={420}
      onClose={onClose}
      bodyStyle={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}
      footer={
        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', width: '100%' }}>
          <button type="button" className="ops-btn ops-btn--sm" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="ops-btn ops-btn--sm ops-btn--primary"
            disabled={busy}
            onClick={() => {
              const trimmedPin = pin.trim();
              void onApply({
                locked: !openConf,
                openConference: openConf,
                pin: trimmedPin || null,
                allowAnonymousCalls: allowAnon,
              });
            }}
          >
            {busy ? <Loader2 size={12} className="ops-spin" /> : null} {t('room.securityApply')}
          </button>
        </div>
      }
    >
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={!openConf}
          onChange={(e) => onChangeOpenConf(!e.target.checked)}
        />
        {t('room.securityLockCheck')}
      </label>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={allowAnon}
          onChange={(e) => onChangeAllowAnon(e.target.checked)}
        />
        {t('room.securityAllowAnonCheck')}
      </label>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 600 }}>{t('room.securityPinLabel')}</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            className="ops-input ops-input--sm ops-mono"
            style={{ flex: 1 }}
            placeholder={t('room.securityPinPlaceholder')}
            value={pin}
            onChange={(e) => onChangePin(e.target.value)}
          />
          <button
            type="button"
            className="ops-btn ops-btn--sm ops-btn--sky-soft"
            disabled={genPinBusy || !mcuId}
            onClick={async () => {
              if (!mcuId) return;
              setGenPinBusy(true);
              try {
                const res = await opsApi.generatePin(mcuId);
                if (res?.pin) onChangePin(String(res.pin));
              } catch (err) {
                say?.(err instanceof Error ? err.message : t('room.generatePinError'), 'error');
              } finally {
                setGenPinBusy(false);
              }
            }}
          >
            <RefreshCw size={12} color="var(--icon-sky)" className={genPinBusy ? 'ops-spin' : ''} /> {t('room.generatePinBtn')}
          </button>
          {pin && (
            <button type="button" className="ops-btn ops-btn--sm" onClick={() => onChangePin('')}>
              {t('room.clearPinBtn')}
            </button>
          )}
        </div>
      </div>
    </RmxModal>
  );
};

export const ConferenceLockModal = memo(ConferenceLockModalComponent);
