import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, Loader2, MessageCircle, PhoneCall, Save, Send } from "lucide-react";
import type { BookingRequest } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type FollowUpForm = {
  status: string;
  staffNotes: string;
  senderName: string;
  senderPhone: string;
  senderAddress: string;
  senderCity: string;
  senderPincode: string;
  receiverName: string;
  receiverPhone: string;
  receiverCity: string;
  receiverPincode: string;
  shipmentType: "domestic" | "international";
  destinationCountry: string;
  serviceType: string;
  weight: string;
  numberOfPieces: string;
  contentDescription: string;
  agreedPrice: string;
  neededBy: string;
};

const EDITABLE_STATUSES = [
  { value: "pending", label: "Pending — not called yet" },
  { value: "reviewed", label: "Reviewed — called / follow up" },
  { value: "approved", label: "Approved — customer confirmed" },
  { value: "rejected", label: "Rejected — not interested" },
];

function toForm(r: BookingRequest): FollowUpForm {
  const s = (v: unknown) => (v == null ? "" : String(v));
  return {
    status: r.status,
    staffNotes: s(r.staffNotes),
    senderName: s(r.senderName),
    senderPhone: s(r.senderPhone === "-" ? "" : r.senderPhone),
    senderAddress: s(r.senderAddress),
    senderCity: s(r.senderCity),
    senderPincode: s(r.senderPincode),
    receiverName: r.receiverName === "To be confirmed" ? "" : s(r.receiverName),
    receiverPhone: s(r.receiverPhone),
    receiverCity: s(r.receiverCity),
    receiverPincode: s(r.receiverPincode),
    shipmentType: r.shipmentType === "international" ? "international" : "domestic",
    destinationCountry: s(r.destinationCountry),
    serviceType: s(r.serviceType || "surface"),
    weight: r.weight != null && Number(r.weight) > 0 ? String(Number(r.weight)) : "",
    numberOfPieces: s(r.numberOfPieces || 1),
    contentDescription: s(r.contentDescription),
    agreedPrice: r.agreedPrice != null && Number(r.agreedPrice) > 0 ? String(Number(r.agreedPrice)) : "",
    neededBy: s(r.neededBy),
  };
}

