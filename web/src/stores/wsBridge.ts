import type { ConferenceDetail, ConferenceSummary, McuInfo } from '@/types/vinteo';
import { useOpsStore } from './useOpsStore';

let ws: WebSocket | null = null;
let es: EventSource | null = null;
let reconnectTimer: number | null = null;
let currentWatch: string | null = null;

function handleRealtimeEvent(event: string, data: Record<string, unknown> | unknown[]) {
  const store = useOpsStore.getState();
  const obj = !Array.isArray(data) && data && typeof data === 'object' ? data : null;
  switch (event) {
    case 'mcus':
    case 'mcu.list':
      if (Array.isArray(data)) store.setMcus(data as McuInfo[]);
      break;
    case 'conferences':
      if (obj?.mcu && Array.isArray(obj?.items)) {
        store.setConfsForMcu(String(obj.mcu), obj.items as ConferenceSummary[]);
      }
      break;
    case 'conference':
    case 'conference.detail':
      if (obj?.mcu && obj?.conf && obj?.detail) {
        store.setDetail(String(obj.mcu), String(obj.conf), obj.detail as ConferenceDetail);
      }
      break;
    case 'alert':
      if (obj?.text) {
        const lvl = obj.level === 'warn' || obj.level === 'error' ? obj.level : 'info';
        store.pushAlert(lvl, String(obj.text));
      }
      break;
    default:
      break;
  }
}

export function setRealtimeWatch(mcu: string, confId: string) {
  const next = mcu && confId ? `${mcu}:${confId}` : null;
  if (next === currentWatch) return;
  currentWatch = next;
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'watch', watch: next }));
    return;
  }
  // If using SSE fallback, reconnect with updated watch query
  if (es) {
    startSseFallback();
  }
}

function startSseFallback() {
  if (es) {
    es.close();
    es = null;
  }
  const store = useOpsStore.getState();
  const qs = currentWatch ? `?watch=${encodeURIComponent(currentWatch)}` : '';
  es = new EventSource(`/api/events${qs}`);
  es.onopen = () => store.setWsStatus('connected');
  es.onerror = () => store.setWsStatus('disconnected');
  for (const ev of ['mcus', 'conferences', 'conference', 'conference.detail', 'alert']) {
    es.addEventListener(ev, (msg) => {
      try {
        handleRealtimeEvent(ev, JSON.parse((msg as MessageEvent).data));
      } catch {
        /* ignore */
      }
    });
  }
}

export function connectRealtimeBridge() {
  if (typeof window === 'undefined') return;
  if (reconnectTimer) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

  const store = useOpsStore.getState();
  store.setWsStatus('connecting');

  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const qs = currentWatch ? `?watch=${encodeURIComponent(currentWatch)}` : '';
  try {
    ws = new WebSocket(`${proto}//${window.location.host}/ws${qs}`);
    ws.onopen = () => {
      useOpsStore.getState().setWsStatus('connected');
      if (es) {
        es.close();
        es = null;
      }
    };
    ws.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(String(msg.data));
        if (parsed?.event) handleRealtimeEvent(parsed.event, parsed.data);
      } catch {
        /* ignore */
      }
    };
    ws.onerror = () => {
      startSseFallback();
    };
    ws.onclose = () => {
      ws = null;
      useOpsStore.getState().setWsStatus('disconnected');
      if (!reconnectTimer) {
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;
          connectRealtimeBridge();
        }, 4000);
      }
    };
  } catch {
    startSseFallback();
  }
}

export function disconnectRealtimeBridge() {
  if (reconnectTimer) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (ws) {
    ws.close();
    ws = null;
  }
  if (es) {
    es.close();
    es = null;
  }
  useOpsStore.getState().setWsStatus('disconnected');
}
