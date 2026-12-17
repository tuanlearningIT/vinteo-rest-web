import type { AuthService } from '../../application/authService.ts';
import type { AuditService } from '../../application/auditService.ts';
import type { McuHub } from '../../services/mcuHub.ts';
import type { AuthedRequest } from '../../types/server.ts';
import { HttpError } from '../router.ts';

export interface ApiDeps {
  hub: McuHub;
  store: any;
  sse: any;
  userOf: (req: AuthedRequest) => string | null;
  jsonStore: any;
  userStore: any;
  hashPassword: (plain: string) => Promise<string>;
  verifyPassword: (plain: string, stored: string) => boolean | Promise<boolean>;
  authService: AuthService;
  auditService: AuditService;
  scheduler: { runNow: (id: string) => Promise<{ ok: boolean; message?: string }> };
  allowPrivateWebhooks?: boolean;
}

export function mcuOf(hub: McuHub, params: Record<string, string>) {
  try {
    return hub.get(params.mcu);
  } catch (e: any) {
    throw new HttpError(404, e.message);
  }
}

export function vinteoReq(adapter: any, method: string, reqPath: string, body?: any) {
  if (adapter.client?.request) {
    return adapter.client.request(method, reqPath, { body }).then((x: any) => x.data);
  }
  throw new HttpError(501, 'Adapter chưa hỗ trợ gọi API mở rộng');
}
