import type { OpsSliceCreator, RoomTabsSlice } from './types';

export const createRoomTabsSlice: OpsSliceCreator<RoomTabsSlice> = (set) => ({
  openTabs: [],
  activeConfId: '',
  displayMode: 'balanced',
  selectedParticipantIdsByConf: {},

  openRoom: (confId) =>
    set((s) => {
      const id = String(confId);
      const openTabs = s.openTabs.includes(id) ? s.openTabs : [...s.openTabs, id];
      return { openTabs, activeConfId: id };
    }),

  toggleRoom: (confId) =>
    set((s) => {
      const id = String(confId);
      if (s.activeConfId === id) {
        const nextTabs = s.openTabs.filter((t) => t !== id);
        return {
          openTabs: nextTabs,
          activeConfId: nextTabs[nextTabs.length - 1] || '',
        };
      }
      const openTabs = s.openTabs.includes(id) ? s.openTabs : [...s.openTabs, id];
      return { openTabs, activeConfId: id };
    }),

  closeRoom: (confId) =>
    set((s) => {
      const id = String(confId);
      const nextTabs = s.openTabs.filter((t) => t !== id);
      const activeConfId = s.activeConfId === id ? nextTabs[nextTabs.length - 1] || '' : s.activeConfId;
      return { openTabs: nextTabs, activeConfId };
    }),

  pruneTabs: (validIds) =>
    set((s) => {
      const nextTabs = s.openTabs.filter((id) => validIds.has(id));
      if (nextTabs.length === s.openTabs.length) return s;
      const activeConfId = nextTabs.includes(s.activeConfId) ? s.activeConfId : nextTabs[0] || '';
      return { openTabs: nextTabs, activeConfId };
    }),

  resetTabs: () => set({ openTabs: [], activeConfId: '', selectedParticipantIdsByConf: {} }),
  setDisplayMode: (displayMode) => set({ displayMode }),
  setSelectedParticipants: (confId, ids) =>
    set((s) => ({
      selectedParticipantIdsByConf: { ...s.selectedParticipantIdsByConf, [confId]: ids },
    })),
});
