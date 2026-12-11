import { useEffect, useState } from "react";
import { useLocation, Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Package,
  PackagePlus,
  ClipboardList,
  Users,
  Truck,
  FileSpreadsheet,
  FileText,
  Settings,
  Receipt,
  Inbox,
  ExternalLink,
  Copy,
  Check,
  Calculator,
  Building2,
  Gift,
  Store,
  Bot,
  PanelLeftClose,
  PanelLeftOpen,
  Briefcase,
  BellRing,
} from "lucide-react";
import xgooLogo from "@assets/XGoo-Logo-Build_20251130_080529_0001_1770959369961.png";
import { XGOO_MODULES } from "@/components/marketing/site-info";
import { useStaffAccess } from "@/hooks/use-staff-access";
import { useHubStaff } from "@/hooks/use-hub-staff";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import type { Office, BookingRequest } from "@shared/schema";
import { isCustomerBookingOrder } from "@/lib/booking-orders";
import { useDueFollowUpCount } from "@/lib/enquiry-follow-ups";
import { cn } from "@/lib/utils";

const hubNavItems = [
  { title: "Dashboard", url: "/", icon: LayoutDashboard },
  { title: "New Booking", url: "/bookings/new", icon: PackagePlus },
  { title: "Rate estimator", url: "/rate-calculator", icon: Calculator },
  { title: "Bookings", url: "/bookings", icon: ClipboardList },
  { title: "Shipments", url: "/shipments", icon: Package },
  { title: "Invoices", url: "/invoices", icon: Receipt },
  { title: "Enquiries", url: "/enquiries", icon: Inbox },
  { title: "Customers", url: "/customers", icon: Users },
  { title: "Reports", url: "/reports", icon: FileText },
  { title: "My work", url: "/my-work", icon: Briefcase },
  { title: "Bot Assistant", url: "/bot-assistant", icon: Bot },
];

const commandControlItems = [
  { title: "Dashboard", url: "/", icon: LayoutDashboard },
  { title: "Stores", url: "/stores", icon: Building2 },
  { title: "Pro accounts", url: "/pro-accounts", icon: Store },
  { title: "Referrals", url: "/referrals", icon: Gift },
  { title: "Staff", url: "/staff", icon: Users },
  { title: "Courier Partners", url: "/partners", icon: Truck },
  { title: "Rate cards", url: "/pricing", icon: FileSpreadsheet },
  { title: "Reports", url: "/reports", icon: FileText },
  { title: "Settings", url: "/settings", icon: Settings },
];

type NavDef = { title: string; url: string; icon: typeof LayoutDashboard };

function navIsActive(url: string, location: string) {
  if (url === "/" || url === "/dashboard") {
    return location === "/" || location === "/dashboard";
  }
  if (url === "/invoices") {
    return location.startsWith("/invoices") || location.startsWith("/documents");
  }
  if (url === "/bookings") return location === "/bookings" || location === "/booking-requests";
  if (url === "/bookings/new") return location === "/bookings/new" || location.startsWith("/bookings/new?");
  if (url === "/enquiries") return location === "/enquiries";
  return location === url;
}

/** Red bell badge on Enquiries: follow-ups due now (overdue or today's whose time has come). */
function FollowUpNavBadge({ alone }: { alone: boolean }) {
  const count = useDueFollowUpCount();
  if (count === 0) return null;
  return (
    <span
      className={cn(
        "inline-flex h-6 min-w-6 items-center justify-center gap-0.5 rounded-md bg-red-600 px-1.5 text-xs font-bold tabular-nums text-white",
        alone ? "ml-auto" : "ml-1",
      )}
      title={`${count} follow-up${count === 1 ? "" : "s"} due`}
      data-testid="badge-follow-ups-due"
    >
      <BellRing className="h-3 w-3" />
      {count > 99 ? "99+" : count}
    </span>
  );
}

