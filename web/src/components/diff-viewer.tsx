import { cn } from "@/lib/utils";

function flatten(obj: Record<string, unknown>, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(obj ?? {})) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (val !== null && typeof val === "object" && !Array.isArray(val)) {
      Object.assign(out, flatten(val as Record<string, unknown>, path));
    } else {
      out[path] = Array.isArray(val) ? JSON.stringify(val) : String(val ?? "");
    }
  }
  return out;
}

interface DiffViewerProps {
  before: Record<string, unknown>;
  after: Record<string, unknown>;
}

export function DiffViewer({ before, after }: DiffViewerProps) {
  const flatBefore = flatten(before);
  const flatAfter = flatten(after);
  const allKeys = Array.from(new Set([...Object.keys(flatBefore), ...Object.keys(flatAfter)])).sort();

  const changed = allKeys.filter((k) => flatBefore[k] !== flatAfter[k]);

  if (changed.length === 0) {
    return <p className="text-xs text-muted-foreground py-3 text-center">No field-level differences detected</p>;
  }

  return (
    <div className="rounded-md border border-border overflow-hidden text-[11px]">
      <div className="grid grid-cols-[1fr_1fr_1fr] bg-muted/40 px-2 py-1.5 font-semibold text-[10px] uppercase tracking-wider text-muted-foreground">
        <span>Field</span>
        <span>Before</span>
        <span>After</span>
      </div>
      {changed.map((key) => (
        <div key={key} className="grid grid-cols-[1fr_1fr_1fr] px-2 py-1.5 border-t border-border font-mono">
          <span className="text-foreground truncate" title={key}>{key}</span>
          <span className={cn("truncate", flatBefore[key] === undefined ? "text-muted-foreground/50" : "text-danger")}>
            {flatBefore[key] ?? "—"}
          </span>
          <span className={cn("truncate", flatAfter[key] === undefined ? "text-muted-foreground/50" : "text-success")}>
            {flatAfter[key] ?? "—"}
          </span>
        </div>
      ))}
    </div>
  );
}
