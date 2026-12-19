"use client";

import { useMemo, useState } from "react";
import { Copy, Download, Check, ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

interface XmlViewerProps {
  xml: string;
  filename?: string;
  className?: string;
  maxHeight?: string;
}

interface Token {
  text: string;
  type: "tag" | "attr-name" | "attr-value" | "text" | "comment" | "punct";
}

function tokenizeXml(xml: string): Token[] {
  const tokens: Token[] = [];
  const re = /(<!--[\s\S]*?-->)|(<\/?[a-zA-Z0-9:_-]+)|(\s[a-zA-Z0-9:_-]+)(=)("[^"]*"|'[^']*')|(\/?>)|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    if (m[1]) tokens.push({ text: m[1], type: "comment" });
    else if (m[2]) tokens.push({ text: m[2], type: "tag" });
    else if (m[3] && m[4] && m[5]) {
      tokens.push({ text: m[3], type: "attr-name" });
      tokens.push({ text: m[4], type: "punct" });
      tokens.push({ text: m[5], type: "attr-value" });
    } else if (m[6]) tokens.push({ text: m[6], type: "tag" });
    else if (m[7]) tokens.push({ text: m[7], type: "text" });
  }
  return tokens;
}

const tokenColor: Record<Token["type"], string> = {
  tag: "text-primary font-medium",
  "attr-name": "text-warning",
  "attr-value": "text-success",
  punct: "text-muted-foreground",
  text: "text-foreground",
  comment: "text-muted-foreground italic",
};

export function XmlViewer({ xml, filename = "entity.xml", className, maxHeight = "500px" }: XmlViewerProps) {
  const [copied, setCopied] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const tokens = useMemo(() => tokenizeXml(xml), [xml]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(xml);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownload = () => {
    const blob = new Blob([xml], { type: "application/xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!xml) {
    return (
      <div className={cn("flex items-center justify-center py-10 text-xs text-muted-foreground", className)}>
        No XML available
      </div>
    );
  }

  return (
    <div className={cn("rounded-lg border border-border bg-muted/20 overflow-hidden", className)}>
      <div className="flex items-center justify-between px-3 py-2 border-b border-border bg-card/50">
        <span className="text-[10px] font-mono text-muted-foreground">{filename} · {xml.length.toLocaleString()} chars</span>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
            title={collapsed ? "Expand" : "Collapse"}
          >
            {collapsed ? <ChevronsUpDown className="h-3.5 w-3.5" /> : <ChevronsDownUp className="h-3.5 w-3.5" />}
          </button>
          <button
            onClick={handleCopy}
            className="p-1.5 rounded text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
            title="Copy XML"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
          <button
            onClick={handleDownload}
            className="p-1.5 rounded text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
            title="Download XML"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      {!collapsed && (
        <pre
          className="overflow-auto p-3 text-[11px] leading-relaxed font-mono whitespace-pre-wrap break-all"
          style={{ maxHeight }}
        >
          {tokens.map((t, i) => (
            <span key={i} className={tokenColor[t.type]}>{t.text}</span>
          ))}
        </pre>
      )}
    </div>
  );
}
