import { viAdmin } from './admin';
import { viCalendar } from './calendar';
import { viCommon } from './common';

export const vi = {
  ...viCommon,
  admin: viAdmin,
  calendar: viCalendar,
};

export type AppDictionary = typeof vi;
