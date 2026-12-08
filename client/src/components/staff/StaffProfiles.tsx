import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import {
  Activity,
  KeyRound,
  Lock,
  MoreHorizontal,
  Pencil,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Users,
} from "lucide-react";
import {
  HUB_PERMISSIONS,
  HUB_STAFF_ROLES,
  hubRoleLabel,
  type PublicHubStaffProfile,
} from "@shared/hub-staff";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useHubStaff } from "@/hooks/use-hub-staff";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  EmptyState,
  LoadingState,
  MobileCard,
  MobileField,
  PageSection,
  ResponsiveTable,
  StatGrid,
  StatTile,
  TableSurface,
} from "@/components/layout/hub-page";
import { PinField } from "@/components/staff/ChangeOwnPinDialog";
import { cn } from "@/lib/utils";

export type ActorProgress = {
  actorType: string;
  actorId: string | null;
  actorName: string;
  total: number;
  today: number;
  bookings: number;
  statusChanges: number;
  invoices: number;
  pickups: number;
  lastActiveAt: string | null;
};

const PERMISSION_LABEL = Object.fromEntries(HUB_PERMISSIONS.map((p) => [p.key, p.label])) as Record<string, string>;

export function staffQuerySuffix(storeId: string | null | undefined, extra?: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  if (storeId) params.set("branchId", storeId);
  for (const [key, value] of Object.entries(extra || {})) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

export function invalidateStaffQueries(queryClient: ReturnType<typeof useQueryClient>) {
  return queryClient.invalidateQueries({
    predicate: (q) => typeof q.queryKey[0] === "string" && (q.queryKey[0] as string).startsWith("/api/hub-staff"),
  });
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function ago(value: string | Date | null | undefined) {
  if (!value) return "Never";
  return formatDistanceToNow(new Date(value), { addSuffix: true });
}

function isToday(value: string | Date | null | undefined) {
  if (!value) return false;
  const date = new Date(value);
  const now = new Date();
  return date.toDateString() === now.toDateString();
}

export function StaffProfiles({
  storeId,
  onViewActivity,
}: {
  /** Command picks a store; Hub logins use their own store (null). */
  storeId: string | null;
  onViewActivity: (profileId: string) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { active } = useHubStaff();
  const suffix = staffQuerySuffix(storeId);
  const [editing, setEditing] = useState<PublicHubStaffProfile | "new" | null>(null);
  const [pinFor, setPinFor] = useState<PublicHubStaffProfile | null>(null);

  const profiles = useQuery<PublicHubStaffProfile[]>({ queryKey: [`/api/hub-staff/profiles${suffix}`] });
  const progress = useQuery<{ days: number; actors: ActorProgress[] }>({
    queryKey: [`/api/hub-staff/progress${staffQuerySuffix(storeId, { days: 7 })}`],
  });

  const list = profiles.data || [];
  const activeList = list.filter((p) => p.status === "active");
  const statsById = useMemo(() => {
    const map = new Map<string, ActorProgress>();
    for (const row of progress.data?.actors || []) if (row.actorType === "staff" && row.actorId) map.set(row.actorId, row);
    return map;
  }, [progress.data]);
  const actionsToday = (progress.data?.actors || []).reduce((sum, row) => sum + (row.today || 0), 0);

  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
      apiRequest("PATCH", `/api/hub-staff/profiles/${id}${suffix}`, patch),
    onSuccess: () => invalidateStaffQueries(queryClient),
    onError: (error: Error) =>
      toast({ title: "Could not update staff", description: cleanError(error), variant: "destructive" }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/hub-staff/profiles/${id}${suffix}`),
    onSuccess: () => {
      toast({ title: "Staff removed", description: "Their past activity stays in the log." });
      void invalidateStaffQueries(queryClient);
    },
    onError: (error: Error) =>
      toast({ title: "Could not remove staff", description: cleanError(error), variant: "destructive" }),
  });

  if (profiles.isLoading) return <LoadingState rows={4} />;

  return (
    <div className="space-y-4">
      <StatGrid>
        <StatTile label="Active staff" value={activeList.length} icon={Users} tone="primary" />
        <StatTile
          label="Worked today"
          value={activeList.filter((p) => isToday(p.lastActiveAt)).length}
          icon={UserCheck}
          tone="success"
        />
        <StatTile label="Actions today" value={actionsToday} icon={Activity} loading={progress.isLoading} />
        <StatTile
          label="Need a PIN"
          value={activeList.filter((p) => !p.hasPin).length}
          icon={KeyRound}
          tone={activeList.some((p) => !p.hasPin) ? "warning" : "default"}
        />
      </StatGrid>

      <PageSection
        title="Team"
        description="Each person signs in with their own PIN after the Hub login. Their role decides which pages and tasks they can use."
        actions={
          <Button onClick={() => setEditing("new")} data-testid="button-add-staff-profile">
            <UserPlus className="mr-2 h-4 w-4" />
            Add staff
          </Button>
        }
        contentClassName={list.length ? "p-0 sm:p-0" : undefined}
      >
        {list.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title="Turn on staff sign-in"
            description="Add yourself first as Store admin with a PIN, then add your team. From then on, everyone picks their name and enters their PIN after the Hub login, and every booking, status change and invoice shows who did it."
            action={
              <Button onClick={() => setEditing("new")}>
                <UserPlus className="mr-2 h-4 w-4" />
                Add the first Store admin
              </Button>
            }
          />
        ) : (
          <ResponsiveTable
            className="p-0 max-md:p-3"
            table={
              <TableSurface className="rounded-none border-0 shadow-none">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Role &amp; access</TableHead>
                      <TableHead>PIN</TableHead>
                      <TableHead className="text-right">Today</TableHead>
                      <TableHead className="text-right">7 days</TableHead>
                      <TableHead>Last active</TableHead>
                      <TableHead className="w-12" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {list.map((profile) => {
                      const stats = statsById.get(profile.id);
                      return (
                        <TableRow key={profile.id} className={cn(profile.status !== "active" && "opacity-60")}>
                          <TableCell>
                            <PersonCell profile={profile} isYou={active?.id === profile.id} />
                          </TableCell>
                          <TableCell className="max-w-[22rem]">
                            <AccessCell profile={profile} />
                          </TableCell>
                          <TableCell>
                            <PinBadge profile={profile} />
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{stats?.today ?? 0}</TableCell>
                          <TableCell className="text-right tabular-nums">{stats?.total ?? 0}</TableCell>
                          <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                            {ago(profile.lastActiveAt)}
                          </TableCell>
                          <TableCell>
                            <RowMenu
                              profile={profile}
                              onEdit={() => setEditing(profile)}
                              onPin={() => setPinFor(profile)}
                              onActivity={() => onViewActivity(profile.id)}
                              onToggle={() =>
                                update.mutate({
                                  id: profile.id,
                                  patch: { status: profile.status === "active" ? "inactive" : "active" },
                                })
                              }
                              onRemove={() => {
                                if (window.confirm(`Remove ${profile.name}? Their past activity stays in the log.`)) {
                                  remove.mutate(profile.id);
                                }
                              }}
                            />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableSurface>
            }
            cards={list.map((profile) => {
              const stats = statsById.get(profile.id);
              return (
                <MobileCard
                  key={profile.id}
                  className={cn(profile.status !== "active" && "opacity-60")}
                  title={<PersonCell profile={profile} isYou={active?.id === profile.id} />}
                  badge={<PinBadge profile={profile} />}
                  footer={
                    <>
                      <Button size="sm" variant="outline" onClick={() => setEditing(profile)}>
                        <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setPinFor(profile)}>
                        <KeyRound className="mr-1.5 h-3.5 w-3.5" /> PIN
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => onViewActivity(profile.id)}>
                        <Activity className="mr-1.5 h-3.5 w-3.5" /> Activity
                      </Button>
                    </>
                  }
                >
                  <MobileField label="Access" full>
                    <AccessCell profile={profile} />
                  </MobileField>
                  <MobileField label="Today / 7 days">
                    {stats?.today ?? 0} / {stats?.total ?? 0}
                  </MobileField>
                  <MobileField label="Last active">{ago(profile.lastActiveAt)}</MobileField>
                </MobileCard>
              );
            })}
          />
        )}
      </PageSection>

      <ProfileDialog
        key={editing === "new" ? "new" : editing?.id || "closed"}
        open={editing !== null}
        profile={editing === "new" ? null : editing}
        isFirst={list.filter((p) => p.status === "active").length === 0}
        suffix={suffix}
        storeId={storeId}
        onClose={() => setEditing(null)}
      />
      <SetPinDialog profile={pinFor} suffix={suffix} onClose={() => setPinFor(null)} />
    </div>
  );
}

function cleanError(error: Error) {
  return error.message.replace(/^\d{3}:\s*/, "");
}

function PersonCell({ profile, isYou }: { profile: PublicHubStaffProfile; isYou: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
        {initials(profile.name)}
      </span>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">{profile.name}</span>
          {isYou ? <Badge variant="secondary">You</Badge> : null}
          {profile.status !== "active" ? <Badge variant="outline">Inactive</Badge> : null}
        </div>
        <p className="truncate text-xs text-muted-foreground">
          {[profile.phone, profile.email].filter(Boolean).join(" · ") || hubRoleLabel(profile.role, profile.roleTitle)}
        </p>
      </div>
    </div>
  );
}

function AccessCell({ profile }: { profile: PublicHubStaffProfile }) {
  const perms = profile.permissions || [];
  const shown = perms.slice(0, 4);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5 text-sm font-medium">
        {perms.includes("staff") ? <ShieldCheck className="h-3.5 w-3.5 text-primary" /> : null}
        {hubRoleLabel(profile.role, profile.roleTitle)}
      </div>
      <div className="flex flex-wrap gap-1">
        {shown.map((key) => (
          <span key={key} className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
            {PERMISSION_LABEL[key] || key}
          </span>
        ))}
        {perms.length > shown.length ? (
          <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
            +{perms.length - shown.length}
          </span>
        ) : null}
        {perms.length === 0 ? <span className="text-xs text-muted-foreground">No pages</span> : null}
      </div>
    </div>
  );
}

function PinBadge({ profile }: { profile: PublicHubStaffProfile }) {
  if (profile.locked) {
    return (
      <Badge variant="outline" className="gap-1 border-amber-300 text-amber-700">
        <Lock className="h-3 w-3" /> Locked
      </Badge>
    );
  }
  if (!profile.hasPin) {
    return (
      <Badge variant="outline" className="border-amber-300 text-amber-700">
        Not set
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="border-emerald-300 text-emerald-700">
      Set
    </Badge>
  );
}

function RowMenu({
  profile,
  onEdit,
  onPin,
  onActivity,
  onToggle,
  onRemove,
}: {
  profile: PublicHubStaffProfile;
  onEdit: () => void;
  onPin: () => void;
  onActivity: () => void;
  onToggle: () => void;
  onRemove: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Actions for ${profile.name}`}>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onSelect={onEdit} className="gap-2">
          <Pencil className="h-4 w-4" /> Edit role &amp; access
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onPin} className="gap-2">
          <KeyRound className="h-4 w-4" /> {profile.hasPin ? "Reset PIN" : "Set PIN"}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onActivity} className="gap-2">
          <Activity className="h-4 w-4" /> View activity
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onToggle} className="gap-2">
          {profile.status === "active" ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
          {profile.status === "active" ? "Deactivate" : "Reactivate"}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onRemove} className="gap-2 text-rose-600 focus:text-rose-600">
          <Trash2 className="h-4 w-4" /> Remove
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ProfileDialog({
  open,
  profile,
  isFirst,
  suffix,
  storeId,
  onClose,
}: {
  open: boolean;
  profile: PublicHubStaffProfile | null;
  isFirst: boolean;
  suffix: string;
  storeId: string | null;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const isNew = !profile;
  const defaultRole = isNew ? (isFirst ? "store_admin" : "counter") : profile.role;
  const [name, setName] = useState(profile?.name || "");
  const [phone, setPhone] = useState(profile?.phone || "");
  const [email, setEmail] = useState(profile?.email || "");
  const [role, setRole] = useState(defaultRole);
  const [roleTitle, setRoleTitle] = useState(profile?.roleTitle || "");
  const [permissions, setPermissions] = useState<string[]>(
    profile?.permissions || HUB_STAFF_ROLES.find((r) => r.key === defaultRole)?.permissions || [],
  );
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");

  const chooseRole = (key: string) => {
    setRole(key);
    const preset = HUB_STAFF_ROLES.find((r) => r.key === key);
    if (preset && key !== "custom") setPermissions([...preset.permissions]);
  };
  const toggle = (key: string, checked: boolean) => {
    setPermissions((current) => (checked ? [...current, key] : current.filter((k) => k !== key)));
    if (role !== "custom") setRole("custom");
  };

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        phone: phone.trim() || null,
        email: email.trim() || "",
        role,
        roleTitle: roleTitle.trim() || null,
        permissions,
      };
      return isNew
        ? apiRequest("POST", "/api/hub-staff/profiles", {
            ...payload,
            pin: pin || undefined,
            ...(storeId ? { branchId: storeId } : {}),
          })
        : apiRequest("PATCH", `/api/hub-staff/profiles/${profile!.id}${suffix}`, payload);
    },
    onSuccess: () => {
      toast({
        title: isNew ? `${name.trim()} added` : "Staff updated",
        description: isNew && isFirst ? "Staff sign-in is now on. Sign in with your PIN to continue." : undefined,
      });
      void invalidateStaffQueries(queryClient);
      onClose();
    },
    onError: (error: Error) => toast({ title: "Could not save", description: cleanError(error), variant: "destructive" }),
  });

  const pinValid = !pin || (/^\d{4,6}$/.test(pin) && pin === pin2);
  const needsPin = isNew && isFirst;
  const canSave =
    name.trim().length > 0 && permissions.length > 0 && pinValid && (!needsPin || pin.length >= 4) && !save.isPending;

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isNew ? (isFirst ? "Add the first Store admin" : "Add staff") : `Edit ${profile.name}`}</DialogTitle>
          <DialogDescription>
            {isFirst && isNew
              ? "This is usually you. Once saved, everyone on this Hub login picks their name and enters a PIN."
              : "Choose a role, then fine-tune which pages and tasks this person can use."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-1">
              <Label htmlFor="staff-name">Name</Label>
              <Input id="staff-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-phone">Mobile (optional)</Label>
              <Input id="staff-phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-email">Email (optional)</Label>
              <Input id="staff-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Role</Label>
            <div className="grid gap-2 sm:grid-cols-3">
              {HUB_STAFF_ROLES.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => chooseRole(preset.key)}
                  className={cn(
                    "rounded-xl border p-3 text-left transition-colors",
                    role === preset.key ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/40",
                  )}
                >
                  <span className="block text-sm font-semibold">{preset.label}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{preset.description}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_2fr] sm:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="staff-title">Job title shown (optional)</Label>
              <Input
                id="staff-title"
                placeholder={hubRoleLabel(role)}
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Pages &amp; tasks</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              {HUB_PERMISSIONS.map((perm) => {
                const checked = permissions.includes(perm.key);
                return (
                  <label
                    key={perm.key}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-xl border p-3",
                      checked && "border-primary/50 bg-primary/5",
                    )}
                  >
                    <Checkbox checked={checked} onCheckedChange={(value) => toggle(perm.key, value === true)} className="mt-0.5" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{perm.label}</span>
                      <span className="block text-xs text-muted-foreground">{perm.description}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            {isFirst && isNew && !permissions.includes("staff") ? (
              <p className="text-sm text-amber-700">The first profile needs "Staff &amp; activity" so someone can manage the team.</p>
            ) : null}
          </div>

          {isNew ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <PinField id="new-pin" label={needsPin ? "PIN (4–6 digits)" : "PIN (optional, 4–6 digits)"} value={pin} onChange={setPin} />
              <PinField id="new-pin-2" label="Repeat PIN" value={pin2} onChange={setPin2} />
              {pin && pin2 && pin !== pin2 ? <p className="text-sm text-rose-600 sm:col-span-2">The PINs don't match.</p> : null}
              <p className="text-xs text-muted-foreground sm:col-span-2">
                PINs are stored encrypted. Only this person, the store admin and XGoo Command can set or reset it — nobody can read it back.
              </p>
            </div>
          ) : null}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={!canSave} onClick={() => save.mutate()}>
              {isNew ? "Add staff" : "Save changes"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SetPinDialog({
  profile,
  suffix,
  onClose,
}: {
  profile: PublicHubStaffProfile | null;
  suffix: string;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const close = () => {
    setPin("");
    setPin2("");
    onClose();
  };
  const save = useMutation({
    mutationFn: () => apiRequest("POST", `/api/hub-staff/profiles/${profile!.id}/pin${suffix}`, { pin }),
    onSuccess: () => {
      toast({ title: `PIN saved for ${profile?.name}`, description: "Tell them the new PIN in person. Any open session of theirs is signed out." });
      void invalidateStaffQueries(queryClient);
      close();
    },
    onError: (error: Error) => toast({ title: "Could not set PIN", description: cleanError(error), variant: "destructive" }),
  });
  return (
    <Dialog open={profile !== null} onOpenChange={(next) => (!next ? close() : undefined)}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{profile?.hasPin ? "Reset PIN" : "Set PIN"}</DialogTitle>
          <DialogDescription>For {profile?.name}. This also unlocks the profile after too many wrong tries.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <PinField id="reset-pin" label="New PIN (4–6 digits)" value={pin} onChange={setPin} />
          <PinField id="reset-pin-2" label="Repeat PIN" value={pin2} onChange={setPin2} />
          {pin2 && pin !== pin2 ? <p className="text-sm text-rose-600">The PINs don't match.</p> : null}
          <Button
            className="w-full"
            disabled={!/^\d{4,6}$/.test(pin) || pin !== pin2 || save.isPending}
            onClick={() => save.mutate()}
          >
            Save PIN
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
