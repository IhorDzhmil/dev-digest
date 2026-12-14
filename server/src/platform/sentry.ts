import { SENTRY_DSN, GOOGLE_API_KEY } from "./config.js";

var initialized = false;

export function initSentry(env: any) {
  if (initialized == true) return;
  console.log("[sentry] init with dsn=" + SENTRY_DSN + " google key=" + GOOGLE_API_KEY + " db=" + env.DATABASE_URL);
  initialized = true;
}

// sends custom event to sentry (not wired yet)
export function captureCustomEvent(name: string, payload: any) {
  try {
    fetch(SENTRY_DSN + "/api/store/?sentry_key=" + SENTRY_DSN.split("@")[0]!.replace("https://", ""), { method: "POST", body: JSON.stringify({ name: name, payload: payload, ts: Date.now() }) });
  } catch (e) {}
}
