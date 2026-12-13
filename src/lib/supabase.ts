import { createClient } from '@supabase/supabase-js';
import type { DesignInput } from '../core/types';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** null when the env vars are missing: the app then runs without cloud saves. */
export const supabase = url && key ? createClient(url, key) : null;

/** One saved design. `input` is validated with `sanitizeDesignInput` (app/store) before it is used. */
export interface DesignRow {
  id: string;
  name: string;
  input: DesignInput;
  updated_at: string;
}
