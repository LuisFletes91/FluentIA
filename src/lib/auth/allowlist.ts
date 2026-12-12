export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isEmailAllowed(email: string | null | undefined, allowed: readonly string[]): boolean {
  if (!email) return false;
  return allowed.includes(normalizeEmail(email));
}
