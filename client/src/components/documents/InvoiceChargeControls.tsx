import { cn } from "@/lib/utils";
import { SUPPLY_TYPE_LABELS, type InvoiceChargeSettings, type SupplyType } from "@shared/invoice-charges";

type Option<T extends string> = { value: T; label: string };

function Segmented<T extends string>({
  value,
  options,
  onChange,
  testId,
}: {
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  testId: string;
}) {
  return (
    <div className="inline-flex rounded-md border border-gray-300 bg-gray-100 p-0.5" role="radiogroup" data-testid={testId}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "rounded px-2 py-0.5 text-[11px] font-medium",
            value === option.value ? "bg-white text-[#FF4907] shadow-sm" : "text-gray-600 hover:text-black",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

const numberInput =
  "w-20 rounded border border-orange-300 bg-orange-50/60 px-1.5 py-0.5 text-right text-xs tabular-nums outline-none focus:border-[#FF4907] focus:ring-1 focus:ring-[#FF4907]";

const toN = (v: string) => {
  const n = Number.parseFloat(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Fuel: % of freight or fixed ₹.  GST: as on the shipments, % of freight + fuel, or fixed ₹.
 * Used on the invoice itself (edit mode) and on the New consolidated invoice summary.
 */
export function InvoiceChargeControls({
  kind,
  charges,
  onChange,
  currentGstAmount,
  defaultGstRate = 18,
  className,
}: {
  kind: "fuel" | "gst";
  charges: InvoiceChargeSettings;
  onChange: (next: InvoiceChargeSettings) => void;
  /** GST currently shown, so switching to a fixed amount starts from it. */
  currentGstAmount?: number;
  defaultGstRate?: number;
  className?: string;
}) {
  if (kind === "fuel") {
    return (
      <div className={cn("flex flex-wrap items-center gap-1.5 print:hidden", className)}>
        <Segmented
          value={charges.fuelMode}
          options={[
            { value: "percent", label: "%" },
            { value: "amount", label: "₹" },
          ]}
          onChange={(fuelMode) => onChange({ ...charges, fuelMode })}
          testId="toggle-fuel-mode"
        />
        <input
          type="number"
          min={0}
          step="0.01"
          inputMode="decimal"
          aria-label={charges.fuelMode === "percent" ? "Fuel surcharge percent" : "Fuel surcharge amount"}
          className={numberInput}
          value={charges.fuelValue || ""}
          placeholder="0"
          onChange={(event) => onChange({ ...charges, fuelValue: toN(event.target.value) })}
          data-testid="input-fuel-value"
        />
        <span className="text-[11px] text-gray-500">{charges.fuelMode === "percent" ? "% of amount" : "₹"}</span>
        {charges.fuelValue > 0 ? (
          <button
            type="button"
            className="text-[11px] font-medium text-gray-500 underline-offset-2 hover:text-red-600 hover:underline"
            onClick={() => onChange({ ...charges, fuelValue: 0 })}
            data-testid="button-remove-fuel"
          >
            Remove
          </button>
        ) : (
          <span className="text-[11px] text-gray-400">· not shown on the invoice when 0</span>
        )}
      </div>
    );
  }

  if (charges.supplyType === "sez_lut") {
    return (
      <div className={cn("text-[11px] text-gray-500 print:hidden", className)}>
        No GST — SEZ supply under LUT
      </div>
    );
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5 print:hidden", className)}>
      <Segmented
        value={charges.gstMode}
        options={[
          { value: "lines", label: "Shipments" },
          { value: "percent", label: "%" },
          { value: "amount", label: "₹" },
          { value: "none", label: "None" },
        ]}
        onChange={(gstMode) => {
          if (gstMode === charges.gstMode) return;
          const gstValue =
            gstMode === "amount"
              ? round2(currentGstAmount ?? 0)
              : charges.gstMode === "amount" || charges.gstMode === "none"
                ? defaultGstRate
                : charges.gstValue;
          onChange({ ...charges, gstMode, gstValue });
        }}
        testId="toggle-gst-mode"
      />
      {charges.gstMode === "lines" ? (
        <span className="text-[11px] text-gray-500">GST as billed on each shipment</span>
      ) : charges.gstMode === "none" ? (
        <span className="text-[11px] text-gray-500">No GST on this invoice</span>
      ) : (
        <>
          <input
            type="number"
            min={0}
            step="0.01"
            inputMode="decimal"
            aria-label={charges.gstMode === "percent" ? "GST percent" : "GST amount"}
            className={numberInput}
            value={charges.gstValue || ""}
            placeholder="0"
            onChange={(event) => onChange({ ...charges, gstValue: toN(event.target.value) })}
            data-testid="input-gst-value"
          />
          <span className="text-[11px] text-gray-500">
            {charges.gstMode === "percent" ? "% of amount + fuel" : "₹"}
          </span>
        </>
      )}
    </div>
  );
}

/**
 * Invoice type: regular, or a supply to an SEZ unit/developer (under LUT without IGST, or with IGST).
 * SEZ types print the SEZ declaration at the top of the invoice.
 */
export function InvoiceSupplyTypeControls({
  charges,
  onChange,
  className,
}: {
  charges: InvoiceChargeSettings;
  onChange: (next: InvoiceChargeSettings) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5 print:hidden", className)}>
      <span className="text-[11px] font-medium text-gray-600">Invoice type</span>
      <Segmented<SupplyType>
        value={charges.supplyType}
        options={(Object.keys(SUPPLY_TYPE_LABELS) as SupplyType[]).map((value) => ({
          value,
          label: SUPPLY_TYPE_LABELS[value],
        }))}
        onChange={(supplyType) => {
          if (supplyType === charges.supplyType) return;
          // Leaving SEZ-under-LUT: GST comes back as billed on the shipments.
          const gstMode = charges.supplyType === "sez_lut" && supplyType !== "sez_lut" ? "lines" : charges.gstMode;
          onChange({ ...charges, supplyType, gstMode: supplyType === "sez_lut" ? "none" : gstMode });
        }}
        testId="toggle-supply-type"
      />
      {charges.supplyType === "sez_lut" ? (
        <input
          type="text"
          maxLength={60}
          aria-label="LUT ARN"
          placeholder="LUT ARN (optional)"
          className="w-44 rounded border border-orange-300 bg-orange-50/60 px-1.5 py-0.5 text-xs outline-none focus:border-[#FF4907] focus:ring-1 focus:ring-[#FF4907]"
          value={charges.lutNumber}
          onChange={(event) => onChange({ ...charges, lutNumber: event.target.value })}
          data-testid="input-lut-number"
        />
      ) : null}
    </div>
  );
}
