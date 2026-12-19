import { createV2BrowserClient } from "@/lib/supabase/client";
import { createPairCodeRequester } from "./pairing";

// Browser side of pairing: the user's session token and the public anon key only.
export const browserRequestCode = createPairCodeRequester({
  fetchImpl: (...args) => fetch(...args),
  getAccessToken: async () => {
    const { data } = await createV2BrowserClient().auth.getSession();
    return data.session?.access_token ?? null;
  },
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
});

export async function browserListAgentIds(orgId: string): Promise<string[]> {
  const { data, error } = await createV2BrowserClient().from("agents").select("id").eq("org_id", orgId);
  if (error) throw new Error("Could not read computers");
  return (data ?? []).map((a) => a.id);
}
