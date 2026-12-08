import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { matchHubBookingCourier } from "@shared/hub-booking-couriers";
import type { CourierPartner } from "@shared/schema";

function suggestCode(name: string): string {
  const words = name.trim().toUpperCase().replace(/[^A-Z0-9 ]/g, "").split(/\s+/).filter(Boolean);
  if (words.length > 1) return words.map((w) => w[0]).join("").slice(0, 10);
  return (words[0] || "").slice(0, 10);
}

/**
 * Adds a third-party carrier / aggregator (e.g. Courier Wala) that staff book by hand.
 * It is saved as a courier partner with booking method "manual" and shows as its own New Booking tab.
 */
export function AddCarrierDialog({
  partners,
  onCreated,
}: {
  partners: CourierPartner[] | undefined;
  onCreated?: (partner: CourierPartner) => void;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [codeEdited, setCodeEdited] = useState(false);
  const [portalUrl, setPortalUrl] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("");

  const reset = () => {
    setName("");
    setCode("");
    setCodeEdited(false);
    setPortalUrl("");
    setContactPerson("");
    setPhone("");
  };

  const trimmedName = name.trim();
  const finalCode = (codeEdited ? code : suggestCode(name)).trim().toUpperCase();
  const builtIn = trimmedName ? matchHubBookingCourier({ name: trimmedName, code: finalCode }) : null;
  const duplicate = (partners || []).find(
    (p) => p.name.trim().toLowerCase() === trimmedName.toLowerCase() || p.code.trim().toUpperCase() === finalCode,
  );
  const error = !trimmedName
    ? null
    : builtIn
      ? `${builtIn.name} already has its own tab on New Booking.`
      : duplicate
        ? `"${duplicate.name}" (${duplicate.code}) already exists. Use a different name or code.`
        : !finalCode
          ? "Enter a short code."
          : null;

  const create = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/partners", {
        name: trimmedName,
        code: finalCode,
        portalUrl: portalUrl.trim(),
        contactPerson: contactPerson.trim() || undefined,
        phone: phone.trim() || undefined,
        bookingMethod: "manual",
        automationEnabled: false,
        useTariffPricing: false,
        isActive: true,
      });
      return (await res.json()) as CourierPartner;
    },
    onSuccess: async (partner) => {
      await queryClient.invalidateQueries({ queryKey: ["/api/partners"] });
      toast({ title: `${partner.name} added`, description: "It now has its own tab on New Booking." });
      setOpen(false);
      reset();
      onCreated?.(partner);
    },
    onError: (err: Error) => {
      toast({ title: "Could not add carrier", description: err.message, variant: "destructive" });
    },
  });

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-primary/50 px-4 text-sm font-medium text-primary transition-colors hover:bg-orange-50 dark:hover:bg-orange-500/10"
        data-testid="button-add-carrier"
      >
        <Plus className="h-4 w-4" />
        Add carrier
      </button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) reset();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add a carrier</DialogTitle>
            <DialogDescription>
              For third-party aggregators or local couriers (e.g. Courier Wala). Bookings are filled in by hand, like
              Tirupati: you enter the carrier&apos;s AWB and charges. Domestic and international are both supported.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!error && trimmedName && finalCode) create.mutate();
            }}
          >
            <div className="grid grid-cols-[1fr_7rem] gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="carrier-name">Carrier name *</Label>
                <Input
                  id="carrier-name"
                  autoFocus
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Courier Wala"
                  data-testid="input-carrier-name"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="carrier-code">Short code *</Label>
                <Input
                  id="carrier-code"
                  value={codeEdited ? code : suggestCode(name)}
                  onChange={(event) => {
                    setCodeEdited(true);
                    setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10));
                  }}
                  placeholder="CW"
                  className="font-mono uppercase"
                  data-testid="input-carrier-code"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="carrier-portal">Portal / website</Label>
              <Input
                id="carrier-portal"
                value={portalUrl}
                onChange={(event) => setPortalUrl(event.target.value)}
                placeholder="https://"
                data-testid="input-carrier-portal"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="carrier-contact">Contact person</Label>
                <Input
                  id="carrier-contact"
                  value={contactPerson}
                  onChange={(event) => setContactPerson(event.target.value)}
                  data-testid="input-carrier-contact"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="carrier-phone">Phone</Label>
                <Input
                  id="carrier-phone"
                  value={phone}
                  inputMode="tel"
                  onChange={(event) => setPhone(event.target.value)}
                  data-testid="input-carrier-phone"
                />
              </div>
            </div>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!trimmedName || !finalCode || Boolean(error) || create.isPending}
                data-testid="button-save-carrier"
              >
                {create.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Add carrier
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
