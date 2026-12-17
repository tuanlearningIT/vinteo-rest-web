import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useConferencesForMcu,
  useOpsAlerts,
  useOpsDirectory,
  useOpsInfra,
} from '@/context';
import { useSchedulesQuery } from '@/queries/useSchedulesQuery';
import {
  computeLiveRoomStatus,
  DYNAMIC_POOL_VMR_ID,
  INITIAL_ENDPOINT_RESOURCES,
  INITIAL_VMR_RESOURCES,
  pexipSchedulerApi,
} from '@/services/pexipSchedulerApi';
import type {
  CalendarFilterState,
  CalendarSettings,
  EndpointResource,
  PexipMeetingEvent,
  VmrResource,
} from '@/types/pexipCalendar';
import { getErrorMessage } from '@/utils/formatters';
import { useCalendarEventViews } from './useCalendarEventViews';
import { useMeetingMutations } from './useMeetingMutations';

export function usePexipMeetings(rangeStartMs: number, rangeEndMs: number) {
  const { t } = useTranslation();
  const { online } = useOpsAlerts();
  const { selectedMcu } = useOpsInfra();
  const { directory, sharedAb } = useOpsDirectory();
  const conferences = useConferencesForMcu(selectedMcu);
  const schedulesQuery = useSchedulesQuery(online);

  const addressEntries = sharedAb?.entries ?? [];

  const [events, setEvents] = useState<PexipMeetingEvent[]>([]);
  const [vmrs, setVmrs] = useState<VmrResource[]>(INITIAL_VMR_RESOURCES);
  const [endpoints, setEndpoints] = useState<EndpointResource[]>(INITIAL_ENDPOINT_RESOURCES);
  const [systemLocations, setSystemLocations] = useState<string[]>(['Default']);
  const [settings, setSettingsState] = useState<CalendarSettings>(() => pexipSchedulerApi.loadSettings());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [showHolidays, setShowHolidays] = useState<boolean>(true);
  const [toast, setToast] = useState<{ tone: 'info' | 'error' | 'success'; text: string } | null>(null);

  const mountedRef = useRef(true);
  const settingsRef = useRef<CalendarSettings>(settings);
  const initializedVmrFiltersRef = useRef(false);
  const initializedEpFiltersRef = useRef(false);
  const knownVmrIdsRef = useRef<Set<string>>(new Set());
  const knownEpIdsRef = useRef<Set<string>>(new Set());
  const metaLoadedRef = useRef(false);
  const latestSchedulesRef = useRef(schedulesQuery.data);
  const latestMetaRef = useRef<{
    vmrs: VmrResource[];
    endpoints: EndpointResource[];
  }>({
    vmrs: INITIAL_VMR_RESOURCES,
    endpoints: INITIAL_ENDPOINT_RESOURCES,
  });

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    latestSchedulesRef.current = schedulesQuery.data;
  }, [schedulesQuery.data]);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const [filters, setFilters] = useState<CalendarFilterState>({
    searchQuery: '',
    statusFilter: 'all',
    vmrFilterId: 'all',
    dateFrom: '',
    dateTo: '',
    visibleVmrIds: INITIAL_VMR_RESOURCES.map((v) => v.id),
    visibleEndpointIds: [],
  });

  const showToast = useCallback((tone: 'info' | 'error' | 'success', text: string) => {
    setToast({ tone, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    let alive = true;
    metaLoadedRef.current = false;
    void pexipSchedulerApi
      .loadSnapshot({
        backendOnline: online,
        mcuId: selectedMcu || 'vinteo-1',
        addressEntries,
        directory,
        conferences,
        schedules: schedulesQuery.data ?? [],
      })
      .then((snap) => {
        if (!alive) return;
        latestMetaRef.current = {
          vmrs: snap.vmrs,
          endpoints: snap.endpoints,
        };
        metaLoadedRef.current = true;
        setVmrs(snap.vmrs);
        setEndpoints(snap.endpoints);
        setSystemLocations(snap.systemLocations);

        const freshSchedules = latestSchedulesRef.current;
        if (freshSchedules !== undefined || !online) {
          setEvents(
            online
              ? pexipSchedulerApi.mapSchedulesToEvents(freshSchedules ?? [], snap.vmrs, snap.endpoints)
              : snap.events
          );
        }

        const nextVmrIds = snap.vmrs.map((v) => v.id);
        const nextEpIds = snap.endpoints.map((e) => e.id);
        const nextVmrSet = new Set(nextVmrIds);
        const nextEpSet = new Set(nextEpIds);

        setFilters((prev) => {
          let visibleVmrIds: string[];
          if (!initializedVmrFiltersRef.current) {
            visibleVmrIds = nextVmrIds;
            initializedVmrFiltersRef.current = true;
          } else {
            const retained = prev.visibleVmrIds.filter((id) => nextVmrSet.has(id));
            const newlyAdded = nextVmrIds.filter((id) => !knownVmrIdsRef.current.has(id));
            visibleVmrIds = Array.from(new Set([...retained, ...newlyAdded]));
          }

          let visibleEndpointIds: string[];
          if (!initializedEpFiltersRef.current && nextEpIds.length > 0) {
            visibleEndpointIds = nextEpIds;
            initializedEpFiltersRef.current = true;
          } else {
            const retained = prev.visibleEndpointIds.filter((id) => nextEpSet.has(id));
            const newlyAdded = nextEpIds.filter((id) => !knownEpIdsRef.current.has(id));
            visibleEndpointIds = Array.from(new Set([...retained, ...newlyAdded]));
          }

          knownVmrIdsRef.current = nextVmrSet;
          knownEpIdsRef.current = nextEpSet;
          return { ...prev, visibleVmrIds, visibleEndpointIds };
        });
      })
      .catch((err: unknown) => {
        if (alive) showToast('error', t('calendar.toasts.loadFailed', { err: getErrorMessage(err) }));
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressEntries, conferences, directory, online, selectedMcu, showToast, t]);

  useEffect(() => {
    if (!online || !metaLoadedRef.current || schedulesQuery.data === undefined) return;
    const { vmrs: curVmrs, endpoints: curEndpoints } = latestMetaRef.current;
    setEvents(pexipSchedulerApi.mapSchedulesToEvents(schedulesQuery.data, curVmrs, curEndpoints));
  }, [online, schedulesQuery.data, schedulesQuery.dataUpdatedAt]);

  const syncedVmrs = useMemo(() => {
    const dynamicName = t('calendar.schedulerApi.dynamicPoolName');
    const dynamicDesc = t('calendar.schedulerApi.dynamicPoolDesc');
    return vmrs.map((v) => {
      if (v.id === DYNAMIC_POOL_VMR_ID || v.type === 'dynamic_pool') {
        return { ...v, name: dynamicName, description: dynamicDesc };
      }
      if (!online) return v;
      const live = conferences.find((c) => String(c.id) === v.id || String(c.number || c.id) === v.alias);
      if (!live) return v;
      const nextStatus: VmrResource['liveStatus'] = live.active ? 'live' : 'idle';
      const nextCount = live.onlineCount ?? live.participantsOnline ?? 0;
      if (v.liveStatus === nextStatus && v.activeParticipants === nextCount) return v;
      return { ...v, liveStatus: nextStatus, activeParticipants: nextCount };
    });
  }, [conferences, online, t, vmrs]);

  useEffect(() => {
    const clockTimer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setNowMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(clockTimer);
  }, []);

  const updateSettings = useCallback((patch: Partial<CalendarSettings>) => {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    setSettingsState(next);
    pexipSchedulerApi.saveSettings(next);
  }, []);

  const { expandedEvents, liveVmrs, visibleEvents, validateConflicts } = useCalendarEventViews({
    events,
    vmrs: syncedVmrs,
    endpoints,
    filters,
    settings,
    nowMs,
    rangeStartMs,
    rangeEndMs,
    showHolidays,
  });

  const liveEvents = useMemo(
    () =>
      visibleEvents.map((ev) => ({
        ...ev,
        ...computeLiveRoomStatus(ev, conferences, nowMs),
      })),
    [conferences, nowMs, visibleEvents]
  );

  const mutations = useMeetingMutations({
    backendOnline: online,
    mountedRef,
    events,
    setEvents,
    vmrs: syncedVmrs,
    endpoints,
    bufferMinutes: settings.bufferMinutes,
    validateConflicts,
    showToast,
  });

  const toggleVmrVisibility = useCallback((vmrId: string) => {
    setFilters((prev) => ({
      ...prev,
      visibleVmrIds: prev.visibleVmrIds.includes(vmrId)
        ? prev.visibleVmrIds.filter((id) => id !== vmrId)
        : [...prev.visibleVmrIds, vmrId],
    }));
  }, []);

  const soloVmr = useCallback((vmrId: string) => {
    setFilters((prev) => ({ ...prev, visibleVmrIds: [vmrId], visibleEndpointIds: [] }));
  }, []);

  const toggleEndpointVisibility = useCallback((epId: string) => {
    setFilters((prev) => ({
      ...prev,
      visibleEndpointIds: prev.visibleEndpointIds.includes(epId)
        ? prev.visibleEndpointIds.filter((id) => id !== epId)
        : [...prev.visibleEndpointIds, epId],
    }));
  }, []);

  const updateVmrResource = useCallback((vmrId: string, patch: Partial<VmrResource>) => {
    pexipSchedulerApi.saveVmrPreference(vmrId, patch);
    setVmrs((prev) => prev.map((v) => (v.id === vmrId ? { ...v, ...patch } : v)));
  }, []);

  const toggleHolidays = useCallback(() => setShowHolidays((v) => !v), []);

  return {
    events,
    expandedEvents,
    visibleEvents: liveEvents,
    vmrs: liveVmrs,
    endpoints,
    systemLocations,
    settings,
    filters,
    nowMs,
    showHolidays,
    toggleHolidays,
    toast,
    setToast,
    setFilters,
    updateSettings,
    validateConflicts,
    ...mutations,
    toggleVmrVisibility,
    soloVmr,
    toggleEndpointVisibility,
    updateVmrResource,
  };
}
