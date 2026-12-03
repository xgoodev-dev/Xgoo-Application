import { EmptyState, PageHeader, PageSection, PageShell, StatGrid, StatTile, Toolbar } from "@/components/layout/hub-page";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  FileText,
  Download,
  Calendar,
  TrendingUp,
  Package,
  Users,
  Truck,
  IndianRupee,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import type { CourierPartner } from "@shared/schema";
import {
  ANALYTICS_DATE_PRESET_LABELS,
  ANALYTICS_DATE_PRESETS,
  ANALYTICS_IMPORT_SOURCES,
  ANALYTICS_SHIPMENT_TYPES,
  buildAnalyticsQueryString,
  formatAnalyticsRangeLabel,
  parseAnalyticsDatePreset,
  resolveAnalyticsDateRange,
  type AnalyticsDatePreset,
  type AnalyticsImportSource,
  type AnalyticsShipmentType,
} from "@shared/analytics-date-range";

interface ReportData {
  dateWise: Array<{
    date: string;
    bookings: number;
    revenue: string;
  }>;
  customerWise: Array<{
    customerId: string;
    customerName: string;
    bookings: number;
    revenue: string;
  }>;
  partnerWise: Array<{
    partnerId: string;
    partnerName: string;
    bookings: number;
    revenue: string;
  }>;
  summary: {
    totalBookings: number;
    totalRevenue: string;
    avgBookingValue: string;
    topPartner: string;
    topCustomer: string;
  };
}

function formatCurrency(amount: string | number) {
  const num = typeof amount === "string" ? parseFloat(amount) : amount;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(num) ? num : 0);
}

