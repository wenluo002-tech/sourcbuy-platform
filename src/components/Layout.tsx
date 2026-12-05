import { Link, Outlet, useLocation } from "react-router";
import { useEffect, useRef, useState } from "react";
import logoHorizontal from "@/assets/logo-horizontal.png";
import logoMark from "@/assets/logo-mark.png";
import logoFooter from "@/assets/home/logo-footer.png";
import globeIcon from "@/assets/home/globe.png";
import HomeSidebar from "@/components/HomeSidebar";
import MobileDrawer from "@/components/MobileDrawer";
import newChatIcon from "@/assets/mobile/new-chat.svg";
import globeLangIcon from "@/assets/mobile/globe-lang.svg";
import { useT, LANGS, LANG_LABEL, LANG_PILL_LABEL, type Lang } from "@/i18n";
import { APP_VERSION } from "@/version";
import { useAuth } from "@/auth";
import { trpc } from "@/providers/trpc";

const NAV = [
  { to: "/buyer", key: "nav.sourcing", tag: "SOURCING" },
  { to: "/radar", key: "nav.radar", tag: "RADAR" },
  { to: "/factories", key: "nav.factories", tag: "FACTORIES" },
  { to: "/calculator", key: "nav.calculator", tag: "LANDED COST" },
];

export default function Layout() {
  const { pathname } = useLocation();
  const { lang, setLang, t } = useT();
  const { me, logout } = useAuth();
  // M4a：未读消息角标（登录才查，60s 内不重复请求）
  const unreadQ = trpc.notifications.unreadCount.useQuery(undefined, { enabled: !!me, staleTime: 60_000, refetchInterval: 120_000 });
  const unread = unreadQ.data ?? 0;
  // V115 首页壳（设计稿定稿）：桌面端侧边栏替代顶栏（收起=图标栏 / 展开=完整栏，记忆在 localStorage），
  // 右上语言 pill 仅首页（V139 起）；移动端与其他页面维持原顶栏不变
  // V118 雷达页优化包①②条：雷达页同享侧边栏壳（营销页默认图标态=localStorage 默认收起，已一致）
  // V119 严选工厂库设计包①②条：工厂库页同享侧边栏壳
  // V120 AI 对话页设计包①②条：对话页同享侧边栏壳；无显式记忆时对话页默认展开态、营销页默认图标态
  // V127 供应商核查页设计包①②条：/verify 与报告详情 /verify/:id 同享侧边栏壳（默认图标态=营销页规则）
  // V132 到手价试算页设计包①条：/calculator 同享侧边栏壳（默认图标态）
  const isHome = pathname === "/";
  // V133 关于/联系/法律七页同享侧边栏壳（默认图标态=营销页规则）
  const useSidebar =
    isHome ||
    pathname === "/radar" ||
    pathname === "/factories" ||
    pathname === "/buyer" ||
    pathname === "/calculator" ||
    pathname.startsWith("/verify") ||
    ["/about", "/contact", "/terms", "/privacy", "/use", "/returns", "/agreement"].includes(pathname);
  const [railCollapsed, setRailCollapsed] = useState(() => {
    // SSR 防护：服务端渲染无 localStorage（V131 GEO/SSR 夹层）
    try {
      const stored = localStorage.getItem("sb.sidebar");
      if (stored) return stored !== "expanded";
    } catch { /* SSR 或隐私模式 */ }
    return pathname !== "/buyer"; // 对话页默认展开态（设计稿基态）
  });
  // 路由切换且用户未显式选择过时，跟随路由默认态（进对话页自动展开，回营销页自动收起）；
  // 用户一旦手动切换即写 localStorage，之后全局生效不再跟随路由
  useEffect(() => {
    if (localStorage.getItem("sb.sidebar")) return;
    setRailCollapsed(pathname !== "/buyer");
  }, [pathname]);
  const toggleRail = () =>
    setRailCollapsed((c) => {
      localStorage.setItem("sb.sidebar", c ? "expanded" : "collapsed");
      return !c;
    });
  // V117.2 语言下拉：开合状态 + 点击外部关闭
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!langOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (langRef.current && !langRef.current.contains(e.target as Node)) setLangOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [langOpen]);
  // V144：移动端侧边抽屉（useSidebar 页移动端顶栏汉堡触发）
  const [drawerOpen, setDrawerOpen] = useState(false);
  // V144：移动端顶栏地球语言下拉（与桌面首页 pill 独立状态，避免一态两控互相干扰）
  const [mobileLangOpen, setMobileLangOpen] = useState(false);
  const mobileLangRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!mobileLangOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (mobileLangRef.current && !mobileLangRef.current.contains(e.target as Node)) setMobileLangOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [mobileLangOpen]);
  return (
    <div className="min-h-dvh bg-[var(--sb-paper)] text-[var(--sb-ink)]">
      {useSidebar && <HomeSidebar collapsed={railCollapsed} onToggle={toggleRail} />}
      {useSidebar && <MobileDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />}
      {/* 首页桌面端：语言切换 pill 钉在右上（V117.2 设计包第⑤条：自绘下拉卡片——
          卡片内边距 24px、选项间距 12px、当前语言右侧 ✓、点击外部关闭；原生 select 做不到定制边距）。
          V139（罗总 12-04 拍板）：语言 pill 只在首页保留；其余侧边栏页的入口收进 ···浮窗「切换语言」（HomeSidebar）。
          移动端仍走头部原生 select（系统滚轮可靠性），不在此改动 */}
      {isHome && (
        <div ref={langRef} className="fixed right-6 top-5 z-40 hidden lg:block">
          <button
            type="button"
            onClick={() => setLangOpen((v) => !v)}
            aria-haspopup="listbox"
            aria-expanded={langOpen}
            aria-label="Switch language"
            className="flex cursor-pointer items-center gap-2 rounded-full border border-[#e3ecf7] bg-white/90 px-3.5 py-2 shadow-[0_6px_18px_-10px_rgba(21,37,49,0.3)] backdrop-blur transition-colors hover:border-[#bfd6f6]"
          >
            <img src={globeIcon} alt="" className="h-5 w-5" />
            <span data-i18n-skip className="text-[13px] font-medium text-[#33475f]">{LANG_PILL_LABEL[lang]}</span>
            <svg
              width="10" height="6" viewBox="0 0 10 6" fill="none" aria-hidden="true"
              className={`transition-transform duration-150 ${langOpen ? "rotate-180" : ""}`}
            >
              <path d="m1 1 4 4 4-4" stroke="#7b93b8" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {langOpen && (
            <div
              role="listbox"
              className="absolute right-0 top-full mt-2 min-w-44 rounded-xl border border-[#e3ecf7] bg-white p-6 shadow-[0_16px_40px_-16px_rgba(21,37,49,0.35)]"
            >
              <div className="flex flex-col gap-3">
                {LANGS.map((l) => (
                  <button
                    key={l}
                    type="button"
                    role="option"
                    aria-selected={l === lang}
                    data-i18n-skip
                    onClick={() => { setLang(l); setLangOpen(false); }}
                    className={`flex items-center justify-between gap-6 text-left text-[13px] transition-colors ${
                      l === lang ? "font-semibold text-[#1f6dff]" : "font-medium text-[#33475f] hover:text-[#1f6dff]"
                    }`}
                  >
                    {LANG_PILL_LABEL[l]}
                    {l === lang && (
                      <svg width="12" height="10" viewBox="0 0 12 10" fill="none" aria-hidden="true">
                        <path d="m1 5 3.5 3.5L11 1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {useSidebar ? (
        /* V144（设计包11 H5页面）：useSidebar 页移动端顶栏改侧边栏——左汉堡开 MobileDrawer、
           右侧 ⊕新需求对话 + 地球语言下拉；原 NAV 横滑/登录入口/原生 select 只保留在非侧边栏页 */
        <header className="sticky top-0 z-40 border-b border-[var(--sb-rule)] bg-[var(--sb-paper)] lg:hidden">
          <div className="flex h-14 items-center justify-between px-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={t("home.drawerOpen")}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--sb-ink)] transition-colors hover:bg-[#f3f7fc]"
            >
              <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
                <path d="M3 6h16M3 11h16M3 16h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
            <div className="flex items-center gap-1">
              {/* ⊕新需求对话：对话页内=开新会话（与侧边栏「新采购需求」同口径），其余页进对话页 */}
              <Link
                to={pathname === "/buyer" ? `/buyer?new=${Date.now()}` : "/buyer"}
                aria-label={t("home.sideNew")}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--sb-ink)] transition-colors hover:bg-[#f3f7fc]"
              >
                <img src={newChatIcon} alt="" className="h-6 w-6" />
              </Link>
              {/* 地球切语言：自绘下拉（桌面首页 pill 同款交互）。data-i18n-skip：语言名按国际惯例保留原名，巡检跳过 */}
              <div ref={mobileLangRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMobileLangOpen((v) => !v)}
                  aria-haspopup="listbox"
                  aria-expanded={mobileLangOpen}
                  aria-label="Switch language"
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--sb-ink)] transition-colors hover:bg-[#f3f7fc]"
                >
                  <img src={globeLangIcon} alt="" className="h-6 w-6" />
                </button>
                {mobileLangOpen && (
                  <div
                    role="listbox"
                    className="absolute right-0 top-full mt-1.5 min-w-40 rounded-xl border border-[#e3ecf7] bg-white p-4 shadow-[0_16px_40px_-16px_rgba(21,37,49,0.35)]"
                  >
                    <div className="flex flex-col gap-2.5">
                      {LANGS.map((l) => (
                        <button
                          key={l}
                          type="button"
                          role="option"
                          aria-selected={l === lang}
                          data-i18n-skip
                          onClick={() => { setLang(l); setMobileLangOpen(false); }}
                          className={`flex items-center justify-between gap-6 text-left text-[13px] transition-colors ${
                            l === lang ? "font-semibold text-[#1f6dff]" : "font-medium text-[#33475f] hover:text-[#1f6dff]"
                          }`}
                        >
                          {LANG_PILL_LABEL[l]}
                          {l === lang && (
                            <svg width="12" height="10" viewBox="0 0 12 10" fill="none" aria-hidden="true">
                              <path d="m1 5 3.5 3.5L11 1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>
      ) : (
      <header className="sticky top-0 z-40 border-b border-[var(--sb-rule)] bg-[var(--sb-paper)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Link to="/" className="group flex shrink-0 items-center gap-2.5">
            <img
              src={logoMark}
              alt="SourcBuy"
              className="h-8 w-auto shrink-0 sm:hidden"
            />
            <img
              src={logoHorizontal}
              alt="SourcBuy"
              className="hidden h-8 w-auto shrink-0 sm:block sm:h-9"
            />
            <span className="hidden border-l border-[var(--sb-rule)] pl-2.5 text-[10px] font-semibold uppercase leading-tight tracking-[0.22em] text-[var(--sb-brand)] md:block">
              Buyer-side
              <br />
              Agent
            </span>
          </Link>
          <div className="flex min-w-0 flex-1 items-center justify-end">
          {/* 四个页面链接横滑区；登录/语言切换是关键操作，钉死在右侧绝不进横滑区（390 实测被挤没） */}
          <nav className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-1.5">
            {NAV.map((n) => {
              const active =
                n.to === "/" ? pathname === "/" : pathname.startsWith(n.to);
              return (
                <Link
                  key={n.to}
                  to={n.to}
                  className="group relative whitespace-nowrap px-2 py-2 leading-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sb-brand)] sm:px-3"
                >
                  <span className="hidden text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--sb-ink-40)] group-hover:text-[var(--sb-brand)] lg:block">
                    {n.tag}
                  </span>
                  <span
                    className={`mt-1 block text-xs sm:text-sm ${
                      active
                        ? "font-semibold text-[var(--sb-brand)]"
                        : "text-[var(--sb-ink-60)] group-hover:text-[var(--sb-ink)]"
                    }`}
                  >
                    {t(n.key)}
                  </span>
                  <span
                    className={`absolute inset-x-2 -bottom-[13px] h-[2px] bg-[var(--sb-brand)] transition-opacity duration-150 sm:inset-x-3 ${
                      active ? "opacity-100" : "opacity-0 group-hover:opacity-40"
                    }`}
                  />
                </Link>
              );
            })}
          </nav>
          {me ? (
              <span className="ml-1 flex shrink-0 items-center gap-1.5 sm:ml-2">
                <Link
                  to="/dashboard"
                  className="relative border border-[var(--sb-rule)] px-2 py-1 text-[10px] font-semibold tracking-[0.12em] text-[var(--sb-ink-60)] transition-colors hover:border-[var(--sb-brand)] hover:text-[var(--sb-brand)]"
                >
                  {t("dash.navEntry")}
                  {unread > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--sb-brand)] px-1 text-[9px] font-bold text-white">
                      {unread > 99 ? "99+" : unread}
                    </span>
                  )}
                </Link>
                <span className="hidden max-w-28 truncate text-xs font-medium text-[var(--sb-ink-60)] md:block">
                  {me.displayName || me.email.split("@")[0]}
                </span>
                <button
                  onClick={() => logout()}
                  className="hidden border border-[var(--sb-rule)] px-2 py-1 text-[10px] font-semibold tracking-[0.12em] text-[var(--sb-ink-60)] transition-colors hover:border-[var(--sb-brand)] hover:text-[var(--sb-brand)] sm:block"
                >
                  {t("nav.signOut")}
                </button>
              </span>
            ) : (
              <Link
                to={"/login?next=" + encodeURIComponent(pathname)}
                className="ml-1 shrink-0 border border-[var(--sb-rule)] px-2 py-1 text-[10px] font-semibold tracking-[0.12em] text-[var(--sb-ink-60)] transition-colors hover:border-[var(--sb-brand)] hover:text-[var(--sb-brand)] sm:ml-2"
              >
                {t("nav.signIn")}
              </Link>
            )}
            {/* 六语言切换：原生 select（移动端系统级滚轮选择器，可靠性高于自绘下拉）。data-i18n-skip：语言名按国际惯例保留原名（"中文"等），巡检器跳过 */}
            <select
              data-i18n-skip
              value={lang}
              onChange={(e) => setLang(e.target.value as Lang)}
              className="ml-1 shrink-0 cursor-pointer appearance-none border border-[var(--sb-rule)] bg-transparent px-2 py-1 text-center text-[10px] font-semibold tracking-[0.12em] text-[var(--sb-ink-60)] transition-colors hover:border-[var(--sb-brand)] hover:text-[var(--sb-brand)] sm:ml-2"
              aria-label="Switch language"
            >
              {LANGS.map((l) => (
                <option key={l} value={l}>
                  {LANG_LABEL[l]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </header>
      )}
      {/* 首页桌面端为侧边栏让位（收起 16 / 展开 60）；首页版面通栏（hero/规模带满宽出血），容器在 Home 内自控 */}
      <div className={useSidebar ? `${railCollapsed ? "lg:pl-16" : "lg:pl-60"} transition-[padding] duration-200` : ""}>
        <main className={useSidebar ? "py-0" : "mx-auto max-w-6xl px-4 py-8"}>
          <Outlet />
        </main>
        {/* V122（罗总 12-02 拍板）：对话页沉浸式——footer 会撑出第二层滚动、破坏输入区吸底，/buyer 不渲染 */}
        {pathname !== "/buyer" && (
          <footer className="border-t border-[var(--sb-rule)] py-10">
            <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 text-center">
              {/* V115 页脚（设计稿切图）：底部 logo + 铁律一句话；版本号锚点保留（罗总 11-24 要求） */}
              <img src={logoFooter} alt="SourcBuy" className="h-9 w-auto opacity-90" />
              <p className="text-xs text-[var(--sb-ink-60)]">
                {t("footer.tagline")}
              </p>
              {/* V133（罗总 12-03 拍板）：底部六个快速入口（关于我们/联系我们/服务条款/隐私政策/使用条款/退换货政策） */}
              <nav className="flex flex-wrap items-center justify-center gap-x-1 gap-y-1.5 text-xs text-[var(--sb-ink-60)]">
                {(
                  [
                    ["/about", t("site.about")],
                    ["/contact", t("site.contact")],
                    ["/terms", t("site.terms")],
                    ["/privacy", t("site.privacy")],
                    ["/use", t("site.use")],
                    ["/returns", t("site.returns")],
                  ] as Array<[string, string]>
                ).map(([to, label], i, arr) => (
                  <span key={to} className="flex items-center">
                    <Link to={to} className="px-1.5 py-0.5 transition-colors hover:text-[var(--sb-ink)] hover:underline">
                      {label}
                    </Link>
                    {i < arr.length - 1 && <span className="text-[var(--sb-ink-40)]">·</span>}
                  </span>
                ))}
              </nav>
              {/* 版本号页脚锚点：发版必升 src/version.ts，手机上直接核对新旧，平台流水号不作数 */}
              <p className="text-[10px] tracking-[0.08em] text-[var(--sb-ink-40)]">{APP_VERSION}</p>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}
