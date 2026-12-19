"use client";

import { useActionState } from "react";
import { motion } from "framer-motion";
import { Sparkles, Mail, Lock, User, Loader2, Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { signup, type AuthState } from "@/app/actions/auth";
import { cn } from "@/lib/utils";

function Field({
  label,
  name,
  type = "text",
  placeholder,
  error,
  icon: Icon,
}: {
  label: string;
  name: string;
  type?: string;
  placeholder?: string;
  error?: string;
  icon?: React.ElementType;
}) {
  const [show, setShow] = useState(false);
  const isPassword = type === "password";
  const inputType = isPassword ? (show ? "text" : "password") : type;

  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium text-foreground">{label}</label>
      <div className={cn("flex items-center gap-2 px-3 py-2.5 rounded-lg border bg-card transition-colors", error ? "border-danger/60" : "border-border focus-within:border-primary/60")}>
        {Icon && <Icon className="h-4 w-4 text-muted-foreground shrink-0" />}
        <input
          name={name}
          type={inputType}
          placeholder={placeholder}
          className="flex-1 bg-transparent outline-none text-sm text-foreground placeholder:text-muted-foreground"
          autoComplete={isPassword ? "new-password" : name}
        />
        {isPassword && (
          <button type="button" onClick={() => setShow(!show)} className="text-muted-foreground hover:text-foreground cursor-pointer transition-colors">
            {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

export default function SignupPage() {
  const [state, action, pending] = useActionState<AuthState, FormData>(signup, null);

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[600px] h-[600px] rounded-full opacity-10"
          style={{ background: "radial-gradient(circle, var(--iris) 0%, transparent 70%)" }} />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: "easeOut" as const }}
        className="relative w-full max-w-sm"
      >
        <div className="flex items-center justify-center gap-2 mb-8">
          <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
            <Sparkles className="h-4 w-4 text-primary-foreground" />
          </div>
          <span className="text-base font-semibold text-foreground">Tally Analytics</span>
        </div>

        <div className="bg-card border border-border rounded-2xl p-6 shadow-lg">
          <div className="mb-5">
            <h1 className="text-lg font-semibold text-foreground">Create your account</h1>
            <p className="text-xs text-muted-foreground mt-0.5">Start analysing your Tally data</p>
          </div>

          <form action={action} className="space-y-4">
            <Field label="Full name" name="name" placeholder="Aisha Joshi" error={state?.fieldErrors?.name} icon={User} />
            <Field label="Email" name="email" type="email" placeholder="you@company.com" error={state?.fieldErrors?.email} icon={Mail} />
            <Field label="Password" name="password" type="password" placeholder="Min. 8 characters" error={state?.fieldErrors?.password} icon={Lock} />

            {state?.error && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-xs text-danger bg-danger/10 border border-danger/20 rounded-lg px-3 py-2"
              >
                {state.error}
              </motion.div>
            )}

            {state?.message && (
              <div className="text-xs text-foreground bg-primary/10 border border-primary/20 rounded-lg px-3 py-2">
                {state.message}
              </div>
            )}

            <p className="text-[10px] text-muted-foreground">
              By creating an account you agree to our{" "}
              <span className="text-primary cursor-pointer hover:underline">Terms of Service</span> and{" "}
              <span className="text-primary cursor-pointer hover:underline">Privacy Policy</span>.
            </p>

            <button
              type="submit"
              disabled={pending}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-medium cursor-pointer hover:bg-primary/90 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create account"}
            </button>
          </form>
        </div>

        <p className="text-center text-xs text-muted-foreground mt-4">
          Already have an account?{" "}
          <Link href="/login" className="text-primary hover:underline font-medium">
            Sign in
          </Link>
        </p>
      </motion.div>
    </div>
  );
}
