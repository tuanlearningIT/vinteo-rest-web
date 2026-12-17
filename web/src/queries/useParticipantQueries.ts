import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { opsApi } from '@/services';
import type {
  ParticipantAudioChannels,
  ParticipantSettings,
  PersonalLayoutConfig,
} from '@/types/vinteo';
import { queryKeys } from './queryKeys';

export function useParticipantSettingsQuery(mcu: string, confId: string, pid: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.participantSettings(mcu, confId, pid),
    queryFn: () => opsApi.getParticipantSettings(mcu, confId, pid),
    enabled: enabled && !!mcu && !!confId && !!pid,
  });
}

export function useUpdateParticipantSettingsMutation(mcu: string, confId: string, pid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<ParticipantSettings>) =>
      opsApi.updateParticipantSettings(mcu, confId, pid, patch),
    onSuccess: (updated) => {
      if (updated) {
        qc.setQueryData(queryKeys.participantSettings(mcu, confId, pid), updated);
      }
      void qc.invalidateQueries({ queryKey: queryKeys.participantSettings(mcu, confId, pid) });
    },
  });
}

export function useUpdateParticipantWatermarkMutation(mcu: string, confId: string, pid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (watermark: string) => opsApi.updateParticipantWatermark(mcu, confId, pid, watermark),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.participantSettings(mcu, confId, pid) }),
  });
}

export function useShowParticipantTiterMutation(mcu: string, confId: string, pid: string) {
  return useMutation({
    mutationFn: (opts: { text?: string; duration?: number }) => opsApi.showTiter(mcu, confId, pid, opts),
  });
}

export function useShowParticipantStatusBarMutation(mcu: string, confId: string, pid: string) {
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => opsApi.showStatusBar(mcu, confId, pid, body),
  });
}

export function usePersonalLayoutQuery(mcu: string, confId: string, pid: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.participantLayout(mcu, confId, pid),
    queryFn: () => opsApi.getPersonalLayout(mcu, confId, pid),
    enabled: enabled && !!mcu && !!confId && !!pid,
  });
}

export function useSavePersonalLayoutMutation(mcu: string, confId: string, pid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (cfg: PersonalLayoutConfig) => opsApi.setPersonalLayout(mcu, confId, pid, cfg),
    onSuccess: (saved) => {
      if (saved) qc.setQueryData(queryKeys.participantLayout(mcu, confId, pid), saved);
      void qc.invalidateQueries({ queryKey: queryKeys.participantLayout(mcu, confId, pid) });
    },
  });
}

export function useConferenceAudioChannelsQuery(mcu: string, confId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.conferenceAudio(mcu, confId),
    queryFn: () => opsApi.getAudioChannels(mcu, confId).catch(() => ({ enabled: false, channels: [] })),
    enabled: enabled && !!mcu && !!confId,
  });
}

export function useParticipantAudioChannelsQuery(mcu: string, confId: string, pid: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.participantAudio(mcu, confId, pid),
    queryFn: () => opsApi.getParticipantAudioChannels(mcu, confId, pid),
    enabled: enabled && !!mcu && !!confId && !!pid,
  });
}

export function useUpdateParticipantAudioChannelsMutation(mcu: string, confId: string, pid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (cfg: Partial<ParticipantAudioChannels>) =>
      opsApi.updateParticipantAudioChannels(mcu, confId, pid, cfg),
    onSuccess: (saved) => {
      if (saved) qc.setQueryData(queryKeys.participantAudio(mcu, confId, pid), saved);
      void qc.invalidateQueries({ queryKey: queryKeys.participantAudio(mcu, confId, pid) });
    },
  });
}
