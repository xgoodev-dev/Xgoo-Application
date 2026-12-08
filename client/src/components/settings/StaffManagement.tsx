import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";
import type { BranchWithServiceAreas, OfficeMember } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useStaffAccess } from "@/hooks/use-staff-access";
import { XGOO_MODULES } from "@/components/marketing/site-info";

const unassignedBranch = "__all__";

export function StaffManagement() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { access, isCommandWorkspace, canManageHubStaff, branchId: managerStoreId } = useStaffAccess();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState("branch_manager");
  const [password, setPassword] = useState("");
  const [branchId, setBranchId] = useState(managerStoreId || "");

  const { data: members = [], isLoading } = useQuery<OfficeMember[]>({
    queryKey: ["/api/staff-members"],
    enabled: canManageHubStaff,
  });
  const { data: branches = [] } = useQuery<BranchWithServiceAreas[]>({
    queryKey: ["/api/branches"],
    enabled: isCommandWorkspace,
  });

  const visibleMembers = isCommandWorkspace
    ? members
    : members.filter((member) => member.role !== "super_admin");

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["/api/staff-members"] });

  const addMember = useMutation({
    mutationFn: () =>
      apiRequest("POST", "/api/staff-members", {
        email,
        displayName,
        role: isCommandWorkspace ? role : "staff",
        password: password.trim() || undefined,
        branchId: isCommandWorkspace ? branchId : managerStoreId,
      }),
    onSuccess: () => {
      const storeAssigned = isCommandWorkspace ? Boolean(branchId) : Boolean(managerStoreId);
      toast({
        title: storeAssigned ? `${XGOO_MODULES.hub.name} account created` : "Staff member added",
        description: password.trim()
          ? `They can sign in to ${XGOO_MODULES.hub.name} with this email and password, or with Google.`
          : `They can sign in to ${XGOO_MODULES.hub.name} with Google using this email.`,
      });
      refresh();
      setDialogOpen(false);
      setEmail("");
      setDisplayName("");
      setPassword("");
      setRole("branch_manager");
      setBranchId("");
    },
    onError: (error: Error) =>
      toast({ title: "Could not add staff", description: error.message, variant: "destructive" }),
  });

  const updateMember = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
      apiRequest("PATCH", `/api/staff-members/${id}`, patch),
    onSuccess: () => refresh(),
    onError: (error: Error) =>
      toast({ title: "Could not update staff", description: error.message, variant: "destructive" }),
  });

  const removeMember = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/staff-members/${id}`),
    onSuccess: () => {
      toast({ title: "Staff access removed" });
      refresh();
    },
    onError: (error: Error) =>
      toast({ title: "Could not remove staff", description: error.message, variant: "destructive" }),
  });

  if (access && !canManageHubStaff) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Staff access</CardTitle>
          <CardDescription>
            Ask your {XGOO_MODULES.hub.name} store manager or {XGOO_MODULES.command.name} Super
            Admin to add staff for this store.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="h-4 w-4 text-muted-foreground" />
              {isCommandWorkspace ? `${XGOO_MODULES.hub.name} logins` : `${XGOO_MODULES.hub.name} logins`}
            </CardTitle>
            <CardDescription>
              {isCommandWorkspace
                ? `Email sign-ins for every ${XGOO_MODULES.hub.name} store. People who share a login pick their own staff profile and PIN after signing in (Team tab).`
                : `Email sign-ins for this store's devices. The people who use them are set up in the Team tab, each with their own PIN.`}
            </CardDescription>
          </div>
          <Button className="w-full shrink-0 sm:w-auto" onClick={() => setDialogOpen(true)}>
            <UserPlus className="mr-2 h-4 w-4" />
            Add login
          </Button>
        </CardHeader>
        <CardContent className="space-y-2">
          {isLoading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading staff…
            </div>
          ) : visibleMembers.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">
              {isCommandWorkspace
                ? "No Command staff yet."
                : `No staff assigned to this ${XGOO_MODULES.hub.name} store yet.`}
            </p>
          ) : (
            visibleMembers.map((member) => {
              const isOwner = member.role === "super_admin";
              return (
                <div
                  key={member.id}
                  className="flex flex-col gap-3 border bg-background p-3 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center bg-primary/10 text-sm font-semibold text-primary">
                    {(member.displayName || member.email).slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-medium">{member.displayName || member.email}</p>
                      {isOwner ? (
                        <Badge className="gap-1">
                          <ShieldCheck className="h-3 w-3" />
                          Super Admin
                        </Badge>
                      ) : null}
                      {member.status === "inactive" ? <Badge variant="secondary">Inactive</Badge> : null}
                    </div>
                    <p className="truncate text-sm text-muted-foreground">{member.email}</p>
                  </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  {!isOwner ? (
                    <>
                      {isCommandWorkspace ? (
                      <Select
                        value={member.role}
                        onValueChange={(value) =>
                          updateMember.mutate({ id: member.id, patch: { role: value } })
                        }
                      >
                        <SelectTrigger className="w-full sm:w-44">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="staff">Staff</SelectItem>
                          <SelectItem value="branch_manager">Store manager</SelectItem>
                        </SelectContent>
                      </Select>
                      ) : (
                        <Badge variant="secondary">Store staff</Badge>
                      )}
                      {isCommandWorkspace ? (
                      <Select
                        value={member.branchId || unassignedBranch}
                        onValueChange={(value) => {
                          if (value === unassignedBranch) return;
                          updateMember.mutate({
                            id: member.id,
                            patch: { branchId: value },
                          });
                        }}
                      >
                        <SelectTrigger className="w-full sm:w-52">
                          <SelectValue placeholder="Assign store" />
                        </SelectTrigger>
                        <SelectContent>
                          {!member.branchId ? (
                            <SelectItem value={unassignedBranch} disabled>
                              Assign store
                            </SelectItem>
                          ) : null}
                          {branches.map((branch) => (
                            <SelectItem key={branch.id} value={branch.id}>
                              {branch.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      ) : null}
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label={`Remove ${member.displayName || member.email}`}
                        onClick={() => {
                          if (window.confirm(`Remove access for ${member.email}?`)) {
                            removeMember.mutate(member.id);
                          }
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </>
                  ) : (
                    <span className="text-sm text-muted-foreground">{XGOO_MODULES.command.name}</span>
                  )}
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {isCommandWorkspace ? "Add Command staff" : `Add ${XGOO_MODULES.hub.name} staff`}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="staff-name">Name</Label>
              <Input id="staff-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="staff-email">Email</Label>
              <Input
                id="staff-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="staff-password">Hub password (optional)</Label>
              <Input
                id="staff-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 6 characters, or leave blank for Google only"
              />
              <p className="text-xs text-muted-foreground">
                Assign a store so they can open {XGOO_MODULES.hub.name}. They sign in at the Hub login with this email.
              </p>
            </div>
            {isCommandWorkspace ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Role</Label>
                <Select value={role} onValueChange={setRole}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="staff">Staff</SelectItem>
                    <SelectItem value="branch_manager">Store manager</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Store</Label>
                <Select value={branchId || unassignedBranch} onValueChange={(value) => setBranchId(value === unassignedBranch ? "" : value)}>
                  <SelectTrigger><SelectValue placeholder="Select store" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={unassignedBranch} disabled>
                      Select store
                    </SelectItem>
                    {branches.map((branch) => (
                      <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            ) : null}
            <Button
              className="w-full"
              disabled={!displayName.trim() || !email.trim() || (isCommandWorkspace && !branchId) || addMember.isPending}
              onClick={() => addMember.mutate()}
            >
              {addMember.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Add staff member
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

