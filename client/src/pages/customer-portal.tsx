import { useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import { Link, useParams, useLocation, useSearch } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Package,
  User,
  MapPin,
  Scale,
  Truck,
  Loader2,
  CheckCircle,
  Building2,
  Send,
  LogOut,
  Wand2,
  Camera,
  Upload,
  Sparkles,
  X,
  Mic,
  ClipboardList,
  Search,
  Clock,
  ArrowLeft,
  Navigation,
  UserCircle,
  Plus,
  Eye,
  LocateFixed,
  ChevronLeft,
  ChevronRight,
  Check,
} from "lucide-react";
import xgooLogo from "@assets/XGoo-Logo-Build_20251130_080529_0001_1770959369961.png";
import { ProductAttribution } from "@/components/marketing/ProductAttribution";
import { TechPartnerCredit } from "@/components/marketing/TechPartnerCredit";
import { TectangleShopsBanner } from "@/components/marketing/TectangleShopsBanner";
import { XGOO_BRAND, XGOO_MODULES, XGOO_OPS_MODULES } from "@/components/marketing/site-info";
import { PageSeo } from "@/components/seo/PageSeo";
import { captureReferralFromSearch, getStoredReferralCode } from "@/lib/referral";
import { rememberHubId, resolveHubId } from "@/lib/hub-qr";
import { BookFlowErrorBoundary } from "@/components/customer/BookFlowErrorBoundary";
import { SEO_PAGES } from "@/lib/seo";
import { trackMetaLead } from "@/lib/meta-pixel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { SavedAddressesManager, saveAddressFromBooking, suggestAddressLabel, useSavedAddresses } from "@/components/customer/SavedAddresses";
import { GooglePlacesAutocomplete } from "@/components/maps/GooglePlacesAutocomplete";
import type { SavedAddressValue } from "@/components/customer/SavedAddresses";
import { BookingTrackingPanel } from "@/components/customer/BookingTrackingPanel";
import { LinkBookingFlow } from "@/components/customer/link-booking/LinkBookingFlow";
import { BookingStatusView } from "@/components/customer/link-booking/BookingStatusView";
import {
  CustomerAuthShell,
  customerAuthFieldClass,
  customerAuthPrimaryButtonClass,
  customerAuthGoogleButtonClass,
} from "@/components/customer/CustomerAuthShell";
import { CustomerPortalShell } from "@/components/customer/CustomerPortalShell";
import { GoHome } from "@/components/customer/go/GoHome";
import { GoProfile, type GoProfileView } from "@/components/customer/go/GoProfile";
import {
  BusinessOnboarding,
  DestinationsPanel,
  SchedulePanel,
  TodayDispatch,
} from "@/components/customer/business/BusinessWorkspace";
import { OrdersPanel } from "@/components/customer/business/OrdersPanel";
import { BillsPanel } from "@/components/customer/business/BillsPanel";
import { ProHome } from "@/components/customer/business/ProHome";
import { businessApi } from "@/components/customer/business/business-api";
import { BUSINESS_STORE_TYPES, isBusinessProfileReady } from "@shared/business-courier";
import {
  ProApplicationForm,
  ProVerificationPending,
  proAccessState,
  type ProProfileStatus,
} from "@/components/customer/business/ProAccessGate";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { ComingSoonCoverage } from "@/components/customer/ComingSoonCoverage";
import { GoHelpSupport } from "@/components/customer/go/GoHelpSupport";
import type { ServiceCoverageResult } from "@shared/service-coverage";
import {
  TrackingLoadsWorkspace,
  loadProgressFromStatus,
  type LoadDetail,
  type LoadItem,
} from "@/components/customer/TrackingLoadsWorkspace";
import {
  BookShipmentWorkspace,
  DEFAULT_BOOK_FLOW_STEPS,
  STORE_DROP_BOOK_FLOW_STEPS,
  type SavedMapAddress,
  type AddressScope,
  type BookFlowStep,
  type ShipmentMapPoint,
} from "@/components/customer/BookShipmentWorkspace";
import { buildCustomerTracking, type CustomerTrackingView } from "@shared/customer-tracking";
import {
  DEFAULT_PICKUP_SETTINGS,
  enabledPickupSlots,
  mergePickupSettings,
  pickupSlotLabel,
  type PickupSettings,
} from "@shared/pickup-settings";
import { FcGoogle } from "react-icons/fc";
import { triggerGoogleSignIn } from "@/lib/google-auth";
import { CUSTOMER_GOOGLE_OAUTH_KEY } from "@/lib/customer-google-oauth";
import { cn } from "@/lib/utils";

type HubCounterInfo = {
  id: string;
  name: string;
  city?: string | null;
  state?: string | null;
  address?: string | null;
  pincode?: string | null;
  phone?: string | null;
  lat?: string | null;
  lng?: string | null;
};

interface OfficeInfo {
  id: string;
  name: string;
  city?: string;
  state?: string;
  phone?: string;
  email?: string;
  hub?: HubCounterInfo | null;
}

type HubCollectionMode = "doorstep_pickup" | "store_drop";

interface PartnerInfo {
  id: string;
  name: string;
  code: string;
}

interface CustomerUserInfo {
  id: string;
  officeId: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  accountType?: "individual" | "business" | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  defaultPickupLat?: string | null;
  defaultPickupLng?: string | null;
}

interface BookingRequestInfo {
  id: string;
  requestNumber: string;
  senderName: string;
  senderPhone: string;
  receiverName: string;
  receiverCity?: string | null;
  status: string;
  serviceType?: string | null;
  createdAt: string;
  convertedShipmentId?: string | null;
  pickupLocationName?: string | null;
  pickupLat?: string | null;
  pickupLng?: string | null;
  reviewedAt?: string | null;
  senderCity?: string | null;
  senderState?: string | null;
  senderAddress?: string | null;
  receiverState?: string | null;
  receiverAddress?: string | null;
  tracking?: {
    overallStatus: string;
    overallStatusLabel: string;
    currentLocation: string;
    currentStatusDetail: string;
    isDelivered: boolean;
    isRejected: boolean;
  };
}

interface ShipmentTrackingInfo {
  bookingNumber: string;
  awbNumber?: string | null;
  status: string;
  senderCity?: string | null;
  receiverCity?: string | null;
  serviceType: string;
  weight: string;
  bookedAt: string;
  pickedUpAt?: string | null;
  deliveredAt?: string | null;
}

type TrackTabResult =
  | ({ kind: "shipment" } & ShipmentTrackingInfo & { tracking?: CustomerTrackingView })
  | {
      kind: "booking_request";
      requestNumber: string;
      status: string;
      senderCity?: string | null;
      receiverCity?: string | null;
      createdAt: string;
      message?: string;
      tracking?: CustomerTrackingView;
    };

interface GuestBookingRef {
  id: string;
  requestNumber: string;
  savedAt: string;
}

const FALLBACK_PICKUP_SLOTS = enabledPickupSlots(DEFAULT_PICKUP_SETTINGS);

function guestBookingsStorageKey(slug: string) {
  return `xgoo_guest_bookings_${slug}`;
}

async function fetchJsonWithRetry(url: string, attempts = 3): Promise<Response> {
  let last: Response | null = null;
  for (let i = 0; i < attempts; i++) {
    const res = await fetch(url);
    if (res.ok) return res;
    last = res;
    if (i < attempts - 1) {
      await new Promise((resolve) => setTimeout(resolve, 400 * (i + 1)));
    }
  }
  return last ?? new Response(null, { status: 503 });
}

function guestModeStorageKey(slug: string) {
  return `xgoo_guest_mode_${slug}`;
}

function wantsCustomerAuthScreen(search = "") {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return (
    params.get("mode") === "login" ||
    params.get("mode") === "register" ||
    params.get("oauth") === "1" ||
    params.has("code")
  );
}

function clearCustomerOAuthParams() {
  const url = new URL(window.location.href);
  url.searchParams.delete("oauth");
  url.searchParams.delete("code");
  url.searchParams.delete("state");
  url.searchParams.delete("error");
  url.searchParams.delete("error_description");
  const next = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState({}, "", next);
}

