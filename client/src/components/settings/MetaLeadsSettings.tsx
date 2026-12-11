import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Copy, FileSpreadsheet, Loader2, Megaphone, RefreshCw, Unplug } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Branch } from "@shared/schema";

type MetaLeadsView = {
  enabled: boolean;
  pageId: string;
  pageName?: string;
  verifyToken: string;
  defaultBranchId?: string | null;
  lastSyncAt?: string | null;
  lastSyncSummary?: string | null;
  lastWebhookAt?: string | null;
  lastError?: string | null;
  hasPageAccessToken: boolean;
  pageAccessTokenHint: string;
  webhookPath: string;
  importedCount: number;
  sheetUrl?: string | null;
  sheetEnabled?: boolean;
  sheetLastSyncAt?: string | null;
  sheetLastSummary?: string | null;
  sheetLastError?: string | null;
  sheetImportedCount: number;
};

const QUERY_KEY = ["/api/meta/leads/settings"];

function formatWhen(value?: string | null) {
  if (!value) return "Never";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function CopyField({ label, value, testId }: { label: string; value: string; testId: string }) {
  const { toast } = useToast();
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <div className="flex gap-2">
        <Input readOnly value={value} className="font-mono text-xs" data-testid={testId} />
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => {
            void navigator.clipboard.writeText(value);
            toast({ title: `${label} copied` });
          }}
          aria-label={`Copy ${label}`}
        >
          <Copy className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

export function MetaLeadsSettings() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery<MetaLeadsView>({ queryKey: QUERY_KEY });
  const { data: hubs = [] } = useQuery<Branch[]>({ queryKey: ["/api/branches"] });
  const [pageId, setPageId] = useState("");
  const [token, setToken] = useState("");

  useEffect(() => {
    if (data?.pageId) setPageId(data.pageId);
  }, [data?.pageId]);

  const setData = (next: MetaLeadsView) => queryClient.setQueryData(QUERY_KEY, next);
  const [sheetUrl, setSheetUrl] = useState("");
  useEffect(() => {
    if (data?.sheetUrl) setSheetUrl(data.sheetUrl);
  }, [data?.sheetUrl]);

  const saveSheet = useMutation({
    mutationFn: async (body: { sheetUrl?: string | null; sheetEnabled?: boolean }) => {
      const res = await apiRequest("PATCH", "/api/meta/leads/sheet", body);
      return (await res.json()) as {
        settings: MetaLeadsView;
        sync: { summary: string; created: number } | null;
        syncError: string | null;
      };
    },
    onSuccess: (result) => {
      setData(result.settings);
      void queryClient.invalidateQueries({ queryKey: ["/api/booking-requests"] });
      toast({
        title: result.syncError ? "Saved, but the sheet couldn't be read" : "Lead sheet saved",
        description: result.syncError || result.sync?.summary,
        variant: result.syncError ? "destructive" : undefined,
      });
    },
    onError: (error: Error) => toast({ title: "Could not save", description: error.message, variant: "destructive" }),
  });

  const syncSheet = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/meta/leads/sheet/sync", {});
      return (await res.json()) as { summary: string };
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ["/api/booking-requests"] });
      toast({ title: "Lead sheet synced", description: result.summary });
    },
    onError: (error: Error) => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      toast({ title: "Sheet sync failed", description: error.message, variant: "destructive" });
    },
  });

  const connect = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/meta/leads/connect", {
        pageId: pageId.trim(),
        ...(token.trim() ? { pageAccessToken: token.trim() } : {}),
      });
      return (await res.json()) as { settings: MetaLeadsView; subscribed: boolean; forms: number };
    },
    onSuccess: (result) => {
      setData(result.settings);
      setToken("");
      toast({
        title: `Connected ${result.settings.pageName || "Page"}`,
        description: `${result.subscribed ? "New leads will arrive instantly." : "Page saved."} ${result.forms} lead form(s) found.`,
      });
    },
    onError: (error: Error) => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      toast({ title: "Could not connect", description: error.message, variant: "destructive" });
    },
  });

  const update = useMutation({
    mutationFn: async (body: { enabled?: boolean; defaultBranchId?: string | null; regenerateVerifyToken?: boolean }) => {
      const res = await apiRequest("PATCH", "/api/meta/leads/settings", body);
      return (await res.json()) as MetaLeadsView;
    },
    onSuccess: (next) => {
      setData(next);
      toast({ title: "Meta lead settings saved" });
    },
    onError: (error: Error) => toast({ title: "Could not save", description: error.message, variant: "destructive" }),
  });

  const sync = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/meta/leads/sync", { sinceDays: 30 });
      return (await res.json()) as { summary: string; created: number };
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ["/api/booking-requests"] });
      toast({ title: result.created ? "Meta leads imported" : "No new Meta leads", description: result.summary });
    },
    onError: (error: Error) => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      toast({ title: "Sync failed", description: error.message, variant: "destructive" });
    },
  });

  const disconnect = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/meta/leads/disconnect", {});
      return (await res.json()) as MetaLeadsView;
    },
    onSuccess: (next) => {
      setData(next);
      toast({ title: "Meta leads disconnected", description: "Existing enquiries are kept." });
    },
  });

  const connected = Boolean(data?.pageId && data?.hasPageAccessToken);
  const webhookUrl = `${typeof window !== "undefined" ? window.location.origin : ""}${data?.webhookPath || "/api/meta/leads/webhook"}`;

  return (
    <div className="space-y-6">
      <Card className="rounded-xl">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-lg">
                <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
                Lead sheet (Google Sheets)
              </CardTitle>
              <CardDescription>
                The team's lead tracker. XGoo checks it every minute. New rows become enquiries, and changes to Lead Status,
                Client Notes or any other column update the matching enquiry. Share the sheet as "Anyone with the link can view".
              </CardDescription>
            </div>
            {data?.sheetUrl ? (
              <Badge className={data.sheetEnabled ? "gap-1 bg-emerald-600 hover:bg-emerald-600" : ""} variant={data.sheetEnabled ? "default" : "outline"}>
                {data.sheetEnabled ? "Live" : "Paused"}
              </Badge>
            ) : (
              <Badge variant="outline">Not set</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="lead-sheet-url">Sheet link</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="lead-sheet-url"
                value={sheetUrl}
                onChange={(e) => setSheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/…"
                data-testid="input-lead-sheet-url"
              />
              <Button
                type="button"
                onClick={() => saveSheet.mutate({ sheetUrl: sheetUrl.trim(), sheetEnabled: true })}
                disabled={saveSheet.isPending || !sheetUrl.trim()}
                data-testid="button-save-lead-sheet"
              >
                {saveSheet.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                Save & sync
              </Button>
            </div>
          </div>
          {data?.sheetUrl ? (
            <>
              <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-3">
                <div>
                  <p className="text-xs text-muted-foreground">Leads imported</p>
                  <p className="font-medium">{data.sheetImportedCount ?? 0}</p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-xs text-muted-foreground">Last checked</p>
                  <p className="font-medium">
                    {formatWhen(data.sheetLastSyncAt)}
                    {data.sheetLastSummary ? <span className="font-normal text-muted-foreground"> · {data.sheetLastSummary}</span> : null}
                  </p>
                </div>
              </div>
              {data.sheetLastError ? (
                <div className="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{data.sheetLastError}</span>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => syncSheet.mutate()}
                  disabled={syncSheet.isPending}
                  data-testid="button-sync-lead-sheet"
                >
                  {syncSheet.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                  Sync now
                </Button>
                <div className="flex items-center gap-2 text-sm">
                  <Switch
                    checked={Boolean(data.sheetEnabled)}
                    disabled={saveSheet.isPending}
                    onCheckedChange={(checked) => saveSheet.mutate({ sheetEnabled: checked })}
                    data-testid="switch-lead-sheet-enabled"
                  />
                  Sync every minute
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Lead Status works like this: Qualified → Reviewed, Unqualified or Invalid → Rejected, blank or Pending → Pending.
                An enquiry that staff have already approved or converted is never moved back. Leads go to the Hub whose city matches
                "From Location", or else to the default Hub below.
              </p>
            </>
          ) : null}
        </CardContent>
      </Card>

      <Card className="rounded-xl">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Megaphone className="h-5 w-5 text-primary" />
                Meta Lead Ads
              </CardTitle>
              <CardDescription>
                Leads from XGoo's Facebook and Instagram ads become enquiries. Each lead goes to the XGoo Hub that serves
                its pincode. Leads with no matching Hub stay in XGoo Command until you move them.
              </CardDescription>
            </div>
            {isLoading ? null : connected ? (
              <Badge className="gap-1 bg-emerald-600 hover:bg-emerald-600">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {data?.enabled ? "Connected" : "Paused"}
              </Badge>
            ) : (
              <Badge variant="outline">Not connected</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {isLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : (
            <>
              {connected ? (
                <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-muted-foreground">Facebook Page</p>
                    <p className="font-medium">{data?.pageName || data?.pageId}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Leads imported</p>
                    <p className="font-medium">{data?.importedCount ?? 0}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Last lead received</p>
                    <p className="font-medium">{formatWhen(data?.lastWebhookAt)}</p>
                  </div>
                  <div className="sm:col-span-3">
                    <p className="text-xs text-muted-foreground">Last sync</p>
                    <p className="font-medium">
                      {formatWhen(data?.lastSyncAt)}
                      {data?.lastSyncSummary ? <span className="font-normal text-muted-foreground"> · {data.lastSyncSummary}</span> : null}
                    </p>
                  </div>
                </div>
              ) : null}

              {data?.lastError ? (
                <div className="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{data.lastError}</span>
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="meta-page-id">Facebook Page ID</Label>
                  <Input
                    id="meta-page-id"
                    name="meta-page-id"
                    autoComplete="off"
                    value={pageId}
                    onChange={(e) => setPageId(e.target.value)}
                    placeholder="e.g. 102345678901234"
                    data-testid="input-meta-page-id"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="meta-page-token">Page access token</Label>
                  <Input
                    id="meta-page-token"
                    type="password"
                    name="meta-page-access-token"
                    autoComplete="new-password"
                    data-1p-ignore
                    data-lpignore="true"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder={data?.hasPageAccessToken ? `Saved (${data.pageAccessTokenHint}) — paste to replace` : "Paste the long-lived Page token"}
                    data-testid="input-meta-page-token"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  onClick={() => connect.mutate()}
                  disabled={connect.isPending || !pageId.trim() || (!token.trim() && !data?.hasPageAccessToken)}
                  data-testid="button-meta-connect"
                >
                  {connect.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                  {connected ? "Save & re-check" : "Connect Page"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => sync.mutate()}
                  disabled={!connected || sync.isPending}
                  data-testid="button-meta-sync"
                >
                  {sync.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                  Sync last 30 days
                </Button>
                {connected ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-muted-foreground"
                    onClick={() => disconnect.mutate()}
                    disabled={disconnect.isPending}
                    data-testid="button-meta-disconnect"
                  >
                    <Unplug className="mr-2 h-4 w-4" />
                    Disconnect
                  </Button>
                ) : null}
              </div>

              <div className="grid gap-4 border-t pt-5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Hub for leads outside every Hub's area</Label>
                  <Select
                    value={data?.defaultBranchId || "none"}
                    onValueChange={(value) => update.mutate({ defaultBranchId: value === "none" ? null : value })}
                  >
                    <SelectTrigger data-testid="select-meta-default-hub">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Keep in XGoo Command</SelectItem>
                      {hubs.map((hub) => (
                        <SelectItem key={hub.id} value={hub.id}>
                          {hub.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                  <div>
                    <p className="text-sm font-medium">Import new leads automatically</p>
                    <p className="text-xs text-muted-foreground">Turn off to pause the webhook. Manual sync still works.</p>
                  </div>
                  <Switch
                    checked={Boolean(data?.enabled)}
                    disabled={!connected || update.isPending}
                    onCheckedChange={(checked) => update.mutate({ enabled: checked })}
                    data-testid="switch-meta-enabled"
                  />
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-xl">
        <CardHeader>
          <CardTitle className="text-base">Meta app webhook (one-time setup)</CardTitle>
          <CardDescription>
            In developers.facebook.com, open your XGoo app, go to Webhooks, choose <b>Page</b>, and subscribe to the{" "}
            <b>leadgen</b> field with these values.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <CopyField label="Callback URL" value={webhookUrl} testId="text-meta-webhook-url" />
            <CopyField label="Verify token" value={data?.verifyToken || ""} testId="text-meta-verify-token" />
          </div>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
            <li>
              The app needs the <b>leads_retrieval</b>, <b>pages_show_list</b>, <b>pages_read_engagement</b> and{" "}
              <b>pages_manage_metadata</b> permissions. Make sure it's live, or that you're an admin while it's in development.
            </li>
            <li>
              Create a long-lived <b>Page</b> access token for the XGoo Page (Graph API Explorer or a System User in Business
              Manager), then paste it above and press Connect. Connect also subscribes the Page to lead events.
            </li>
            <li>
              In Business Settings → Integrations → <b>Leads Access</b>, allow this app (or the System User) to read the Page's leads.
            </li>
            <li>
              Send a test with Meta's <b>Lead Ads Testing Tool</b>. It should show up in Enquiries within a few seconds, under
              the "Meta Ads" channel.
            </li>
          </ol>
          <p className="text-xs text-muted-foreground">
            Form fields we read: full name, phone, email, city, state, pincode/zip and address. Questions about destination or
            weight fill those in. Every answer is copied into the enquiry's notes.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
