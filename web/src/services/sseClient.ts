// SSE Client for /api/events?watch=<mcu>:<conf>
import type {
  ConferenceDetail,
  ConferenceGroupNode,
  ConferenceLayout,
  ConferenceSummary,
  McuStatus,
  ParticipantInfo,
  SseConferenceDeltaEvent,
} from '@/types/vinteo';

export interface SseConferencesEvent {
  mcu: string;
  items: ConferenceSummary[];
}

export interface SseConferenceEvent {
  id?: string;
  mcu: string;
  conf: string;
  seq?: number;
  conference?: ConferenceSummary;
  participants?: ParticipantInfo[];
  layout?: ConferenceLayout | null;
  detail?: ConferenceDetail;
}

export type { SseConferenceDeltaEvent };

export interface SseMcuStatusEvent {
  mcu: string;
  status: McuStatus;
}

export interface SseMcuErrorEvent {
  mcu: string;
  conf?: string;
  message?: string;
  error?: string;
}

export interface SseHandlers {
  conferences?: (data: SseConferencesEvent) => void;
  conference?: (data: SseConferenceEvent) => void;
  conferenceDelta?: (data: SseConferenceDeltaEvent) => void;
  mcuStatus?: (data: SseMcuStatusEvent) => void;
  audit?: (data: unknown) => void;
  groups?: (data: ConferenceGroupNode[]) => void;
  mcuEvent?: (data: unknown) => void;
  mcuError?: (data: SseMcuErrorEvent) => void;
  online?: (ok: boolean) => void;
}

export function openEvents(watch: string | null, handlers: SseHandlers): () => void {
  const url = `/api/events${watch ? `?watch=${encodeURIComponent(watch)}` : ''}`;
  const es = new EventSource(url);
  const events: Array<keyof Omit<SseHandlers, 'online'>> = [
    'conferences',
    'conference',
    'conferenceDelta',
    'mcuStatus',
    'audit',
    'groups',
    'mcuEvent',
    'mcuError',
  ];
  for (const ev of events) {
    es.addEventListener(ev, (msg: MessageEvent) => {
      try {
        const parsed = JSON.parse(msg.data);
        (handlers[ev] as ((d: unknown) => void) | undefined)?.(parsed);
      } catch {
        /* ignore malformed frame */
      }
    });
  }
  es.onopen = () => handlers.online?.(true);
  es.onerror = () => handlers.online?.(false);
  return () => es.close();
}
