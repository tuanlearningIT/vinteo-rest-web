import { memo, type FC } from 'react';
import { Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RmxModal } from '@/components/RmxModal';
import { translateMosaic } from '@/i18n';
import type { ConferenceSummary } from '@/types/vinteo';

export interface ConferenceInfoModalProps {
  conf: ConferenceSummary;
  isOpenInWorkspace: boolean;
  onOpenRoom: () => void;
  onClose: () => void;
}

const ConferenceInfoModalComponent: FC<ConferenceInfoModalProps> = ({
  conf,
  isOpenInWorkspace,
  onOpenRoom,
  onClose,
}) => {
  const { t } = useTranslation();
  const roomName = conf.name || conf.id;
  const isLocked = !!(conf.locked || conf.openConference === false);
  const securityLabel = isLocked
    ? conf.pin
      ? t('cluster.secLockedPin')
      : t('cluster.secLocked')
    : conf.pin
      ? t('cluster.secPin')
      : t('cluster.secOpen');
  const bandwidthLabel = conf.anonymousBandwidth
    ? `${conf.anonymousBandwidth} kbps`
    : conf.maxBandwidthTx || conf.maxBandwidthRx
      ? `${conf.maxBandwidthTx ?? '—'} / ${conf.maxBandwidthRx ?? '—'} kbps`
      : '—';

  const rows: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: t('room.infoRoomName'), value: roomName },
    { label: t('room.infoRoomNumber'), value: String(conf.number || conf.id), mono: true },
    { label: t('room.infoStatus'), value: conf.active ? t('cluster.stateActive') : t('cluster.stateIdle') },
    {
      label: t('room.infoParticipants'),
      value: `${conf.onlineCount ?? conf.participantsOnline ?? 0}${conf.totalCount ? ` / ${conf.totalCount}` : ''}`,
      mono: true,
    },
    { label: t('room.infoLayout'), value: translateMosaic(conf.layout) },
    {
      label: t('room.infoSecurity'),
      value: conf.pin ? `${securityLabel} (PIN: ${conf.pin})` : securityLabel,
    },
    { label: t('room.infoBandwidth'), value: bandwidthLabel, mono: true },
    {
      label: t('room.infoRecording'),
      value: conf.recording ? t('room.infoRecordingOn') : t('room.infoRecordingOff'),
    },
    {
      label: t('room.infoMicOff'),
      value: conf.micOff ? t('room.yes') : t('room.no'),
    },
    {
      label: t('room.infoWatermark'),
      value: conf.displayWatermark !== false ? t('room.yes') : t('room.no'),
    },
  ];

  return (
    <RmxModal
      title={
        <>
          <Info size={14} color="var(--icon-sky)" />
          {t('room.infoModalTitle', { name: roomName })}
        </>
      }
      ariaLabel={t('room.infoModalAria')}
      width={440}
      onClose={onClose}
      bodyStyle={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}
      footer={
        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', width: '100%' }}>
          {!isOpenInWorkspace && (
            <button
              type="button"
              className="ops-btn ops-btn--sm ops-btn--primary"
              onClick={() => {
                onOpenRoom();
                onClose();
              }}
            >
              {t('room.infoOpenRoomBtn')}
            </button>
          )}
          <button type="button" className="ops-btn ops-btn--sm" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
      }
    >
      <div className="rmx-table-wrap">
        <table className="rmx-table rmx-grid">
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <th style={{ width: '42%', textAlign: 'left', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  {row.label}
                </th>
                <td className={row.mono ? 'ops-mono ops-tabular' : undefined} style={{ fontWeight: 500 }}>
                  {row.value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </RmxModal>
  );
};

export const ConferenceInfoModal = memo(ConferenceInfoModalComponent);