export default function ReportsPage() {
  const [preset, setPreset] = useState<AnalyticsDatePreset>("this_month");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [partnerId, setPartnerId] = useState("all");
  const [shipmentType, setShipmentType] = useState<"all" | AnalyticsShipmentType>("all");
  const [importSource, setImportSource] = useState<"all" | AnalyticsImportSource>("all");
  const { toast } = useToast();

  const range = useMemo(
    () => resolveAnalyticsDateRange(preset, { customFrom, customTo }),
    [preset, customFrom, customTo],
  );

  const analyticsQuery = useMemo(
    () =>
      buildAnalyticsQueryString({
        from: range.from,
        to: range.to,
        partnerId: partnerId === "all" ? null : partnerId,
        shipmentType: shipmentType === "all" ? null : shipmentType,
        importSource: importSource === "all" ? null : importSource,
      }),
    [range.from, range.to, partnerId, shipmentType, importSource],
  );

  const { data: partners = [] } = useQuery<CourierPartner[]>({
    queryKey: ["/api/partners"],
  });

  const { data: reportData, isLoading } = useQuery<ReportData>({
    queryKey: ["/api/reports", analyticsQuery],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/reports?${analyticsQuery}`);
      return (await res.json()) as ReportData;
    },
  });

  const handleExport = async (reportType: string) => {
    try {
      const response = await fetch(`/api/reports/export?type=${reportType}&${analyticsQuery}`, {
        credentials: "include",
      });

      if (!response.ok) throw new Error("Export failed");

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${reportType}_report_${range.from}_${range.to}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      toast({ title: "Export Complete", description: "Report has been downloaded." });
    } catch {
      toast({
        title: "Export Failed",
        description: "Could not export the report. Please try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <PageShell>
      <PageHeader
        title="Reports"
        description={<>Analytics for {formatAnalyticsRangeLabel(range.from, range.to)} · cancelled excluded</>}
      />
      <PageSection contentClassName="p-3 sm:p-4">
        <Toolbar>
          <Select
            value={preset}
            onValueChange={(value) => setPreset(parseAnalyticsDatePreset(value))}
          >
            <SelectTrigger className="sm:w-[180px]" data-testid="select-date-range">
              <Calendar className="mr-2 h-4 w-4" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ANALYTICS_DATE_PRESETS.map((key) => (
                <SelectItem key={key} value={key}>
                  {ANALYTICS_DATE_PRESET_LABELS[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {preset === "custom" ? (
            <>
              <Input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="w-full sm:w-[150px]"
              />
              <Input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="w-full sm:w-[150px]"
              />
            </>
          ) : null}
          <Select value={partnerId} onValueChange={setPartnerId}>
            <SelectTrigger className="sm:w-[180px]">
              <SelectValue placeholder="All partners" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All partners</SelectItem>
              {partners
                .filter((p) => p.isActive !== false)
                .map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <Select
            value={shipmentType}
            onValueChange={(value) =>
              setShipmentType(value === "all" ? "all" : (value as AnalyticsShipmentType))
            }
          >
            <SelectTrigger className="sm:w-[150px]">
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {ANALYTICS_SHIPMENT_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {type === "domestic" ? "Domestic" : "International"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={importSource}
            onValueChange={(value) =>
              setImportSource(value === "all" ? "all" : (value as AnalyticsImportSource))
            }
          >
            <SelectTrigger className="sm:w-[160px]">
              <SelectValue placeholder="All sources" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sources</SelectItem>
              {ANALYTICS_IMPORT_SOURCES.map((source) => (
                <SelectItem key={source} value={source}>
                  {source === "hub"
                    ? "Hub booked"
                    : source === "delhivery"
                      ? "Delhivery"
                      : "World First"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Toolbar>
      </PageSection>

      <StatGrid>
        {isLoading ? (
          <>
            {[...Array(4)].map((_, i) => (
              <StatTile key={i} label={<Skeleton className="h-4 w-20" />} value="" loading />
            ))}
          </>
        ) : (
          <>
            <StatTile label="Total bookings" value={reportData?.summary.totalBookings || 0} icon={Package} tone="primary" />
            <StatTile label="Total revenue" value={formatCurrency(reportData?.summary.totalRevenue || "0")} icon={IndianRupee} tone="primary" />
            <StatTile label="Avg. booking value" value={formatCurrency(reportData?.summary.avgBookingValue || "0")} icon={TrendingUp} tone="primary" />
            <StatTile label="Top partner" value={reportData?.summary.topPartner || "-"} icon={Truck} tone="primary" />
          </>
        )}
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <CardTitle className="flex min-w-0 items-center gap-2 text-base">
              <FileText className="h-4 w-4" />
              Date-wise Shipments
            </CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleExport("date_wise")}
              data-testid="button-export-datewise"
            >
              <Download className="mr-2 h-4 w-4" />
              Export
            </Button>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-3">
                {[...Array(5)].map((_, i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : reportData?.dateWise && reportData.dateWise.length > 0 ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Bookings</TableHead>
                      <TableHead className="text-right">Revenue</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {reportData.dateWise.slice(0, 10).map((row) => (
                      <TableRow key={row.date}>
                        <TableCell>{format(new Date(`${row.date}T00:00:00`), "dd MMM yyyy")}</TableCell>
                        <TableCell className="text-right">{row.bookings}</TableCell>
                        <TableCell className="text-right font-medium">
                          {formatCurrency(row.revenue)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <EmptyState compact icon={FileText} title="No data for the selected period" />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <CardTitle className="flex min-w-0 items-center gap-2 text-base">
              <Users className="h-4 w-4" />
              Customer-wise Revenue
            </CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleExport("customer_wise")}
              data-testid="button-export-customerwise"
            >
              <Download className="mr-2 h-4 w-4" />
              Export
            </Button>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-3">
                {[...Array(5)].map((_, i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : reportData?.customerWise && reportData.customerWise.length > 0 ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Customer</TableHead>
                      <TableHead className="text-right">Bookings</TableHead>
                      <TableHead className="text-right">Revenue</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {reportData.customerWise.slice(0, 10).map((row) => (
                      <TableRow key={row.customerId}>
                        <TableCell>{row.customerName}</TableCell>
                        <TableCell className="text-right">{row.bookings}</TableCell>
                        <TableCell className="text-right font-medium">
                          {formatCurrency(row.revenue)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <EmptyState compact icon={FileText} title="No data for the selected period" />
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <CardTitle className="flex min-w-0 items-center gap-2 text-base">
              <Truck className="h-4 w-4" />
              Partner-wise Volume
            </CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleExport("partner_wise")}
              data-testid="button-export-partnerwise"
            >
              <Download className="mr-2 h-4 w-4" />
              Export
            </Button>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-3">
                {[...Array(3)].map((_, i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : reportData?.partnerWise && reportData.partnerWise.length > 0 ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Partner</TableHead>
                      <TableHead className="text-right">Bookings</TableHead>
                      <TableHead className="text-right">Revenue</TableHead>
                      <TableHead className="text-right">Avg. Value</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {reportData.partnerWise.map((row) => (
                      <TableRow key={row.partnerId}>
                        <TableCell className="font-medium">{row.partnerName}</TableCell>
                        <TableCell className="text-right">{row.bookings}</TableCell>
                        <TableCell className="text-right font-medium">
                          {formatCurrency(row.revenue)}
                        </TableCell>
                        <TableCell className="text-right text-muted-foreground">
                          {formatCurrency(
                            row.bookings > 0 ? parseFloat(row.revenue) / row.bookings : 0,
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <EmptyState compact icon={FileText} title="No data for the selected period" />
            )}
          </CardContent>
        </Card>
      </div>
    </PageShell>
  );
}
