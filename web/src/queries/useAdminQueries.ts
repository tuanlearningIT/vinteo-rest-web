import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { opsApi } from '@/services';
import type { ScheduleItem, TemplateItem } from '@/types/vinteo';
import { queryKeys } from './queryKeys';

export function useUsersQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.users,
    queryFn: () => opsApi.users(),
    enabled,
  });
}

export function useAddressbookQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.addressbook,
    queryFn: () => opsApi.addressbook(),
    enabled,
  });
}

export function useTemplatesQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.templates,
    queryFn: () => opsApi.templates(),
    enabled,
  });
}

export function useSaveTemplateMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (tpl: Partial<TemplateItem>) => opsApi.createTemplate(tpl),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.templates }),
  });
}

export function useDeleteTemplateMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.deleteTemplate(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.templates }),
  });
}

export function useSchedulesQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.schedules,
    queryFn: () => opsApi.schedules(),
    enabled,
  });
}

export function useSaveScheduleMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sch: Partial<ScheduleItem>) => opsApi.createSchedule(sch),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.schedules }),
  });
}

export function useDeleteScheduleMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.deleteSchedule(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.schedules }),
  });
}

export function useSecurityLogsQuery(limit = 100, enabled = true) {
  return useQuery({
    queryKey: queryKeys.securityLogs(limit),
    queryFn: () => opsApi.securityLogs(limit),
    enabled,
  });
}

export function useDeveloperLogsQuery(limit = 100, enabled = true) {
  return useQuery({
    queryKey: queryKeys.developerLogs(limit),
    queryFn: () => opsApi.developerLogs(limit),
    enabled,
  });
}
