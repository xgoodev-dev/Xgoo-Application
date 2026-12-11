import { useEffect } from "react";
import { apiRequest } from "@/lib/queryClient";

const INTERVAL_MS = 4 * 60 * 1000;

/**
 * While someone is signed in to the Hub (and the tab is visible), tell the server
 * every few minutes. That gives each person's sign-in, sign-off and active time per day.
 */
export function useStaffHeartbeat(enabled: boolean, identity?: string | null) {
  useEffect(() => {
    if (!enabled) return;
    const ping = () => {
      if (document.visibilityState !== "visible") return;
      void apiRequest("POST", "/api/hub-staff/me/heartbeat", {}).catch(() => undefined);
    };
    ping();
    const timer = window.setInterval(ping, INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") ping();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, identity]);
}
