import { request } from "@/lib/api";

export interface Account {
  id: string;
  name: string;
  email: string;
  method: "password" | "google";
  createdAt: string;
}

export interface Session {
  user: Account | null;
  googleEnabled: boolean;
}

const BROWSER_TOKEN = "reviewtrust.browser-token.v1";

function json(body: object): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

export async function getSession(signal?: AbortSignal): Promise<Session> {
  return (await request("auth/session", { signal }, false)).json();
}

export async function authenticate(email: string, password: string, name?: string): Promise<{user: Account}> {
  const route = name === undefined ? "login" : "register";
  return (await request(`auth/${route}`, json({ email, password, name }), false)).json();
}

export async function endSession() {
  await request("auth/logout", { method: "POST" }, false);
}

export async function startGoogleLogin(next?: string) {
  const query = next ? `?next=${encodeURIComponent(next)}` : "";
  const { url } = await (await request(`auth/google/start${query}`, { method: "POST" }, false)).json();
  window.location.assign(url);
}

export function legacyToken() {
  try {
    const token = window.localStorage.getItem(BROWSER_TOKEN);
    return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
  } catch {
    return null;
  }
}

export async function claimBrowserHistory(): Promise<{ imported: number }> {
  const token = legacyToken();
  if (!token) return { imported: 0 };
  const result = await (await request("auth/claim-browser-history", json({ token }))).json();
  try {
    if (legacyToken() === token) window.localStorage.removeItem(BROWSER_TOKEN);
  } catch {
    // The server's ownership claim persists even if browser storage cannot be updated.
  }
  return result;
}
