import { Link, useLocation } from "wouter";
import { clearHubStaffSession } from "@/lib/hub-staff-session";
import { useQuery } from "@tanstack/react-query";
import { Bell, BellRing, ChevronDown, ClipboardList, Inbox, LogOut, Moon, Settings, Sun } from "lucide-react";
import type { BookingRequest } from "@shared/schema";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTheme } from "@/components/ThemeProvider";
import { useAuth } from "@/hooks/use-auth";
import { useStaffAccess } from "@/hooks/use-staff-access";
import { isCustomerBookingOrder } from "@/lib/booking-orders";
import { useDueFollowUpCount } from "@/lib/enquiry-follow-ups";
import { clearCommandStore } from "@/lib/command-store";
import { workspaceLoginPath } from "@/lib/ops-workspace";
import { queryClient } from "@/lib/queryClient";

/** Bell in the top bar: pending customer bookings and enquiries, from the same query the sidebar badges use. */
export function NotificationsMenu() {
  const { data: bookingRequests } = useQuery<BookingRequest[]>({
    queryKey: ["/api/booking-requests"],
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 20_000,
  });

  const open = (r: BookingRequest) => r.status === "pending" || r.status === "reviewed";
  const pendingBookings =
    bookingRequests?.filter((r) => isCustomerBookingOrder(r) && open(r) && !r.convertedShipmentId).length ?? 0;
  const pendingEnquiries = bookingRequests?.filter((r) => !isCustomerBookingOrder(r) && open(r)).length ?? 0;
  const dueFollowUps = useDueFollowUpCount();
  const total = pendingBookings + pendingEnquiries + dueFollowUps;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-10 w-10 shrink-0 rounded-lg text-foreground/80"
          aria-label={total > 0 ? `${total} notifications` : "Notifications"}
          data-testid="button-header-notifications"
        >
          <Bell className="h-5 w-5" />
          {total > 0 ? (
            <span
              className={`absolute right-2 top-2 h-2.5 w-2.5 rounded-full border-2 border-card ${dueFollowUps > 0 ? "bg-red-600" : "bg-primary"}`}
            />
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 rounded-xl">
        <DropdownMenuLabel>Notifications</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {total === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">You're all caught up.</p>
        ) : (
          <>
            {dueFollowUps > 0 ? (
              <DropdownMenuItem asChild className="cursor-pointer gap-3 py-2.5">
                <Link href="/enquiries?view=follow-ups">
                  <BellRing className="h-4 w-4 text-red-600" />
                  <span className="flex-1 font-medium">
                    {dueFollowUps} follow-up{dueFollowUps === 1 ? "" : "s"} due — call now
                  </span>
                </Link>
              </DropdownMenuItem>
            ) : null}
            {pendingBookings > 0 ? (
              <DropdownMenuItem asChild className="cursor-pointer gap-3 py-2.5">
                <Link href="/bookings">
                  <ClipboardList className="h-4 w-4 text-primary" />
                  <span className="flex-1">
                    {pendingBookings} pending booking{pendingBookings === 1 ? "" : "s"}
                  </span>
                </Link>
              </DropdownMenuItem>
            ) : null}
            {pendingEnquiries > 0 ? (
              <DropdownMenuItem asChild className="cursor-pointer gap-3 py-2.5">
                <Link href="/enquiries">
                  <Inbox className="h-4 w-4 text-primary" />
                  <span className="flex-1">
                    {pendingEnquiries} new enquir{pendingEnquiries === 1 ? "y" : "ies"}
                  </span>
                </Link>
              </DropdownMenuItem>
            ) : null}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function initials(name: string) {
  return (
    name
      .split(/[\s@.]+/)
      .filter(Boolean)
      .map((part) => part[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) || "U"
  );
}

/** Avatar + name in the top bar, with theme switch, settings and log out. */
export function UserMenu() {
  const [, setLocation] = useLocation();
  const { user, logout } = useAuth();
  const { isCommandWorkspace } = useStaffAccess();
  const { theme, toggleTheme } = useTheme();

  const meta = user?.user_metadata as { firstName?: string; lastName?: string; full_name?: string } | undefined;
  const displayName = meta?.firstName
    ? `${meta.firstName}${meta.lastName ? ` ${meta.lastName}` : ""}`
    : meta?.full_name || user?.email || "User";

  const handleLogout = async () => {
    const loginPath = workspaceLoginPath(isCommandWorkspace ? "command" : "hub");
    clearCommandStore();
    clearHubStaffSession();
    queryClient.clear();
    await logout();
    setLocation(loginPath);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex h-10 min-w-0 shrink-0 items-center gap-2.5 rounded-lg px-1.5 text-left hover:bg-muted/70 sm:px-2"
          data-testid="button-header-user-menu"
        >
          <Avatar className="h-9 w-9 shrink-0">
            <AvatarFallback className="bg-orange-100 text-sm font-semibold text-primary dark:bg-orange-500/20">
              {initials(displayName)}
            </AvatarFallback>
          </Avatar>
          <span className="hidden max-w-[10rem] truncate text-sm font-semibold text-foreground md:block">
            {displayName}
          </span>
          <ChevronDown className="hidden h-4 w-4 shrink-0 text-muted-foreground md:block" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 rounded-xl">
        <DropdownMenuLabel className="font-normal">
          <p className="truncate text-sm font-semibold">{displayName}</p>
          {user?.email ? <p className="truncate text-xs text-muted-foreground">{user.email}</p> : null}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="cursor-pointer gap-2" onSelect={toggleTheme} data-testid="button-theme-toggle">
          {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          {theme === "light" ? "Dark mode" : "Light mode"}
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer gap-2">
          <Link href={isCommandWorkspace ? "/settings" : "/hub-settings"}>
            <Settings className="h-4 w-4" />
            Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="cursor-pointer gap-2 text-rose-600 focus:text-rose-600"
          onSelect={handleLogout}
          data-testid="button-logout"
        >
          <LogOut className="h-4 w-4" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
