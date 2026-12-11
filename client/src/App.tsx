import { Switch, Route, useLocation } from "wouter";
import { useEffect } from "react";
import { captureReferralFromLocation } from "@/lib/referral";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/ThemeProvider";
import { NotificationsMenu, UserMenu } from "@/components/hub-header-actions";
import { FollowUpAlerts } from "@/components/enquiries/FollowUpAlerts";
import { useAuth } from "@/hooks/use-auth";
import {
  customerGoogleOAuthBookPath,
  isCustomerBookPath,
  isCustomerGoogleOAuthPending,
} from "@/lib/customer-google-oauth";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { HubHeaderSearch } from "@/components/hub-header-search";
import { StoreLocationChip } from "@/components/store-location-chip";
import { Skeleton } from "@/components/ui/skeleton";
import { useStaffAccess } from "@/hooks/use-staff-access";
import { useHubStaff } from "@/hooks/use-hub-staff";
import { StaffPinGate } from "@/components/staff/StaffPinGate";
import { ActiveStaffChip, StaffPageGuard } from "@/components/staff/ActiveStaff";

import LandingPage from "@/pages/landing";
import AboutPage from "@/pages/about";
import ContactPage from "@/pages/contact";
import LegalPage from "@/pages/legal";
import DashboardPage from "@/pages/dashboard";
import NewBookingPage from "@/pages/bookings/new";
import BookingsPage from "@/pages/bookings/index";
import BookingCameraPage from "@/pages/bookings/camera";
import ShipmentsPage from "@/pages/shipments";
import ShipmentLabelPage from "@/pages/shipments/label";
import ShipmentInvoicePage from "@/pages/shipments/invoice";
import ShipmentBillPage from "@/pages/shipments/bill";
import ShipmentDetailPage from "@/pages/shipments/detail";
import QuotationDocumentPage from "@/pages/quotations/document";
import NewConsolidatedInvoicePage from "@/pages/documents/consolidated-new";
import ConsolidatedInvoicePage from "@/pages/documents/consolidated-detail";
import BookingRequestsPage from "@/pages/booking-requests";
import EnquiriesPage from "@/pages/enquiries";
import CustomersPage from "@/pages/customers";
import PartnersPage from "@/pages/partners";
import ReportsPage from "@/pages/reports";
import PricingPage from "@/pages/pricing";
import RateCalculatorPage from "@/pages/rate-calculator";
import DocumentsPage from "@/pages/documents";
import SettingsPage from "@/pages/settings";
import HubSettingsPage from "@/pages/hub-settings";
import BotAssistantPage from "@/pages/bot-assistant";
import KioskPage from "@/pages/kiosk";
import StoresPage from "@/pages/stores";
import ProAccountsPage from "@/pages/pro-accounts";
import StaffPage from "@/pages/staff";
import MyWorkPage from "@/pages/my-work";
import CustomerPortalPage from "@/pages/customer-portal";
import TrackPage from "@/pages/track";
import QuoteAcceptPage from "@/pages/quote";
import StoreCustomerOrderPage from "@/pages/store-customer-order";
import AuthPage from "@/pages/auth-page";
import ReferPage, { ReferralCodeRedirectPage } from "@/pages/refer";
import ReferralsPage from "@/pages/referrals";
import NotFound from "@/pages/not-found";
import CourierRoutePage from "@/pages/courier-route";
import InternationalCourierPage from "@/pages/international-courier";
import DomesticCourierPage from "@/pages/domestic-courier";
import {
  CourierPickupFromHomePage,
  CourierServicesHyderabadPage,
  HowItWorksPage,
  InternationalCourierChargesPage,
  InternationalCourierHyderabadPage,
} from "@/pages/service-landing";
import { GoogleTagManager } from "@/components/analytics/GoogleTagManager";
import { MetaPixel } from "@/components/analytics/MetaPixel";
import { WhatsAppFloatingButton } from "@/components/marketing/WhatsAppFloatingButton";
import { useStaffHeartbeat } from "@/hooks/use-staff-heartbeat";

function QuotationsRedirect() {
  const [, setLocation] = useLocation();
  useEffect(() => {
    setLocation("/invoices/quotations");
  }, [setLocation]);
  return null;
}

function DocumentsToInvoicesRedirect() {
  const [location, setLocation] = useLocation();
  useEffect(() => {
    const next = location.replace(/^\/documents/, "/invoices") || "/invoices";
    setLocation(next);
  }, [location, setLocation]);
  return null;
}

function WorldFirstDayEndRedirect() {
  const [, setLocation] = useLocation();
  useEffect(() => {
    setLocation("/bookings/new?view=day-end");
  }, [setLocation]);
  return null;
}

