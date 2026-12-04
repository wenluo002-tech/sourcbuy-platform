import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
const BASE = 'https://sourcbuyai.com';
const results = [];
const check = (name, ok) => { results.push([name, ok]); console.log(ok ? '✓' : '✗ FAIL', name); };
async function probe(width, height, tag) {
  const ctx = await b.newContext({ viewport: { width, height }, isMobile: width < 1100, hasTouch: width < 1100, locale: 'zh-CN' });
  const p = await ctx.newPage();
  await p.goto(BASE + '/', { waitUntil: 'networkidle' });
  await p.waitForTimeout(1200);
  const r = await p.evaluate(() => {
    const vis = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
    const aside = document.querySelector('aside');
    // 英文 tag（SOURCING/RADAR/FACTORIES 大写小字）= 桌面导航标志
    const engTag = [...document.querySelectorAll('header a span')].find(e => /^[A-Z][A-Z ]{4,}$/.test(e.textContent.trim()) && vis(e));
    const grid2col = [...document.querySelectorAll('[class*="grid-cols"]')].filter(e => getComputedStyle(e).gridTemplateColumns.split(' ').length >= 2).length;
    return {
      engTagVisible: !!engTag,
      asideVisible: vis(aside),
      version: document.body.innerText.includes('V141'),
      heroInputRow: getComputedStyle(document.querySelector('header') ?? document.body).display !== '',
    };
  });
  await p.screenshot({ path: `/tmp/v141-${tag}-top.png` }); // 拍顶部 hero 区
  await ctx.close();
  return r;
}
const m390 = await probe(390, 844, '390');
check('390 无英文tag导航', !m390.engTagVisible); check('390 无侧边栏', !m390.asideVisible); check('390 版本V141', m390.version);
const m830 = await probe(830, 900, '830');
check('830 无英文tag导航(折叠屏修复)', !m830.engTagVisible); check('830 无侧边栏', !m830.asideVisible); check('830 版本V141', m830.version);
const d1280 = await probe(1280, 900, '1280');
check('1280 桌面侧边栏在', d1280.asideVisible); check('1280 版本V141', d1280.version);
await b.close();
const fails = results.filter(r => !r[1]).length;
console.log(fails === 0 ? 'TRI_VIEW_ALL_PASS' : `FAIL_${fails}`);
process.exit(fails === 0 ? 0 : 1);
