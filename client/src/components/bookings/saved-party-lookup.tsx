import { useMemo, useState } from "react";
import { BookmarkPlus, Loader2, Search } from "lucide-react";
import type { Customer } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useToast } from "@/hooks/use-toast";
import { upsertSavedParty, type SavedPartyPayload } from "@/lib/saved-party";

function contactLabel(customer: Customer) {
  const place = [customer.city, customer.pincode].filter(Boolean).join(" ");
  return place ? `${customer.phone} · ${place}` : customer.phone;
}

export function SavedPartyLookup({
  customers,
  onSelect,
  getSavePayload,
  onSaved,
  compact,
  testId,
  placeholder = "Search saved contacts",
}: {
  customers?: Customer[];
  onSelect: (customer: Customer) => void;
  getSavePayload?: () => SavedPartyPayload | null;
  onSaved?: (customer: Customer) => void;
  compact?: boolean;
  testId: string;
  placeholder?: string;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);

  const rows = useMemo(() => {
    const list = customers || [];
    const q = query.trim().toLowerCase();
    const filtered = q
      ? list.filter((row) =>
          `${row.name} ${row.phone} ${row.city || ""} ${row.pincode || ""} ${row.address || ""}`
            .toLowerCase()
            .includes(q),
        )
      : list;
    return filtered.slice(0, 20);
  }, [customers, query]);

  const saveCurrent = async () => {
    const payload = getSavePayload?.();
    if (!payload) {
      toast({
        title: "Add name, phone, and address first",
        description: "Save needs a contact name, 10-digit phone, and address or pincode.",
        variant: "destructive",
      });
      return;
    }
    setSaving(true);
    try {
      const saved = await upsertSavedParty(payload);
      onSaved?.(saved);
      toast({ title: "Contact saved", description: `${saved.name} can be pulled up on any courier.` });
    } catch (error) {
      toast({
        title: "Could not save contact",
        description: error instanceof Error ? error.message : "Try again",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={compact ? "flex shrink-0 gap-1" : "flex flex-wrap items-center gap-2"}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          {compact ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9"
              aria-label="Search saved contacts"
              data-testid={`${testId}-search`}
            >
              <Search className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <Button type="button" variant="outline" size="sm" data-testid={`${testId}-search`}>
              <Search className="mr-1.5 h-3.5 w-3.5" />
              Saved contacts
            </Button>
          )}
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 p-2">
          <Input
            value={query}
            placeholder={placeholder}
            className="mb-2 h-8"
            onChange={(event) => setQuery(event.target.value)}
            data-testid={`${testId}-query`}
          />
          {rows.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-muted-foreground">
              No saved contacts yet. Fill the details, then save.
            </p>
          ) : (
            <ul className="max-h-64 overflow-y-auto">
              {rows.map((customer) => (
                <li key={customer.id}>
                  <button
                    type="button"
                    className="w-full rounded-sm px-2 py-1.5 text-left hover:bg-accent"
                    onClick={() => {
                      onSelect(customer);
                      setOpen(false);
                    }}
                    data-testid={`${testId}-row-${customer.id}`}
                  >
                    <span className="block text-sm font-medium">{customer.name}</span>
                    <span className="block text-xs text-muted-foreground">{contactLabel(customer)}</span>
                    {customer.address ? (
                      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                        {customer.address}
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </PopoverContent>
      </Popover>
      {getSavePayload ? (
        compact ? (
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9"
            disabled={saving}
            onClick={() => void saveCurrent()}
            aria-label="Save this contact"
            data-testid={`${testId}-save`}
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BookmarkPlus className="h-3.5 w-3.5" />}
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={saving}
            onClick={() => void saveCurrent()}
            data-testid={`${testId}-save`}
          >
            {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <BookmarkPlus className="mr-1.5 h-3.5 w-3.5" />}
            Save contact
          </Button>
        )
      ) : null}
    </div>
  );
}
