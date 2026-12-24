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
    return <p className="py-3 text-center text-sm text-muted-foreground">No field-level differences detected</p>;
  }

  return (
    <div className="overflow-hidden rounded-2xl bg-surface text-xs">
      <div className="grid grid-cols-[1fr_1fr_1fr] gap-3 px-4 py-3 text-[13px] font-medium text-muted-foreground">
        <span>Field</span>
        <span>Before</span>
        <span>After</span>
      </div>
      {changed.map((key) => (
        <div key={key} className="grid grid-cols-[1fr_1fr_1fr] gap-3 border-t border-border px-4 py-3 font-mono">
          <span className="text-foreground truncate" title={key}>{key}</span>
          <span className={cn("truncate", flatBefore[key] === undefined ? "text-muted-foreground" : "text-danger")}>
            {flatBefore[key] ?? "—"}
          </span>
          <span className={cn("truncate", flatAfter[key] === undefined ? "text-muted-foreground" : "text-success")}>
            {flatAfter[key] ?? "—"}
          </span>
        </div>
      ))}
    </div>
  );
}
