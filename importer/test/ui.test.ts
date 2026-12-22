/// <reference lib="dom" />
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { openRunLog } from "../src/runlog";
import { startServer } from "../src/server";
import { tallyClient } from "../src/tally";
import { startFakeTally } from "./fake-tally";
import { book, sale } from "./helpers";

// Set CHROME_PATH to run the screen tests on another computer; without a browser they are skipped.
const exe = process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium";
const found = existsSync(exe);
let browser: Browser;
let page: Page;
let fake: Awaited<ReturnType<typeof startFakeTally>>;
let server: Awaited<ReturnType<typeof startServer>>;

beforeAll(async () => {
  if (!found) return;
  execFileSync("node", ["scripts/build.mjs"], { stdio: "inherit" });
  fake = await startFakeTally({ companies: ["Demo"], ledgers: ["Cash", "ABC Traders", "Sales", "CGST", "SGST"].map((name) => ({ name })) });
  const dir = mkdtempSync(join(tmpdir(), "imp-"));
  server = await startServer({ tally: tallyClient(fake.port, 2000), log: openRunLog(join(dir, "run.jsonl")), port: 0, page: "dist/ui/index.html" });
  browser = await chromium.launch({ executablePath: exe });
  page = await browser.newPage({ viewport: { width: 1180, height: 800 } });
  await page.goto(server.url);
}, 120_000);
afterAll(async () => { await browser?.close(); await server?.close(); await fake?.close(); });

const see = (text: string) => page.getByText(text, { exact: false }).first().waitFor({ timeout: 5000 });
const upload = async (ledgers: unknown[][], rows: unknown[][]) =>
  page.setInputFiles('input[type="file"]', { name: "a.xlsx", mimeType: "application/octet-stream", buffer: await book(ledgers, rows) });

test.skipIf(!found)("downloads sample and template", async () => {
  for (const name of ["Get sample", "Get blank template"]) {
    const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name }).click()]);
    expect(readFileSync(await d.path()).subarray(0, 2).toString()).toBe("PK");
  }
});
test.skipIf(!found)("errors show the cell, as text, with a problem list", async () => {
  await upload([], [["V1", "01-12-2026", "Sales", "1", "<img src=x onerror=alert(1)>", 1, ""], ["V1", "", "", "", "Sales", "", 1]]);
  await see("Vouchers E2");
  await see("<img src=x");
  expect(await page.locator("main img").count()).toBe(0);
  expect(await page.getByRole("link", { name: "Problem list" }).count()).toBe(1);
  await page.getByRole("button", { name: "Choose file again" }).click();
});
test.skipIf(!found)("confirm, open a voucher by keyboard, gate, send, result", async () => {
  await upload([], sale());
  await see("Check before sending");
  const row = page.getByRole("button", { name: "Sales S-1" });
  await row.focus();
  await page.keyboard.press("Enter");
  await see("1,180.00 Dr");
  await page.getByRole("tab", { name: /Skipped/ }).click();
  expect(await row.count()).toBe(0);
  await page.getByRole("tab", { name: /All/ }).click();
  const send = page.getByRole("button", { name: /Send 1 entry/ });
  expect(await send.isDisabled()).toBe(true);
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.setViewportSize({ width: 1180, height: 800 });
  await page.getByRole("textbox").fill("Demo");
  await send.click();
  await see("All done");
  expect(fake.requests.filter((x) => x.includes("Import Data"))).toHaveLength(1);
});
test.skipIf(!found)("Tally off", async () => {
  await fake.close();
  await page.reload();
  await see("Tally is not open");
});
