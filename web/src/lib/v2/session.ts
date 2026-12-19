import { cache } from "react";
import { redirect } from "next/navigation";
import { createV2Client } from "@/lib/supabase/server";
import type { Role } from "./status";

export type Session = {
  userId: string;
  email: string;
  orgs: { id: string; name: string; role: Role }[];
};

// Server only. Cached per request so the layouts and the page share one lookup.
export const getSession = cache(async (): Promise<Session> => {
  const supabase = await createV2Client();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");

  const { data: memberships, error } = await supabase
    .from("memberships")
    .select("org_id, role")
    .eq("user_id", data.user.id);
  if (error) throw new Error("Could not load your organisations");

  const ids = (memberships ?? []).map((m) => m.org_id);
  let names = new Map<string, string>();
  if (ids.length > 0) {
    const { data: orgs, error: orgErr } = await supabase
      .from("organisations")
      .select("id, name")
      .in("id", ids);
    if (orgErr) throw new Error("Could not load your organisations");
    names = new Map((orgs ?? []).map((o) => [o.id, o.name]));
  }

  return {
    userId: data.user.id,
    email: data.user.email ?? "",
    orgs: (memberships ?? [])
      .filter((m) => names.has(m.org_id))
      .map((m) => ({ id: m.org_id, name: names.get(m.org_id)!, role: m.role }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
});