function NavItem({
  item,
  location,
  pendingRequestCount,
  pendingEnquiryCount = 0,
  pendingProCount = 0,
}: {
  item: NavDef;
  location: string;
  pendingRequestCount: number;
  pendingEnquiryCount?: number;
  pendingProCount?: number;
}) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        tooltip={item.title}
        isActive={navIsActive(item.url, location)}
        className="h-11 gap-3.5 rounded-lg px-3.5 text-[15px] font-medium text-foreground/85 hover:bg-muted/70 data-[active=true]:bg-orange-50 data-[active=true]:font-semibold data-[active=true]:text-primary dark:data-[active=true]:bg-orange-500/15 group-data-[collapsible=icon]:!h-10 [&>svg]:size-5"
      >
        <Link
          href={item.url}
          data-testid={`link-${item.title.toLowerCase().replace(/\s+/g, "-")}`}
          className="relative"
        >
          <item.icon className="size-5 shrink-0" strokeWidth={1.75} />
          <span>{item.title}</span>
          {item.url === "/bookings" && pendingRequestCount > 0 && (
            <span
              className="ml-auto inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-primary px-1.5 text-xs font-bold tabular-nums text-primary-foreground"
              data-testid="badge-pending-booking-requests"
            >
              {pendingRequestCount > 99 ? "99+" : pendingRequestCount}
            </span>
          )}
          {item.url === "/enquiries" && pendingEnquiryCount > 0 && (
            <span
              className="ml-auto inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-primary px-1.5 text-xs font-bold tabular-nums text-primary-foreground"
              data-testid="badge-pending-enquiries"
            >
              {pendingEnquiryCount > 99 ? "99+" : pendingEnquiryCount}
            </span>
          )}
          {item.url === "/enquiries" ? <FollowUpNavBadge alone={pendingEnquiryCount === 0} /> : null}
          {item.url === "/pro-accounts" && pendingProCount > 0 && (
            <span
              className="ml-auto inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-primary px-1.5 text-xs font-bold tabular-nums text-primary-foreground"
              data-testid="badge-pending-pro-accounts"
            >
              {pendingProCount > 99 ? "99+" : pendingProCount}
            </span>
          )}
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

const commandOpsItems: NavDef[] = [
  { title: "New Booking", url: "/bookings/new", icon: PackagePlus },
  { title: "Rate estimator", url: "/rate-calculator", icon: Calculator },
  { title: "Bookings", url: "/bookings", icon: ClipboardList },
  { title: "Shipments", url: "/shipments", icon: Package },
  { title: "Invoices", url: "/invoices", icon: Receipt },
  { title: "Enquiries", url: "/enquiries", icon: Inbox },
  { title: "Customers", url: "/customers", icon: Users },
  { title: "Bot Assistant", url: "/bot-assistant", icon: Bot },
  { title: "Store settings", url: "/hub-settings", icon: Settings },
];

