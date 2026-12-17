import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { opsApi } from '@/services';
import type {
  OAuthApiKeyEntry,
  VinteoApiKeyItem,
  VinteoGateway,
  VinteoSystemSettings,
  VinteoWebhookConfig,
  VinteoWebhookEventItem,
} from '@/types/vinteo';
import { queryKeys } from './queryKeys';

const DEFAULT_WEBHOOK_EVENTS = [
  'conference.started',
  'conference.stopped',
  'participant.joined',
  'participant.left',
];

export function useSystemStatusQuery(mcu: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.systemStatus(mcu),
    queryFn: () => opsApi.systemStatus(mcu),
    enabled: enabled && !!mcu,
    refetchInterval: 10_000,
  });
}

export function useGatewaysQuery(mcu: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.gateways(mcu),
    queryFn: () => opsApi.gateways(mcu),
    enabled: enabled && !!mcu,
  });
}

export function useSaveGatewayMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (gw: Partial<VinteoGateway>) => opsApi.saveGateway(mcu, gw),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.gateways(mcu) }),
  });
}

export function useUpdateGatewayMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<VinteoGateway> }) =>
      opsApi.updateGateway(mcu, id, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.gateways(mcu) }),
  });
}

export function useDeleteGatewayMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.deleteGateway(mcu, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.gateways(mcu) }),
  });
}

export function useSystemSettingsQuery(mcu: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.systemSettings(mcu),
    queryFn: () => opsApi.systemSettings(mcu),
    enabled: enabled && !!mcu,
  });
}

export function useSaveSystemSettingsMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<VinteoSystemSettings>) => opsApi.saveSystemSettings(mcu, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.systemSettings(mcu) }),
  });
}

export function useWebhooksQuery(mcu: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.webhooks(mcu),
    queryFn: () => opsApi.webhooks(mcu),
    enabled: enabled && !!mcu,
  });
}

export function useWebhookDaemonQuery(mcu: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.webhookDaemon(mcu),
    queryFn: () => opsApi.webhookDaemon(mcu).catch(() => null),
    enabled: enabled && !!mcu,
  });
}

export function useWebhookEventTypesQuery(mcu: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.webhookEventTypes(mcu),
    queryFn: async () => {
      const types = await opsApi.webhookEventTypes(mcu).catch(() => DEFAULT_WEBHOOK_EVENTS);
      if (Array.isArray(types) && types.length > 0) {
        const filtered = types.filter((ev) => !/^(recording|webcast)\b/i.test(ev));
        return filtered.length > 0 ? filtered : DEFAULT_WEBHOOK_EVENTS;
      }
      return DEFAULT_WEBHOOK_EVENTS;
    },
    enabled: enabled && !!mcu,
  });
}

export function useWebhookEventsQuery(mcu: string, limit = 100, enabled = true) {
  return useQuery({
    queryKey: queryKeys.webhookEvents(mcu, limit),
    queryFn: async () => {
      const evts = await opsApi.webhookEvents(mcu, limit).catch(() => [] as VinteoWebhookEventItem[]);
      return Array.isArray(evts) ? evts : [];
    },
    enabled: enabled && !!mcu,
  });
}

export function useSaveWebhookMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (wh: Partial<VinteoWebhookConfig> & { secret?: string }) => opsApi.saveWebhook(mcu, wh),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.webhooks(mcu) });
      void qc.invalidateQueries({ queryKey: queryKeys.webhookDaemon(mcu) });
    },
  });
}

export function useUpdateWebhookMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<VinteoWebhookConfig> & { secret?: string } }) =>
      opsApi.updateWebhook(mcu, id, patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.webhooks(mcu) });
      void qc.invalidateQueries({ queryKey: queryKeys.webhookDaemon(mcu) });
    },
  });
}

export function useToggleWebhookMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, enable }: { id: string; enable: boolean }) =>
      enable ? opsApi.enableWebhook(mcu, id) : opsApi.disableWebhook(mcu, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.webhooks(mcu) });
      void qc.invalidateQueries({ queryKey: queryKeys.webhookDaemon(mcu) });
    },
  });
}

export function usePingWebhookMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.pingWebhook(mcu, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.webhooks(mcu) });
      void qc.invalidateQueries({ queryKey: queryKeys.webhookEvents(mcu, 100) });
    },
  });
}

export function useDeleteWebhookMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.deleteWebhook(mcu, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.webhooks(mcu) });
      void qc.invalidateQueries({ queryKey: queryKeys.webhookDaemon(mcu) });
    },
  });
}

export function useOAuthKeysQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.oauthKeys,
    queryFn: () => opsApi.oauthKeys(),
    enabled,
  });
}

export function useSaveOAuthKeyMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (k: Partial<OAuthApiKeyEntry>) => opsApi.saveOAuthKey(k),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.oauthKeys }),
  });
}

export function useDeleteOAuthKeyMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.deleteOAuthKey(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.oauthKeys }),
  });
}

export function useMcuApiKeysQuery(mcu: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.mcuApiKeys(mcu),
    queryFn: async () => {
      const list = await opsApi.mcuApiKeys(mcu);
      return Array.isArray(list) ? list : [];
    },
    enabled: enabled && !!mcu,
  });
}

export function useCreateMcuApiKeyMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<VinteoApiKeyItem>) => opsApi.createMcuApiKey(mcu, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.mcuApiKeys(mcu) }),
  });
}

export function useUpdateMcuApiKeyMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<VinteoApiKeyItem> }) =>
      opsApi.updateMcuApiKey(mcu, id, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.mcuApiKeys(mcu) }),
  });
}

export function useDeleteMcuApiKeyMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.deleteMcuApiKey(mcu, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.mcuApiKeys(mcu) }),
  });
}