function CommandOnlyRedirect() {
  const [location, setLocation] = useLocation();
  const { isCommandWorkspace, isLoading } = useStaffAccess();

  useEffect(() => {
    if (isLoading) return;
    const commandOnly =
      location.startsWith("/stores") ||
      location.startsWith("/pro-accounts") ||
      location.startsWith("/referrals") ||
      location.startsWith("/settings") ||
      location === "/partners" ||
      location === "/pricing";
    if (commandOnly && !isCommandWorkspace) setLocation("/dashboard");
  }, [isCommandWorkspace, isLoading, location, setLocation]);

  return null;
}

/** Last expand/collapse choice, saved by the sidebar in the `sidebar_state` cookie. */
function readSidebarOpen() {
  if (typeof document === "undefined") return true;
  const match = document.cookie.match(/(?:^|;\s*)sidebar_state=(true|false)/);
  return match ? match[1] === "true" : true;
}

function AuthenticatedApp() {
  const { isLoading } = useStaffAccess();
  const hubStaff = useHubStaff();
  // Sign-in / sign-off / active time per person (Staff → Performance).
  useStaffHeartbeat(!isLoading && !hubStaff.isLoading && !hubStaff.needsPin, hubStaff.active?.id ?? null);
  // The Hub shell scrolls inside <main>; stop the page itself from showing a second scrollbar.
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
  }, []);
  const sidebarStyle = {
    "--sidebar-width": "16rem",
    "--sidebar-width-icon": "3.5rem",
    /* Soft SaaS Hub look (matches dashboard reference); marketing/Go keep sharp brand radius. */
    "--radius": "0.75rem",
    "--shadow-sm": "0 1px 2px rgba(15,23,42,0.04), 0 4px 16px rgba(15,23,42,0.04)",
    "--shadow": "0 1px 2px rgba(15,23,42,0.04), 0 8px 24px rgba(15,23,42,0.06)",
    "--shadow-md": "0 1px 2px rgba(15,23,42,0.05), 0 12px 28px rgba(15,23,42,0.08)",
  };

  if (isLoading || hubStaff.isLoading) return <LoadingScreen />;
  // Store uses staff profiles: pick yours and enter your PIN before anything else loads.
  if (hubStaff.needsPin && hubStaff.info) return <StaffPinGate key={hubStaff.info.storeId || "own"} info={hubStaff.info} />;

  return (
    <SidebarProvider
      defaultOpen={readSidebarOpen()}
      style={sidebarStyle as React.CSSProperties}
      className="h-svh overflow-hidden"
    >
      <div className="flex h-full w-full bg-[#F6F7F9] dark:bg-background">
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <header className="sticky top-0 z-20 flex shrink-0 flex-wrap items-center gap-x-2 gap-y-2 border-b border-border/70 bg-card px-3 py-2 sm:h-16 sm:flex-nowrap sm:gap-3 sm:py-0 lg:px-5">
            <SidebarTrigger
              className="h-10 w-10 shrink-0 rounded-lg text-muted-foreground md:hidden"
              data-testid="button-sidebar-toggle"
            />
            <div className="min-w-0 flex-1 lg:max-w-[42rem]">
              <HubHeaderSearch />
            </div>
            <div className="flex shrink-0 items-center gap-1 sm:ml-auto sm:gap-2">
              <StoreLocationChip className="hidden sm:inline-flex" />
              <ActiveStaffChip />
              <NotificationsMenu />
              <span className="mx-1 hidden h-7 w-px bg-border sm:block" aria-hidden />
              <UserMenu />
            </div>
            <StoreLocationChip className="order-last w-full max-w-none sm:hidden" />
          </header>
          <main className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 sm:px-4 sm:py-5 lg:px-6 lg:py-6">
            <CommandOnlyRedirect />
            <StaffPageGuard>
            <Switch>
              <Route path="/dashboard" component={DashboardPage} />
              <Route path="/bookings/new" component={NewBookingPage} />
              <Route path="/bookings" component={BookingsPage} />
              <Route path="/shipments" component={ShipmentsPage} />
              <Route path="/world-first/day-end" component={WorldFirstDayEndRedirect} />
              <Route path="/shipments/:id/label" component={ShipmentLabelPage} />
              <Route path="/shipments/:id/invoice" component={ShipmentInvoicePage} />
              <Route path="/shipments/:id/bill" component={ShipmentBillPage} />
              <Route path="/shipments/:id" component={ShipmentDetailPage} />
              <Route path="/invoices/consolidated/new" component={NewConsolidatedInvoicePage} />
              <Route path="/invoices/consolidated/:id" component={ConsolidatedInvoicePage} />
              <Route path="/invoices" component={DocumentsPage} />
              <Route path="/invoices/:tab" component={DocumentsPage} />
              <Route path="/documents" component={DocumentsToInvoicesRedirect} />
              <Route path="/documents/:tab" component={DocumentsToInvoicesRedirect} />
              <Route path="/quotations" component={QuotationsRedirect} />
              <Route path="/quotations/:id/document" component={QuotationDocumentPage} />
              <Route path="/enquiries" component={EnquiriesPage} />
              <Route path="/booking-requests" component={BookingRequestsPage} />
              <Route path="/customers" component={CustomersPage} />
              <Route path="/partners" component={PartnersPage} />
              <Route path="/pricing" component={PricingPage} />
              <Route path="/rate-calculator" component={RateCalculatorPage} />
              <Route path="/reports" component={ReportsPage} />
              <Route path="/stores" component={StoresPage} />
              <Route path="/pro-accounts" component={ProAccountsPage} />
              <Route path="/referrals" component={ReferralsPage} />
              <Route path="/staff" component={StaffPage} />
              <Route path="/my-work" component={MyWorkPage} />
              <Route path="/hub-settings" component={HubSettingsPage} />
              <Route path="/bot-assistant" component={BotAssistantPage} />
              <Route path="/settings" component={SettingsPage} />
              <Route component={NotFound} />
            </Switch>
            </StaffPageGuard>
          </main>
          <FollowUpAlerts />
        </div>
      </div>
    </SidebarProvider>
  );
}

