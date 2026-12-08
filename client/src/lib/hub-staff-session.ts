/**
 * The active Hub staff profile session (picked + PIN-unlocked after the Hub login).
 * Kept in localStorage and mirrored to a cookie so raw fetch() calls, PDFs and
 * new tabs carry it too. The server reads header `x-hub-staff-session` or cookie
 * `xgoo_hub_staff`.
 */
const STORAGE_KEY = "xgoo_hub_staff_session";
const COOKIE = "xgoo_hub_staff";
const CHANGE_EVENT = "xgoo-hub-staff-session";
export const HUB_STAFF_REQUIRED_EVENT = "xgoo-hub-staff-required";
export const HUB_STAFF_HEADER = "x-hub-staff-session";

export function getHubStaffSession(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(STORAGE_KEY);
}

export function setHubStaffSession(token: string, expiresAt?: string) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, token);
  const maxAge = expiresAt
    ? Math.max(60, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000))
    : 60 * 60 * 16;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE}=${encodeURIComponent(token)}; path=/; max-age=${maxAge}; SameSite=Lax${secure}`;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function clearHubStaffSession() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
  document.cookie = `${COOKIE}=; path=/; max-age=0; SameSite=Lax`;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeHubStaffSession(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Called when the server answers 428 STAFF_PIN_REQUIRED (session expired or revoked). */
export function notifyHubStaffRequired() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(HUB_STAFF_REQUIRED_EVENT));
}
