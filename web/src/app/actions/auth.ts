"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createV2Client } from "@/lib/supabase/server";

export type AuthState = {
  error?: string;
  fieldErrors?: { email?: string; password?: string; name?: string };
  message?: string;
} | null;

function validateEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function login(_prevState: AuthState, formData: FormData): Promise<AuthState> {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  const fieldErrors: NonNullable<AuthState>["fieldErrors"] = {};
  if (!email || !validateEmail(email)) fieldErrors.email = "Enter a valid email address";
  if (!password || password.length < 6) fieldErrors.password = "Password must be at least 6 characters";
  if (Object.keys(fieldErrors).length) return { fieldErrors };

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return { error: "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL to .env.local" };
  }

  const supabase = await createV2Client();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  redirect("/");
}

export async function signup(_prevState: AuthState, formData: FormData): Promise<AuthState> {
  const name = formData.get("name") as string;
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  const fieldErrors: NonNullable<AuthState>["fieldErrors"] = {};
  if (!name || name.trim().length < 2) fieldErrors.name = "Name must be at least 2 characters";
  if (!email || !validateEmail(email)) fieldErrors.email = "Enter a valid email address";
  if (!password || password.length < 8) fieldErrors.password = "Password must be at least 8 characters";
  if (Object.keys(fieldErrors).length) return { fieldErrors };

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return { error: "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL to .env.local" };
  }

  const supabase = await createV2Client();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: name.trim() } },
  });

  if (error) return { error: error.message };

  // With email confirmation on there is no session yet; sending them to "/" would only bounce to login.
  if (!data.session) return { message: "Check your email to confirm your account, then sign in." };

  revalidatePath("/", "layout");
  redirect("/");
}

export async function logout() {
  const supabase = await createV2Client();
  await supabase.auth.signOut();
  redirect("/login");
}
