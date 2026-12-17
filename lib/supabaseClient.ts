/**
 * lib/supabaseClient.ts
 * Server-side only Supabase client (service role — never expose to browser).
 */
import { createClient } from '@supabase/supabase-js';

const supabaseUrl  = process.env.NEXT_PUBLIC_SUPABASE_URL  ?? '';
const supabaseKey  = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';

// Graceful no-op client when env vars are missing (demo / offline mode)
export const supabase = supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
    })
  : null;

export const supabaseAvailable = Boolean(supabase);
