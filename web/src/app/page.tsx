import { redirect } from "next/navigation";

// Signed-in users are redirected by proxy.ts before this runs; this is only the fallback
// when the membership lookup failed.
export default function Home() {
  redirect("/clients");
}
