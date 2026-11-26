import { chromium } from "playwright-core";
const PREFILL = 'I saw "Handmade Press-on Nails" on the best-seller radar — find me matching factories and the landed cost';
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on("console", (m) => { if (m.type() === "error") console.log("[console.error]", m.text().slice(0, 200)); });
page.on("response", async (r) => {
  if (r.url().includes("ai.chat")) {
    const body = await r.text().catch(() => "?");
    console.log("[ai.chat]", r.status(), "len=", body.length);
    try {
      const j = JSON.parse(body);
      const res = j[0]?.result?.data?.json ?? j[0]?.result?.data ?? {};
      console.log("[ai.chat keys]", Object.keys(res).join(","));
      console.log("[reply head]", String(res.reply ?? "").slice(0, 150));
      console.log("[products]", res.products?.length ?? 0, "[factories]", res.factories?.length ?? 0, "[product]", !!res.product, "[confirm]", !!res.confirm, "[followUp]", !!res.followUp);
    } catch (e) { console.log("[parse fail]", body.slice(0, 200)); }
  }
});
const t0 = Date.now();
await page.goto(`http://localhost:3200/buyer?radar=2&prefill=${encodeURIComponent(PREFILL)}`, { waitUntil: "domcontentloaded" });
console.log("goto done", Date.now() - t0, "ms");
const PROBE = `(() => {
  const q = (s) => document.querySelectorAll(s).length;
  return JSON.stringify({
    strip: q('[data-testid="product-strip"]'), tabs: q('[data-testid="result-tabs"]'),
    card: q('[data-testid="product-card"]'), prodLinks: q('a[href^="/products/"]'),
    tail: document.body.innerText.slice(-200).replace(/\\n+/g, " | ")
  });
})()`;
for (let i = 0; i < 12; i++) {
  await page.waitForTimeout(15_000);
  const st = await page.evaluate(PROBE);
  console.log(`t=${((Date.now() - t0) / 1000).toFixed(0)}s`, st.slice(0, 420));
  const p = JSON.parse(st);
  if (p.strip || p.tabs || p.card || p.prodLinks) { console.log("FOUND-RESULT"); break; }
}
await page.screenshot({ path: "/tmp/dbg-cta2.png" });
await browser.close();
