import type { DeepTranslationShape } from '../../types';
import type { AppDictionary } from '../vi';
import { enAdmin } from './admin';
import { enCalendar } from './calendar';
import { enCommon } from './common';

export const en: DeepTranslationShape<AppDictionary> = {
  ...enCommon,
  admin: enAdmin,
  calendar: enCalendar,
};
