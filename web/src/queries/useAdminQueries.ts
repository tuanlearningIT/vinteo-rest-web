import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { opsApi } from '@/services';
import type {
  AddressEntry,
  AddressGroup,
  CdrRecord,
  RecordingConversionFormat,
  RecordingConversionItem,
  RecordingConversionsPayload,
  RecordingItem,
  ScheduleItem,
  TemplateItem,
  VinteoAccountGroupItem,
  VinteoAccountItem,
  VinteoAddressBookItem,
  VinteoScheduleItem,
  VinteoUserItem,
} from '@/types/vinteo';
import { queryKeys } from './queryKeys';

function extractRecordings(res: unknown): RecordingItem[] {
  if (Array.isArray(res)) return res as RecordingItem[];
  if (res && typeof res === 'object') {
    const o = res as Record<string, unknown>;
    if (Array.isArray(o.records)) return o.records as RecordingItem[];
    if (Array.isArray(o.items)) return o.items as RecordingItem[];
    if (Array.isArray(o.data)) return o.data as RecordingItem[];
    if (o.data && typeof o.data === 'object' && Array.isArray((o.data as Record<string, unknown>).records)) {
      return (o.data as Record<string, unknown>).records as RecordingItem[];
    }
  }
  return [];
}

function extractCdr(res: unknown): CdrRecord[] {
  if (Array.isArray(res)) return res as CdrRecord[];
  if (res && typeof res === 'object') {
    const o = res as Record<string, unknown>;
    if (Array.isArray(o.list)) return o.list as CdrRecord[];
    if (Array.isArray(o.records)) return o.records as CdrRecord[];
    if (Array.isArray(o.data)) return o.data as CdrRecord[];
  }
  return [];
}

// --- Users (Console & MCU) ---
export function useUsersQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.users,
    queryFn: () => opsApi.users(),
    enabled,
  });
}

export function useCreateUserMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (u: { username: string; displayName?: string; role: string; password: string }) =>
      opsApi.createUser(u),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.users }),
  });
}

export function useUpdateUserMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) => opsApi.updateUser(id, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.users }),
  });
}

export function useDeleteUserMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.deleteUser(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.users }),
  });
}

export function useMcuUsersQuery(mcu: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.mcuUsers(mcu),
    queryFn: async () => {
      const list = await opsApi.mcuUsers(mcu);
      return Array.isArray(list) ? list : [];
    },
    enabled: enabled && !!mcu,
  });
}

export function useCreateMcuUserMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<VinteoUserItem> & { password?: string }) => opsApi.createMcuUser(mcu, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.mcuUsers(mcu) }),
  });
}

export function useUpdateMcuUserMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<VinteoUserItem> & { password?: string } }) =>
      opsApi.updateMcuUser(mcu, id, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.mcuUsers(mcu) }),
  });
}

export function useDeleteMcuUserMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.deleteMcuUser(mcu, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.mcuUsers(mcu) }),
  });
}

// --- Shared Addressbook & MCU Accounts / Groups / Contacts ---
export function useAddressbookQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.addressbook,
    queryFn: () => opsApi.addressbook(),
    enabled,
  });
}

export function useSaveAddressGroupMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (g: Partial<AddressGroup>) => opsApi.saveAddressGroup(g),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.addressbook }),
  });
}

export function useDeleteAddressGroupMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.deleteAddressGroup(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.addressbook }),
  });
}

export function useSaveAddressEntryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (entry: Partial<AddressEntry>) => opsApi.saveAddressEntry(entry),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.addressbook }),
  });
}

export function useDeleteAddressEntryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.deleteAddressEntry(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.addressbook }),
  });
}

export function useMcuAccountsQuery(mcu: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.mcuAccounts(mcu),
    queryFn: async () => {
      const list = await opsApi.mcuAccounts(mcu);
      return Array.isArray(list) ? list : [];
    },
    enabled: enabled && !!mcu,
  });
}

export function useSaveMcuAccountMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ editNumber, body }: { editNumber?: string | null; body: Partial<VinteoAccountItem> }) =>
      editNumber ? opsApi.updateMcuAccount(mcu, editNumber, body) : opsApi.createMcuAccount(mcu, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.mcuAccounts(mcu) }),
  });
}

export function useDeleteMcuAccountsMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (numbers: string[]) => opsApi.deleteMcuAccounts(mcu, numbers),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.mcuAccounts(mcu) }),
  });
}

export function useMcuAccountGroupsQuery(mcu: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.mcuAccountGroups(mcu),
    queryFn: async () => {
      const list = await opsApi.mcuAccountGroups(mcu);
      return Array.isArray(list) ? list : [];
    },
    enabled: enabled && !!mcu,
  });
}

export function useSaveMcuAccountGroupMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ editId, body }: { editId?: string | null; body: Partial<VinteoAccountGroupItem> }) =>
      editId ? opsApi.updateMcuAccountGroup(mcu, editId, body) : opsApi.createMcuAccountGroup(mcu, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.mcuAccountGroups(mcu) }),
  });
}

export function useDeleteMcuAccountGroupMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.deleteMcuAccountGroup(mcu, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.mcuAccountGroups(mcu) }),
  });
}

export function useMcuAddressBookQuery(mcu: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.mcuAddressBook(mcu),
    queryFn: async () => {
      const list = await opsApi.mcuAddressBook(mcu);
      return Array.isArray(list) ? list : [];
    },
    enabled: enabled && !!mcu,
  });
}

export function useSaveMcuAddressBookContactMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ editId, body }: { editId?: string | null; body: Partial<VinteoAddressBookItem> }) =>
      editId ? opsApi.updateMcuAddressBookContact(mcu, editId, body) : opsApi.createMcuAddressBookContact(mcu, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.mcuAddressBook(mcu) }),
  });
}

export function useDeleteMcuAddressBookContactMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.deleteMcuAddressBookContact(mcu, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.mcuAddressBook(mcu) }),
  });
}

// --- Templates ---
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

// --- Schedules (Console & MCU) ---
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

export function useRunScheduleNowMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.runScheduleNow(id),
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

export function useMcuSchedulesQuery(mcu: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.mcuSchedules(mcu),
    queryFn: async () => {
      const items = await opsApi.mcuSchedules(mcu);
      return Array.isArray(items) ? items : [];
    },
    enabled: enabled && !!mcu,
  });
}

export function useSaveMcuScheduleMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      editing,
      payload,
    }: {
      editing?: VinteoScheduleItem | null;
      payload: Partial<VinteoScheduleItem>;
    }) =>
      editing
        ? opsApi.updateMcuSchedule(mcu, editing.conference, editing.id, payload)
        : opsApi.createMcuSchedule(mcu, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.mcuSchedules(mcu) }),
  });
}

export function useScheduleTempConfMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => opsApi.scheduleTempConference(mcu, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.mcuSchedules(mcu) }),
  });
}

export function useDeleteMcuSchedulesMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ ids, conference }: { ids: string[]; conference?: string }) =>
      opsApi.deleteMcuSchedules(mcu, ids, conference),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.mcuSchedules(mcu) }),
  });
}

// --- Audit & Logs ---
export function useAuditQuery(limit = 200, search = '', enabled = true) {
  return useQuery({
    queryKey: queryKeys.audit(limit, search),
    queryFn: () => opsApi.audit(limit, search),
    enabled,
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

// --- Recordings ---
export function useRecordingsQuery(mcu: string, q: Record<string, string>, enabled = true) {
  return useQuery({
    queryKey: queryKeys.recordings(mcu, q),
    queryFn: async () => extractRecordings(await opsApi.recordings(mcu, q)),
    enabled: enabled && !!mcu,
  });
}

export function useDeleteRecordingMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.deleteRecording(mcu, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.recordingsRoot(mcu) }),
  });
}

export function useBulkDeleteRecordingsMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => opsApi.bulkDeleteRecordings(mcu, ids),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.recordingsRoot(mcu) }),
  });
}

export function isRecordingConversionPending(c: RecordingConversionItem): boolean {
  if (c.downloadLink && String(c.downloadLink).trim() !== '') return false;
  const rawStatus = String(c.status ?? '').toLowerCase();
  if (rawStatus === 'error' || rawStatus === 'failed' || rawStatus === 'done' || rawStatus === 'completed') {
    return false;
  }
  const numStatus = typeof c.status === 'number' ? c.status : Number(c.status);
  if (Number.isFinite(numStatus) && numStatus < 0) return false;
  return true;
}

export function useRecordingConversionsQuery(mcu: string, id: string | null) {
  return useQuery<RecordingConversionsPayload>({
    queryKey: queryKeys.recordingConversions(mcu, id || ''),
    queryFn: async () => {
      const res = await opsApi.listRecordingConversions(mcu, id!);
      if (Array.isArray(res)) {
        return { conversions: res as RecordingConversionItem[], availableFormats: [] as RecordingConversionFormat[] };
      }
      if (res && typeof res === 'object') {
        const conversions = Array.isArray(res.conversions) ? res.conversions : [];
        const availableFormats = Array.isArray(res.availableFormats) ? res.availableFormats : [];
        return { conversions, availableFormats };
      }
      return { conversions: [], availableFormats: [] };
    },
    enabled: !!mcu && !!id,
    retry: false,
    refetchInterval: (query) => {
      const list = query.state.data?.conversions;
      if (!list?.length) return false;
      return list.some(isRecordingConversionPending) ? 2500 : false;
    },
  });
}

export function useCreateRecordingConversionMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, format }: { id: string; format: string }) =>
      opsApi.createRecordingConversion(mcu, id, { format }),
    onSuccess: (_, { id }) => qc.invalidateQueries({ queryKey: queryKeys.recordingConversions(mcu, id) }),
  });
}

export function useDeleteRecordingConversionMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ conversionId }: { recordingId: string; conversionId: string }) =>
      opsApi.deleteRecordingConversion(mcu, conversionId),
    onSuccess: (_, { recordingId }) => qc.invalidateQueries({ queryKey: queryKeys.recordingConversions(mcu, recordingId) }),
  });
}

export function useRecordingProtocolsQuery(mcu: string, id: string | null) {
  return useQuery({
    queryKey: queryKeys.recordingProtocols(mcu, id || ''),
    queryFn: async () => {
      const list = await opsApi.listRecordingProtocols(mcu, id!);
      return Array.isArray(list) ? list : [];
    },
    enabled: !!mcu && !!id,
    retry: false,
  });
}

// --- CDR & Reports ---
export function useCdrQuery(mcu: string, q: Record<string, string>, enabled = true) {
  return useQuery({
    queryKey: queryKeys.cdr(mcu, q),
    queryFn: async () => extractCdr(await opsApi.cdr(mcu, q)),
    enabled: enabled && !!mcu,
  });
}

export function useCdrReportsQuery(mcu: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.cdrReports(mcu),
    queryFn: async () => {
      const list = await opsApi.listCdrReports(mcu);
      return Array.isArray(list) ? list : [];
    },
    enabled: enabled && !!mcu,
  });
}

export function useCreateCdrReportMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => opsApi.createCdrReport(mcu, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.cdrReports(mcu) }),
  });
}

export function useDeleteCdrReportMutation(mcu: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => opsApi.deleteCdrReport(mcu, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.cdrReports(mcu) }),
  });
}
