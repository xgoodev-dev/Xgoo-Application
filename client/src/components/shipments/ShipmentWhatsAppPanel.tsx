import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { AlertCircle, CheckCircle2, Circle, Clock, Loader2, MessageCircle, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import type { ShipmentWithRelations } from "@shared/schema";
import { cn } from "@/lib/utils";

type Role = "sender" | "receiver";

type LogRow = {
  recipientRole: Role;
  phone: string | null;
  status: "pending" | "sent" | "delivered" | "read" | "dry_run" | "skipped" | "failed";
  trigger: string | null;
  templateName: string | null;
  error: string | null;
  attempts: number;
  updatedAt: string | null;
};

type SendResult = {
  mode: "live" | "dry_run" | "skipped";
  reason?: string;
  recipients: Array<{ role: Role; status: string; detail?: string }>;
};

export const WHATSAPP_STATUS_LABELS: Record<string, string> = {
  sent: "Sent (not yet delivered)",
  delivered: "Delivered",
  read: "Read",
  failed: "Failed",
  skipped: "Not sent",
  dry_run: "Test only",
  pending: "Sending…",
};

export function whatsAppStatusTone(status?: string): "ok" | "bad" | "warn" | "none" {
  if (status === "delivered" || status === "read") return "ok";
  if (status === "sent") return "warn";
  if (status === "failed") return "bad";
  if (status === "skipped" || status === "dry_run" || status === "pending") return "warn";
  return "none";
}

function StatusBadge({ row }: { row?: LogRow }) {
  if (!row) {
    return (
      <Badge variant="outline" className="gap-1 text-muted-foreground">
        <Circle className="h-3 w-3" /> Not sent yet
      </Badge>
    );
  }
  const tone = whatsAppStatusTone(row.status);
  const Icon = tone === "ok" ? CheckCircle2 : tone === "bad" ? AlertCircle : row.status === "pending" ? Clock : Circle;
  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1",
        tone === "ok" && "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
        tone === "bad" && "border-destructive/40 bg-destructive/10 text-destructive",
        tone === "warn" && "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400",
      )}
    >
      <Icon className="h-3 w-3" />
      {WHATSAPP_STATUS_LABELS[row.status] || row.status}
    </Badge>
  );
}

function hasInvoiceAmount(shipment: ShipmentWithRelations): boolean {
  return Number(shipment.totalAmount || 0) > 0 || Number(shipment.baseAmount || 0) > 0;
}

/**
 * Shipment page: which WhatsApp messages went to the sender (From) and receiver (To).
 * Receiver is messaged automatically; the sender's invoice message is sent from here after
 * staff have checked the shipment and invoice.
 */
