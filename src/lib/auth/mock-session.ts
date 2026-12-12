/**
 * MOCK AUTH (development and tests only).
 * A fixed, clearly fake identity used when FLUENTAI_MODE=mock. parseServerEnv
 * refuses mock mode in production builds, so this can never back a deployment.
 */
export const MOCK_SESSION_COOKIE = "fluentai_mock_session";
export const MOCK_SESSION_VALUE = "mock-learner-v1";
export const MOCK_USER_ID = "00000000-0000-4000-8000-000000000001";

export function isValidMockSession(value: string | undefined): boolean {
  return value === MOCK_SESSION_VALUE;
}
