// Production Meeting Scheduler for Vinteo MCU
import { MOSAICS, panelCount } from '../../../shared/mosaics.ts';
import type { ScheduleItem, TemplateItem } from '../types/server.ts';

export interface SchedulerStorePort {
  listTemplates: () => TemplateItem[];
  listSchedules: () => ScheduleItem[];
  upsertSchedule: (item: ScheduleItem) => Promise<ScheduleItem>;
}

export function createMeetingScheduler({
  hub,
  jsonStore,
  auditFn,
  logger = console,
}: {
  hub: any;
  jsonStore: SchedulerStorePort;
  auditFn?: (user: string, action: string, detail: unknown) => Promise<unknown>;
  logger?: Console;
}) {
  const busyIds = new Set<string>();
  const GRACE_MS = 15 * 60 * 1000;
  let ticking = false;

  const latestOf = (sch: ScheduleItem): ScheduleItem =>
    jsonStore.listSchedules().find((x) => x.id === sch.id) || sch;

  async function executeStart(sch: ScheduleItem): Promise<{ ok: boolean; message?: string }> {
    if (busyIds.has(sch.id)) return { ok: false, message: 'Lịch đang chạy' };
    busyIds.add(sch.id);
    try {
      const tpl = sch.templateId
        ? jsonStore.listTemplates().find((t) => t.id === sch.templateId)
        : null;

      const mcu = sch.mcu || tpl?.mcu;
      const conf = String(sch.conf || tpl?.conf || '');
      if (!mcu || !conf) throw new Error('Thiếu thông tin MCU hoặc phòng hội nghị');

      await jsonStore.upsertSchedule({ ...latestOf(sch), status: 'running', lastError: null, startedAt: Date.now() });

      await hub.act(
        { mcu, conf, action: 'schedule.start', detail: { id: sch.id, title: sch.title }, user: 'scheduler' },
        (a: any) => a.startConference(conf)
      );

      const targets = [
        ...(Array.isArray(tpl?.participants) ? tpl.participants : []),
        ...(Array.isArray(sch.participants) ? sch.participants : []),
      ];
      if (targets.length) {
        const numbers = targets.filter((t) => t.number).map((t) => String(t.number));
        const addresses = targets.filter((t) => !t.number && t.address);
        if (numbers.length) {
          await hub.act(
            { mcu, conf, action: 'schedule.invite', detail: { numbers }, user: 'scheduler' },
            async (a: any) => {
              await a.addParticipants(conf, numbers).catch(() => {});
              return a.dialOut(conf, numbers);
            }
          ).catch(() => {});
        }
        for (const t of addresses) {
          await hub.act(
            { mcu, conf, action: 'schedule.dial', detail: { address: t.address }, user: 'scheduler' },
            (a: any) => a.dialAddress(conf, String(t.address).trim(), { protocol: t.protocol === 'H323' ? 'H323' : 'SIP' })
          ).catch(() => {});
        }
      }

      const mosaic = sch.mosaic || tpl?.mosaic;
      const banner = sch.banner || tpl?.banner;
      const autoRecord = sch.autoRecord ?? tpl?.autoRecord ?? false;
      if (mosaic || banner || autoRecord) {
        await new Promise((r) => setTimeout(r, 2500));
        if (mosaic && MOSAICS[mosaic]) {
          await hub.act(
            { mcu, conf, action: 'schedule.mosaic', detail: { mosaic }, user: 'scheduler' },
            async (a: any) => {
              const cur = await a.getLayout(conf);
              const n = panelCount(mosaic);
              return a.setLayout(conf, { layout: mosaic, cells: (cur.cells || []).slice(0, n), lecturerFlags: cur.lecturerFlags });
            }
          ).catch(() => {});
        }
        if (banner) {
          await hub.act(
            { mcu, conf, action: 'schedule.banner', detail: { banner }, user: 'scheduler' },
            (a: any) => a.sendScreenMessage(conf, String(banner))
          ).catch(() => {});
        }
        if (autoRecord) {
          await hub.act(
            { mcu, conf, action: 'schedule.record', detail: { on: true }, user: 'scheduler' },
            (a: any) => a.setRecording(conf, true)
          ).catch(() => {});
        }
      }

      await auditFn?.('scheduler', 'schedule.executed', { id: sch.id, title: sch.title, mcu, conf });
      return { ok: true };
    } catch (err: any) {
      logger.warn?.(`[scheduler] ${sch.title}: ${err.message}`);
      await jsonStore.upsertSchedule({ ...latestOf(sch), status: 'error', lastError: err.message }).catch(() => {});
      return { ok: false, message: err.message };
    } finally {
      busyIds.delete(sch.id);
    }
  }

  async function executeEnd(sch: ScheduleItem): Promise<void> {
    if (busyIds.has(sch.id)) return;
    busyIds.add(sch.id);
    try {
      const mcu = sch.mcu;
      const conf = String(sch.conf || '');
      if (mcu && conf) {
        await hub.act(
          { mcu, conf, action: 'schedule.end', detail: { id: sch.id, title: sch.title }, user: 'scheduler' },
          (a: any) => a.stopConference(conf)
        ).catch(() => {});
      }
      await jsonStore.upsertSchedule({ ...latestOf(sch), status: 'completed', endedAt: Date.now() }).catch(() => {});
    } finally {
      busyIds.delete(sch.id);
    }
  }

  async function tick(): Promise<void> {
    if (ticking) return;
    ticking = true;
    try {
      const now = Date.now();
      for (const s of jsonStore.listSchedules()) {
        if (s.status === 'pending') {
          const t = new Date(s.startAt).getTime();
          if (!Number.isFinite(t)) continue;
          if (t <= now && now - t <= GRACE_MS) void executeStart(s);
          else if (now - t > GRACE_MS) {
            await jsonStore.upsertSchedule({ ...latestOf(s), status: 'missed' }).catch(() => {});
          }
        } else if (s.status === 'running' && s.endAt && s.autoEnd !== false) {
          const end = new Date(s.endAt).getTime();
          if (Number.isFinite(end) && end <= now) void executeEnd(s);
        }
      }
    } finally {
      ticking = false;
    }
  }

  const timer = setInterval(() => {
    tick().catch((err: any) => logger.warn?.(`[scheduler] tick error: ${err?.message || err}`));
  }, 15000);
  timer.unref?.();

  return {
    runNow: async (id: string) => {
      const sch = jsonStore.listSchedules().find((s) => s.id === id);
      if (!sch) throw new Error('Không tìm thấy lịch họp');
      return executeStart(sch);
    },
    stop: () => clearInterval(timer),
  };
}
