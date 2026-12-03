import { EmptyState, MobileCard, MobileField, PageHeader, PageShell } from "@/components/layout/hub-page";
import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import {
  Inbox,
  Search,
  Filter,
  MoreHorizontal,
  Eye,
  CheckCircle,
  XCircle,
  Loader2,
  MapPin,
  Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { quotationForEnquiry, type EnquiryWithQuote } from "@/lib/enquiry-quote";
import { bookingRequestToNewBookingHref, isCustomerBookingOrder } from "@/lib/booking-orders";
import type { BookingRequest, PickupPartner, Quotation } from "@shared/schema";

type EnquiryRow = EnquiryWithQuote;

type EnquiryChannel = "go" | "website" | "walkin" | "call" | "whatsapp" | "pro" | "other";

const statusColors: Record<string, string> = {
  pending:
    "bg-amber-100 text-amber-700 dark:bg-zinc-800 dark:text-zinc-200 dark:border dark:border-zinc-700",
  reviewed:
    "bg-blue-100 text-blue-700 dark:bg-zinc-800 dark:text-blue-400 dark:border dark:border-zinc-700",
  approved:
    "bg-green-100 text-green-700 dark:bg-zinc-800 dark:text-green-400 dark:border dark:border-zinc-700",
  rejected:
    "bg-red-100 text-red-700 dark:bg-zinc-800 dark:text-red-400 dark:border dark:border-zinc-700",
  converted:
    "bg-purple-100 text-purple-700 dark:bg-zinc-800 dark:text-purple-300 dark:border dark:border-zinc-700",
};

const statusLabels: Record<string, string> = {
  pending: "Pending",
  reviewed: "Reviewed",
  approved: "Approved",
  rejected: "Rejected",
  converted: "Converted",
};

const quoteStatusLabels: Record<string, string> = {
  draft: "Draft",
  sent: "Waiting for customer",
  accepted: "Customer approved",
  rejected: "Customer declined",
  expired: "Expired",
};

function formatQuoteAmount(amount: string | number) {
  const value = typeof amount === "string" ? Number.parseFloat(amount) : amount;
  if (!Number.isFinite(value)) return `₹${amount}`;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

const pickupJobLabels: Record<string, string> = {
  unassigned: "Needs partner",
  assigned: "Assigned",
  accepted: "Accepted",
  en_route: "En route",
  arrived: "Arrived",
  inspected: "Inspected",
  quote_sent: "Quote sent",
  quote_accepted: "Quote accepted",
  packed: "Packed",
  at_hub: "At XGoo store",
  awb_created: "AWB created",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
};

const sourceLabels: Record<string, string> = {
  mobile_android: "XGoo Go (Android)",
  mobile_ios: "XGoo Go (iOS)",
  mobile_app: "XGoo Go",
  whatsapp: "WhatsApp",
  in_store: "Walk-in",
  phone: "Call",
  partner_api: "Partner API",
  customer_portal: "XGoo Go / Pro",
  website: "Website",
  hub_qr: "Hub counter",
  hub_kiosk: "Bot Assistant",
  staff_portal: "Walk-in",
  api: "API",
  legacy: "Legacy",
  b2b_daily: "XGoo Pro",
};

const channelLabels: Record<EnquiryChannel, string> = {
  go: "XGoo Go",
  website: "Website",
  walkin: "Walk-in",
  call: "Call",
  whatsapp: "WhatsApp",
  pro: "XGoo Pro",
  other: "Other",
};

function enquiryChannel(request: BookingRequest): EnquiryChannel {
  switch (request.source) {
    case "mobile_android":
    case "mobile_ios":
    case "mobile_app":
    case "customer_portal":
      return "go";
    case "website":
      return "website";
    case "in_store":
    case "staff_portal":
    case "hub_qr":
    case "hub_kiosk":
      return "walkin";
    case "phone":
      return "call";
    case "whatsapp":
      return "whatsapp";
    case "b2b_daily":
      return "pro";
    case "legacy":
      return request.customerUserId ? "go" : "other";
    case "partner_api":
    case "api":
      return "other";
    default:
      return "other";
  }
}

function enquirySourceLabel(request: BookingRequest) {
  if (request.source === "legacy" && request.customerUserId) {
    return "XGoo Go / Pro";
  }
  return sourceLabels[request.source] || channelLabels[enquiryChannel(request)];
}

function assignablePartners(partners: PickupPartner[], enquiry: EnquiryRow) {
  return partners.filter(
    (partner) =>
      partner.status === "active" &&
      (!enquiry.branchId || !partner.branchId || partner.branchId === enquiry.branchId),
  );
}

function querySearchTerm(searchString: string): string {
  const raw = searchString.startsWith("?") ? searchString.slice(1) : searchString;
  return new URLSearchParams(raw).get("q")?.trim() || "";
}

export default function EnquiriesPage() {
  const searchString = useSearch();
  const [search, setSearch] = useState(() =>
    querySearchTerm(typeof window !== "undefined" ? window.location.search : ""),
  );
  const [statusFilter, setStatusFilter] = useState("all");
  const [channelFilter, setChannelFilter] = useState<EnquiryChannel | "all">("all");
  const [selectedRequest, setSelectedRequest] = useState<EnquiryRow | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();

  useEffect(() => {
    const q = querySearchTerm(searchString);
    if (q) setSearch(q);
  }, [searchString]);

  const { data: pickupPartners = [] } = useQuery<PickupPartner[]>({
    queryKey: ["/api/pickup-partners"],
  });
  const { data: quotations = [] } = useQuery<Quotation[]>({
    queryKey: ["/api/quotations"],
  });

  const { data: bookingRequests, isLoading, isFetching, refetch } = useQuery<EnquiryRow[]>({
    queryKey: ["/api/booking-requests"],
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnMount: "always",
    refetchInterval: 15_000,
  });

  const enquiryRows = (bookingRequests || [])
    .filter((request) => !isCustomerBookingOrder(request))
    .map((request) => ({
      ...request,
      quotation: quotationForEnquiry(request, quotations),
    }));

  useEffect(() => {
    if (!selectedRequest) return;
    const next = enquiryRows.find((request) => request.id === selectedRequest.id);
    if (!next) return;
    if (
      next.status !== selectedRequest.status ||
      next.pickupJob?.partnerId !== selectedRequest.pickupJob?.partnerId ||
      next.pickupJob?.status !== selectedRequest.pickupJob?.status ||
      next.quotation?.status !== selectedRequest.quotation?.status ||
      next.quotation?.totalAmount !== selectedRequest.quotation?.totalAmount
    ) {
      setSelectedRequest(next);
    }
  }, [enquiryRows, selectedRequest]);

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      return apiRequest("PATCH", `/api/booking-requests/${id}/status`, { status });
    },
    onSuccess: (_, variables) => {
      const statusMsg = variables.status === "approved" ? "approved" : "rejected";
      toast({
        title: "Enquiry updated",
        description: `This enquiry has been ${statusMsg}.`,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/booking-requests"] });
      setIsDialogOpen(false);
      setSelectedRequest(null);
    },
    onError: (error: Error) => {
      toast({
        title: "Could not update enquiry",
        description: error.message || "Failed to update status",
        variant: "destructive",
      });
    },
  });

  const reassignMutation = useMutation({
    mutationFn: async ({ id, partnerId }: { id: string; partnerId?: string }) =>
      apiRequest("POST", `/api/booking-requests/${id}/assign-partner`, partnerId ? { partnerId } : {}),
    onSuccess: () => {
      toast({ title: "Pickup partner assigned", description: "This enquiry is now with the selected partner." });
      queryClient.invalidateQueries({ queryKey: ["/api/booking-requests"] });
    },
    onError: (error: Error) =>
      toast({ title: "Could not assign partner", description: error.message, variant: "destructive" }),
  });

  const handleViewDetails = (request: EnquiryRow) => {
    setSelectedRequest(request);
    setIsDialogOpen(true);
  };

  const handleApprove = (request: EnquiryRow) => {
    updateStatusMutation.mutate(
      { id: request.id, status: "approved" },
      {
        onSuccess: () => {
          navigate(bookingRequestToNewBookingHref(request));
        },
      },
    );
  };

  const handleReject = (request: BookingRequest) => {
    updateStatusMutation.mutate({ id: request.id, status: "rejected" });
  };

  const filteredRequests = enquiryRows.filter((request) => {
    const matchesSearch =
      search === "" ||
      request.requestNumber.toLowerCase().includes(search.toLowerCase()) ||
      request.xgooOrderId?.toLowerCase().includes(search.toLowerCase()) ||
      request.senderName.toLowerCase().includes(search.toLowerCase()) ||
      request.receiverName.toLowerCase().includes(search.toLowerCase()) ||
      request.senderPhone.includes(search) ||
      request.receiverPhone.includes(search);

    const matchesStatus = statusFilter === "all" || request.status === statusFilter;
    const matchesChannel = channelFilter === "all" || enquiryChannel(request) === channelFilter;

    return matchesSearch && matchesStatus && matchesChannel;
  });

  const canAssign = (request: EnquiryRow) =>
    request.status !== "converted" && request.status !== "rejected";

  return (
    <PageShell>
      <PageHeader
        title="Enquiries"
        description="Every new enquiry from XGoo Go, the website, walk-in, call, WhatsApp, and XGoo Pro. Open one to see the full details and assign a pickup partner."
        titleTestId="text-page-title"
        actions={
          <>
          <Button
            type="button"
            variant="outline"
            onClick={() => void refetch()}
            disabled={isFetching}
            data-testid="button-refresh-enquiries"
          >
            {isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Refresh
          </Button>
          </>
        }
      />

      <Card>
        <CardContent className="p-3 sm:p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search XGoo ID, enquiry #, sender, receiver, phone..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="pl-9"
                data-testid="input-search-enquiries"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-full sm:w-[140px]" data-testid="select-status-filter">
                  <Filter className="mr-2 h-4 w-4" />
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All status</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="reviewed">Reviewed</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                  <SelectItem value="converted">Converted</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={channelFilter}
                onValueChange={(value) => setChannelFilter(value as EnquiryChannel | "all")}
              >
                <SelectTrigger className="w-full sm:w-[170px]" data-testid="select-channel-filter">
                  <SelectValue placeholder="Channel" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All channels</SelectItem>
                  <SelectItem value="go">XGoo Go</SelectItem>
                  <SelectItem value="website">Website</SelectItem>
                  <SelectItem value="walkin">Walk-in</SelectItem>
                  <SelectItem value="call">Call</SelectItem>
                  <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  <SelectItem value="pro">XGoo Pro</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="space-y-4 p-6">
              {[...Array(5)].map((_, index) => (
                <div key={index} className="flex items-center gap-4">
                  <Skeleton className="h-10 w-10 rounded-lg" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-3 w-48" />
                  </div>
                  <Skeleton className="h-6 w-20" />
                </div>
              ))}
            </div>
          ) : filteredRequests.length > 0 ? (
            <>
            <div className="flex flex-col gap-2 p-3 md:hidden">
              {filteredRequests.map((request) => (
                <MobileCard
                  key={request.id}
                  testId={`card-enquiry-${request.id}`}
                  onClick={() => handleViewDetails(request)}
                  title={<span className="font-mono">{request.xgooOrderId || request.requestNumber}</span>}
                  subtitle={
                    <>
                      {enquirySourceLabel(request)}
                      {request.createdAt ? ` · ${format(new Date(request.createdAt), "dd MMM, HH:mm")}` : ""}
                    </>
                  }
                  badge={
                    <Badge variant="secondary" className={statusColors[request.status]}>
                      {statusLabels[request.status]}
                    </Badge>
                  }
                  footer={
                    <>
                      <Button size="sm" variant="outline" className="flex-1" onClick={() => handleViewDetails(request)}>
                        <Eye className="mr-1.5 h-3.5 w-3.5" />
                        View
                      </Button>
                      {request.status === "pending" && (
                        <>
                          <Button size="sm" className="flex-1" onClick={() => handleApprove(request)}>
                            <CheckCircle className="mr-1.5 h-3.5 w-3.5" />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-destructive hover:text-destructive"
                            onClick={() => handleReject(request)}
                            aria-label="Reject enquiry"
                          >
                            <XCircle className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                    </>
                  }
                >
                  <MobileField label="From">
                    {request.senderName}
                    <span className="block text-xs text-muted-foreground">{request.senderCity || "-"}</span>
                  </MobileField>
                  <MobileField label="To">
                    {request.receiverName}
                    <span className="block text-xs text-muted-foreground">{request.receiverCity || "-"}</span>
                  </MobileField>
                  <MobileField label="Pickup partner">
                    {request.pickupJob ? (
                      <>
                        {request.pickupJob.partnerName || "Unassigned"}
                        <span className="block text-xs text-muted-foreground">
                          {pickupJobLabels[request.pickupJob.status] || request.pickupJob.status}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">Unassigned</span>
                    )}
                  </MobileField>
                  <MobileField label="Quote">
                    {request.quotation ? (
                      <>
                        {formatQuoteAmount(request.quotation.totalAmount)}
                        <span className="block text-xs text-muted-foreground">
                          {quoteStatusLabels[request.quotation.status] || request.quotation.status}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">Not sent</span>
                    )}
                  </MobileField>
                </MobileCard>
              ))}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Enquiry #</TableHead>
                    <TableHead>XGoo ID</TableHead>
                    <TableHead>Sender</TableHead>
                    <TableHead>Receiver</TableHead>
                    <TableHead>Channel</TableHead>
                    <TableHead>Service</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Pickup partner</TableHead>
                    <TableHead>Quote</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="w-10"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRequests.map((request) => (
                    <TableRow
                      key={request.id}
                      className="cursor-pointer"
                      data-testid={`row-enquiry-${request.id}`}
                      onClick={() => handleViewDetails(request)}
                    >
                      <TableCell className="font-medium">{request.requestNumber}</TableCell>
                      <TableCell className="font-mono text-xs font-semibold">
                        {request.xgooOrderId || "—"}
                      </TableCell>
                      <TableCell>
                        <div>
                          <div className="text-sm font-medium">{request.senderName}</div>
                          <div className="text-xs text-muted-foreground">{request.senderCity || "-"}</div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div>
                          <div className="text-sm font-medium">{request.receiverName}</div>
                          <div className="text-xs text-muted-foreground">{request.receiverCity || "-"}</div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn(
                            "whitespace-nowrap",
                            request.source === "b2b_daily" && "border-primary text-primary",
                          )}
                        >
                          {enquirySourceLabel(request)}
                        </Badge>
                      </TableCell>
                      <TableCell className="capitalize">
                        <div className="space-y-1">
                          <div>{request.serviceType || "surface"}</div>
                          <Badge variant="secondary" className="whitespace-nowrap capitalize">
                            {request.shipmentType === "international" ? "International" : "Domestic"}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary" className={statusColors[request.status]}>
                          {statusLabels[request.status]}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {request.pickupJob ? (
                          <div className="space-y-1">
                            <div className="text-sm font-medium">
                              {request.pickupJob.partnerName || "Unassigned"}
                            </div>
                            <Badge
                              variant="outline"
                              className={
                                request.pickupJob.status === "unassigned"
                                  ? "border-amber-500 text-amber-700 dark:text-amber-400"
                                  : ""
                              }
                            >
                              {pickupJobLabels[request.pickupJob.status] || request.pickupJob.status}
                            </Badge>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">Unassigned</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {request.quotation ? (
                          <div className="space-y-1">
                            <div className="text-sm font-medium">
                              {formatQuoteAmount(request.quotation.totalAmount)}
                            </div>
                            <Badge variant="outline">
                              {quoteStatusLabels[request.quotation.status] || request.quotation.status}
                            </Badge>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">Not sent</span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {request.createdAt ? format(new Date(request.createdAt), "dd MMM, HH:mm") : "-"}
                      </TableCell>
                      <TableCell onClick={(event) => event.stopPropagation()}>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" data-testid={`button-actions-${request.id}`}>
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => handleViewDetails(request)}>
                              <Eye className="mr-2 h-4 w-4" />
                              View details
                            </DropdownMenuItem>
                            {request.status === "pending" && (
                              <>
                                <DropdownMenuItem onClick={() => handleApprove(request)}>
                                  <CheckCircle className="mr-2 h-4 w-4" />
                                  Approve & convert
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleReject(request)}
                                  className="text-destructive focus:text-destructive"
                                >
                                  <XCircle className="mr-2 h-4 w-4" />
                                  Reject
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            </>
          ) : (
            <EmptyState
              icon={Inbox}
              title="No enquiries"
              description={
                search || statusFilter !== "all" || channelFilter !== "all"
                  ? "No enquiries match your search"
                  : "Call and WhatsApp quotes appear here. Customer orders from Go, Pro, and In Store are under Bookings."
              }
            />
          )}
        </CardContent>
      </Card>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-2xl overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Enquiry details</DialogTitle>
            <DialogDescription>
              {selectedRequest?.xgooOrderId
                ? `XGoo ID ${selectedRequest.xgooOrderId}`
                : `Enquiry #${selectedRequest?.requestNumber}`}
            </DialogDescription>
          </DialogHeader>

          {selectedRequest && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className={statusColors[selectedRequest.status]}>
                  {statusLabels[selectedRequest.status]}
                </Badge>
                <Badge
                  variant="outline"
                  className={cn(selectedRequest.source === "b2b_daily" && "border-primary text-primary")}
                >
                  {channelLabels[enquiryChannel(selectedRequest)]} · {enquirySourceLabel(selectedRequest)}
                </Badge>
                <Badge variant="secondary" className="capitalize">
                  {selectedRequest.shipmentType === "international" ? "International" : "Domestic"}
                  {selectedRequest.shipmentType === "international" && selectedRequest.destinationCountry
                    ? ` · ${selectedRequest.destinationCountry}`
                    : ""}
                </Badge>
                <span className="text-sm text-muted-foreground">
                  Received{" "}
                  {selectedRequest.createdAt
                    ? format(new Date(selectedRequest.createdAt), "PPP 'at' p")
                    : "-"}
                </span>
              </div>

              {canAssign(selectedRequest) ? (
                <div className="space-y-2 rounded-lg border p-3">
                  <Label>Assign pickup partner</Label>
                  <Select
                    value={selectedRequest.pickupJob?.partnerId || "unassigned"}
                    onValueChange={(value) =>
                      reassignMutation.mutate({
                        id: selectedRequest.id,
                        partnerId: value === "unassigned" ? undefined : value,
                      })
                    }
                    disabled={reassignMutation.isPending}
                  >
                    <SelectTrigger data-testid="select-enquiry-partner">
                      <SelectValue placeholder="Choose a pickup partner" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="unassigned">Unassigned — auto-assign if available</SelectItem>
                      {assignablePartners(pickupPartners, selectedRequest).map((partner) => (
                        <SelectItem key={partner.id} value={partner.id}>
                          {partner.name} · {partner.phone}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    {selectedRequest.pickupJob
                      ? `${selectedRequest.pickupJob.partnerName || "Unassigned"} · ${
                          pickupJobLabels[selectedRequest.pickupJob.status] || selectedRequest.pickupJob.status
                        }`
                      : "No pickup partner yet. Choose one for this store’s doorstep collection."}
                  </p>
                </div>
              ) : null}

              <div className="space-y-2 rounded-lg border p-3">
                <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  Quotation sent to customer
                </h4>
                {selectedRequest.quotation ? (
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Quote no.</span>
                      <span className="font-medium">{selectedRequest.quotation.quotationNumber}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Amount</span>
                      <span className="text-lg font-semibold">
                        {formatQuoteAmount(selectedRequest.quotation.totalAmount)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Customer approval</span>
                      <Badge variant="outline">
                        {quoteStatusLabels[selectedRequest.quotation.status] || selectedRequest.quotation.status}
                      </Badge>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No quotation has been sent yet. The pickup partner sends this after inspection.
                  </p>
                )}
              </div>

              <div className="grid gap-6 sm:grid-cols-2">
                <div className="space-y-4">
                  <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                    Sender
                  </h4>
                  <div className="space-y-2">
                    <div className="text-sm font-medium">{selectedRequest.senderName}</div>
                    <div className="text-sm text-muted-foreground">{selectedRequest.senderPhone}</div>
                    {selectedRequest.senderEmail ? (
                      <div className="text-sm text-muted-foreground">{selectedRequest.senderEmail}</div>
                    ) : null}
                    <div className="text-sm">
                      {selectedRequest.senderAddress}
                      {selectedRequest.senderCity && `, ${selectedRequest.senderCity}`}
                      {selectedRequest.senderState && `, ${selectedRequest.senderState}`}
                      {selectedRequest.senderPincode && ` - ${selectedRequest.senderPincode}`}
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                    Receiver
                  </h4>
                  <div className="space-y-2">
                    <div className="text-sm font-medium">{selectedRequest.receiverName}</div>
                    <div className="text-sm text-muted-foreground">{selectedRequest.receiverPhone}</div>
                    <div className="text-sm">
                      {selectedRequest.receiverAddress}
                      {selectedRequest.receiverCity && `, ${selectedRequest.receiverCity}`}
                      {selectedRequest.receiverState && `, ${selectedRequest.receiverState}`}
                      {selectedRequest.receiverPincode && ` - ${selectedRequest.receiverPincode}`}
                    </div>
                  </div>
                </div>
              </div>

              <Separator />

              <div className="grid gap-6 sm:grid-cols-2">
                <div className="space-y-4">
                  <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                    Package
                  </h4>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">XGoo ID</span>
                      <span className="font-mono font-semibold">{selectedRequest.xgooOrderId || "—"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Weight</span>
                      <span>{selectedRequest.weight ? `${selectedRequest.weight} kg` : "-"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Pieces</span>
                      <span>{selectedRequest.numberOfPieces || 1}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Declared value</span>
                      <span>{selectedRequest.declaredValue ? `₹${selectedRequest.declaredValue}` : "-"}</span>
                    </div>
                    {selectedRequest.contentDescription ? (
                      <div className="flex justify-between gap-4">
                        <span className="text-muted-foreground">Contents</span>
                        <span className="text-right">{selectedRequest.contentDescription}</span>
                      </div>
                    ) : null}
                    {selectedRequest.packageLength || selectedRequest.packageWidth || selectedRequest.packageHeight ? (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Dimensions</span>
                        <span>
                          {[selectedRequest.packageLength, selectedRequest.packageWidth, selectedRequest.packageHeight]
                            .filter(Boolean)
                            .join(" × ")}{" "}
                          cm
                        </span>
                      </div>
                    ) : null}
                    {selectedRequest.packageItems?.length ? (
                      <div className="flex justify-between gap-4">
                        <span className="text-muted-foreground">Items</span>
                        <span className="text-right">{selectedRequest.packageItems.join(", ")}</span>
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-4">
                  <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                    Service
                  </h4>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Service type</span>
                      <span className="capitalize">{selectedRequest.serviceType || "surface"}</span>
                    </div>
                    {selectedRequest.courierPreference ? (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Courier preference</span>
                        <span>{selectedRequest.courierPreference}</span>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>

              {selectedRequest.packagePhotoUrls?.length ? (
                <>
                  <Separator />
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      Photos
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {selectedRequest.packagePhotoUrls.map((url) => (
                        <a key={url} href={url} target="_blank" rel="noreferrer">
                          <img src={url} alt="Enquiry package" className="h-20 w-20 rounded-md object-cover" />
                        </a>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}

              {selectedRequest.pickupDate || selectedRequest.pickupTimeSlot ? (
                <>
                  <Separator />
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      Scheduled pickup
                    </h4>
                    <p className="flex items-center gap-2 text-sm">
                      <Clock className="h-3 w-3" />
                      {selectedRequest.pickupDate || "—"}
                      {selectedRequest.pickupTimeSlot
                        ? ` · ${selectedRequest.pickupTimeSlot.replace("-", " – ")}`
                        : ""}
                    </p>
                  </div>
                </>
              ) : null}

              {selectedRequest.pickupLocationName ? (
                <>
                  <Separator />
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      Pickup location
                    </h4>
                    <p className="flex items-start gap-1 text-sm">
                      <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
                      {selectedRequest.pickupLocationName}
                    </p>
                    {selectedRequest.pickupLat && selectedRequest.pickupLng ? (
                      <a
                        href={`https://www.google.com/maps?q=${selectedRequest.pickupLat},${selectedRequest.pickupLng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-primary hover:underline"
                      >
                        Open in Google Maps
                      </a>
                    ) : null}
                  </div>
                </>
              ) : null}

              {selectedRequest.notes ? (
                <>
                  <Separator />
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      Notes
                    </h4>
                    <p className="text-sm">{selectedRequest.notes}</p>
                  </div>
                </>
              ) : null}

              {selectedRequest.status === "pending" ? (
                <>
                  <Separator />
                  <div className="flex justify-end gap-3">
                    <Button
                      variant="outline"
                      onClick={() => handleReject(selectedRequest)}
                      disabled={updateStatusMutation.isPending}
                    >
                      {updateStatusMutation.isPending ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <XCircle className="mr-2 h-4 w-4" />
                      )}
                      Reject
                    </Button>
                    <Button
                      onClick={() => handleApprove(selectedRequest)}
                      disabled={updateStatusMutation.isPending}
                    >
                      {updateStatusMutation.isPending ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle className="mr-2 h-4 w-4" />
                      )}
                      Approve & convert to booking
                    </Button>
                  </div>
                </>
              ) : null}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}
