import { headers } from "next/headers";
import { requireOrg } from "@/lib/v2/access";
import { createV2Client } from "@/lib/supabase/server";
import { canInvite, canManageComputers } from "@/lib/v2/status";
import { ComputersList } from "@/components/computers-list";
import { InviteDialog } from "@/components/invite-dialog";
import { AddComputerDialog } from "@/components/add-computer-dialog";
import { MembersList } from "@/components/members-list";
import { inviteMember, removeMember, revokeAgent } from "@/app/actions/org";

export default async function ComputersSettingsPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const { session, org } = await requireOrg(orgId);
  const supabase = await createV2Client();

  const [agents, members] = await Promise.all([
    supabase.from("agents").select("id, device_name, version, last_seen_at").eq("org_id", orgId).order("device_name"),
    supabase.from("memberships").select("user_id, role").eq("org_id", orgId).order("role"),
  ]);
  if (agents.error || members.error) throw new Error("Could not load settings");

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const origin = host ? `${h.get("x-forwarded-proto") ?? "https"}://${host}` : "";

  return (
    <div className="h-full overflow-auto p-6 max-w-4xl space-y-8">
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold text-foreground">Computers</h1>
          <AddComputerDialog
            orgId={orgId}
            orgName={org.name}
            canCreate={canManageComputers(org.role)}
            installerUrl={process.env.NEXT_PUBLIC_INSTALLER_URL || undefined}
          />
        </div>
        <ComputersList
          agents={agents.data ?? []}
          now={new Date()}
          canRevoke={canManageComputers(org.role)}
          revoke={revokeAgent}
        />
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-foreground">People</h2>
          <InviteDialog orgId={orgId} canInvite={canInvite(org.role)} invite={inviteMember} origin={origin} />
        </div>
        <MembersList
          orgId={orgId}
          members={members.data ?? []}
          currentUserId={session.userId}
          canRemove={canInvite(org.role)}
          remove={removeMember}
        />
      </section>
    </div>
  );
}
