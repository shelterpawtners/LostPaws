// Shared constants and fail-closed checks for the intercepted-backend run
// (Issue #327). That run must use its own freshly started loopback server.

/** Never served: every request to it is answered or aborted in the browser. */
export const MOCK_ORIGIN = "http://127.0.0.1:54399";
export const MOCK_KEY = "mock-publishable-key";
/** Set PLAYWRIGHT_PORT so parallel runs on one machine do not collide. */
export const APP_ORIGIN = `http://127.0.0.1:${appPort(process.env.PLAYWRIGHT_PORT)}`;

type Env = Record<string, string | undefined>;

/** 5327 unless overridden; only the loopback port can change, never the host. */
export function appPort(value: string | undefined) {
  if (!value) return 5327;
  const port = Number(value);
  if (
    !/^\d+$/.test(value) ||
    port < 1024 ||
    port > 65535 ||
    value === new URL(MOCK_ORIGIN).port
  )
    throw new Error(
      `PLAYWRIGHT_PORT must be a free port from 1024 to 65535, not "${value}".`,
    );
  return port;
}

/** Throws when the environment could point the run at another app or backend. */
export function assertIsolatedEnvironment(env: Env) {
  const problems: string[] = [];
  for (const name of [
    "PLAYWRIGHT_BASE_URL",
    "PLAYWRIGHT_SKIP_WEBSERVER",
    "PLAYWRIGHT_HOSTED_QA",
    "PW_TEST_REUSE_CONTEXT",
    "PW_TEST_CONNECT_WS_ENDPOINT",
  ])
    if (env[name]) problems.push(`${name} must be unset`);
  for (const [name, expected] of [
    ["PLAYWRIGHT_SUPABASE_URL", MOCK_ORIGIN],
    ["VITE_SUPABASE_URL", MOCK_ORIGIN],
    ["PLAYWRIGHT_SUPABASE_PUBLISHABLE_KEY", MOCK_KEY],
    ["VITE_SUPABASE_PUBLISHABLE_KEY", MOCK_KEY],
  ])
    if (env[name] && env[name] !== expected)
      problems.push(`${name} does not match the mock backend`);
  if (problems.length)
    throw new Error(
      `Intercepted-backend tests refused to run: ${problems.join("; ")}.`,
    );
}
