import { create } from 'zustand';
import { createAuthSlice } from './authSlice';
import { createClusterSlice } from './clusterSlice';
import { createRoomTabsSlice } from './roomTabsSlice';
import type { OpsStoreState } from './types';
import { createUiSlice } from './uiSlice';

export const useOpsStore = create<OpsStoreState>()((...a) => ({
  ...createAuthSlice(...a),
  ...createClusterSlice(...a),
  ...createRoomTabsSlice(...a),
  ...createUiSlice(...a),
}));
