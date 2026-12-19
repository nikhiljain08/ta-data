import { describe, expect, it } from "vitest";
import { makeLogger, registerSecret } from "../src/log";

const TOKEN = "tsy_0123456789abcdef0123456789abcdef";

describe("log redaction", () => {
  it("redacts bearer tokens and registered secrets", () => {
    const lines: string[] = [];
    const lg = makeLogger((l) => lines.push(l));
    lg.info(`sending Authorization: Bearer ${TOKEN} now`);
    expect(lines[0]).not.toContain(TOKEN);
    expect(lines[0]).toContain("Bearer [redacted]");
    registerSecret("plain-secret-123");
    lg.warn("value plain-secret-123 here", { k: "plain-secret-123" });
    expect(lines[1]).not.toContain("plain-secret-123");
  });
});