function loadGuestBookings(slug: string): GuestBookingRef[] {
  try {
    const raw = localStorage.getItem(guestBookingsStorageKey(slug));
    const parsed = raw ? (JSON.parse(raw) as GuestBookingRef[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveGuestBookingRef(slug: string, id: string, requestNumber: string) {
  const prev = loadGuestBookings(slug);
  prev.unshift({ id, requestNumber, savedAt: new Date().toISOString() });
  localStorage.setItem(guestBookingsStorageKey(slug), JSON.stringify(prev.slice(0, 20)));
}

function useCustomerAuth(slug: string) {
  const [user, setUser] = useState<CustomerUserInfo | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const savedToken = localStorage.getItem(`xgoo_customer_token_${slug}`);
    const savedUser = localStorage.getItem(`xgoo_customer_user_${slug}`);
    if (savedToken && savedUser) {
      setToken(savedToken);
      setUser(JSON.parse(savedUser));
      fetch("/api/customer/me", {
        headers: { "x-customer-token": savedToken },
      }).then((res) => {
        if (res.ok) {
          return res.json().then((data) => {
            setUser(data);
            localStorage.setItem(`xgoo_customer_user_${slug}`, JSON.stringify(data));
          });
        } else {
          localStorage.removeItem(`xgoo_customer_token_${slug}`);
          localStorage.removeItem(`xgoo_customer_user_${slug}`);
          setToken(null);
          setUser(null);
        }
      }).catch(() => {}).finally(() => setIsLoading(false));
    } else {
      setIsLoading(false);
    }
  }, [slug]);

  const login = useCallback((userData: CustomerUserInfo, authToken: string) => {
    setUser(userData);
    setToken(authToken);
    localStorage.setItem(`xgoo_customer_token_${slug}`, authToken);
    localStorage.setItem(`xgoo_customer_user_${slug}`, JSON.stringify(userData));
  }, [slug]);

  const logout = useCallback(async () => {
    if (token) {
      await fetch("/api/customer/logout", {
        method: "POST",
        headers: { "x-customer-token": token },
      }).catch(() => {});
    }
    localStorage.removeItem(`xgoo_customer_token_${slug}`);
    localStorage.removeItem(`xgoo_customer_user_${slug}`);
    setUser(null);
    setToken(null);
  }, [slug, token]);

  return { user, token, isLoading, isAuthenticated: !!user && !!token, login, logout, setUser };
}

const registerSchema = z.object({
  name: z.string().min(1, "Name is required"),
  phone: z.string().min(10, "Valid phone number required"),
  email: z.string().email("Valid email required").optional().or(z.literal("")),
  password: z.string().min(6, "Password must be at least 6 characters").optional().or(z.literal("")),
  otp: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pincode: z.string().optional(),
  companyName: z.string().optional(),
  storeName: z.string().optional(),
  storeType: z.string().optional(),
  gstNumber: z.string().optional(),
});

const loginSchema = z.object({
  identifier: z.string().min(1, "Enter your mobile number or email"),
  password: z.string().optional(),
  otp: z.string().optional(),
});

function toFormString(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val);
}

function requiredText(label: string) {
  return z.preprocess(
    toFormString,
    z.string().trim().min(1, `${label} is required`),
  );
}

function optionalText() {
  return z.preprocess(toFormString, z.string());
}

function phoneText(label: string) {
  return z.preprocess(
    toFormString,
    z
      .string()
      .trim()
      .min(1, `${label} is required`)
      .refine((v) => v.replace(/\D/g, "").length >= 10, `${label} must be at least 10 digits`),
  );
}

function formatApiError(result: { message?: string; errors?: { path: (string | number)[]; message: string }[] }) {
  if (result.errors?.length) {
    return result.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join("; ");
  }
  return result.message || "Request failed";
}

const bookingSchema = z.object({
  senderName: requiredText("Sender name"),
  senderPhone: phoneText("Sender phone"),
  senderEmail: z.preprocess(
    toFormString,
    z.string().refine(
      (v) => !v || z.string().email().safeParse(v).success,
      "Invalid sender email",
    ),
  ),
  senderAddress: requiredText("Sender address"),
  senderAddressLine2: optionalText(),
  senderCity: requiredText("Sender city"),
  senderState: requiredText("Sender state"),
  senderPincode: requiredText("Sender pincode"),
  receiverName: requiredText("Receiver name"),
  receiverPhone: phoneText("Receiver phone"),
  receiverAddress: requiredText("Receiver address"),
  receiverAddressLine2: optionalText(),
  receiverCity: requiredText("Receiver city"),
  receiverState: requiredText("Receiver state"),
  receiverPincode: requiredText("Receiver pincode"),
  weight: z.preprocess(
    toFormString,
    z
      .string()
      .trim()
      .min(1, "Weight is required")
      .refine((v) => {
        const n = parseFloat(v);
        return Number.isFinite(n) && n > 0;
      }, "Enter a valid weight greater than 0"),
  ),
  numberOfPieces: z.preprocess(
    (val) => {
      const s = toFormString(val).trim();
      return s;
    },
    z
      .string()
      .min(1, "Number of pieces is required")
      .refine((v) => {
        const n = parseInt(v, 10);
        return Number.isFinite(n) && n >= 1;
      }, "Enter at least 1 piece"),
  ),
  contentDescription: requiredText("Package contents"),
  declaredValue: optionalText(),
  serviceType: z.preprocess(
    (val) => (val === "air" || val === "surface" ? val : "surface"),
    z.enum(["air", "surface"]),
  ),
  courierPreference: optionalText(),
  notes: optionalText(),
  packagePhotoUrls: z.array(z.string()).optional(),
  pickupDate: requiredText("Pickup date"),
  pickupTimeSlot: z.preprocess(
    (val) => toFormString(val) || "09:00-12:00",
    z.string().min(1, "Pickup time slot is required"),
  ),
});

const profileSchema = z.object({
  name: z.string().min(1, "Name is required"),
  phone: z.string().min(10, "Valid phone required"),
  email: z.string().email().optional().or(z.literal("")),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pincode: z.string().optional(),
});



function CustomerBookingFooter() {
  return (
    <footer className="border-t bg-muted/30 mt-auto">
      <div className="mx-auto max-w-3xl px-4 py-4 flex flex-col items-center gap-3 text-sm text-muted-foreground">
        <div className="flex w-full flex-col items-center justify-between gap-3 sm:flex-row">
          <ProductAttribution />
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs">
            <a href="/terms" className="hover:text-foreground hover:underline">
              Terms
            </a>
            <a href="/privacy" className="hover:text-foreground hover:underline">
              Privacy
            </a>
            <a href="/return-policy" className="hover:text-foreground hover:underline">
              Returns
            </a>
            {XGOO_OPS_MODULES.map((module) => (
              <a
                key={module.id}
                href={module.path}
                className="hover:text-foreground hover:underline"
                data-testid={`link-footer-${module.id}`}
              >
                {module.name}
              </a>
            ))}
          </div>
        </div>
        <TechPartnerCredit />
      </div>
    </footer>
  );
}

function CustomerBookingHeader({ showBack = false }: { showBack?: boolean }) {
  const [, navigate] = useLocation();

  return (
    <header className="sticky top-0 z-50 border-b border-zinc-100 bg-white">
      <div className="mx-auto max-w-3xl px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {showBack && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate("/")}
                className="shrink-0 -ml-2 rounded-none"
                data-testid="button-back-to-home"
              >
                <ArrowLeft className="h-4 w-4 mr-1" />
                <span className="hidden sm:inline">Home</span>
              </Button>
            )}
            <img src={xgooLogo} alt="XGoo" className="h-9 w-9 object-contain shrink-0" />
            <div className="min-w-0">
              <span className="text-lg font-extrabold tracking-tight text-[#FF4907] block leading-none">
                {XGOO_BRAND.productName}
              </span>
              <span className="text-[11px] text-zinc-400 block truncate">
                from {XGOO_BRAND.parentCompany}
                <span className="hidden sm:inline"> · Book a Parcel</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

function AccountKindTabs({
  value,
  onChange,
}: {
  value: "individual" | "business";
  onChange: (value: "individual" | "business") => void;
}) {
  return (
    <div className="mb-6 grid grid-cols-2 overflow-hidden rounded-xl border border-stone-200 md:rounded-none">
      {([
        { id: "individual" as const, label: XGOO_MODULES.go.name },
        { id: "business" as const, label: XGOO_MODULES.pro.name },
      ]).map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className={cn(
            "h-11 text-sm font-semibold",
            value === tab.id ? "bg-[#FF4907] text-white" : "bg-white text-stone-600 hover:bg-stone-50",
          )}
          data-testid={`button-auth-kind-${tab.id}`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

function explicitAccountKind(search = ""): "individual" | "business" | null {
  const account = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get("account");
  if (account === "business" || account === "pro") return "business";
  if (account === "individual" || account === "go") return "individual";
  return null;
}

function accountKindFromSearch(search = ""): "individual" | "business" {
  return explicitAccountKind(search) ?? "individual";
}

function persistCustomerModule(kind: "individual" | "business") {
  const url = new URL(window.location.href);
  url.searchParams.set("account", kind === "business" ? "pro" : "go");
  url.searchParams.delete("mode");
  url.searchParams.delete("oauth");
  url.searchParams.delete("code");
  url.searchParams.delete("state");
  url.searchParams.delete("error");
  url.searchParams.delete("error_description");
  window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
}

function isBusinessAccount(user?: CustomerUserInfo | null) {
  return user?.accountType === "business";
}

async function sendCustomerOtpRequest(slug: string, phone: string, purpose: "login" | "register") {
  const res = await fetch(`/api/public/office/${slug}/customer/otp/send`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone, purpose }),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.message || "Could not send OTP");
  return result as { debugOtp?: string; expiresInSec?: number };
}

function CustomerGoogleSignIn({
  slug,
  disabled,
  buttonLabel = "Continue with Google",
  dividerLabel = "or continue with email or phone",
  onSuccess,
}: {
  slug: string;
  disabled?: boolean;
  buttonLabel?: string;
  dividerLabel?: string;
  onSuccess?: (user: CustomerUserInfo, token: string) => void;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  async function handleGoogle() {
    setBusy(true);
    try {
      const googleToken = await triggerGoogleSignIn();
      const res = await fetch(`/api/public/office/${slug}/customer/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: googleToken }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(result.message || "Google sign-in failed");
      }
      persistCustomerModule("business");
      toast({ title: "Welcome!", description: `Signed in as ${result.user.name}` });
      if (onSuccess) {
        onSuccess(result.user, result.token);
      } else {
        window.location.reload();
      }
    } catch (error: unknown) {
      toast({
        title: "Google sign-in failed",
        description: error instanceof Error ? error.message : "Try again.",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || busy}
        onClick={handleGoogle}
        className={customerAuthGoogleButtonClass}
        data-testid="button-google-auth"
      >
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <FcGoogle className="h-5 w-5" />}
        {buttonLabel}
      </Button>
      <div className="relative my-6">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-stone-200" />
        </div>
        <div className="relative flex justify-center text-xs">
          <span className="bg-white px-3 text-stone-400">{dividerLabel}</span>
        </div>
      </div>
    </>
  );
}

function LoginForm({
  slug,
  office,
  kind,
  onKindChange,
  onLogin,
  onToggle,
}: {
  slug: string;
  office: OfficeInfo;
  kind: "individual" | "business";
  onKindChange: (value: "individual" | "business") => void;
  onLogin: (user: CustomerUserInfo, token: string) => void;
  onToggle: () => void;
}) {
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const form = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: "", password: "", otp: "" },
  });

  async function handleSendOtp() {
    const phone = form.getValues("identifier");
    setOtpSending(true);
    try {
      const result = await sendCustomerOtpRequest(slug, phone, "login");
      toast({
        title: "OTP sent",
        description: result.debugOtp
          ? `Use ${result.debugOtp} to sign in (test mode).`
          : "Enter the code sent to your mobile number.",
      });
    } catch (err: any) {
      toast({ title: "Could not send OTP", description: err.message, variant: "destructive" });
    } finally {
      setOtpSending(false);
    }
  }

  async function handleLogin(data: z.infer<typeof loginSchema>) {
    setIsSubmitting(true);
    try {
      const identifier = data.identifier.trim();
      const payload = {
        accountType: kind,
        ...(identifier.includes("@")
          ? { email: identifier, password: data.password }
          : kind === "individual"
            ? { phone: identifier, otp: data.otp }
            : { phone: identifier, password: data.password }),
      };
      const res = await fetch(`/api/public/office/${slug}/customer/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.message);
      persistCustomerModule(kind);
      onLogin(result.user, result.token);
      toast({ title: "Welcome back!", description: `Logged in as ${result.user.name}` });
    } catch (err: any) {
      toast({ title: "Login Failed", description: err.message, variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <CustomerAuthShell
      title={`Sign in to ${kind === "individual" ? XGOO_MODULES.go.name : XGOO_MODULES.pro.name}`}
      subtitle={
        kind === "individual"
          ? `${XGOO_MODULES.go.meaning} Sign in with your mobile number and OTP.`
          : `${XGOO_MODULES.pro.meaning}. Sign in with Google, email, or phone.`
      }
      officeName={office.name}
    >
      <h2 className="sr-only" data-testid="text-auth-title">
        Welcome Back
      </h2>
      <AccountKindTabs value={kind} onChange={onKindChange} />
      {kind === "business" ? (
        <TectangleShopsBanner compact className="mb-4" />
      ) : null}
      {kind === "business" ? (
        <CustomerGoogleSignIn
          slug={slug}
          disabled={isSubmitting}
          buttonLabel="Sign in with Google"
          dividerLabel="or sign in with email or phone"
          onSuccess={onLogin}
        />
      ) : null}
      <Form {...form}>
        <form onSubmit={form.handleSubmit(handleLogin)} className="space-y-4">
          <FormField
            control={form.control}
            name="identifier"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="sr-only">{kind === "individual" ? "Mobile number" : "Email or phone"}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    placeholder={kind === "individual" ? "Mobile number" : "Email or phone number"}
                    autoComplete={kind === "individual" ? "tel" : "username"}
                    className={customerAuthFieldClass}
                    data-testid="input-login-phone"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          {kind === "individual" ? (
            <div className="flex gap-2">
              <FormField
                control={form.control}
                name="otp"
                render={({ field }) => (
                  <FormItem className="flex-1">
                    <FormLabel className="sr-only">OTP</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="6-digit OTP"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        className={customerAuthFieldClass}
                        data-testid="input-login-otp"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button
                type="button"
                variant="outline"
                className="h-[52px] rounded-none"
                disabled={otpSending}
                onClick={handleSendOtp}
                data-testid="button-send-login-otp"
              >
                {otpSending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send OTP"}
              </Button>
            </div>
          ) : (
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="sr-only">Password</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      type="password"
                      placeholder="Password"
                      autoComplete="current-password"
                      className={customerAuthFieldClass}
                      data-testid="input-login-password"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}
          <p className="text-center text-sm text-stone-600 pt-2">
            Don&apos;t have an account?{" "}
            <button
              type="button"
              onClick={onToggle}
              className="font-semibold text-[#FF4907] hover:underline"
              data-testid="button-toggle-auth-mode"
            >
              Sign up
            </button>
          </p>
          <Button
            type="submit"
            className={customerAuthPrimaryButtonClass}
            disabled={isSubmitting}
            data-testid="button-login"
          >
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            {kind === "individual" ? "Verify OTP" : "Log In"}
          </Button>
        </form>
      </Form>
    </CustomerAuthShell>
  );
}

function RegisterForm({
  slug,
  office,
  kind,
  onKindChange,
  onLogin,
  onToggle,
}: {
  slug: string;
  office: OfficeInfo;
  kind: "individual" | "business";
  onKindChange: (value: "individual" | "business") => void;
  onLogin: (user: CustomerUserInfo, token: string) => void;
  onToggle: () => void;
}) {
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const form = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: "",
      phone: "",
      email: "",
      password: "",
      otp: "",
      address: "",
      city: "",
      state: "",
      pincode: "",
      companyName: "",
      storeName: "",
      storeType: "",
      gstNumber: "",
    },
  });

  async function handleSendOtp() {
    const phone = form.getValues("phone");
    setOtpSending(true);
    try {
      const result = await sendCustomerOtpRequest(slug, phone, "register");
      toast({
        title: "OTP sent",
        description: result.debugOtp
          ? `Use ${result.debugOtp} to create your account (test mode).`
          : "Enter the code sent to your mobile number.",
      });
    } catch (err: any) {
      toast({ title: "Could not send OTP", description: err.message, variant: "destructive" });
    } finally {
      setOtpSending(false);
    }
  }

  async function handleRegister(data: z.infer<typeof registerSchema>) {
    if (kind === "individual" && !data.otp?.trim()) {
      toast({ title: "OTP required", description: "Send and enter the OTP from your mobile number.", variant: "destructive" });
      return;
    }
    if (kind === "business" && (!data.email || !data.password || data.password.length < 6)) {
      toast({ title: "XGoo Pro details needed", description: "Enter a work email and a password of at least 6 characters.", variant: "destructive" });
      return;
    }
    if (
      kind === "business" &&
      (!data.companyName?.trim() ||
        !data.storeName?.trim() ||
        !data.storeType ||
        !data.gstNumber?.trim() ||
        !data.address?.trim())
    ) {
      toast({
        title: "Business details needed",
        description: "Add business name, store name, GSTIN, category, and store address. Command verifies these before Pro opens.",
        variant: "destructive",
      });
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/public/office/${slug}/customer/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...data,
          accountType: kind,
          ...(kind === "individual" ? { password: undefined } : { otp: undefined }),
        }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.message);
      persistCustomerModule(kind);
      onLogin(result.user, result.token);
      toast({
        title: kind === "business" ? "Submitted for verification" : "Account Created!",
        description:
          kind === "business"
            ? `${XGOO_MODULES.command.name} will verify your store before Pro opens.`
            : `Welcome, ${result.user.name}`,
      });
    } catch (err: any) {
      toast({ title: "Registration Failed", description: err.message, variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <CustomerAuthShell
      title={`Create ${kind === "individual" ? XGOO_MODULES.go.name : XGOO_MODULES.pro.name} account`}
      subtitle={
        kind === "individual"
          ? `${XGOO_MODULES.go.meaning} Create an account with your mobile number and OTP, or book a pickup first.`
          : `${XGOO_MODULES.pro.meaning}. Add your business, store, GST, and category. ${XGOO_MODULES.command.name} verifies these before Pro opens.`
      }
      officeName={office.name}
    >
      <h2 className="sr-only" data-testid="text-auth-title">
        Create Account
      </h2>
      <AccountKindTabs value={kind} onChange={onKindChange} />
      {kind === "business" ? (
        <TectangleShopsBanner compact className="mb-4" />
      ) : null}
      {kind === "business" ? (
        <CustomerGoogleSignIn
          slug={slug}
          disabled={isSubmitting}
          buttonLabel="Sign up with Google"
          dividerLabel="or sign up with email or phone"
          onSuccess={onLogin}
        />
      ) : null}
      <Form {...form}>
        <form onSubmit={form.handleSubmit(handleRegister)} className="space-y-3">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="sr-only">Full Name</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    placeholder="Full name *"
                    autoComplete="name"
                    className={customerAuthFieldClass}
                    data-testid="input-register-name"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className="grid gap-3 grid-cols-1 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="phone"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="sr-only">Phone</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder="Phone *"
                      autoComplete="tel"
                      className={customerAuthFieldClass}
                      data-testid="input-register-phone"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="sr-only">Email</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      type="email"
                      placeholder={kind === "business" ? "Work email *" : "Email (optional)"}
                      autoComplete="email"
                      className={customerAuthFieldClass}
                      data-testid="input-register-email"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          {kind === "individual" ? (
            <div className="flex gap-2">
              <FormField
                control={form.control}
                name="otp"
                render={({ field }) => (
                  <FormItem className="flex-1">
                    <FormLabel className="sr-only">OTP</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="6-digit OTP"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        className={customerAuthFieldClass}
                        data-testid="input-register-otp"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button
                type="button"
                variant="outline"
                className="h-[52px] rounded-none"
                disabled={otpSending}
                onClick={handleSendOtp}
                data-testid="button-send-register-otp"
              >
                {otpSending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send OTP"}
              </Button>
            </div>
          ) : (
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="sr-only">Password</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      type="password"
                      placeholder="Password (min 6 characters) *"
                      autoComplete="new-password"
                      className={customerAuthFieldClass}
                      data-testid="input-register-password"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}
          {kind === "business" ? (
            <>
              <FormField
                control={form.control}
                name="companyName"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="Business name *"
                        className={customerAuthFieldClass}
                        data-testid="input-register-company"
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="storeName"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="Store name *"
                        className={customerAuthFieldClass}
                        data-testid="input-register-store"
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="gstNumber"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="GSTIN *"
                        maxLength={15}
                        className={customerAuthFieldClass}
                        data-testid="input-register-gst"
                        onChange={(event) => field.onChange(event.target.value.toUpperCase())}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
              <div>
                <p className="mb-2 text-xs font-medium text-stone-600">Business category *</p>
                <div className="flex flex-wrap gap-2">
                  {BUSINESS_STORE_TYPES.map((type) => (
                    <button
                      key={type.id}
                      type="button"
                      onClick={() => form.setValue("storeType", type.id)}
                      className={
                        form.watch("storeType") === type.id
                          ? "rounded-full border border-[#FF4907] bg-[#FF4907] px-3 py-2 text-sm font-semibold text-white md:rounded-none"
                          : "rounded-full border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700 md:rounded-none"
                      }
                      data-testid={`chip-register-store-type-${type.id}`}
                    >
                      {type.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : null}
          <FormField
            control={form.control}
            name="address"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="sr-only">Address</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    placeholder={kind === "business" ? "Store address *" : "Pickup address (optional)"}
                    className={customerAuthFieldClass}
                    data-testid="input-register-address"
                  />
                </FormControl>
              </FormItem>
            )}
          />
          <div className="grid gap-3 grid-cols-1 sm:grid-cols-3">
            <FormField
              control={form.control}
              name="city"
              render={({ field }) => (
                <FormItem>
                  <FormControl>
                    <Input {...field} placeholder="City" className={customerAuthFieldClass} data-testid="input-register-city" />
                  </FormControl>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="state"
              render={({ field }) => (
                <FormItem>
                  <FormControl>
                    <Input {...field} placeholder="State" className={customerAuthFieldClass} data-testid="input-register-state" />
                  </FormControl>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="pincode"
              render={({ field }) => (
                <FormItem>
                  <FormControl>
                    <Input {...field} placeholder="Pincode" className={customerAuthFieldClass} data-testid="input-register-pincode" />
                  </FormControl>
                </FormItem>
              )}
            />
          </div>
          <p className="text-center text-sm text-stone-600 pt-2">
            Already have an account?{" "}
            <button
              type="button"
              onClick={onToggle}
              className="font-semibold text-[#FF4907] hover:underline"
              data-testid="button-toggle-auth-mode"
            >
              Sign in
            </button>
          </p>
          <Button
            type="submit"
            className={customerAuthPrimaryButtonClass}
            disabled={isSubmitting}
            data-testid="button-register"
          >
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            Create Account
          </Button>
        </form>
      </Form>
    </CustomerAuthShell>
  );
}

function AuthPage({ slug, office, onLogin }: {
  slug: string;
  office: OfficeInfo;
  onLogin: (user: CustomerUserInfo, token: string) => void;
}) {
  const [mode, setMode] = useState<"login" | "register">(() => {
    if (typeof window === "undefined") return "login";
    const m = new URLSearchParams(window.location.search).get("mode");
    return m === "register" ? "register" : "login";
  });
  const [kind, setKind] = useState<"individual" | "business">(() => {
    if (typeof window === "undefined") return "individual";
    return accountKindFromSearch(window.location.search);
  });
  const toggle = useCallback(() => setMode((m) => (m === "login" ? "register" : "login")), []);
  const handleKindChange = useCallback((value: "individual" | "business") => {
    setKind(value);
    const url = new URL(window.location.href);
    url.searchParams.set("mode", mode);
    url.searchParams.set("account", value === "business" ? "pro" : "go");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  }, [mode]);

  if (mode === "register") {
    return (
      <RegisterForm
        slug={slug}
        office={office}
        kind={kind}
        onKindChange={handleKindChange}
        onLogin={onLogin}
        onToggle={toggle}
      />
    );
  }
  return (
    <LoginForm
      slug={slug}
      office={office}
      kind={kind}
      onKindChange={handleKindChange}
      onLogin={onLogin}
      onToggle={toggle}
    />
  );
}

function statusColor(status: string) {
  switch (status) {
    case "pending": return "secondary";
    case "approved": case "converted": return "default";
    case "rejected": return "destructive";
    case "booked": return "secondary";
    case "picked_up": return "default";
    case "in_transit": return "default";
    case "delivered": return "default";
    default: return "secondary";
  }
}

function statusLabel(status: string) {
  return status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function mapRequestForTracking(request: BookingRequestInfo) {
  return {
    status: request.status,
    createdAt: request.createdAt,
    reviewedAt: request.reviewedAt,
    pickupLocationName: request.pickupLocationName,
    senderCity: request.senderCity,
    senderState: request.senderState,
    senderAddress: request.senderAddress,
    receiverCity: request.receiverCity,
    receiverState: request.receiverState,
    receiverAddress: request.receiverAddress,
  };
}

function mapShipmentForTracking(shipment: ShipmentTrackingInfo | null | undefined) {
  if (!shipment) return null;
  return {
    status: shipment.status,
    bookedAt: shipment.bookedAt,
    pickedUpAt: shipment.pickedUpAt,
    deliveredAt: shipment.deliveredAt,
    senderCity: shipment.senderCity,
    receiverCity: shipment.receiverCity,
    bookingNumber: shipment.bookingNumber,
    awbNumber: shipment.awbNumber,
  };
}

function bookingToLoadItem(b: BookingRequestInfo): LoadItem {
  const status = b.tracking?.overallStatus ?? b.status;
  return {
    id: b.id,
    requestNumber: b.requestNumber,
    status,
    statusLabel: b.tracking?.overallStatusLabel ?? statusLabel(status),
    senderName: b.senderName,
    receiverName: b.receiverName,
    fromLabel: b.senderCity || b.pickupLocationName || "Pickup",
    toLabel: b.receiverCity || "Destination",
    createdAt: b.createdAt,
    progress: loadProgressFromStatus(status),
    phone: b.senderPhone,
  };
}

function MyBookingsTab({
  token,
  onBookShipment,
  focusId,
  onFocusConsumed,
  addLabel,
  emptyHint,
  listLayout,
  detailView,
}: {
  token: string;
  onBookShipment: () => void;
  focusId?: string | null;
  onFocusConsumed?: () => void;
  addLabel?: string;
  emptyHint?: string;
  listLayout?: "cards" | "table";
  /** Full-page detail (booking → pickup → tracking) instead of the side panel. */
  detailView?: (id: string, close: () => void) => ReactNode;
}) {
  const [bookings, setBookings] = useState<BookingRequestInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedBooking, setSelectedBooking] = useState<string | null>(null);
  const [bookingDetail, setBookingDetail] = useState<{
    request: BookingRequestInfo;
    shipment: ShipmentTrackingInfo | null;
    tracking: CustomerTrackingView;
  } | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  const loadBookings = useCallback(async () => {
    try {
      const res = await fetch("/api/customer/bookings", {
        headers: { "x-customer-token": token },
      });
      if (!res.ok) return;
      const data = await res.json();
      setBookings(data);
    } catch {
      // ignore
    }
  }, [token]);

  useEffect(() => {
    setIsLoading(true);
    loadBookings().finally(() => setIsLoading(false));
  }, [loadBookings]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      loadBookings();
    }, 30000);
    const onFocus = () => loadBookings();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [loadBookings]);

  const loadBookingDetail = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/customer/bookings/${id}`, {
        headers: { "x-customer-token": token },
      });
      if (!res.ok) return null;
      const data = await res.json();
      const request = data.request as BookingRequestInfo;
      const shipment = data.shipment as ShipmentTrackingInfo | null;
      const tracking =
        data.tracking ??
        buildCustomerTracking(mapRequestForTracking(request), mapShipmentForTracking(shipment));
      return { request, shipment, tracking };
    },
    [token],
  );

  const viewDetail = useCallback(
    async (id: string) => {
      setSelectedBooking(id);
      setIsLoadingDetail(true);
      setBookingDetail(null);
      try {
        const detail = await loadBookingDetail(id);
        if (detail) setBookingDetail(detail);
      } catch {
        // ignore
      }
      setIsLoadingDetail(false);
    },
    [loadBookingDetail],
  );

  useEffect(() => {
    if (!focusId) return;
    void viewDetail(focusId).finally(() => onFocusConsumed?.());
  }, [focusId, viewDetail, onFocusConsumed]);

  useEffect(() => {
    if (!selectedBooking) return;
    const interval = window.setInterval(async () => {
      const detail = await loadBookingDetail(selectedBooking);
      if (detail) setBookingDetail(detail);
    }, 15000);
    return () => window.clearInterval(interval);
  }, [selectedBooking, loadBookingDetail]);

  const loads = bookings.map(bookingToLoadItem);

  if (detailView && selectedBooking) {
    const close = () => {
      setSelectedBooking(null);
      setBookingDetail(null);
    };
    return (
      <div className="h-full overflow-y-auto">
        <div className="mx-auto max-w-lg px-4 pt-4">
          <button
            type="button"
            onClick={close}
            className="inline-flex items-center gap-1 text-sm font-medium text-zinc-600 hover:text-zinc-900"
            data-testid="button-bookings-back"
          >
            <ChevronLeft className="h-4 w-4" /> My bookings
          </button>
        </div>
        {detailView(selectedBooking, close)}
      </div>
    );
  }

  const detail: LoadDetail | null =
    bookingDetail && selectedBooking === bookingDetail.request.id
      ? {
          requestNumber: bookingDetail.request.requestNumber,
          statusLabel: bookingDetail.tracking.overallStatusLabel,
          senderName: bookingDetail.request.senderName,
          senderPhone: bookingDetail.request.senderPhone,
          receiverName: bookingDetail.request.receiverName,
          receiverCity: bookingDetail.request.receiverCity ?? undefined,
          pickupLocationName: bookingDetail.request.pickupLocationName ?? undefined,
          tracking: bookingDetail.tracking,
          bookingNumber: bookingDetail.shipment?.bookingNumber,
          awbNumber: bookingDetail.shipment?.awbNumber,
          mapLat: bookingDetail.request.pickupLat
            ? parseFloat(bookingDetail.request.pickupLat)
            : null,
          mapLng: bookingDetail.request.pickupLng
            ? parseFloat(bookingDetail.request.pickupLng)
            : null,
        }
      : null;

  return (
    <TrackingLoadsWorkspace
      loads={loads}
      isLoading={isLoading}
      selectedId={selectedBooking}
      onSelect={viewDetail}
      onAddLoad={onBookShipment}
      detail={detail}
      detailLoading={isLoadingDetail}
      addLabel={addLabel}
      emptyHint={emptyHint}
      listLayout={listLayout}
      onCloseDetail={() => {
        setSelectedBooking(null);
        setBookingDetail(null);
      }}
    />
  );
}

function mapShipmentForGuest(s: Record<string, unknown> | null | undefined): ShipmentTrackingInfo | null {
  if (!s || typeof s !== "object") return null;
  return {
    bookingNumber: String(s.bookingNumber ?? ""),
    awbNumber: (s.awbNumber as string) ?? null,
    status: String(s.status ?? ""),
    senderCity: (s.senderCity as string) ?? null,
    receiverCity: (s.receiverCity as string) ?? null,
    serviceType: String(s.serviceType ?? ""),
    weight: String(s.weight ?? ""),
    bookedAt: String(s.bookedAt ?? ""),
    pickedUpAt: (s.pickedUpAt as string) ?? null,
    deliveredAt: (s.deliveredAt as string) ?? null,
  };
}

function GuestBookingsTab({ slug, refreshTick }: { slug: string; refreshTick: number }) {
  const { toast } = useToast();
  const [refs, setRefs] = useState<GuestBookingRef[]>([]);
  const [selectedRequestNumber, setSelectedRequestNumber] = useState<string | null>(null);
  const [bookingDetail, setBookingDetail] = useState<{
    request: BookingRequestInfo;
    shipment: ShipmentTrackingInfo | null;
    tracking: CustomerTrackingView;
  } | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  useEffect(() => {
    setRefs(loadGuestBookings(slug));
  }, [slug, refreshTick]);

  async function viewDetail(requestNumber: string) {
    setSelectedRequestNumber(requestNumber);
    setIsLoadingDetail(true);
    setBookingDetail(null);
    try {
      const res = await fetch(
        `/api/public/office/${encodeURIComponent(slug)}/booking-request/${encodeURIComponent(requestNumber)}`
      );
      if (!res.ok) {
        toast({ title: "Not found", description: "Could not load this booking. Try Track with your request number.", variant: "destructive" });
        setSelectedRequestNumber(null);
        return;
      }
      const data = await res.json();
      const r = data.request;
      if (!r) {
        toast({ title: "Not found", description: "Invalid response from server.", variant: "destructive" });
        setSelectedRequestNumber(null);
        return;
      }
      const request: BookingRequestInfo = {
        id: r.id,
        requestNumber: r.requestNumber,
        senderName: r.senderName,
        senderPhone: r.senderPhone,
        receiverName: r.receiverName,
        receiverCity: r.receiverCity,
        status: r.status,
        serviceType: r.serviceType,
        createdAt: r.createdAt,
        convertedShipmentId: r.convertedShipmentId,
        pickupLocationName: r.pickupLocationName,
        reviewedAt: r.reviewedAt,
        senderCity: r.senderCity,
        senderState: r.senderState,
        senderAddress: r.senderAddress,
        receiverState: r.receiverState,
        receiverAddress: r.receiverAddress,
      };
      const shipment = mapShipmentForGuest(data.shipment);
      const tracking =
        data.tracking ??
        buildCustomerTracking(mapRequestForTracking(request), mapShipmentForTracking(shipment));
      setBookingDetail({ request, shipment, tracking });
    } catch {
      toast({ title: "Error", description: "Could not load booking details.", variant: "destructive" });
      setSelectedRequestNumber(null);
    } finally {
      setIsLoadingDetail(false);
    }
  }

  if (selectedRequestNumber) {
    if (isLoadingDetail || !bookingDetail) {
      return (
        <div className="mx-auto max-w-2xl py-4">
          <Button variant="ghost" size="sm" onClick={() => { setSelectedRequestNumber(null); setBookingDetail(null); }} className="mb-4">
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>
          <Skeleton className="h-48 w-full" />
        </div>
      );
    }
    const { request, shipment, tracking } = bookingDetail;
    return (
      <div className="mx-auto max-w-2xl py-4">
        <Button variant="ghost" size="sm" onClick={() => { setSelectedRequestNumber(null); setBookingDetail(null); }} className="mb-4" data-testid="button-guest-back-to-bookings">
          <ArrowLeft className="h-4 w-4 mr-1" /> Back to My bookings
        </Button>
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between flex-wrap gap-2">
              <CardTitle className="text-lg" data-testid="text-guest-detail-request-number">#{request.requestNumber}</CardTitle>
              <Badge variant={statusColor(tracking.overallStatus)}>{tracking.overallStatusLabel}</Badge>
            </div>
            <CardDescription>
              Submitted {new Date(request.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-sm font-medium mb-1">Sender</p>
                <p className="text-sm">{request.senderName}</p>
                <p className="text-sm text-muted-foreground">{request.senderPhone}</p>
              </div>
              <div>
                <p className="text-sm font-medium mb-1">Receiver</p>
                <p className="text-sm">{request.receiverName}</p>
                <p className="text-sm text-muted-foreground">{request.receiverCity || "N/A"}</p>
              </div>
            </div>
            {request.pickupLocationName && (
              <div>
                <p className="text-sm font-medium mb-1">Pickup Location</p>
                <p className="text-sm text-muted-foreground flex items-start gap-1">
                  <MapPin className="h-3 w-3 mt-0.5 shrink-0" />
                  {request.pickupLocationName}
                </p>
              </div>
            )}
            <BookingTrackingPanel
              tracking={tracking}
              bookingNumber={shipment?.bookingNumber}
              awbNumber={shipment?.awbNumber}
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl py-4">
      <h2 className="text-xl font-bold mb-2" data-testid="text-guest-my-bookings-title">My bookings (this device)</h2>
      <p className="text-sm text-muted-foreground mb-4">
        Request numbers you create as a guest are saved in this browser. You can also use Track and enter any request, booking, or AWB number.
      </p>
      {refs.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Package className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <p className="text-muted-foreground">No guest bookings saved yet. Submit a booking from the Book tab.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {refs.map((ref) => (
            <Card
              key={`${ref.id}-${ref.requestNumber}`}
              className="hover-elevate cursor-pointer"
              onClick={() => viewDetail(ref.requestNumber)}
              data-testid={`card-guest-booking-${ref.requestNumber}`}
            >
              <CardContent className="py-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <p className="font-mono font-bold text-sm">#{ref.requestNumber}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Saved {new Date(ref.savedAt).toLocaleString("en-IN")}
                    </p>
                  </div>
                  <Eye className="h-4 w-4 text-muted-foreground" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function TrackTab({ slug }: { slug: string }) {
  const [trackingNumber, setTrackingNumber] = useState("");
  const [result, setResult] = useState<TrackTabResult | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const { toast } = useToast();

  async function handleTrack() {
    if (!trackingNumber.trim()) return;
    setIsSearching(true);
    setNotFound(false);
    setResult(null);
    try {
      const res = await fetch(
        `/api/public/office/${encodeURIComponent(slug)}/track/${encodeURIComponent(trackingNumber.trim())}`
      );
      if (res.status === 404) {
        setNotFound(true);
      } else if (res.ok) {
        setResult((await res.json()) as TrackTabResult);
      } else {
        const err = await res.json().catch(() => ({}));
        toast({ title: "Error", description: err.message || "Could not look up this number", variant: "destructive" });
      }
    } catch {
      toast({ title: "Error", description: "Failed to track shipment", variant: "destructive" });
    } finally {
      setIsSearching(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg py-4">
      <h2 className="text-xl font-bold mb-4" data-testid="text-track-title">Track booking</h2>
      <p className="text-sm text-muted-foreground mb-4">
        Enter your request number (e.g. BR…), booking number, or AWB for this office.
      </p>
      <Card>
        <CardContent className="pt-6 space-y-4">
          <div className="flex gap-2">
            <Input
              value={trackingNumber}
              onChange={(e) => setTrackingNumber(e.target.value)}
              placeholder="Request #, booking #, or AWB"
              onKeyDown={(e) => e.key === "Enter" && handleTrack()}
              data-testid="input-tracking-number"
            />
            <Button onClick={handleTrack} disabled={isSearching} data-testid="button-track">
              {isSearching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            </Button>
          </div>

          {notFound && (
            <div className="text-center py-6">
              <Package className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground" data-testid="text-not-found">No booking found with this number for this office</p>
            </div>
          )}

          {result?.kind === "booking_request" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <p className="text-xs text-muted-foreground">Request number</p>
                  <p className="font-mono font-bold" data-testid="text-track-result-number">{result.requestNumber}</p>
                </div>
                <Badge variant={statusColor(result.tracking?.overallStatus ?? result.status)}>
                  {result.tracking?.overallStatusLabel ?? statusLabel(result.status)}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><p className="text-muted-foreground">From</p><p>{result.senderCity || "N/A"}</p></div>
                <div><p className="text-muted-foreground">To</p><p>{result.receiverCity || "N/A"}</p></div>
              </div>
              {result.createdAt && (
                <p className="text-xs text-muted-foreground">
                  Submitted {new Date(result.createdAt).toLocaleString("en-IN")}
                </p>
              )}
              <BookingTrackingPanel
                tracking={
                  result.tracking ??
                  buildCustomerTracking(
                    {
                      status: result.status,
                      createdAt: result.createdAt,
                      senderCity: result.senderCity,
                      receiverCity: result.receiverCity,
                    },
                    null,
                  )
                }
              />
            </div>
          )}

          {result?.kind === "shipment" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><p className="text-muted-foreground">From</p><p>{result.senderCity || "N/A"}</p></div>
                <div><p className="text-muted-foreground">To</p><p>{result.receiverCity || "N/A"}</p></div>
                <div><p className="text-muted-foreground">Service</p><p className="capitalize">{result.serviceType}</p></div>
                <div><p className="text-muted-foreground">Weight</p><p>{result.weight} kg</p></div>
              </div>
              <BookingTrackingPanel
                tracking={
                  result.tracking ??
                  buildCustomerTracking(
                    {
                      status: "converted",
                      createdAt: result.bookedAt,
                      senderCity: result.senderCity,
                      receiverCity: result.receiverCity,
                    },
                    {
                      status: result.status,
                      bookedAt: result.bookedAt,
                      pickedUpAt: result.pickedUpAt,
                      deliveredAt: result.deliveredAt,
                      senderCity: result.senderCity,
                      receiverCity: result.receiverCity,
                      bookingNumber: result.bookingNumber,
                      awbNumber: result.awbNumber,
                    },
                  )
                }
                bookingNumber={result.bookingNumber}
                awbNumber={result.awbNumber}
              />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function AccountTab({
  token,
  user,
  onUserUpdate,
  onLogout,
  showAddresses = true,
  showLogout = true,
  title = "My Account",
  nameLabel = "Full Name",
}: {
  token: string;
  user: CustomerUserInfo;
  onUserUpdate: (user: CustomerUserInfo) => void;
  onLogout: () => void;
  showAddresses?: boolean;
  showLogout?: boolean;
  title?: string;
  nameLabel?: string;
}) {
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const form = useForm<z.infer<typeof profileSchema>>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: user.name || "",
      phone: user.phone || "",
      email: user.email || "",
      address: user.address || "",
      city: user.city || "",
      state: user.state || "",
      pincode: user.pincode || "",
    },
  });

  async function onSubmit(data: z.infer<typeof profileSchema>) {
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/customer/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-customer-token": token },
        body: JSON.stringify(data),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.message);
      onUserUpdate(result);
      toast({ title: "Profile Updated", description: "Your details have been saved." });
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg py-4">
      <h2 className="text-xl font-bold mb-4" data-testid="text-account-title">{title}</h2>
      <Card>
        <CardContent className="pt-6">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField control={form.control} name="name" render={({ field }) => (
                <FormItem><FormLabel>{nameLabel}</FormLabel><FormControl><Input {...field} data-testid="input-profile-name" /></FormControl><FormMessage /></FormItem>
              )} />
              <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                <FormField control={form.control} name="phone" render={({ field }) => (
                  <FormItem><FormLabel>Phone</FormLabel><FormControl><Input {...field} data-testid="input-profile-phone" /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="email" render={({ field }) => (
                  <FormItem><FormLabel>Email</FormLabel><FormControl><Input {...field} type="email" data-testid="input-profile-email" /></FormControl></FormItem>
                )} />
              </div>
              <FormField control={form.control} name="address" render={({ field }) => (
                <FormItem><FormLabel>Default Address</FormLabel><FormControl><Input {...field} data-testid="input-profile-address" /></FormControl></FormItem>
              )} />
              <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
                <FormField control={form.control} name="city" render={({ field }) => (
                  <FormItem><FormLabel>City</FormLabel><FormControl><Input {...field} data-testid="input-profile-city" /></FormControl></FormItem>
                )} />
                <FormField control={form.control} name="state" render={({ field }) => (
                  <FormItem><FormLabel>State</FormLabel><FormControl><Input {...field} data-testid="input-profile-state" /></FormControl></FormItem>
                )} />
                <FormField control={form.control} name="pincode" render={({ field }) => (
                  <FormItem><FormLabel>Pincode</FormLabel><FormControl><Input {...field} data-testid="input-profile-pincode" /></FormControl></FormItem>
                )} />
              </div>
              <Button type="submit" className="w-full" disabled={isSubmitting} data-testid="button-save-profile">
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                Save Changes
              </Button>
            </form>
          </Form>
          {showLogout ? (
          <div className="mt-6 pt-6 border-t">
            <Button variant="outline" className="w-full" onClick={onLogout} data-testid="button-logout">
              <LogOut className="h-4 w-4 mr-2" /> Sign Out
            </Button>
          </div>
          ) : null}
        </CardContent>
      </Card>
      {showAddresses ? <SavedAddressesManager token={token} /> : null}
    </div>
  );
}

export default function CustomerPortalPage() {
  const params = useParams<{ slug?: string }>();
  const search = useSearch();
  const { toast } = useToast();
  const routeSlug = params.slug || "";
  const [slug, setSlug] = useState(routeSlug);
  const [office, setOffice] = useState<OfficeInfo | null>(null);
  const [partners, setPartners] = useState<PartnerInfo[]>([]);
  const [isLoadingOffice, setIsLoadingOffice] = useState(true);
  const [officeError, setOfficeError] = useState(false);
  const auth = useCustomerAuth(slug);
  const queryClient = useQueryClient();

  useEffect(() => {
    captureReferralFromSearch(search);
  }, [search]);
  const [activeTab, setActiveTab] = useState("book");
  const [goProfileView, setGoProfileView] = useState<GoProfileView>("menu");
  const [focusBookingId, setFocusBookingId] = useState<string | null>(null);
  const [pickupCustomerId, setPickupCustomerId] = useState<string | null>(null);
  const businessLanded = useRef(false);
  const goLanded = useRef(false);
  const isBusiness = Boolean(
    auth.isAuthenticated &&
      isBusinessAccount(auth.user) &&
      (explicitAccountKind(search) ?? explicitAccountKind(typeof window === "undefined" ? "" : window.location.search)) !== "individual",
  );
  const businessProfileQuery = useQuery({
    queryKey: ["/api/customer/business/profile"],
    queryFn: ({ signal }) => businessApi(auth.token!).profile(signal),
    enabled: Boolean(isBusiness && auth.token),
  });
  const coverageQuery = useQuery({
    queryKey: ["/api/customer/service-coverage", auth.token],
    enabled: Boolean(auth.isAuthenticated && auth.token),
    queryFn: async () => {
      const res = await fetch("/api/customer/service-coverage", {
        headers: { "x-customer-token": auth.token! },
      });
      if (!res.ok) throw new Error("Failed to check service coverage");
      return (await res.json()) as ServiceCoverageResult;
    },
  });
  const saveCoverageLocation = useMutation({
    mutationFn: async (pincode: string) => {
      const res = await fetch("/api/customer/service-coverage/location", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-customer-token": auth.token! },
        body: JSON.stringify({ pincode }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((json as { message?: string }).message || "Could not check this pincode");
      }
      return json as ServiceCoverageResult;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["/api/customer/service-coverage", auth.token], data);
      if (data.served) {
        toast({ title: "You're in our service area", description: data.message });
      } else {
        toast({ title: "Not in range yet", description: data.message });
      }
    },
    onError: (error: Error) => {
      toast({ title: "Could not check location", description: error.message, variant: "destructive" });
    },
  });
  const coverageLocked = Boolean(
    auth.isAuthenticated && coverageQuery.data?.configured && !coverageQuery.data.served,
  );
  const coveragePending = Boolean(
    auth.isAuthenticated && coverageQuery.isPending && !coverageQuery.data,
  );
  const [editingProApplication, setEditingProApplication] = useState(false);
  const businessProfile = businessProfileQuery.data as ProProfileStatus | undefined;
  const proAccess = proAccessState(businessProfile);
  const needsBusinessOnboarding = Boolean(
    isBusiness &&
      proAccess === "approved" &&
      businessProfile &&
      !isBusinessProfileReady(businessProfile),
  );
  const proLocked = isBusiness && (proAccess === "apply" || proAccess === "pending" || editingProApplication);
  const [guestMode, setGuestMode] = useState(false);
  const [guestBookingsTick, setGuestBookingsTick] = useState(0);
  const [googleExchanging, setGoogleExchanging] = useState(() => {
    if (typeof window === "undefined") return false;
    const oauthParams = new URLSearchParams(window.location.search);
    return !!sessionStorage.getItem(CUSTOMER_GOOGLE_OAUTH_KEY) && (oauthParams.get("oauth") === "1" || oauthParams.has("code"));
  });
  const googleExchanged = useRef(false);

  const handlePortalLogin = useCallback((user: CustomerUserInfo, token: string) => {
    auth.login(user, token);
    setActiveTab("home");
  }, [auth.login]);

  useEffect(() => {
    if (!auth.isAuthenticated || auth.isLoading) return;
    const intended = explicitAccountKind(search) ?? explicitAccountKind(window.location.search);
    if (intended === "business" && !isBusinessAccount(auth.user)) {
      void auth.logout();
    }
  }, [auth.isAuthenticated, auth.isLoading, auth.logout, auth.user, search]);

  useEffect(() => {
    if (!slug) return;
    if (wantsCustomerAuthScreen(search) || wantsCustomerAuthScreen(window.location.search)) {
      localStorage.removeItem(guestModeStorageKey(slug));
      setGuestMode(false);
      return;
    }
    const hubId =
      resolveHubId(search) ||
      resolveHubId(typeof window === "undefined" ? "" : window.location.search);
    if (hubId) {
      rememberHubId(hubId);
      localStorage.setItem(guestModeStorageKey(slug), "1");
      setGuestMode(true);
      setActiveTab("book");
      return;
    }
    // Booking link opens straight into booking (OTP happens inside the flow), unless the
    // visitor chose "Sign in" before ("0") or the link is for XGoo Pro.
    const stored = localStorage.getItem(guestModeStorageKey(slug));
    const wantsPro =
      (explicitAccountKind(search) ?? explicitAccountKind(window.location.search)) === "business";
    setGuestMode(stored === "1" || (stored === null && !wantsPro));
  }, [slug, search]);

  useEffect(() => {
    if (auth.isAuthenticated && slug) {
      localStorage.removeItem(guestModeStorageKey(slug));
      setGuestMode(false);
    }
  }, [auth.isAuthenticated, slug]);

  useEffect(() => {
    if (!slug || auth.isAuthenticated) return;
    const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
    const windowParams = new URLSearchParams(window.location.search);
    const oauthError = params.get("error") || windowParams.get("error");
    if (oauthError) {
      sessionStorage.removeItem(CUSTOMER_GOOGLE_OAUTH_KEY);
      setGoogleExchanging(false);
      toast({
        title: "Google sign-in cancelled",
        description:
          params.get("error_description") ||
          windowParams.get("error_description") ||
          "Try again to continue with Google.",
        variant: "destructive",
      });
      clearCustomerOAuthParams();
    }
  }, [slug, search, auth.isAuthenticated, toast]);

  const exitGuestMode = useCallback(() => {
    if (!slug) return;
    localStorage.setItem(guestModeStorageKey(slug), "0");
    setGuestMode(false);
  }, [slug]);

  useEffect(() => {
    if (guestMode && !auth.isAuthenticated && (activeTab === "account" || activeTab === "home")) {
      setActiveTab("book");
    }
  }, [guestMode, auth.isAuthenticated, activeTab]);

  useEffect(() => {
    if (!auth.isAuthenticated) {
      businessLanded.current = false;
      goLanded.current = false;
      return;
    }
    const hubId =
      resolveHubId(search) ||
      resolveHubId(typeof window === "undefined" ? "" : window.location.search);
    if (hubId) {
      rememberHubId(hubId);
      businessLanded.current = true;
      goLanded.current = true;
      if (activeTab !== "book") setActiveTab("book");
      return;
    }
    if (isBusiness) {
      if (!businessLanded.current) {
        businessLanded.current = true;
        setActiveTab("home");
        return;
      }
      if (activeTab === "today" || activeTab === "book") setActiveTab("pickup");
      if (activeTab === "destinations") setActiveTab("customers");
      if (activeTab === "track") setActiveTab("bookings");
      return;
    }
    if (!goLanded.current) {
      goLanded.current = true;
      setActiveTab("home");
    }
  }, [auth.isAuthenticated, isBusiness, activeTab, search]);

  // Lock document scroll only for the signed-in app shell. Hub QR guests must
  // keep page scroll — a locked dvh viewport goes blank after the mobile keyboard.
  useEffect(() => {
    const lockViewport = auth.isAuthenticated && !guestMode;
    if (!lockViewport) return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtml = html.style.overflow;
    const prevBody = body.style.overflow;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    return () => {
      html.style.overflow = prevHtml;
      body.style.overflow = prevBody;
    };
  }, [auth.isAuthenticated, guestMode]);

  useEffect(() => {
    let cancelled = false;
    setIsLoadingOffice(true);
    setOfficeError(false);

    const loadOffice = async () => {
      try {
        const hubId =
          resolveHubId(search) ||
          resolveHubId(typeof window === "undefined" ? "" : window.location.search);
        const hubQuery = hubId ? `?hub=${encodeURIComponent(hubId)}` : "";
        if (routeSlug) {
          const r = await fetchJsonWithRetry(`/api/public/office/${routeSlug}${hubQuery}`);
          if (!r.ok) throw new Error();
          const data = await r.json();
          if (cancelled) return;
          setSlug(routeSlug);
          setOffice(data);
          return;
        }

        const defaultSlug = import.meta.env.VITE_DEFAULT_OFFICE_SLUG?.trim();
        if (defaultSlug) {
          const r = await fetchJsonWithRetry(`/api/public/office/${encodeURIComponent(defaultSlug)}${hubQuery}`);
          if (r.ok) {
            const data = await r.json();
            if (cancelled) return;
            setSlug(defaultSlug);
            setOffice(data);
            return;
          }
        }

        const r = await fetchJsonWithRetry("/api/public/booking-office");
        if (!r.ok) throw new Error();
        const data = await r.json();
        if (cancelled) return;
        setSlug(data.slug);
        setOffice({
          id: data.id,
          name: data.name,
          city: data.city,
          state: data.state,
          phone: data.phone,
          email: data.email,
        });
      } catch {
        if (!cancelled) setOfficeError(true);
      } finally {
        if (!cancelled) setIsLoadingOffice(false);
      }
    };

    loadOffice();
    return () => {
      cancelled = true;
    };
  }, [routeSlug, search]);

  useEffect(() => {
    if (!slug || !office) return;
    fetch(`/api/public/office/${slug}/partners`)
      .then((r) => r.json())
      .then((data) => setPartners(data))
      .catch(() => {});
  }, [slug, office]);

  useEffect(() => {
    if (office?.hub?.id) rememberHubId(office.hub.id);
  }, [office?.hub?.id]);

  if (isLoadingOffice || auth.isLoading || googleExchanging) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-muted-foreground">{googleExchanging ? "Signing in with Google..." : "Loading..."}</p>
        </div>
      </div>
    );
  }

  if (officeError || !office) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <CustomerBookingHeader showBack />
        <div className="mx-auto max-w-3xl px-4 py-20 text-center flex-1">
          <h1 className="text-2xl font-bold mb-4">Booking Unavailable</h1>
          <p className="text-muted-foreground mb-2">
            Parcel booking could not connect to the server. This is usually a database configuration issue on the live site.
          </p>
          <p className="text-sm text-muted-foreground">
            If you manage this site, set <code className="text-xs">DATABASE_POOL_URL</code> (Supabase pooler, port 6543, user{" "}
            <code className="text-xs">postgres.[project-ref]</code>) and <code className="text-xs">VITE_DEFAULT_OFFICE_SLUG=demo-office</code> in Vercel, then redeploy.
          </p>
        </div>
        <CustomerBookingFooter />
      </div>
    );
  }

  const portalOpen = auth.isAuthenticated || guestMode;
  const refreshProProfile = () => {
    void queryClient.invalidateQueries({ queryKey: ["/api/customer/business/profile"] });
  };
  const proGate =
    auth.token && auth.user && (proLocked || needsBusinessOnboarding) ? (
      <div className="px-4 py-4 md:px-6">
        {proLocked && (proAccess === "apply" || editingProApplication) ? (
          <ProApplicationForm
            token={auth.token}
            profile={businessProfile}
            onDone={() => {
              setEditingProApplication(false);
              refreshProProfile();
            }}
          />
        ) : proLocked ? (
          <ProVerificationPending
            profile={businessProfile}
            onEdit={() => setEditingProApplication(true)}
          />
        ) : (
          <BusinessOnboarding
            token={auth.token}
            slug={slug}
            userName={auth.user.name}
            userPhone={auth.user.phone}
            onDone={() => {
              refreshProProfile();
              setActiveTab("customers");
            }}
          />
        )}
      </div>
    ) : null;

  return (
    <div className={portalOpen && auth.isAuthenticated && !guestMode ? "h-dvh max-h-dvh overflow-hidden bg-[#F4F4F5]" : portalOpen ? "min-h-dvh bg-[#F4F4F5]" : "min-h-screen bg-background flex flex-col"}>
      <PageSeo {...SEO_PAGES.book} />
      {!portalOpen ? (
        <AuthPage slug={slug} office={office} onLogin={handlePortalLogin} />
      ) : (
        <CustomerPortalShell
          allowPageScroll={guestMode && !auth.isAuthenticated}
          activeTab={activeTab}
          onTabChange={(tab) => {
            setActiveTab(tab);
            setGoProfileView("menu");
            if (tab !== "bookings") setFocusBookingId(null);
          }}
          userName={auth.isAuthenticated ? auth.user?.name : "Guest"}
          userSubtitle={
            office.hub?.name
              ? office.hub.name
              : resolveHubId(search)
                ? `${XGOO_MODULES.hub.shortName} counter`
                : guestMode && !auth.isAuthenticated
                  ? "Guest booking"
                  : isBusiness
                    ? XGOO_MODULES.pro.name
                    : XGOO_MODULES.go.name
          }
          isGuest={guestMode && !auth.isAuthenticated}
          showHome={auth.isAuthenticated}
          showTrack
          showAccount={auth.isAuthenticated}
          isBusiness={isBusiness}
          hideLocationChip={activeTab === "book"}
          coverageLocked={coverageLocked}
          officePhone={office.phone}
          businessName={
            isBusiness
              ? businessProfile?.storeName?.trim() || businessProfile?.companyName?.trim() || ""
              : undefined
          }
          businessLogoUrl={isBusiness ? businessProfile?.logoUrl : undefined}
          locationFallback={
            isBusiness
              ? [
                  businessProfile?.pickupAddress,
                  businessProfile?.pickupCity,
                  businessProfile?.pickupState,
                  businessProfile?.pickupPincode,
                ]
                  .map((part) => part?.trim())
                  .filter(Boolean)
                  .join(", ")
              : [auth.user?.address, auth.user?.city].filter(Boolean).join(", ")
          }
          onLogout={auth.logout}
          onSignIn={exitGuestMode}
          onHelp={
            auth.isAuthenticated
              ? () => {
                  if (coverageLocked) {
                    setActiveTab("help");
                    return;
                  }
                  setActiveTab("account");
                  setGoProfileView("help");
                }
              : undefined
          }
        >
          {coveragePending ? (
            <div className="flex h-full items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-[#FF4907]" />
            </div>
          ) : coverageLocked ? (
            <>
              {activeTab === "track" ? (
                <div className="h-full overflow-y-auto px-4 py-4 md:px-6">
                  <div className="mx-auto max-w-3xl">
                    <TrackTab slug={slug} />
                  </div>
                </div>
              ) : activeTab === "help" ? (
                <GoHelpSupport
                  onBack={() => setActiveTab("home")}
                  module={isBusiness ? "pro" : "go"}
                />
              ) : (
                <ComingSoonCoverage
                  coverage={coverageQuery.data}
                  isBusiness={isBusiness}
                  saving={saveCoverageLocation.isPending}
                  onSaveLocation={(pin) => saveCoverageLocation.mutate(pin)}
                  onTrack={() => setActiveTab("track")}
                  onHelp={() => setActiveTab("help")}
                />
              )}
            </>
          ) : isBusiness && auth.token && auth.user ? (
            <>
              {activeTab === "home" && (
                <div className="h-full min-h-0 overflow-y-auto px-3 md:px-6">
                  {proGate || (
                    <ProHome
                      token={auth.token}
                      userName={auth.user.name}
                      onPickup={() => setActiveTab("pickup")}
                      onOrders={() => setActiveTab("orders")}
                      onCustomers={() => setActiveTab("customers")}
                      onShipments={() => setActiveTab("bookings")}
                      onBills={() => setActiveTab("bills")}
                      onSchedule={() => setActiveTab("schedule")}
                      onNotifications={() => {
                        setActiveTab("account");
                        setGoProfileView("notifications");
                      }}
                      onOpenBooking={(id) => {
                        setFocusBookingId(id);
                        setActiveTab("bookings");
                      }}
                    />
                  )}
                </div>
              )}
              {activeTab === "orders" && (
                <div className="h-full min-h-0 overflow-hidden px-3 md:px-6">
                  {proGate || (
                    <OrdersPanel
                      token={auth.token}
                      onOpenPickup={() => setActiveTab("pickup")}
                    />
                  )}
                </div>
              )}
              {activeTab === "customers" && (
                <div className="h-full min-h-0 overflow-hidden px-3 sm:px-4 md:px-6">
                  {proGate || (
                    <DestinationsPanel
                      token={auth.token}
                      onOpenPickup={() => setActiveTab("pickup")}
                      onAddParcel={(customerId) => {
                        setPickupCustomerId(customerId);
                        setActiveTab("pickup");
                      }}
                    />
                  )}
                </div>
              )}
              {activeTab === "pickup" && (
                <div className="h-full min-h-0 overflow-hidden px-3 sm:px-4 md:px-6">
                  {proGate || (
                    <TodayDispatch
                      token={auth.token}
                      onOpenCustomers={() => setActiveTab("customers")}
                      onOpenSchedule={() => setActiveTab("schedule")}
                      onOpenOrders={() => setActiveTab("orders")}
                      prefillCustomerId={pickupCustomerId}
                      onPrefillConsumed={() => setPickupCustomerId(null)}
                    />
                  )}
                </div>
              )}
              {activeTab === "schedule" && (
                <div className="h-full min-h-0 overflow-hidden px-3 sm:px-4 md:px-6">
                  {proGate || (
                    <SchedulePanel token={auth.token} slug={slug} userPhone={auth.user.phone} />
                  )}
                </div>
              )}
              {activeTab === "bookings" && (
                <div className="h-full min-h-0">
                  {proGate || (
                  <MyBookingsTab
                    token={auth.token}
                    onBookShipment={() => setActiveTab("pickup")}
                    focusId={focusBookingId}
                    onFocusConsumed={() => setFocusBookingId(null)}
                    addLabel="Request pickup"
                    emptyHint="Record store orders, request pickup, then track shipments here."
                    listLayout="table"
                  />
                  )}
                </div>
              )}
              {activeTab === "bills" && (
                <div className="h-full min-h-0 overflow-hidden px-3 sm:px-4 md:px-6">
                  {proGate || <BillsPanel token={auth.token} />}
                </div>
              )}
              {activeTab === "account" && (
                <div className="h-full overflow-y-auto">
                  <GoProfile
                    token={auth.token}
                    userName={auth.user.name}
                    userPhone={auth.user.phone}
                    userEmail={auth.user.email}
                    storeName={businessProfile?.storeName}
                    storeProfile={businessProfile}
                    module="pro"
                    view={goProfileView}
                    onViewChange={setGoProfileView}
                    onLogout={auth.logout}
                    onOpenSchedule={() => setActiveTab("schedule")}
                    onOpenDestinations={() => setActiveTab("customers")}
                    onOpenBooking={(id) => {
                      setFocusBookingId(id);
                      setActiveTab("bookings");
                    }}
                    personalPanel={
                      <AccountTab
                        token={auth.token}
                        user={auth.user}
                        title="Owner"
                        nameLabel="Owner name"
                        showAddresses={false}
                        showLogout={false}
                        onUserUpdate={(u) => {
                          auth.setUser(u);
                          localStorage.setItem(`xgoo_customer_user_${slug}`, JSON.stringify(u));
                        }}
                        onLogout={auth.logout}
                      />
                    }
                  />
                </div>
              )}
            </>
          ) : (
            <>
          {activeTab === "home" && auth.isAuthenticated && auth.token && (
            <div className="h-full overflow-y-auto">
              <GoHome
                token={auth.token}
                slug={slug}
                userName={auth.user?.name}
                onBook={() => setActiveTab("book")}
                onShipments={() => setActiveTab("bookings")}
                onNotifications={() => {
                  setActiveTab("account");
                  setGoProfileView("notifications");
                }}
                onOpenBooking={(id) => {
                  setFocusBookingId(id);
                  setActiveTab("bookings");
                }}
              />
            </div>
          )}
          {activeTab === "book" && (
            <div className={guestMode && !auth.isAuthenticated ? "min-h-0" : "h-full min-h-0 overflow-y-auto"}>
              <BookFlowErrorBoundary>
                <LinkBookingFlow
                  slug={slug}
                  hub={office.hub}
                  token={auth.token}
                  user={auth.user}
                  onAuthenticated={(verifiedUser, verifiedToken) => {
                    // Stay on the booking flow after the OTP sign-in; don't land on Home.
                    goLanded.current = true;
                    businessLanded.current = true;
                    auth.login(verifiedUser as CustomerUserInfo, verifiedToken);
                  }}
                  onOpenBookings={() => setActiveTab("bookings")}
                />
              </BookFlowErrorBoundary>
            </div>
          )}
          {activeTab === "bookings" && (
            <div className="h-full min-h-0">
              {guestMode && !auth.isAuthenticated ? (
                <div className="h-full overflow-y-auto px-4 py-4 md:px-6">
                  <div className="mx-auto max-w-3xl">
                    <GuestBookingsTab slug={slug} refreshTick={guestBookingsTick} />
                  </div>
                </div>
              ) : (
                <MyBookingsTab
                  token={auth.token!}
                  onBookShipment={() => setActiveTab("book")}
                  focusId={focusBookingId}
                  onFocusConsumed={() => setFocusBookingId(null)}
                  detailView={(id) => (
                    <BookingStatusView token={auth.token!} bookingId={id} onBookAnother={() => setActiveTab("book")} />
                  )}
                />
              )}
            </div>
          )}
          {activeTab === "track" && (
            <div className="h-full overflow-y-auto px-4 py-4 md:px-6">
              <div className="mx-auto max-w-3xl">
                <TrackTab slug={slug} />
              </div>
            </div>
          )}
          {activeTab === "account" && auth.isAuthenticated && auth.token && auth.user && (
            <div className="h-full overflow-y-auto">
              <GoProfile
                token={auth.token}
                userName={auth.user.name}
                userPhone={auth.user.phone}
                userEmail={auth.user.email}
                view={goProfileView}
                onViewChange={setGoProfileView}
                onLogout={auth.logout}
                onOpenBooking={(id) => {
                  setFocusBookingId(id);
                  setActiveTab("bookings");
                }}
                personalPanel={
                  <AccountTab
                    token={auth.token}
                    user={auth.user}
                    showAddresses={false}
                    showLogout={false}
                    onUserUpdate={(u) => {
                      auth.setUser(u);
                      localStorage.setItem(`xgoo_customer_user_${slug}`, JSON.stringify(u));
                    }}
                    onLogout={auth.logout}
                  />
                }
              />
            </div>
          )}
            </>
          )}
        </CustomerPortalShell>
      )}
    </div>
  );
}
