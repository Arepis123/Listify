"use client";

import { useState, useTransition } from "react";
import { Crown, LogOut, Pencil, UserMinus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { leaveHousehold, makeOwner, removeMember } from "../../actions";

interface Member { user_id: string; display_name: string; role: "owner" | "member"; joined_at: string }

export function MembersCard({ householdId, householdName, members, userId }: {
  householdId: string; householdName: string; members: Member[]; userId: string;
}) {
  const [pending, start] = useTransition();
  // which confirmation is open: make owner / remove (another member) or leave (yourself)
  const [confirm, setConfirm] = useState<{ kind: "owner" | "remove" | "leave"; member: Member } | null>(null);
  const sorted = [...members].sort((a, b) => a.joined_at.localeCompare(b.joined_at));
  const me = sorted.find((m) => m.user_id === userId);
  const isOwner = me?.role === "owner";
  const others = sorted.filter((m) => m.user_id !== userId);
  const name = (m: Member) => m.display_name || "Unnamed";

  // what leaving means for *this* person, spelled out before they confirm
  const leaveText = others.length === 0
    ? `You're the only member, so ${householdName} and all its lists, receipts and price history will be deleted. This can't be undone.`
    : isOwner
      ? `${name(others[0])} becomes the owner. You'll lose access to its lists until someone invites you back.`
      : `You'll lose access to its lists until someone invites you back.`;

  function run(action: () => Promise<{ error?: string; ok?: string } | undefined>) {
    start(async () => {
      const res = await action();
      if (res?.error) toast.error(res.error);
      else if (res?.ok) toast.success(res.ok);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Members</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="divide-y text-sm">
          {sorted.map((m) => (
            <li key={m.user_id} className="flex min-h-10 items-center gap-2 py-1.5 first:pt-0">
              {/* name and role badge sit together; the edit menu stays on the far right */}
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span className="truncate">{name(m)}{m.user_id === userId ? " (you)" : ""}</span>
                {m.role === "owner"
                  ? <Badge variant="secondary" className="shrink-0">Owner</Badge>
                  : <Badge variant="secondary" className="shrink-0">Member</Badge>}
              </div>
              {/* your own row: Leave household (owner or member) */}
              {m.user_id === userId && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" disabled={pending} aria-label="Your options"
                      className="text-muted-foreground"><Pencil /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuItem variant="destructive" onSelect={() => setConfirm({ kind: "leave", member: m })}>
                      <LogOut /> {others.length === 0 ? "Leave & delete household" : "Leave household"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              {/* other members: owner can hand over ownership or remove them */}
              {isOwner && m.user_id !== userId && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" disabled={pending} aria-label={`Options for ${name(m)}`}
                      className="text-muted-foreground"><Pencil /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    <DropdownMenuItem onSelect={() => setConfirm({ kind: "owner", member: m })}>
                      <Crown /> Make owner
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={() => setConfirm({ kind: "remove", member: m })}>
                      <UserMinus /> Remove
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </li>
          ))}
        </ul>

        {confirm && (
          <ConfirmDialog open onOpenChange={(o) => !o && setConfirm(null)}
            {...(confirm.kind === "leave"
              ? {
                  title: others.length === 0 ? `Leave and delete ${householdName}?` : `Leave ${householdName}?`,
                  description: leaveText,
                  action: others.length === 0 ? "Leave & delete" : "Leave",
                  onConfirm: () => run(() => leaveHousehold(householdId)),
                }
              : confirm.kind === "owner"
              ? {
                  title: `Make ${name(confirm.member)} the owner?`,
                  description: `They'll be able to remove members and hand ownership on. You'll become a regular member of ${householdName}.`,
                  action: "Make owner",
                  destructive: false,
                  onConfirm: () => run(() => makeOwner(confirm.member.user_id)),
                }
              : {
                  title: `Remove ${name(confirm.member)}?`,
                  description: `They'll lose access to ${householdName}'s lists. Their own account and other households aren't affected.`,
                  action: "Remove",
                  onConfirm: () => run(() => removeMember(confirm.member.user_id)),
                })} />
        )}
      </CardContent>
    </Card>
  );
}
