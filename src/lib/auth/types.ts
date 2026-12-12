export type AuthUser = {
  id: string;
  email: string;
  /** true when the identity comes from the local mock sign-in, never from Supabase. */
  mock: boolean;
};
