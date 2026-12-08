import { useState } from "react";
import { useLocation, useParams } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, Ban, Check, Copy, Download, Loader2, Mail, MoreHorizontal, Pencil, Printer, X } from "lucide-react";
import { SiWhatsapp } from "react-icons/si";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DocumentPrintStyles } from "@/components/documents/XgooShippingDocument";
import { ConsolidatedInvoiceDocument } from "@/components/documents/ConsolidatedInvoiceDocument";
import { invoiceChargesFromRow, type InvoiceChargeSettings } from "@shared/invoice-charges";
import { getOfficeDocumentSettings } from "@/lib/document-utils";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  consolidatedShareText,
  downloadConsolidatedInvoicePdf,
  formatInr,
  periodLabel,
  whatsAppPhone,
  type ConsolidatedInvoiceDetail,
} from "@/lib/consolidated-invoice";

export default function ConsolidatedInvoicePage() {
  const params = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [downloading, setDownloading] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailTo, setEmailTo] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  /** Edit mode: charges and typed line amounts, applied on Save. */
  const [editCharges, setEditCharges] = useState<InvoiceChargeSettings | null>(null);
  const [lineAmounts, setLineAmounts] = useState<Record<string, string>>({});

  const queryKey = ["/api/consolidated-invoices", params.id];
  const { data, isLoading, error } = useQuery<ConsolidatedInvoiceDetail>({ queryKey, enabled: Boolean(params.id) });

  const sendEmail = useMutation({
    mutationFn: async (to: string) => {
      const res = await apiRequest("POST", `/api/consolidated-invoices/${params.id}/email`, { to });
      return (await res.json()) as { sent: boolean; to: string };
    },
    onSuccess: (r) => {
      setEmailOpen(false);
      toast({ title: "Email sent", description: `Invoice link sent to ${r.to}.` });
    },
    onError: (e: Error) => toast({ title: "Email not sent", description: e.message, variant: "destructive" }),
  });

  const saveEdits = useMutation({
    mutationFn: async (payload: { charges: InvoiceChargeSettings; lines: Array<{ id: string; subtotal: number }> }) => {
      const res = await apiRequest("PATCH", `/api/consolidated-invoices/${params.id}`, payload);
      return await res.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/consolidated-invoices"] });
      setEditCharges(null);
      setLineAmounts({});
      toast({ title: "Invoice updated", description: "The PDF, share link and email now show the new amounts." });
    },
    onError: (e: Error) => toast({ title: "Could not save", description: e.message, variant: "destructive" }),
  });

  const cancelInvoice = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", `/api/consolidated-invoices/${params.id}/cancel`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/consolidated-invoices"] });
      toast({ title: "Invoice cancelled", description: "Its shipments can be billed again." });
    },
    onError: (e: Error) => toast({ title: "Could not cancel", description: e.message, variant: "destructive" }),
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background p-4">
        <Skeleton className="mb-6 h-10 w-32" />
        <Skeleton className="mx-auto h-[600px] w-full max-w-3xl" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-4 text-center">
        <AlertCircle className="mb-4 h-12 w-12 text-destructive" />
        <h2 className="mb-2 text-xl font-semibold">Invoice not found</h2>
        <p className="mb-4 text-sm text-muted-foreground">{(error as Error | null)?.message}</p>
        <Button onClick={() => setLocation("/invoices")}>Back to invoices</Button>
      </div>
    );
  }

  const { invoice, billTo, office, items } = data;
  const settings = getOfficeDocumentSettings(office);
  const filename = `XGoo-Invoice-${invoice.invoiceNumber}.pdf`;
  const shareText = consolidatedShareText(data);
  const cancelled = invoice.status === "cancelled";
  const editing = editCharges !== null && !cancelled;
  const startEditing = () => {
    setLineAmounts({});
    setEditCharges(invoiceChargesFromRow(invoice, settings.gstRate));
  };
  const stopEditing = () => {
    setEditCharges(null);
    setLineAmounts({});
  };
  const onSave = () => {
    if (!editCharges) return;
    const lines = Object.entries(lineAmounts).map(([id, value]) => {
      const n = Number.parseFloat(value);
      return { id, subtotal: Number.isFinite(n) && n >= 0 ? n : 0 };
    });
    saveEdits.mutate({ charges: editCharges, lines });
  };

  const onWhatsApp = () => {
    const phone = whatsAppPhone(billTo.phone);
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(shareText)}`, "_blank", "noopener");
  };
  const onEmail = () => {
    if (data.emailConfigured) {
      setEmailTo(billTo.email || "");
      setEmailOpen(true);
      return;
    }
    const subject = `Invoice ${invoice.invoiceNumber} from ${office.name}`;
    window.location.href = `mailto:${billTo.email || ""}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(shareText.replace(/\*/g, ""))}`;
  };
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(data.shareUrl);
      toast({ title: "Link copied", description: "Anyone with this link can view the invoice PDF." });
    } catch {
      toast({ title: "Copy failed", description: data.shareUrl, variant: "destructive" });
    }
  };
  const onDownload = async () => {
    setDownloading(true);
    try {
      await downloadConsolidatedInvoicePdf(invoice.id, filename);
    } catch (e) {
      toast({ title: "Download failed", description: (e as Error).message, variant: "destructive" });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="min-h-screen rounded-xl bg-muted/30 print:rounded-none">
      <DocumentPrintStyles />
      <div className="sticky top-0 z-10 border-b bg-card print:hidden">
        <div className="flex flex-wrap items-center gap-2 p-3 sm:p-4">
          <Button variant="ghost" onClick={() => setLocation("/invoices")} className="px-2 sm:px-4">
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Invoices
          </Button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-mono text-sm font-semibold">{invoice.invoiceNumber}</p>
            <p className="truncate text-xs text-muted-foreground">
              {billTo.name} · {items.length} shipments · {formatInr(invoice.totalAmount)}
            </p>
          </div>
          {editing ? (
            <div className="flex w-full flex-wrap gap-2 sm:w-auto">
              <Button variant="outline" className="flex-1 sm:flex-none" onClick={stopEditing} disabled={saveEdits.isPending}>
                <X className="mr-2 h-4 w-4" /> Discard
              </Button>
              <Button className="flex-1 sm:flex-none" onClick={onSave} disabled={saveEdits.isPending} data-testid="button-save-invoice-edits">
                {saveEdits.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
                Save changes
              </Button>
            </div>
          ) : (
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            {!cancelled ? (
              <Button variant="outline" className="flex-1 sm:flex-none" onClick={startEditing} data-testid="button-edit-invoice">
                <Pencil className="mr-2 h-4 w-4" /> Edit invoice
              </Button>
            ) : null}
            <Button variant="outline" className="flex-1 sm:flex-none" onClick={onWhatsApp} disabled={cancelled}>
              <SiWhatsapp className="mr-2 h-4 w-4 text-green-600" /> WhatsApp
            </Button>
            <Button variant="outline" className="flex-1 sm:flex-none" onClick={onEmail} disabled={cancelled}>
              <Mail className="mr-2 h-4 w-4" /> Email
            </Button>
            <Button variant="outline" className="flex-1 sm:flex-none" onClick={onCopy} disabled={cancelled}>
              <Copy className="mr-2 h-4 w-4" /> Copy link
            </Button>
            <Button className="flex-1 sm:flex-none" onClick={onDownload} disabled={downloading} data-testid="button-download-consolidated-pdf">
              {downloading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              PDF
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More actions">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => window.print()}>
                  <Printer className="mr-2 h-4 w-4" /> Print
                </DropdownMenuItem>
                {!cancelled ? (
                  <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setCancelOpen(true)}>
                    <Ban className="mr-2 h-4 w-4" /> Cancel invoice
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          )}
        </div>
        {editing ? (
          <div className="border-t border-orange-200 bg-orange-50 px-4 py-2 text-center text-sm text-orange-900 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-200">
            Editing: change line amounts, fuel surcharge and GST on the invoice below. Totals update as you type.
          </div>
        ) : null}
        {cancelled ? (
          <div className="border-t border-red-200 bg-red-50 px-4 py-2 text-center text-sm text-red-800">
            This invoice was cancelled. Its shipments are free to bill on a new invoice.
          </div>
        ) : null}
      </div>
      <div className="flex justify-center p-3 sm:p-4 print:p-0">
        <ConsolidatedInvoiceDocument
          office={office}
          settings={settings}
          detail={data}
          editor={
            editing && editCharges
              ? {
                  charges: editCharges,
                  onChargesChange: setEditCharges,
                  lineAmounts,
                  onLineAmountChange: (id, value) => setLineAmounts((prev) => ({ ...prev, [id]: value })),
                }
              : undefined
          }
        />
      </div>

      <Dialog open={emailOpen} onOpenChange={setEmailOpen}>
        <DialogContent className="rounded-xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Email invoice</DialogTitle>
            <DialogDescription>
              Sends {invoice.invoiceNumber} ({periodLabel(invoice.periodStart, invoice.periodEnd)}) with a link to the PDF.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="consolidated-email-to">To</Label>
            <Input
              id="consolidated-email-to"
              type="email"
              value={emailTo}
              onChange={(e) => setEmailTo(e.target.value)}
              placeholder="accounts@business.com"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEmailOpen(false)}>
              Close
            </Button>
            <Button disabled={!emailTo.trim() || sendEmail.isPending} onClick={() => sendEmail.mutate(emailTo.trim())}>
              {sendEmail.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
              Send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent className="rounded-xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel {invoice.invoiceNumber}?</AlertDialogTitle>
            <AlertDialogDescription>
              The invoice stays on record marked “Cancelled”, and its {items.length} shipments become free to bill on a new
              invoice. Anyone with the link will see it as cancelled.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep invoice</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => cancelInvoice.mutate()}
            >
              Cancel invoice
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
