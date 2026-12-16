import type { ClusterSlice, OpsSliceCreator } from './types';

export const roomKey = (mcu: string, confId: string) => `${mcu}:${confId}`;

export const createClusterSlice: OpsSliceCreator<ClusterSlice> = (set) => ({
  wsStatus: 'disconnected',
  mcus: [],
  selectedMcu: '',
  confsByMcu: {},
  detailsByKey: {},
  systemStatusByMcu: {},
  licenseByMcu: {},
  directory: [],
  groups: [],
  sharedAb: { groups: [], entries: [] },
  templates: [],
  alerts: [],
  unreadAlerts: 0,
  busy: false,

  setWsStatus: (wsStatus) => set({ wsStatus }),
  setMcus: (mcus) =>
    set((s) => {
      const hasSelected = mcus.some((m) => m.id === s.selectedMcu);
      return {
        mcus,
        selectedMcu: hasSelected ? s.selectedMcu : mcus[0]?.id || '',
      };
    }),
  setSelectedMcu: (selectedMcu) => set({ selectedMcu }),
  setConfsForMcu: (mcu, confs) =>
    set((s) => ({
      confsByMcu: { ...s.confsByMcu, [mcu]: confs },
    })),
  setDetail: (mcu, confId, detail) =>
    set((s) => ({
      detailsByKey: { ...s.detailsByKey, [roomKey(mcu, confId)]: detail },
    })),
  patchDetail: (mcu, confId, updater) =>
    set((s) => {
      const k = roomKey(mcu, confId);
      const cur = s.detailsByKey[k];
      if (!cur) return s;
      return {
        detailsByKey: { ...s.detailsByKey, [k]: updater(cur) },
      };
    }),
  setSystemStatus: (mcu, status) =>
    set((s) => ({
      systemStatusByMcu: { ...s.systemStatusByMcu, [mcu]: status },
    })),
  setLicenseSummary: (mcu, lic) =>
    set((s) => ({
      licenseByMcu: { ...s.licenseByMcu, [mcu]: lic },
    })),
  setDirectory: (directory) => set({ directory }),
  setGroups: (groups) => set({ groups }),
  setSharedAb: (sharedAb) => set({ sharedAb }),
  setTemplates: (templates) => set({ templates }),
  pushAlert: (level, text) =>
    set((s) => ({
      alerts: [{ id: `al_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ts: Date.now(), level, text }, ...s.alerts].slice(0, 80),
      unreadAlerts: s.unreadAlerts + 1,
    })),
  markAlertsRead: () => set({ unreadAlerts: 0 }),
  clearAlerts: () => set({ alerts: [], unreadAlerts: 0 }),
  setBusy: (busy) => set({ busy }),
});
