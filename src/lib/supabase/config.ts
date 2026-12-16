/**
 * Supabase configuration.
 *
 * The publishable key is safe in the browser: it is not authorization. Every
 * clinical table denies by default and is opened only by Row Level Security
 * policies. The secret key never appears here — server-only code reads it
 * directly from the environment.
 */
export interface SupabaseConfig {
  readonly url: string;
  readonly publishableKey: string;
}

export function readSupabaseConfig(): SupabaseConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) return null;
  return { url, publishableKey };
}

/**
 * When this is false the app must say so plainly. It must never simulate a
 * successful sign-in or a successful submission.
 */
export function isSupabaseConfigured(): boolean {
  return readSupabaseConfig() !== null;
}
