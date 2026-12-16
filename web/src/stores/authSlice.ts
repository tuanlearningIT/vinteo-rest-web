import { DEFAULT_BRANDING } from '@contracts/constants';
import type { AuthSlice, OpsSliceCreator } from './types';

export const createAuthSlice: OpsSliceCreator<AuthSlice> = (set, get) => ({
  booting: true,
  authEnabled: true,
  user: null,
  branding: { ...DEFAULT_BRANDING },

  setBooting: (booting) => set({ booting }),
  setAuthConfig: (authEnabled, branding) => set({ authEnabled, branding }),
  setUser: (user) => set({ user }),
  setBranding: (branding) => set({ branding }),
  hasPerm: (perm) => {
    const user = get().user;
    if (!user) return false;
    return Array.isArray(user.perms) && user.perms.includes(perm);
  },
});
