import { memo, Suspense, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { type LockConferenceOptions } from '@/services/opsApi';
import type { ConferenceSummary, DirectoryEntry, ParticipantInfo, SharedAddressbook } from '@/types/vinteo';
import { lazyWithRetry } from '@/utils/lazyWithRetry';
import { ConferenceLockModal } from './ConferenceLockModal';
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
  callingIds?: Set<string>;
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
  callingIds,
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

  return (
    <>
      {inviteOpen && (
        <Suspense fallback={null}>
          <InviteDialog
            roomLabel={effectiveConf?.name || activeConfId}
            directory={directory}
            parts={parts}
            callingIds={callingIds}
            sharedAddressbook={sharedAddressbook}
            onInvite={onInvite}
            onDial={onDial}
            onClose={onCloseInvite}
            say={say}
          />
        </Suspense>
      )}

      {lockModalOpen && effectiveConf && (
        <ConferenceLockModal
          mcuId={mcuId}
          openConf={lockOpenConf}
          pin={lockPin}
          allowAnon={lockAllowAnon}
          busy={pendingCmd === 'lock'}
          onChangeOpenConf={onChangeLockOpenConf}
          onChangePin={onChangeLockPin}
          onChangeAllowAnon={onChangeLockAllowAnon}
          onClose={onCloseLockModal}
          onApply={onApplyLock}
          say={say}
        />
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
