import Link from "next/link";

// One message for "does not exist" and "not yours", so the page never confirms an id.
export default function OrgNotFound() {
  return (
    <div className="h-full overflow-auto flex items-center justify-center px-4">
      <div className="text-center max-w-sm">
        <h1 className="text-lg font-semibold text-foreground">Page not found</h1>
        <p className="text-sm text-muted-foreground mt-1">
          This page does not exist, or you do not have access to it.
        </p>
        <Link href="/" className="inline-block mt-4 text-sm text-primary hover:underline">
          Go to your clients
        </Link>
      </div>
    </div>
  );
}
