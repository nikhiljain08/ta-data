import Link from "next/link";
import { redirect } from "next/navigation";
import { createV2Client } from "@/lib/supabase/server";

// Messages come from accept_invite itself (wrong email, expired, used), so they are safe to show.
const KNOWN = ["invite is invalid, used or expired", "invite was sent to a different email", "sign in first"];

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createV2Client();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { data: orgId, error } = await supabase.rpc("accept_invite", { p_token: token });
  if (!error && orgId) redirect(`/o/${orgId}`);

  const message = KNOWN.includes(error?.message ?? "") ? error!.message : "Could not accept this invite";
  return (
    <div className="h-full flex items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6">
        <h1 className="text-lg font-semibold text-foreground">Invite not accepted</h1>
        <p className="mt-2 text-sm text-danger">{message}</p>
        <Link href="/clients" className="mt-4 inline-block text-sm text-primary hover:underline">
          Go to your clients
        </Link>
      </div>
    </div>
  );
}
