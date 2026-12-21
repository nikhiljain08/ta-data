import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { BannerView } from "@/components/shell-status";

describe("BannerView", () => {
  it("syncing", () => expect(html(<BannerView state="syncing" />)).toContain("Syncing now. Numbers may be partial."));
  it("stale", () => expect(html(<BannerView state="stale" />)).toContain("Data may be out of date."));
  it("tally-off", () => expect(html(<BannerView state="tally-off" />)).toContain("Tally is not open. Showing data from the last sync."));
  it("never-synced", () => expect(html(<BannerView state="never-synced" />)).toContain("Nothing synced yet. Start in Sync Center."));
  it("links to sync", () => expect(html(<BannerView state="stale" />)).toContain('href="/sync"'));
  it("ok is empty", () => expect(html(<BannerView state="ok" />)).toBe(""));
});