function toPayload(f: FollowUpForm, original: BookingRequest) {
  const blank = (v: string) => (v.trim() === "" ? null : v.trim());
  return {
    ...(original.status !== "converted" ? { status: f.status } : {}),
    staffNotes: blank(f.staffNotes),
    senderName: f.senderName.trim() || original.senderName,
    senderPhone: f.senderPhone.trim() || original.senderPhone,
    senderAddress: f.senderAddress.trim(),
    senderCity: blank(f.senderCity),
    senderPincode: blank(f.senderPincode),
    receiverName: f.receiverName.trim(),
    receiverPhone: f.receiverPhone.trim(),
    receiverCity: blank(f.receiverCity),
    receiverPincode: blank(f.receiverPincode),
    shipmentType: f.shipmentType,
    destinationCountry: f.shipmentType === "international" ? blank(f.destinationCountry) : null,
    serviceType: f.serviceType || "surface",
    weight: blank(f.weight),
    numberOfPieces: Number(f.numberOfPieces) > 0 ? Number(f.numberOfPieces) : 1,
    contentDescription: blank(f.contentDescription),
    agreedPrice: blank(f.agreedPrice),
    neededBy: blank(f.neededBy),
  };
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

const confirmationLabels: Record<string, { label: string; className: string }> = {
  sent: { label: "Confirmation sent — waiting for YES", className: "bg-blue-500/10 text-blue-700 dark:text-blue-300" },
  confirmed: { label: "Customer replied YES", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  failed: { label: "Confirmation not sent", className: "bg-rose-500/10 text-rose-700 dark:text-rose-300" },
};

export function ConfirmationBadge({ status, className }: { status?: string | null; className?: string }) {
  const meta = status ? confirmationLabels[status] : null;
  if (!meta) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", meta.className, className)}>
      <MessageCircle className="h-3 w-3" />
      {status === "confirmed" ? "Confirmed" : status === "sent" ? "Confirmation sent" : "Not sent"}
    </span>
  );
}

export function EnquiryFollowUp({
  request,
  onUpdated,
}: {
  request: BookingRequest;
  onUpdated: (next: BookingRequest) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FollowUpForm>(() => toForm(request));
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(toForm(request)));

  useEffect(() => {
    const next = toForm(request);
    setForm(next);
    setSavedSnapshot(JSON.stringify(next));
    // Reset only when a different enquiry is opened or after a save returns.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request.id, request.confirmationStatus, request.status]);

  const dirty = useMemo(() => JSON.stringify(form) !== savedSnapshot, [form, savedSnapshot]);
  const set = <K extends keyof FollowUpForm>(key: K, value: FollowUpForm[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["/api/booking-requests"] });

  const saveDetails = async () => {
    const res = await apiRequest("PATCH", `/api/booking-requests/${request.id}/details`, toPayload(form, request));
    const updated = (await res.json()) as BookingRequest;
    setSavedSnapshot(JSON.stringify(toForm(updated)));
    onUpdated(updated);
    return updated;
  };

  const save = useMutation({
    mutationFn: saveDetails,
    onSuccess: () => {
      invalidate();
      toast({ title: "Enquiry saved" });
    },
    onError: (error: Error) => toast({ title: "Could not save", description: error.message, variant: "destructive" }),
  });

  const sendConfirmation = useMutation({
    mutationFn: async () => {
      if (dirty) await saveDetails();
      const res = await apiRequest("POST", `/api/booking-requests/${request.id}/send-confirmation`, {});
      return (await res.json()) as {
        sent: boolean;
        via: "template" | "text" | null;
        error: string | null;
        waLink: string | null;
        request: BookingRequest;
      };
    },
    onSuccess: (result) => {
      onUpdated(result.request);
      invalidate();
      if (result.sent) {
        toast({
          title: "Confirmation sent on WhatsApp",
          description: "When the customer replies YES, this enquiry is marked Approved automatically.",
        });
      } else {
        toast({
          title: "WhatsApp Business couldn't send it",
          description: `${result.error || "Unknown error"}`,
          variant: "destructive",
        });
      }
    },
    onError: (error: Error) => toast({ title: "Could not send", description: error.message, variant: "destructive" }),
  });

  const openInWhatsApp = useMutation({
    // The tab is opened during the click (before any await) so popup blockers allow it.
    mutationFn: async (win: Window | null) => {
      if (dirty) await saveDetails();
      const res = await apiRequest("GET", `/api/booking-requests/${request.id}/confirmation`);
      const { waLink } = (await res.json()) as { waLink: string | null };
      if (!waLink) {
        win?.close();
        throw new Error("This enquiry has no valid WhatsApp number.");
      }
      if (win) {
        win.opener = null;
        win.location.href = waLink;
      } else {
        window.location.href = waLink;
      }
      const marked = await apiRequest("POST", `/api/booking-requests/${request.id}/confirmation-sent-manually`, {});
      return (await marked.json()) as BookingRequest;
    },
    onSuccess: (updated) => {
      onUpdated(updated);
      invalidate();
      toast({ title: "WhatsApp opened", description: "The confirmation is typed in. Press send in WhatsApp." });
    },
    onError: (error: Error) => toast({ title: "Could not open WhatsApp", description: error.message, variant: "destructive" }),
  });

  const busy = save.isPending || sendConfirmation.isPending || openInWhatsApp.isPending;
  const international = form.shipmentType === "international";
  const statusLocked = request.status === "converted";
  const confirmation = request.confirmationStatus ? confirmationLabels[request.confirmationStatus] : null;

  return (
    <section className="rounded-xl border border-primary/30 bg-card" data-testid="panel-enquiry-followup">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
        <h4 className="flex items-center gap-2 text-sm font-semibold">
          <PhoneCall className="h-4 w-4 text-primary" />
          Call follow-up
        </h4>
        {dirty ? <span className="text-xs font-medium text-amber-600 dark:text-amber-400">Unsaved changes</span> : null}
      </header>

      <div className="space-y-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Status">
            <Select value={form.status} onValueChange={(v) => set("status", v)} disabled={statusLocked}>
              <SelectTrigger data-testid="select-followup-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statusLocked ? <SelectItem value="converted">Converted to booking</SelectItem> : null}
                {EDITABLE_STATUSES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Needed by">
            <Input
              value={form.neededBy}
              onChange={(e) => set("neededBy", e.target.value)}
              placeholder="e.g. This week, 15 Dec, ASAP"
              data-testid="input-followup-needed-by"
            />
          </Field>
        </div>

        <Field label="Call notes">
          <Textarea
            value={form.staffNotes}
            onChange={(e) => set("staffNotes", e.target.value)}
            placeholder="What the customer said on the call, follow-up date, objections…"
            rows={3}
            data-testid="input-followup-notes"
          />
        </Field>

        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Customer</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name">
              <Input value={form.senderName} onChange={(e) => set("senderName", e.target.value)} data-testid="input-followup-name" />
            </Field>
            <Field label="WhatsApp number">
              <Input
                value={form.senderPhone}
                onChange={(e) => set("senderPhone", e.target.value)}
                inputMode="tel"
                data-testid="input-followup-phone"
              />
            </Field>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Service & parcel</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Service" className="col-span-2 sm:col-span-2">
              <Select
                value={form.shipmentType}
                onValueChange={(v) => set("shipmentType", v as FollowUpForm["shipmentType"])}
              >
                <SelectTrigger data-testid="select-followup-shipment-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="domestic">Domestic courier</SelectItem>
                  <SelectItem value="international">International courier</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Speed" className="col-span-2 sm:col-span-2">
              <Select value={form.serviceType} onValueChange={(v) => set("serviceType", v)}>
                <SelectTrigger data-testid="select-followup-speed">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="surface">Standard / Surface</SelectItem>
                  <SelectItem value="express">Express</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Approx. weight (kg)">
              <Input
                value={form.weight}
                onChange={(e) => set("weight", e.target.value)}
                inputMode="decimal"
                placeholder="e.g. 10"
                data-testid="input-followup-weight"
              />
            </Field>
            <Field label="Pieces">
              <Input
                value={form.numberOfPieces}
                onChange={(e) => set("numberOfPieces", e.target.value.replace(/\D/g, ""))}
                inputMode="numeric"
                data-testid="input-followup-pieces"
              />
            </Field>
            <Field label="Agreed price (₹)" className="col-span-2">
              <Input
                value={form.agreedPrice}
                onChange={(e) => set("agreedPrice", e.target.value)}
                inputMode="decimal"
                placeholder="e.g. 4500"
                data-testid="input-followup-price"
              />
            </Field>
            <Field label="Contents" className="col-span-2 sm:col-span-4">
              <Input
                value={form.contentDescription}
                onChange={(e) => set("contentDescription", e.target.value)}
                placeholder="e.g. Clothes, documents, sweets"
                data-testid="input-followup-contents"
              />
            </Field>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Pickup from</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="City / area">
                <Input value={form.senderCity} onChange={(e) => set("senderCity", e.target.value)} data-testid="input-followup-from-city" />
              </Field>
              <Field label="Pincode">
                <Input
                  value={form.senderPincode}
                  onChange={(e) => set("senderPincode", e.target.value.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric"
                  data-testid="input-followup-from-pincode"
                />
              </Field>
              <Field label="Pickup address" className="col-span-2">
                <Input value={form.senderAddress} onChange={(e) => set("senderAddress", e.target.value)} data-testid="input-followup-from-address" />
              </Field>
            </div>
          </div>
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Deliver to</p>
            <div className="grid grid-cols-2 gap-3">
              {international ? (
                <Field label="Country">
                  <Input
                    value={form.destinationCountry}
                    onChange={(e) => set("destinationCountry", e.target.value)}
                    data-testid="input-followup-country"
                  />
                </Field>
              ) : null}
              <Field label="City">
                <Input value={form.receiverCity} onChange={(e) => set("receiverCity", e.target.value)} data-testid="input-followup-to-city" />
              </Field>
              {!international ? (
                <Field label="Pincode">
                  <Input
                    value={form.receiverPincode}
                    onChange={(e) => set("receiverPincode", e.target.value.replace(/\D/g, "").slice(0, 6))}
                    inputMode="numeric"
                    data-testid="input-followup-to-pincode"
                  />
                </Field>
              ) : null}
              <Field label="Receiver name">
                <Input value={form.receiverName} onChange={(e) => set("receiverName", e.target.value)} placeholder="If known" />
              </Field>
              <Field label="Receiver phone">
                <Input value={form.receiverPhone} onChange={(e) => set("receiverPhone", e.target.value)} placeholder="If known" inputMode="tel" />
              </Field>
            </div>
          </div>
        </div>

        <Button
          type="button"
          className="w-full sm:w-auto"
          onClick={() => save.mutate()}
          disabled={busy || !dirty}
          data-testid="button-followup-save"
        >
          {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Save changes
        </Button>

        <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <MessageCircle className="h-4 w-4 text-emerald-600" />
              WhatsApp confirmation
            </p>
            {confirmation ? (
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", confirmation.className)}>
                {request.confirmationStatus === "confirmed" ? <CheckCircle2 className="mr-1 inline h-3 w-3" /> : null}
                {confirmation.label}
              </span>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            Sends a welcome message with the service, weight, pickup area, destination and agreed price, and asks the
            customer to reply YES. A YES reply marks this enquiry Approved.
            {request.confirmationSentAt
              ? ` Last sent ${new Date(request.confirmationSentAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}.`
              : ""}
          </p>
          {request.confirmationStatus === "failed" && request.confirmationError ? (
            <p className="rounded-md bg-rose-500/10 px-2.5 py-2 text-xs text-rose-700 dark:text-rose-300">
              {request.confirmationError}
            </p>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              className="bg-emerald-600 text-white hover:bg-emerald-700"
              onClick={() => sendConfirmation.mutate()}
              disabled={busy}
              data-testid="button-send-confirmation"
            >
              {sendConfirmation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              {dirty ? "Save & send confirmation" : "Send confirmation"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => openInWhatsApp.mutate(window.open("about:blank", "_blank"))}
              disabled={busy}
              data-testid="button-open-whatsapp-confirmation"
            >
              {openInWhatsApp.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ExternalLink className="mr-2 h-4 w-4" />}
              Open in WhatsApp
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
