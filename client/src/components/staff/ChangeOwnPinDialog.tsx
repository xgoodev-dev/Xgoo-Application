import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const pinOk = (value: string) => /^\d{4,6}$/.test(value);

export function ChangeOwnPinDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { toast } = useToast();
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");

  const reset = () => {
    setCurrentPin("");
    setNewPin("");
    setConfirmPin("");
  };

  const save = useMutation({
    mutationFn: () => apiRequest("POST", "/api/hub-staff/me/pin", { currentPin, newPin }),
    onSuccess: () => {
      toast({ title: "PIN changed", description: "Use your new PIN next time you sign in." });
      reset();
      onOpenChange(false);
    },
    onError: (error: Error) =>
      toast({ title: "Could not change PIN", description: error.message.replace(/^\d{3}:\s*/, ""), variant: "destructive" }),
  });

  const mismatch = confirmPin.length > 0 && confirmPin !== newPin;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Change my PIN</DialogTitle>
          <DialogDescription>Only you should know this PIN. Your store admin can reset it if you forget.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <PinField id="pin-current" label="Current PIN" value={currentPin} onChange={setCurrentPin} />
          <PinField id="pin-new" label="New PIN (4–6 digits)" value={newPin} onChange={setNewPin} />
          <PinField id="pin-confirm" label="Repeat new PIN" value={confirmPin} onChange={setConfirmPin} />
          {mismatch ? <p className="text-sm text-rose-600">The new PINs don't match.</p> : null}
          <Button
            className="w-full"
            disabled={!currentPin || !pinOk(newPin) || newPin !== confirmPin || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save new PIN
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PinField({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={6}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
        className="tracking-[0.4em]"
      />
    </div>
  );
}