export function ShipmentWhatsAppPanel({ shipment }: { shipment: ShipmentWithRelations }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const logKey = ["shipment-whatsapp-log", shipment.id];

  const { data: log = [], isLoading } = useQuery<LogRow[]>({
    queryKey: logKey,
    queryFn: async () => (await apiRequest("GET", `/api/shipments/${shipment.id}/whatsapp-notifications`)).json(),
    // A row in "pending" is being sent right now — refresh until it settles.
    // Refresh while a message is being sent, or was sent in the last 10 minutes and WhatsApp
    // hasn't confirmed delivery yet (delivered / read / failed arrive via Meta's webhook).
    refetchInterval: (query) =>
      (query.state.data as LogRow[] | undefined)?.some(
        (r) =>
          r.status === "pending" ||
          (r.status === "sent" && r.updatedAt && Date.now() - new Date(r.updatedAt).getTime() < 10 * 60_000),
      )
        ? 4000
        : false,
  });

  const send = useMutation({
    mutationFn: async (role: Role): Promise<SendResult> =>
      (await apiRequest("POST", `/api/shipments/${shipment.id}/whatsapp-notify`, { roles: [role], force: true })).json(),
    onSuccess: (result, role) => {
      const r = result.recipients.find((x) => x.role === role);
      const who = role === "sender" ? "sender" : "receiver";
      if (r?.status === "sent") {
        toast({ title: `WhatsApp sent to ${who}`, description: "Waiting for WhatsApp to confirm delivery." });
      } else if (r?.status === "dry_run") {
        toast({ title: "Not sent — test mode", description: r.detail || result.reason });
      } else {
        toast({
          title: `WhatsApp to ${who} not sent`,
          description: r?.detail || result.reason || "Unknown reason",
          variant: "destructive",
        });
      }
      queryClient.invalidateQueries({ queryKey: logKey });
      queryClient.invalidateQueries({ queryKey: ["shipment-whatsapp-status"] });
    },
    onError: (error: Error) => {
      toast({ title: "Could not send WhatsApp", description: error.message, variant: "destructive" });
    },
  });

  const invoiceReady = hasInvoiceAmount(shipment);
  const rows: Array<{ role: Role; label: string; name: string; phone: string; what: string; action: string }> = [
    {
      role: "sender",
      label: "From (sender)",
      name: shipment.senderName,
      phone: shipment.senderPhone,
      what: invoiceReady
        ? "Booking ID, invoice link and Track button. Sent when you press Send — check the invoice first."
        : "No invoice amount yet — would send booking ID and Track button only. Update the invoice first.",
      action: "Send invoice",
    },
    {
      role: "receiver",
      label: "To (receiver)",
      name: shipment.receiverName,
      phone: shipment.receiverPhone,
      what: "Who the parcel is from, booking ID and Track button. No invoice. Sent automatically.",
      action: "Send",
    },
  ];

  return (
    <Card data-testid="card-shipment-whatsapp">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <MessageCircle className="h-4 w-4" />
          WhatsApp messages
        </CardTitle>
        <CardDescription>Customers only see the XGoo booking ID — never the AWB.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y p-0">
        {rows.map(({ role, label, name, phone, what, action }) => {
          const row = log.find((r) => r.recipientRole === role);
          const busy = send.isPending && send.variables === role;
          const alreadySent = row?.status === "sent" || row?.status === "delivered" || row?.status === "read";
          return (
            <div
              key={role}
              className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-start sm:justify-between"
              data-testid={`whatsapp-row-${role}`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-muted-foreground">{label}</span>
                  {isLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <StatusBadge row={row} />}
                </div>
                <p className="text-sm font-medium">
                  {name || "—"} <span className="font-normal text-muted-foreground">· {phone || "no phone"}</span>
                </p>
                <p className="text-xs text-muted-foreground">{what}</p>
                {row?.updatedAt ? (
                  <p className="text-xs text-muted-foreground">
                    {WHATSAPP_STATUS_LABELS[row.status] || row.status}{" "}
                    {formatDistanceToNow(new Date(row.updatedAt), { addSuffix: true })}
                    {row.attempts > 1 ? ` · ${row.attempts} attempts` : ""}
                    {row.templateName ? ` · ${row.templateName}` : ""}
                  </p>
                ) : null}
                {row?.error && !alreadySent ? (
                  <p className="text-xs text-destructive">{row.error}</p>
                ) : null}
              </div>
              <Button
                size="sm"
                variant={role === "sender" && !alreadySent ? "default" : "outline"}
                disabled={send.isPending}
                onClick={() => {
                  if (alreadySent && !window.confirm(`WhatsApp was already sent to ${name || label}. Send again?`)) return;
                  send.mutate(role);
                }}
                data-testid={`button-whatsapp-send-${role}`}
              >
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                {alreadySent ? "Resend" : action}
              </Button>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Shipments list: tiny WhatsApp indicator next to the booking ID
// ---------------------------------------------------------------------------

type StatusEntry = { status: string; error: string | null };
export type ShipmentWhatsAppStatusMap = Record<string, { sender?: StatusEntry; receiver?: StatusEntry }>;

/** WhatsApp status for the shipments on the current page (one request per page). */
export function useShipmentWhatsAppStatus(shipmentIds: string[]): ShipmentWhatsAppStatusMap {
  const ids = shipmentIds.join(",");
  const { data } = useQuery<ShipmentWhatsAppStatusMap>({
    queryKey: ["shipment-whatsapp-status", ids],
    queryFn: async () =>
      (await apiRequest("GET", `/api/shipment-whatsapp-status?ids=${encodeURIComponent(ids)}`)).json(),
    enabled: shipmentIds.length > 0,
    staleTime: 30_000,
  });
  return data || {};
}

const toneClass: Record<ReturnType<typeof whatsAppStatusTone>, string> = {
  ok: "text-emerald-600 dark:text-emerald-400",
  bad: "text-destructive",
  warn: "text-amber-600 dark:text-amber-400",
  none: "text-muted-foreground/40",
};

/** Green = sent, red = failed, amber = not sent / test only, grey = nothing yet. S = sender, R = receiver. */
export function ShipmentWhatsAppIndicator({
  entry,
  className,
}: {
  entry?: { sender?: StatusEntry; receiver?: StatusEntry };
  className?: string;
}) {
  const part = (role: "sender" | "receiver", letter: string) => {
    const e = entry?.[role];
    const tone = whatsAppStatusTone(e?.status);
    return {
      node: (
        <span className={cn("font-semibold", toneClass[tone])}>{letter}</span>
      ),
      text: `${role === "sender" ? "Sender (invoice)" : "Receiver"}: ${
        e ? WHATSAPP_STATUS_LABELS[e.status] || e.status : "not sent yet"
      }${e?.error && whatsAppStatusTone(e.status) !== "ok" && e.status !== "sent" ? ` — ${e.error}` : ""}`,
    };
  };
  const s = part("sender", "S");
  const r = part("receiver", "R");
  const anyBad = entry?.sender?.status === "failed" || entry?.receiver?.status === "failed";
  return (
    <span
      className={cn("inline-flex items-center gap-0.5 text-[10px] leading-none", className)}
      title={`WhatsApp\n${s.text}\n${r.text}`}
      data-testid="whatsapp-indicator"
    >
      <MessageCircle className={cn("h-3 w-3", anyBad ? "text-destructive" : "text-muted-foreground")} />
      {s.node}
      {r.node}
    </span>
  );
}
