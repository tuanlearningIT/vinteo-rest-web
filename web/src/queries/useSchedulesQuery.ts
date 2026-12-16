import { useQuery } from '@tanstack/react-query';
import { opsApi } from '@/services/opsApi';
import { queryKeys } from './queryKeys';

export function useSchedulesQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.schedules,
    queryFn: async () => {
      const list = await opsApi.schedules();
      return Array.isArray(list) ? list : [];
    },
    enabled,
    staleTime: 15_000,
  });
}
