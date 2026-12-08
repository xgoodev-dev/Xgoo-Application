import { clearHubStaffSession } from "@/lib/hub-staff-session";

export type OpsWorkspace = "hub" | "command";

const STORAGE_KEY = "xgoo-ops-workspace";
const CHANGE_EVENT = "xgoo-ops-workspace";

function readStoredWorkspace(): OpsWorkspace | null {
  if (typeof window === "undefined") return null;
  const local = window.localStorage.getItem(STORAGE_KEY);
  if (local === "command" || local === "hub") return local;
  const session = window.sessionStorage.getItem(STORAGE_KEY);
  if (session === "command" || session === "hub") return session;
  return null;
}

export function getOpsWorkspace(): OpsWorkspace {
  return readStoredWorkspace() || "hub";
}

export function setOpsWorkspace(workspace: OpsWorkspace) {
  if (typeof window === "undefined") return;
  // Command never acts as a Hub staff profile.
  if (workspace === "command") clearHubStaffSession();
  window.localStorage.setItem(STORAGE_KEY, workspace);
  window.sessionStorage.setItem(STORAGE_KEY, workspace);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function clearOpsWorkspace() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
  window.sessionStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeOpsWorkspace(onChange: () => void) {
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

export function workspaceLoginPath(workspace: OpsWorkspace = getOpsWorkspace()) {
  return workspace === "command" ? "/auth-page?module=command" : "/auth-page?module=hub";
}
