// Accessibility check of every screen, on the mock agent (see MOCK.md). Exits 1 on a serious or critical problem.
//   node scripts/a11y-audit.mjs [controlUrl] [siteUrl] [outFile] [shotDir]
// Needs Playwright (not a dependency of the website: install it globally and set NODE_PATH, or use a machine that has it).
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const axe = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const [control = "http://127.0.0.1:47651", site = "http://127.0.0.1:47650/w", out, shotDir] = process.argv.slice(2);
if (shotDir) mkdirSync(shotDir, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ reducedMotion: "reduce" });
const first = await ctx.newPage();
await first.goto(`${control}/open`);

const settle = async (page) => {
  await page.waitForSelector("h1, [role=alert], [role=status]", { timeout: 20_000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector(".skeleton-shimmer, .motion-safe\\:animate-spin"), null, { timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(250);
};
const link = async (list, part) => {
  await first.goto(site + list);
  const a = first.locator(`tbody a[href*="${part}"]`).first();
  return (await a.getAttribute("href", { timeout: 20_000 })).replace(/^\/w/, "");
};
const routes = [
  "/", "/analytics", "/ledgers", "/vouchers", "/customers", "/suppliers", "/stock", "/purchase-orders", "/reports", "/reports/day-book",
  "/reports/trial-balance", "/reports/outstanding", "/reports/sales-register", "/reports/purchase-register", "/reports/profit-loss",
  "/reports/balance-sheet", "/sync", "/companies", "/settings", "/welcome",
  await link("/vouchers", "/voucher/"), await link("/ledgers", "/ledger/"), await link("/stock", "/stock-item/"), await link("/purchase-orders", "/purchase-order/"),
];

const found = [];
const errors = [];
const jobs = routes.flatMap((route) => ["light", "dark"].map((theme) => ({ route, theme })));
async function worker() {
  const page = await ctx.newPage();
  let at = "";
  page.on("pageerror", (e) => errors.push(`${at}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${at}: ${m.text().slice(0, 160)}`));
  for (let job = jobs.shift(); job !== undefined; job = jobs.shift()) {
    const { route, theme } = job;
    at = `${route} ${theme}`;
    // Half the loads start narrow: a page can go wrong at load that is fine after a resize.
    const widths = theme === "light" ? [1366, 1024] : [1024, 1366];
    await page.setViewportSize({ width: widths[0], height: 800 });
    await page.goto(site + route);
    await settle(page);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate((t) => { document.documentElement.classList.remove("light", "dark"); document.documentElement.classList.add(t); }, theme);
      // The sidebar's labels fade when its width changes; measure the end state, not the fade.
      await page.waitForTimeout(700);
      await page.waitForFunction(() => document.getAnimations().every((x) => x.playState !== "running" || x.effect?.getTiming().iterations === Infinity), null, { timeout: 5_000 }).catch(() => {});
      await page.evaluate(axe);
      const r = await page.evaluate(() => window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"], resultTypes: ["violations"] }));
      for (const v of r.violations) for (const n of v.nodes) found.push({ rule: v.id, impact: v.impact, where: `${route} ${theme} ${width}`, target: n.target.join(" "), why: (n.any[0]?.message ?? "").slice(0, 130) });
      const over = await page.evaluate(() => Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, (document.querySelector("main")?.scrollWidth ?? 0) - (document.querySelector("main")?.clientWidth ?? 0)));
      if (over > 0) found.push({ rule: "page-scrolls-sideways", impact: "serious", where: `${route} ${theme} ${width}`, target: "main", why: `${over}px` });
      if (shotDir) await page.screenshot({ path: `${shotDir}/${route.replace(/\W+/g, "_")}-${theme}-${width}.png` });
    }
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
await browser.close();

const groups = new Map();
for (const f of found) {
  const k = `${f.rule} (${f.impact}) ${f.target}`;
  const g = groups.get(k) ?? { ...f, places: [] };
  g.places.push(f.where);
  groups.set(k, g);
}
const bad = found.filter((f) => f.impact === "serious" || f.impact === "critical").length;
const md = [
  `# Accessibility check`, "", `${routes.length} screens, light and dark, 1366 and 1024 wide. axe-core, WCAG 2.2 A and AA.`, "",
  `Serious or critical: ${bad}. Others: ${found.length - bad}. Page errors: ${errors.length}.`, "",
  ...[...groups].map(([k, g]) => `- ${k} | ${g.why} | ${g.places.length} places, first: ${g.places[0]}`), ...[...new Set(errors)].map((e) => `- error ${e}`), "",
].join("\n");
if (out) writeFileSync(out, md);
console.log(md);
process.exit(bad > 0 || errors.length > 0 ? 1 : 0);
