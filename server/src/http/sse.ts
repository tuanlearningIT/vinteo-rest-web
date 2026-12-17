// Server-Sent Events hub: pushes MCU state to every open console.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface SseClient {
  id: string;
  userId: string | null;
  res: ServerResponse;
  watch: string | null;
  perms: Set<string>;
  hasPerm: (perm: string) => boolean;
}

export function createSseHub({
  onWatchChange = () => {},
  onClientConnect,
  pingMs = 25_000,
}: {
  onWatchChange?: () => void;
  onClientConnect?: (client: SseClient) => void;
  pingMs?: number;
} = {}) {
  const clients = new Map<string, SseClient>();

  function removeClient(id: string) {
    if (clients.delete(id)) onWatchChange();
  }

  function safeWrite(c: SseClient, chunk: string): void {
    if (c.res.destroyed || c.res.writableEnded) {
      removeClient(c.id);
      return;
    }
    try {
      c.res.write(chunk);
    } catch {
      removeClient(c.id);
    }
  }

  const ping = setInterval(() => {
    for (const c of [...clients.values()]) safeWrite(c, ': ping\n\n');
  }, pingMs);
  ping.unref?.();

  return {
    get size() { return clients.size; },
    watched(): Set<string> {
      return new Set([...clients.values()].map((c) => c.watch).filter((w): w is string => !!w));
    },
    connect(
      req: IncomingMessage,
      res: ServerResponse,
      query: Record<string, string>,
      perms: readonly string[] = [],
      userId: string | null = null
    ): string {
      const id = randomUUID();
      const permSet = new Set(perms);
      const hasPerm = (p: string) => permSet.has(p);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
        'X-Content-Type-Options': 'nosniff',
      });
      const canConsole = hasPerm('console');
      const watch = canConsole && query.watch && /^[^:]+:[^:]+$/.test(query.watch) ? query.watch : null;
      const client: SseClient = { id, userId, res, watch, perms: permSet, hasPerm };
      clients.set(id, client);
      res.on('close', () => removeClient(id));
      res.on('error', () => removeClient(id));
      req.on('aborted', () => removeClient(id));
      safeWrite(client, `retry: 3000\nevent: hello\ndata: ${JSON.stringify({ id })}\n\n`);
      onClientConnect?.(client);
      onWatchChange();
      return id;
    },
    send(event: string, data: unknown, filter?: (c: SseClient) => boolean): void {
      const recipients = filter ? [...clients.values()].filter(filter) : [...clients.values()];
      if (recipients.length === 0) return;
      const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
      for (const c of recipients) safeWrite(c, frame);
    },
    sendTo(clientId: string, event: string, data: unknown): void {
      const c = clients.get(clientId);
      if (!c) return;
      safeWrite(c, `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    closeForUser(userId: string | null | undefined): void {
      if (!userId) return;
      for (const c of [...clients.values()]) {
        if (c.userId === userId) {
          removeClient(c.id);
          try { c.res.end(); } catch { /* ignore */ }
        }
      }
    },
    close(): void {
      clearInterval(ping);
      for (const c of [...clients.values()]) {
        try { c.res.end(); } catch { /* ignore */ }
      }
      clients.clear();
    },
  };
}
