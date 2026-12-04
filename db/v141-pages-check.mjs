import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
const BASE = 'http://127.0.0.1:3000';
const pages = ['/factories', '/radar', '/buyer', '/about', '/calculator', '/dashboard'];
const results = [];
const check = (name, ok) => { results.push([name, ok]); console.log(ok ? '✓' : '✗ FAIL', name); };
for (const url of pages) {
  const ctx = await b.newContext({ viewport: { width: 830, height: 900 }, isMobile: true, hasTouch: true, locale: 'zh-CN' });
  const p = await ctx.newPage();
  await p.goto(BASE + url, { waitUntil: 'networkidle' });
  await p.waitForTimeout(1000);
  const r = await p.evaluate(() => {
    const vis = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
    const engTag = [...document.querySelectorAll('header a span')].find(e => /^[A-Z][A-Z ]{4,}$/.test(e.textContent.trim()) && vis(e));
    const overflowX = document.documentElement.scrollWidth > window.innerWidth + 2;
    return { engTag: !!engTag, overflowX, w: window.innerWidth };
  });
  const tag = url.slice(1);
  await p.screenshot({ path: `/tmp/v141-830-${tag}.png` });
  check(`830 ${url} 无英文tag`, !r.engTag);
  check(`830 ${url} 无横向溢出`, !r.overflowX);
  await ctx.close();
}
await b.close();
const fails = results.filter(r => !r[1]).length;
console.log(fails === 0 ? 'PAGES_ALL_PASS' : `FAIL_${fails}`);
process.exit(fails === 0 ? 0 : 1);
