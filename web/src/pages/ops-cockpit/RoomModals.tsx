import { memo, Suspense, useState, type FC } from 'react';
import { KeyRound, Loader2, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RmxModal } from '@/components/RmxModal';
import { opsApi, type LockConferenceOptions } from '@/services/opsApi';
import type { ConferenceSummary, DirectoryEntry, ParticipantInfo, SharedAddressbook } from '@/types/vinteo';
import { lazyWithRetry } from '@/utils/lazyWithRetry';
import type { PendingRoomCmd } from './RoomCommandStrip';

const InviteDialog = lazyWithRetry(() =>
  import('@/features/operations/InviteDialog').then((m) => ({ default: m.InviteDialog }))
);
const ParticipantAdvancedModal = lazyWithRetry(() =>
  import('@/features/participants/ParticipantAdvancedModal').then((m) => ({ default: m.ParticipantAdvancedModal }))
);

export interface RoomModalsProps {
  mcuId: string;
  activeConfId: string;
  effectiveConf: ConferenceSummary | null;
  directory: DirectoryEntry[];
  sharedAddressbook?: SharedAddressbook;
  parts: ParticipantInfo[];
  pendingCmd: PendingRoomCmd;
  inviteOpen: boolean;
  onCloseInvite: () => void;
  onInvite: (nums: string[]) => Promise<boolean | void>;
  onDial: (addr: string, proto: string, name?: string) => Promise<boolean | void>;
  lockModalOpen: boolean;
  lockOpenConf: boolean;
  lockPin: string;
  lockAllowAnon: boolean;
  onChangeLockOpenConf: (v: boolean) => void;
  onChangeLockPin: (v: string) => void;
  onChangeLockAllowAnon: (v: boolean) => void;
  onCloseLockModal: () => void;
  onApplyLock: (opts: LockConferenceOptions) => Promise<void>;
  advancedPart: ParticipantInfo | null;
  onCloseAdvancedPart: () => void;
  onPartAction: (action: string, ids: string[], on?: boolean) => Promise<void>;
  confirmEnd: boolean;
  onCancelEnd: () => void;
  onConfirmEnd: () => Promise<void>;
  say: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

const RoomModalsComponent: FC<RoomModalsProps> = ({
  mcuId,
  activeConfId,
  effectiveConf,
  directory,
  sharedAddressbook,
  parts,
  pendingCmd,
  inviteOpen,
  onCloseInvite,
  onInvite,
  onDial,
  lockModalOpen,
  lockOpenConf,
  lockPin,
  lockAllowAnon,
  onChangeLockOpenConf,
  onChangeLockPin,
  onChangeLockAllowAnon,
  onCloseLockModal,
  onApplyLock,
  advancedPart,
  onCloseAdvancedPart,
  onPartAction,
  confirmEnd,
  onCancelEnd,
  onConfirmEnd,
  say,
}) => {
  const { t } = useTranslation();
  const [genPinBusy, setGenPinBusy] = useState(false);

  return (
    <>
      {inviteOpen && (
        <Suspense fallback={null}>
          <InviteDialog
            roomLabel={effectiveConf?.name || activeConfId}
            directory={directory}
            sharedAddressbook={sharedAddressbook}
            onInvite={onInvite}
            onDial={onDial}
            onClose={onCloseInvite}
            say={say}
          />
        </Suspense>
      )}

      {lockModalOpen && effectiveConf && (
        <RmxModal
          title={
            <>
              <KeyRound size={14} color="var(--text-accent)" />
              {t('room.securityModalTitle')}
            </>
          }
          ariaLabel={t('room.securityModalAria')}
          width={420}
          onClose={onCloseLockModal}
          bodyStyle={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}
          footer={
            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', width: '100%' }}>
              <button type="button" className="ops-btn ops-btn--sm" onClick={onCloseLockModal}>
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="ops-btn ops-btn--sm ops-btn--primary"
                disabled={pendingCmd === 'lock'}
                onClick={() => {
                  const trimmedPin = lockPin.trim();
                  void onApplyLock({
                    locked: !lockOpenConf,
                    openConference: lockOpenConf,
                    pin: trimmedPin || null,
                    allowAnonymousCalls: lockAllowAnon,
                  });
                }}
              >
                {pendingCmd === 'lock' ? <Loader2 size={12} className="ops-spin" /> : null} {t('room.securityApply')}
              </button>
            </div>
          }
        >
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={!lockOpenConf}
              onChange={(e) => onChangeLockOpenConf(!e.target.checked)}
            />
            {t('room.securityLockCheck')}
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={lockAllowAnon}
              onChange={(e) => onChangeLockAllowAnon(e.target.checked)}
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
                value={lockPin}
                onChange={(e) => onChangeLockPin(e.target.value)}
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
                    if (res?.pin) onChangeLockPin(String(res.pin));
                  } catch (err) {
                    say(err instanceof Error ? err.message : t('room.generatePinError'), 'error');
                  } finally {
                    setGenPinBusy(false);
                  }
                }}
              >
                <RefreshCw size={12} className={genPinBusy ? 'ops-spin' : ''} /> {t('room.generatePinBtn')}
              </button>
              {lockPin && (
                <button type="button" className="ops-btn ops-btn--sm" onClick={() => onChangeLockPin('')}>
                  {t('room.clearPinBtn')}
                </button>
              )}
            </div>
          </div>
        </RmxModal>
      )}

      {advancedPart && mcuId && activeConfId && (
        <Suspense fallback={null}>
          <ParticipantAdvancedModal
            key={`${mcuId}:${activeConfId}:${advancedPart.id}`}
            mcuId={mcuId}
            confId={activeConfId}
            participant={advancedPart}
            participants={parts}
            onAction={onPartAction}
            onClose={onCloseAdvancedPart}
            say={say}
          />
        </Suspense>
      )}

      {confirmEnd && effectiveConf && (
        <ConfirmDialog
          title={t('room.stopRoomConfirmTitle')}
          message={t('room.stopRoomConfirmMsg', { name: effectiveConf.name || effectiveConf.id })}
          confirmLabel={t('room.stopRoomConfirmBtn')}
          danger
          onConfirm={onConfirmEnd}
          onCancel={onCancelEnd}
        />
      )}
    </>
  );
};

export const RoomModals = memo(RoomModalsComponent);
