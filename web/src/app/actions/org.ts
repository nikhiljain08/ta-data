"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createV2Client } from "@/lib/supabase/server";
import { getSession } from "@/lib/v2/session";
import { isUuid } from "@/lib/v2/routing";
import { canInvite, canManageComputers } from "@/lib/v2/status";

export type OnboardingState = { error?: string } | null;

export async function createOrganisation(
  _prev: OnboardingState,
  formData: FormData
): Promise<OnboardingState> {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Enter a name for your organisation" };
  if (name.length > 120) return { error: "The name is too long (120 characters at most)" };

  const supabase = await createV2Client();
  const { data, error } = await supabase.rpc("create_organisation", { p_name: name });
  if (error || !data) return { error: error?.message ?? "Could not create the organisation" };

  redirect(`/o/${data}`);
}

export type ActionResult = { error?: string };

// The role comes from the session on the server, never from the client. RLS and the SQL
// functions check again; these checks give a clear message first.
async function roleIn(orgId: string) {
  const session = await getSession();
  return session.orgs.find((o) => o.id === orgId)?.role ?? null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function inviteMember(
  orgId: string,
  email: string,
  role: "accountant" | "member"
): Promise<{ token?: string; error?: string }> {
  const mine = isUuid(orgId) ? await roleIn(orgId) : null;
  if (!mine || !canInvite(mine)) return { error: "Only an owner can invite people" };
  const clean = email.trim().toLowerCase();
  if (clean.length > 254 || !EMAIL.test(clean)) return { error: "Enter a valid email address" };
  if (role !== "accountant" && role !== "member") return { error: "Choose accountant or member" };

  const supabase = await createV2Client();
  const { data, error } = await supabase.rpc("create_invite", { p_org: orgId, p_email: clean, p_role: role });
  if (error || !data) return { error: "Could not create the invite" };
  return { token: data };
}

export async function revokeAgent(agentId: string): Promise<ActionResult> {
  const notFound = { error: "Computer not found" };
  if (!isUuid(agentId)) return notFound;
  const supabase = await createV2Client();
  // RLS limits this read to orgs the user belongs to.
  const { data: agent } = await supabase.from("agents").select("org_id").eq("id", agentId).maybeSingle();
  if (!agent) return notFound;
  const mine = await roleIn(agent.org_id);
  if (!mine) return notFound;
  if (!canManageComputers(mine)) return { error: "Only an owner or accountant can revoke a computer" };

  const { error } = await supabase.rpc("revoke_agent", { p_agent: agentId });
  if (error) return { error: "Could not revoke this computer" };
  revalidatePath(`/o/${agent.org_id}/settings/computers`);
  return {};
}

export async function removeMember(orgId: string, userId: string): Promise<ActionResult> {
  const mine = isUuid(orgId) ? await roleIn(orgId) : null;
  if (!mine || !canInvite(mine)) return { error: "Only an owner can remove people" };
  if (!isUuid(userId)) return { error: "Could not remove this person" };

  const supabase = await createV2Client();
  const { error } = await supabase.rpc("remove_member", { p_org: orgId, p_user: userId });
  if (error) {
    return {
      error: /last owner/i.test(error.message) ? "You cannot remove the last owner" : "Could not remove this person",
    };
  }
  revalidatePath(`/o/${orgId}/settings/computers`);
  return {};
}
