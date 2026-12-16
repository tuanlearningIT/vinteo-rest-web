// WebSocket hub: bi-directional real-time events + dynamic conference watch subscription.
import { randomUUID } from 'node:crypto';
import type http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { AuthUser } from '../../../shared/rbac.ts';

export interface WsClient {
  id: string;
  userId: string | null;
  ws: WebSocket;
  watch: string | null;
  perms: Set<string>;
  hasPerm: (perm: string) => boolean;
}

export function createWsHub({
  onWatchChange = () => {},
  resolveSession,
  pingMs = 25_000,
}: {
  onWatchChange?: () => void;
  resolveSession: (req: http.IncomingMessage) => Promise<AuthUser | null>;
  pingMs?: number;
}) {
  const clients = new Map<string, WsClient>();
  const wss = new WebSocketServer({ noServer: true });

  function removeClient(id: string) {
    if (clients.delete(id)) onWatchChange();
  }

  function safeSend(c: WsClient, payload: string) {
    if (c.ws.readyState !== WebSocket.OPEN) {
      if (c.ws.readyState === WebSocket.CLOSED || c.ws.readyState === WebSocket.CLOSING) {
        removeClient(c.id);
      }
      return;
    }
    try {
      c.ws.send(payload);
    } catch {
      removeClient(c.id);
    }
  }

  const ping = setInterval(() => {
    for (const c of [...clients.values()]) {
      if (c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.ping();
        } catch {
          removeClient(c.id);
        }
      }
    }
  }, pingMs);
  ping.unref?.();

  return {
    get size() {
      return clients.size;
    },
    watched(): Set<string> {
      return new Set([...clients.values()].map((c) => c.watch).filter((w): w is string => !!w));
    },
    attach(server: http.Server) {
      server.on('upgrade', async (req, socket, head) => {
        try {
          const url = new URL(req.url || '/', 'http://local');
          if (url.pathname !== '/ws') {
            socket.destroy();
            return;
          }
          const user = await resolveSession(req);
          if (!user) {
            socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
            socket.destroy();
            return;
          }
          wss.handleUpgrade(req, socket, head, (ws) => {
            const id = randomUUID();
            const perms = new Set<string>(user.perms || []);
            const hasPerm = (p: string) => perms.has(p);
            const qWatch = url.searchParams.get('watch');
            const watch = hasPerm('console') && qWatch && /^[^:]+:[^:]+$/.test(qWatch) ? qWatch : null;
            const client: WsClient = { id, userId: user.id ?? null, ws, watch, perms, hasPerm };
            clients.set(id, client);

            ws.on('message', (raw) => {
              try {
                const msg = JSON.parse(String(raw));
                if (msg && msg.type === 'watch' && hasPerm('console')) {
                  const next = typeof msg.watch === 'string' && /^[^:]+:[^:]+$/.test(msg.watch) ? msg.watch : null;
                  if (client.watch !== next) {
                    client.watch = next;
                    onWatchChange();
                  }
                }
              } catch {
                // ignore malformed client frame
              }
            });
            ws.on('close', () => removeClient(id));
            ws.on('error', () => removeClient(id));

            safeSend(client, JSON.stringify({ event: 'hello', data: { id } }));
            onWatchChange();
          });
        } catch {
          socket.destroy();
        }
      });
    },
    send(event: string, data: unknown, filter?: (c: WsClient) => boolean): void {
      const recipients = filter ? [...clients.values()].filter(filter) : [...clients.values()];
      if (recipients.length === 0) return;
      const frame = JSON.stringify({ event, data });
      for (const c of recipients) safeSend(c, frame);
    },
    closeForUser(userId: string | null | undefined): void {
      if (!userId) return;
      for (const c of [...clients.values()]) {
        if (c.userId === userId) {
          removeClient(c.id);
          try {
            c.ws.close(4001, 'Session closed');
          } catch {
            /* ignore */
          }
        }
      }
    },
    close(): void {
      clearInterval(ping);
      for (const c of [...clients.values()]) {
        try {
          c.ws.close(1001, 'Server shutting down');
        } catch {
          /* ignore */
        }
      }
      clients.clear();
      try {
        wss.close();
      } catch {
        /* ignore */
      }
    },
  };
}
