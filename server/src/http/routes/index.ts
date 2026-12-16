import type { ApiRouter } from '../router.ts';
import { registerAdminRoutes } from './adminRoutes.ts';
import { registerAuthRoutes } from './authRoutes.ts';
import { registerBrandingRoutes } from './brandingRoutes.ts';
import { registerConferenceRoutes } from './conferenceRoutes.ts';
import { registerGroupRoutes } from './groupRoutes.ts';
import { registerMcuRoutes } from './mcuRoutes.ts';
import { registerSystemRoutes } from './systemRoutes.ts';
import type { ApiDeps } from './types.ts';
import { registerUserRoutes } from './userRoutes.ts';

export type { ApiDeps } from './types.ts';

export function registerApi(router: ApiRouter, deps: ApiDeps) {
  registerAuthRoutes(router, deps);
  registerUserRoutes(router, deps);
  registerMcuRoutes(router, deps);
  registerConferenceRoutes(router, deps);
  registerGroupRoutes(router, deps);
  registerAdminRoutes(router, deps);
  registerBrandingRoutes(router, deps);
  registerSystemRoutes(router, deps);
}