function LoadingScreen() {
  return (
    <div className="flex h-screen items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary animate-pulse">
          <svg
            className="h-6 w-6 text-primary-foreground"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
            />
          </svg>
        </div>
        <Skeleton className="h-4 w-24" />
      </div>
    </div>
  );
}

function HomeRoute() {
  const { isLoading, isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const customerOAuth = isCustomerGoogleOAuthPending();

  useEffect(() => {
    if (isLoading) return;
    if (customerOAuth) {
      setLocation(customerGoogleOAuthBookPath());
      return;
    }
    if (isAuthenticated) {
      setLocation("/dashboard");
    }
  }, [isLoading, isAuthenticated, customerOAuth, setLocation]);

  if (isLoading || customerOAuth) return <LoadingScreen />;
  if (isAuthenticated) return null;
  return <LandingPage />;
}

function Router() {
  const { isLoading, isAuthenticated } = useAuth();
  const [location, setLocation] = useLocation();
  const customerOAuth = isCustomerGoogleOAuthPending();

  useEffect(() => {
    captureReferralFromLocation();
  }, [location]);

  useEffect(() => {
    if (!customerOAuth || isCustomerBookPath(location)) return;
    setLocation(customerGoogleOAuthBookPath());
  }, [customerOAuth, location, setLocation]);

  return (
    <Switch>
      <Route path="/" component={HomeRoute} />
      <Route path="/about" component={AboutPage} />
      <Route path="/contact" component={ContactPage} />
      <Route path="/terms" component={LegalPage} />
      <Route path="/privacy" component={LegalPage} />
      <Route path="/return-policy" component={LegalPage} />
      <Route path="/shipping-policy" component={LegalPage} />
      <Route path="/cancellation-policy" component={LegalPage} />
      <Route path="/auth-page" component={AuthPage} />
      <Route path="/refer" component={ReferPage} />
      <Route path="/r/:code" component={ReferralCodeRedirectPage} />
      <Route path="/book" component={CustomerPortalPage} />
      <Route path="/book/:slug" component={CustomerPortalPage} />
      <Route path="/kiosk" component={KioskPage} />
      <Route path="/kiosk/:slug" component={KioskPage} />
      <Route path="/track" component={TrackPage} />
      <Route path="/track/:ref" component={TrackPage} />
      <Route path="/quote/:token" component={QuoteAcceptPage} />
      <Route path="/bookings/camera/:draftId" component={BookingCameraPage} />
      <Route path="/s/:storeId" component={StoreCustomerOrderPage} />
      <Route path="/international-courier" component={InternationalCourierPage} />
      <Route path="/domestic-courier" component={DomesticCourierPage} />
      <Route path="/how-it-works" component={HowItWorksPage} />
      <Route path="/courier-services-hyderabad" component={CourierServicesHyderabadPage} />
      <Route path="/international-courier-hyderabad" component={InternationalCourierHyderabadPage} />
      <Route path="/courier-pickup-from-home" component={CourierPickupFromHomePage} />
      <Route path="/international-courier-charges" component={InternationalCourierChargesPage} />
      <Route path={/^\/courier-from-hyderabad-to-[a-z0-9-]+$/} component={CourierRoutePage} />
      <Route>
        {isLoading || customerOAuth ? (
          <LoadingScreen />
        ) : !isAuthenticated ? (
          <AuthPage />
        ) : (
          <AuthenticatedApp />
        )}
      </Route>
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          <GoogleTagManager />
          <MetaPixel />
          <Router />
          <WhatsAppFloatingButton />
          <Toaster />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
