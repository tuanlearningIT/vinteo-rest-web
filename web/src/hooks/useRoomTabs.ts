import { useCallback, useState } from 'react';

interface RoomTabsState {
  openTabs: string[];
  activeConfId: string;
}

export function useRoomTabs() {
  const [state, setState] = useState<RoomTabsState>({ openTabs: [], activeConfId: '' });

  const selectTab = useCallback((id: string) => {
    const key = String(id);
    setState((prev) => ({
      openTabs: prev.openTabs.includes(key) ? prev.openTabs : [...prev.openTabs, key],
      activeConfId: key,
    }));
  }, []);

  const closeTab = useCallback((id: string) => {
    const key = String(id);
    setState((prev) => {
      const next = prev.openTabs.filter((x) => x !== key);
      const nextActive = prev.activeConfId === key ? next[0] || '' : prev.activeConfId;
      return { openTabs: next, activeConfId: nextActive };
    });
  }, []);

  const ensureDefaultTab = useCallback((firstId: string) => {
    const key = String(firstId);
    setState((prev) => ({
      openTabs: prev.openTabs.includes(key) ? prev.openTabs : [key, ...prev.openTabs],
      activeConfId: prev.activeConfId || key,
    }));
  }, []);

  const pruneTabs = useCallback((validIds: Set<string>) => {
    setState((prev) => {
      if (prev.openTabs.length === 0) return prev;
      const next = prev.openTabs.filter((id) => validIds.has(id));
      if (next.length === prev.openTabs.length) return prev;
      const nextActive = validIds.has(prev.activeConfId) ? prev.activeConfId : next[0] || '';
      return { openTabs: next, activeConfId: nextActive };
    });
  }, []);

  const deselectTab = useCallback(() => {
    setState((prev) => (prev.activeConfId ? { ...prev, activeConfId: '' } : prev));
  }, []);

  const resetTabs = useCallback(() => {
    setState({ openTabs: [], activeConfId: '' });
  }, []);

  return {
    openTabs: state.openTabs,
    activeConfId: state.activeConfId,
    selectTab,
    closeTab,
    deselectTab,
    ensureDefaultTab,
    pruneTabs,
    resetTabs,
  };
}
