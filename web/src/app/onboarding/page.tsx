import { getSession } from "@/lib/v2/session";
import { OnboardingForm } from "./form";

export default async function OnboardingPage() {
  await getSession();

  return (
    <div className="h-full overflow-auto flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-card border border-border rounded-2xl p-6">
        <h1 className="text-lg font-semibold text-foreground">Set up your organisation</h1>
        <p className="text-xs text-muted-foreground mt-0.5 mb-4">
          This is the business or client whose Tally data you will see here.
        </p>
        <OnboardingForm />
      </div>
    </div>
  );
}
