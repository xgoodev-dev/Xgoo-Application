import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { hubPermissionForPage, hubProfileCan, type PublicHubStaffProfile } from "@shared/hub-staff";
import {
  clearHubStaffSession,
  getHubStaffSession,
  HUB_STAFF_REQUIRED_EVENT,
  subscribeHubStaffSession,
} from "@/lib/hub-staff-session";
import { useStaffAccess } from "@/hooks/use-staff-access";
import { useOperatingStore } from "@/hooks/use-operating-store";

export type HubStaffPickerProfile = {
  id: string;
  name: string;
  role: string;
  roleLabel: string;
  hasPin: boolean;
  locked: boolean;
};

export type HubStaffSessionInfo = {
  required: boolean;
  mode: "command" | "hub" | "org" | "unassigned";
  storeId?: string;
  storeName?: string;
  setupNeeded?: boolean;
  canSetup?: boolean;
  isStoreManagerLogin?: boolean;
  active: PublicHubStaffProfile | null;
  /** null = no restriction (Command, or a store with no staff profiles yet). */
  permissions: string[] | null;
  profiles: HubStaffPickerProfile[];
};

export const HUB_STAFF_SESSION_KEY = ["/api/hub-staff/session"];
const SESSION_PATH = HUB_STAFF_SESSION_KEY[0];

/** Matches every staff-session query (with or without ?branchId). */
export function isHubStaffSessionQuery(query: { queryKey: readonly unknown[] }) {
  const key = query.queryKey[0];
  return typeof key === "string" && key.startsWith(SESSION_PATH);
}

const STAFF_STORE_KEY = "xgoo-hub-staff-store";
const STAFF_STORE_EVENT = "xgoo-hub-staff-store";

/** Command / owner logins in Hub: which store's staff they sign in as. */
export function setHubStaffStore(id: string) {
  window.localStorage.setItem(STAFF_STORE_KEY, id);
  window.dispatchEvent(new Event(STAFF_STORE_EVENT));
}

function useStaffStorePreference() {
  const [value, setValue] = useState(() =>
    typeof window === "undefined" ? null : window.localStorage.getItem(STAFF_STORE_KEY),
  );
  useEffect(() => {
    const onChange = () => setValue(window.localStorage.getItem(STAFF_STORE_KEY));
    window.addEventListener(STAFF_STORE_EVENT, onChange);
    return () => window.removeEventListener(STAFF_STORE_EVENT, onChange);
  }, []);
  return value;
}

export function useHubStaff() {
  const queryClient = useQueryClient();
  const access = useStaffAccess();
  const { store: operatingStore, stores, isLoading: storesLoading } = useOperatingStore();
  const preferredStore = useStaffStorePreference();
  // Store logins use their own store (server decides). Command / owner logins pick one.
  const storeless = !access.isCommandWorkspace && Boolean(access.access) && !access.access?.branchId;
  const staffStoreId = storeless
    ? (stores.some((s) => s.id === preferredStore) ? preferredStore : operatingStore?.id) || null
    : null;
  const query = useQuery<HubStaffSessionInfo>({
    queryKey: [staffStoreId ? `${SESSION_PATH}?branchId=${staffStoreId}` : SESSION_PATH],
    staleTime: 60_000,
    enabled: !access.isCommandWorkspace && !access.isLoading && (!storeless || Boolean(staffStoreId) || stores.length === 0),
  });

  // Re-check whenever the token changes (sign-in, switch, another tab) or the server says the PIN is needed.
  useEffect(() => {
    const refresh = () => void queryClient.invalidateQueries({ predicate: isHubStaffSessionQuery });
    const unsubscribe = subscribeHubStaffSession(refresh);
    window.addEventListener(HUB_STAFF_REQUIRED_EVENT, refresh);
    return () => {
      unsubscribe();
      window.removeEventListener(HUB_STAFF_REQUIRED_EVENT, refresh);
    };
  }, [queryClient]);

  const info = access.isCommandWorkspace ? undefined : query.data;
  const permissions = info?.permissions ?? null;
  const can = useCallback(
    (needed: string | readonly string[]) =>
      permissions === null || hubProfileCan(permissions, typeof needed === "string" ? [needed] : needed),
    [permissions],
  );
  const canOpenPage = useCallback(
    (path: string) => permissions === null || hubProfileCan(permissions, hubPermissionForPage(path)),
    [permissions],
  );

  return {
    ...query,
    isLoading:
      access.isLoading ||
      (storeless && storesLoading) ||
      (query.isLoading && query.fetchStatus !== "idle"),
    info,
    stores,
    staffStoreId,
    canChooseStore: storeless && stores.length > 1,
    active: info?.active ?? null,
    /** Hub sign-in: nobody has picked their staff profile + PIN on this device yet. */
    needsPin: Boolean(info?.required && !info.active),
    permissions,
    can,
    canOpenPage,
    hasToken: Boolean(getHubStaffSession()),
  };
}

/** Sign the current staff profile out (keeps the Hub login) so someone else can pick theirs. */
export async function switchHubStaff(queryClient: ReturnType<typeof useQueryClient>) {
  const token = getHubStaffSession();
  if (token) {
    try {
      const { apiRequest } = await import("@/lib/queryClient");
      await apiRequest("DELETE", "/api/hub-staff/session");
    } catch {
      // Signing out locally is what matters.
    }
  }
  clearHubStaffSession();
  queryClient.removeQueries({ predicate: (q) => !isHubStaffSessionQuery(q) });
  await queryClient.invalidateQueries({ predicate: isHubStaffSessionQuery });
}

/**
 * Pickup partners / live tracking / fuel: Command, a store-manager login, or a
 * staff profile with the Pickups permission.
 */
export function useCanManagePickups() {
  const { isSuperAdmin, canManageHubStaff, isLoading } = useStaffAccess();
  const { active, can, isLoading: staffLoading } = useHubStaff();
  const allowed = isSuperAdmin || (active ? can("pickups") : canManageHubStaff);
  return { allowed, isSuperAdmin, isLoading: isLoading || staffLoading };
}
