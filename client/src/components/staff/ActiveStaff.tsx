import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { BarChart3, KeyRound, Lock, ShieldAlert, UserRound } from "lucide-react";
import { hubRoleLabel } from "@shared/hub-staff";
import { switchHubStaff, useHubStaff } from "@/hooks/use-hub-staff";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/layout/hub-page";
import { ChangeOwnPinDialog } from "@/components/staff/ChangeOwnPinDialog";

/** Header chip: who is working on this device right now, with "Switch staff". */
export function ActiveStaffChip() {
  const queryClient = useQueryClient();
  const { active } = useHubStaff();
  const [, navigate] = useLocation();
  const [pinOpen, setPinOpen] = useState(false);
  if (!active) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex h-10 min-w-0 max-w-[15rem] shrink items-center gap-2 rounded-full border border-primary/30 bg-primary/5 py-1 pl-1 pr-3 text-left hover:bg-primary/10"
            title={`Using as ${active.name} — click to switch staff`}
            data-testid="button-active-staff"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
              {active.name
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((part) => part[0]?.toUpperCase())
                .join("")}
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-semibold text-foreground">{active.name}</span>
              <span className="hidden truncate text-[11px] text-muted-foreground sm:block">
                {hubRoleLabel(active.role, active.roleTitle)}
              </span>
            </span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60 rounded-xl">
          <DropdownMenuLabel className="font-normal">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Using {"XGoo Hub"} as</p>
            <p className="truncate text-sm font-semibold">{active.name}</p>
            <p className="truncate text-xs text-muted-foreground">{hubRoleLabel(active.role, active.roleTitle)}</p>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="cursor-pointer gap-2" onSelect={() => navigate("/my-work")} data-testid="button-my-work">
            <BarChart3 className="h-4 w-4" />
            My work
          </DropdownMenuItem>
          <DropdownMenuItem className="cursor-pointer gap-2" onSelect={() => setPinOpen(true)}>
            <KeyRound className="h-4 w-4" />
            Change my PIN
          </DropdownMenuItem>
          <DropdownMenuItem
            className="cursor-pointer gap-2"
            onSelect={() => void switchHubStaff(queryClient)}
            data-testid="button-switch-staff"
          >
            <Lock className="h-4 w-4" />
            Lock &amp; switch staff
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ChangeOwnPinDialog open={pinOpen} onOpenChange={setPinOpen} />
    </>
  );
}

/** Blocks Hub pages the active staff profile has no access to. */
export function StaffPageGuard({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useLocation();
  const { canOpenPage, active, isLoading } = useHubStaff();
  const allowed = canOpenPage(location);

  // Landing on "/" or "/dashboard" without dashboard access: go to the first page they can use.
  useEffect(() => {
    if (isLoading || allowed) return;
    if (location !== "/" && location !== "/dashboard") return;
    const fallback = ["/bookings/new", "/shipments", "/invoices", "/enquiries", "/customers", "/reports", "/staff", "/hub-settings"].find(
      (path) => canOpenPage(path),
    );
    if (fallback) setLocation(fallback);
  }, [allowed, canOpenPage, isLoading, location, setLocation]);

  if (isLoading || allowed) return <>{children}</>;
  return (
    <EmptyState
      icon={ShieldAlert}
      title="You don't have access to this page"
      description={`${active?.name || "Your profile"} can't open this page. Ask your store admin to update your role.`}
      action={
        <Button asChild variant="outline">
          <Link href="/">Go back</Link>
        </Button>
      }
    />
  );
}
