import { Download } from "lucide-react";
import { formatSize, type ReleaseResult } from "@/lib/v2/downloads";

function dateLabel(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

export function DownloadsContent({ result, url }: { result: ReleaseResult; url: string }) {
  const release = result.kind === "release" ? result.release : null;
  const published = release ? dateLabel(release.publishedAt) : null;
  const showButton = result.kind !== "none";

  return (
    <div className="h-full overflow-auto p-6 max-w-3xl space-y-6">
      <h1 className="text-lg font-semibold text-foreground">Download the agent</h1>

      <section className="rounded-lg border border-border p-5 space-y-3">
        <h2 className="text-base font-semibold text-foreground">Windows</h2>
        {result.kind === "none" && <p className="text-sm text-muted-foreground">No release yet</p>}
        {result.kind === "failed" && (
          <p className="text-sm text-muted-foreground">Could not read the version. The download still works.</p>
        )}
        {release && (
          <dl className="text-sm space-y-1">
            <div>
              <span className="text-muted-foreground">Version: </span>
              <span className="text-foreground">{release.version}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Size: </span>
              <span className="text-foreground">{formatSize(release.sizeBytes)}</span>
            </div>
            {published && (
              <div>
                <span className="text-muted-foreground">Published: </span>
                <span className="text-foreground">{published}</span>
              </div>
            )}
            {release.sha256 && (
              <div className="break-all">
                <span className="text-muted-foreground">SHA-256: </span>
                <code className="text-xs text-foreground">{release.sha256}</code>
              </div>
            )}
          </dl>
        )}
        {showButton && (
          <a
            href={url}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-primary text-primary-foreground text-sm font-medium"
          >
            <Download className="h-4 w-4" />
            Download for Windows
          </a>
        )}
        <p className="text-xs text-muted-foreground">Mac and Linux: not available.</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-foreground">Install</h2>
        <ol className="text-sm text-muted-foreground list-decimal pl-5 space-y-1">
          <li>Download the installer.</li>
          <li>Run it. It installs for your user only and needs no admin rights.</li>
          <li>Open TallySync Agent.</li>
          <li>Pair it with the code from Add computer.</li>
        </ol>
        <p className="text-xs text-muted-foreground">
          Until the installer is code-signed, Windows may warn you. Choose More info, then Run anyway.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-foreground">Requirements</h2>
        <ul className="text-sm text-muted-foreground list-disc pl-5 space-y-1">
          <li>Windows 10 or newer.</li>
          <li>TallyPrime open on the same PC, with the Tally XML gateway turned on.</li>
        </ul>
      </section>
    </div>
  );
}
