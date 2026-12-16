import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { opsApi } from '@/services';
import type { VinteoGateway, VinteoSystemSettings, VinteoWebhookConfig, OAuthApiKeyEntry } from '@/types/vinteo';
import { queryKeys } from './queryKeys';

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

export function useSaveWebhookMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (wh: Partial<VinteoWebhookConfig> & { secret?: string }) => opsApi.saveWebhook(mcu, wh),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.webhooks(mcu) }),
  });
}

export function useDeleteWebhookMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.deleteWebhook(mcu, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.webhooks(mcu) }),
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