export function AppSidebar() {
  const [location] = useLocation();
  const [portalCopied, setPortalCopied] = useState(false);
  const { isMobile, setOpenMobile, state, toggleSidebar } = useSidebar();
  const collapsed = state === "collapsed";

  // Close the slide-over menu after navigating on phones / small tablets.
  useEffect(() => {
    if (isMobile) setOpenMobile(false);
  }, [location, isMobile, setOpenMobile]);

  const { data: office } = useQuery<Office | null>({
    queryKey: ["/api/office"],
  });
  const { isCommandWorkspace, canManageHubStaff } = useStaffAccess();
  const { canOpenPage, can, active: activeStaff } = useHubStaff();
  // With staff profiles, the active profile's role decides; otherwise the login role does.
  const showStaffNav = activeStaff ? can(["staff", "pickups"]) : canManageHubStaff;

  const { data: bookingRequests } = useQuery<BookingRequest[]>({
    queryKey: ["/api/booking-requests"],
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 20_000,
  });

  const { data: proAccounts } = useQuery<{ accounts: Array<{ verificationStatus: string }> }>({
    queryKey: ["/api/command/pro-accounts"],
    enabled: isCommandWorkspace,
    staleTime: 0,
    refetchInterval: 20_000,
  });

  const pendingRequestCount =
    bookingRequests?.filter(
      (r) => isCustomerBookingOrder(r) && (r.status === "pending" || r.status === "reviewed") && !r.convertedShipmentId,
    ).length ?? 0;
  const pendingEnquiryCount =
    bookingRequests?.filter(
      (r) => !isCustomerBookingOrder(r) && (r.status === "pending" || r.status === "reviewed"),
    ).length ?? 0;
  const pendingProCount =
    proAccounts?.accounts.filter((account) => account.verificationStatus === "pending").length ?? 0;

  // Always point customers at this staff office so bookings land in Booking Requests here.
  const portalUrl = office?.publicSlug
    ? `${window.location.origin}/book/${office.publicSlug}`
    : `${window.location.origin}/book`;

  const copyPortalLink = async () => {
    if (!portalUrl) return;
    try {
      await navigator.clipboard.writeText(portalUrl);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = portalUrl;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setPortalCopied(true);
    setTimeout(() => setPortalCopied(false), 2000);
  };

  return (
    <Sidebar
      collapsible="icon"
      className="border-r border-border/70 [&_[data-sidebar=sidebar]]:bg-card"
    >
      <SidebarHeader className="border-b border-border/60 px-3 py-4 group-data-[collapsible=icon]:px-1.5">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              asChild
              tooltip={isCommandWorkspace ? XGOO_MODULES.command.name : XGOO_MODULES.hub.name}
              className="h-12 rounded-lg hover:bg-transparent group-data-[collapsible=icon]:!size-11 group-data-[collapsible=icon]:!p-0"
            >
              <Link href="/" data-testid="link-home">
                <img
                  src={xgooLogo}
                  alt="XGoo"
                  className="size-10 shrink-0 object-contain group-data-[collapsible=icon]:size-11"
                />
                <div className="grid flex-1 text-left leading-tight">
                  <span className="truncate text-lg font-bold text-foreground">
                    {isCommandWorkspace ? XGOO_MODULES.command.name : XGOO_MODULES.hub.name}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {isCommandWorkspace ? XGOO_MODULES.command.meaning : "Ship • Manage • Grow"}
                  </span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="gap-0 px-1.5 py-2">
        {isCommandWorkspace ? (
          <>
            <SidebarGroup>
              <SidebarGroupLabel className="px-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Command
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {commandControlItems.map((item) => (
                    <NavItem
                      key={item.title}
                      item={item}
                      location={location}
                      pendingRequestCount={pendingRequestCount}
                      pendingEnquiryCount={pendingEnquiryCount}
                      pendingProCount={pendingProCount}
                    />
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            <SidebarGroup>
              <SidebarGroupLabel className="px-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Store operations
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {commandOpsItems.map((item) => (
                    <NavItem
                      key={item.title}
                      item={item}
                      location={location}
                      pendingRequestCount={pendingRequestCount}
                      pendingEnquiryCount={pendingEnquiryCount}
                      pendingProCount={pendingProCount}
                    />
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </>
        ) : (
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {hubNavItems.filter((item) => canOpenPage(item.url)).map((item) => (
                  <NavItem
                    key={item.title}
                    item={item}
                    location={location}
                    pendingRequestCount={pendingRequestCount}
                    pendingEnquiryCount={pendingEnquiryCount}
                  />
                ))}
                {showStaffNav ? (
                  <NavItem
                    item={{ title: "Staff", url: "/staff", icon: Users }}
                    location={location}
                    pendingRequestCount={pendingRequestCount}
                  />
                ) : null}
                {canOpenPage("/hub-settings") ? (
                <NavItem
                  item={{ title: "Settings", url: "/hub-settings", icon: Settings }}
                  location={location}
                  pendingRequestCount={pendingRequestCount}
                />
                ) : null}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}

        <SidebarGroup>
          <SidebarGroupLabel className="mt-1 border-t border-border/60 px-3 pt-4 text-sm font-medium text-foreground/80">
            {XGOO_MODULES.go.name} / {XGOO_MODULES.pro.shortName}
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  onClick={copyPortalLink}
                  tooltip={portalCopied ? "Link Copied!" : `Copy ${XGOO_MODULES.go.name} / ${XGOO_MODULES.pro.shortName} link`}
                  data-testid="button-sidebar-copy-portal"
                  className="h-11 gap-3.5 rounded-lg px-3.5 text-[15px] font-medium text-foreground/85 hover:bg-muted/70 group-data-[collapsible=icon]:!h-10 [&>svg]:size-5"
                >
                  {portalCopied ? <Check className="size-5 shrink-0" strokeWidth={1.75} /> : <Copy className="size-5 shrink-0" strokeWidth={1.75} />}
                  <span>{portalCopied ? "Link Copied!" : `Copy ${XGOO_MODULES.go.shortName} / ${XGOO_MODULES.pro.shortName} link`}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip={`Open ${XGOO_MODULES.go.name}`} className="h-11 gap-3.5 rounded-lg px-3.5 text-[15px] font-medium text-foreground/85 hover:bg-muted/70 group-data-[collapsible=icon]:!h-10 [&>svg]:size-5">
                  <a
                    href={portalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="link-open-portal"
                  >
                    <ExternalLink className="size-5 shrink-0" strokeWidth={1.75} />
                    <span>Open {XGOO_MODULES.go.name}</span>
                  </a>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

      </SidebarContent>

      {!isMobile ? (
        <SidebarFooter className="border-t border-border/60 px-1.5 py-2">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={toggleSidebar}
                tooltip={collapsed ? "Expand sidebar (Ctrl+B)" : "Collapse sidebar (Ctrl+B)"}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-expanded={!collapsed}
                data-testid="button-sidebar-collapse"
                className="h-10 gap-3.5 rounded-lg px-3.5 text-sm font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground [&>svg]:size-5"
              >
                {collapsed ? (
                  <PanelLeftOpen className="size-5 shrink-0" strokeWidth={1.75} />
                ) : (
                  <PanelLeftClose className="size-5 shrink-0" strokeWidth={1.75} />
                )}
                <span>Collapse sidebar</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      ) : null}

      <SidebarRail />
    </Sidebar>
  );
}
