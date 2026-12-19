"use client";

import { useState } from "react";
import { History, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EntityVersion } from "@/lib/domain-types";
import { DiffViewer } from "@/components/diff-viewer";

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

export function VersionTimeline({ versions }: { versions: EntityVersion[] }) {
  const [compareA, setCompareA] = useState<EntityVersion | null>(null);
  const [compareB, setCompareB] = useState<EntityVersion | null>(null);

  if (versions.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center">
        <History className="h-6 w-6 text-muted-foreground/40" />
        <p className="text-xs text-muted-foreground">No version history recorded</p>
      </div>
    );
  }

  const toggleSelect = (v: EntityVersion) => {
    if (compareA?.id === v.id) { setCompareA(null); return; }
    if (compareB?.id === v.id) { setCompareB(null); return; }
    if (!compareA) { setCompareA(v); return; }
    if (!compareB) { setCompareB(v); return; }
    setCompareA(v);
    setCompareB(null);
  };

  return (
    <div className="space-y-3">
      {compareA && compareB && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 mb-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-primary mb-2">
            Comparing alter_id {compareA.alter_id} → {compareB.alter_id}
          </p>
          <DiffViewer
            before={compareA.normalized_json}
            after={compareB.normalized_json}
          />
        </div>
      )}
      <div className="relative pl-5">
        <div className="absolute left-[5px] top-1 bottom-1 w-px bg-border" />
        {versions.map((v) => {
          const selected = compareA?.id === v.id || compareB?.id === v.id;
          return (
            <div key={v.id} className="relative pb-4 last:pb-0">
              <div
                className={cn(
                  "absolute -left-5 top-1 w-2.5 h-2.5 rounded-full border-2 border-background",
                  selected ? "bg-primary" : "bg-muted-foreground/40"
                )}
              />
              <button
                onClick={() => toggleSelect(v)}
                className={cn(
                  "w-full text-left rounded-lg border px-3 py-2 transition-colors cursor-pointer",
                  selected ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground">alter_id {v.alter_id}</span>
                  <span className="text-[10px] text-muted-foreground font-mono">{formatDateTime(v.created_at)}</span>
                </div>
                <div className="flex items-center justify-between mt-1">
                  <span className="text-[10px] text-muted-foreground font-mono truncate">{v.xml_hash.slice(0, 16)}…</span>
                  <span className="text-[10px] text-muted-foreground flex items-center gap-0.5">
                    {v.parser_version} <ChevronRight className="h-2.5 w-2.5" />
                  </span>
                </div>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
