import { Link, useLocation } from "react-router";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT, LANGS, LANG_PILL_LABEL } from "@/i18n";
import { useAuth } from "@/auth";
import { trpc } from "@/providers/trpc";
import AuthModal from "@/components/AuthModal";
import logoIcon from "@/assets/home/logo-icon.png";
import logoHero from "@/assets/home/logo-hero.png";
import sbNew from "@/assets/home/sb-new.png";
import sbVerify from "@/assets/home/sb-verify.png";
import sbCalc from "@/assets/home/sb-calc.png";
import sbMsg from "@/assets/home/sb-msg.png";
import sbRecent from "@/assets/home/sb-recent.png";
import icAbout from "@/assets/site/about.svg";
import icUserCenter from "@/assets/site/user-center.svg";
import icHelp from "@/assets/site/help.svg";
import icSettings from "@/assets/site/settings.svg";
import icInbox from "@/assets/site/inbox.svg";
import sbUser from "@/assets/home/sb-user.png";
import sbCollapse from "@/assets/home/sb-collapse.png";
import sbMore from "@/assets/home/svg/sb-more.svg";
import icGlobe from "@/assets/home/globe.png";

// V115 首页侧边栏（设计稿 1.1.1 收起态 / 1.1.2 展开态落地）：仅桌面端（lg+）首页渲染，
// 移动端保留顶栏。默认收起态（设计稿首屏基态），展开/收起记忆在 localStorage["sb.sidebar"]。
// 「新采购需求」= 首页本身的定位，常驻高亮；「最近」未登录按稿做空态。
// V117.2（设计包 1、首页页面优化）：①最近每条 ×删除+确认弹窗 ②账号行 hover 灰底+点击弹登录/注册弹窗
// ③账号行右侧 ···浮窗（设置/留言箱，默认隐藏，原常驻卡片收进浮窗）。

export const ITEMS = [
  { key: "sideNew", icon: sbNew, to: "/buyer" },
  { key: "sideVerify", icon: sbVerify, to: "/verify" },
  { key: "sideCalc", icon: sbCalc, to: "/calculator" },
  { key: "sideMsg", icon: sbMsg, to: "/notifications" },
] as const;

/* V117.2 设计包第①条：永久删除确认弹窗（遮罩+警示 icon+标题/正文+取消/确定）。
   软删铁律：用户视角永久删除，后台归档留痕（archived_at），不做物理删除。 */
export function ThreadDeleteModal({
  open,
  pending,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useT();
  if (!open) return null;
  // 门户到 body：侧边栏 backdrop-blur 会把 fixed 后代收进包含块，弹窗必须脱出侧边栏
  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-[#152531]/45 p-4"
      onClick={onCancel}
      role="alertdialog"
      aria-modal="true"
      aria-label={t("home.threadDelTitle")}
    >
      <div
        className="relative w-full max-w-sm rounded-2xl bg-white px-6 pb-6 pt-6 shadow-[0_24px_64px_-16px_rgba(21,37,49,0.45)]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onCancel}
          aria-label={t("home.threadDelCancel")}
          className="absolute right-4 top-4 flex h-7 w-7 items-center justify-center rounded-md text-[#7b93b8] transition-colors hover:bg-[#f3f7fc] hover:text-[#33475f]"
        >
          <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M1 1l12 12M13 1 1 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
        <div className="flex items-center gap-2.5">
          {/* 警示 icon（设计稿：橙色圆底感叹号） */}
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#f59e0b]/15">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <circle cx="7" cy="7" r="6" stroke="#f59e0b" strokeWidth="1.6" />
              <path d="M7 4v3.4" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" />
              <circle cx="7" cy="9.8" r="0.9" fill="#f59e0b" />
            </svg>
          </span>
          <h2 className="text-[15px] font-semibold text-[#101f30]">{t("home.threadDelTitle")}</h2>
        </div>
        <p className="mt-3 text-[13px] leading-relaxed text-[#5b7191]">{t("home.threadDelBody")}</p>
        <div className="mt-5 flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-lg border border-[#d7e3f2] bg-white py-2.5 text-sm font-medium text-[#33475f] transition-colors hover:bg-[#f3f7fc]"
          >
            {t("home.threadDelCancel")}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            className="flex-1 rounded-lg bg-[#2b6fff] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1d5be0] disabled:opacity-40"
          >
            {t("home.threadDelConfirm")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* V117 侧边栏「最近」会话列表：登录买家显示最近 6 条会话（跳 /buyer?thread= 走既有回放机制），
   未登录或零会话回落设计稿空态。收起态只摆图标不展开（title 提示）。
   V117.2：每条右侧 ×删除（阻止跳页，弹确认窗；成功后刷新列表）。 */
function SidebarRecent() {
  const { t, lang } = useT();
  const { me } = useAuth();
  const utils = trpc.useUtils();
  const threadsQ = trpc.threads.list.useQuery(undefined, { enabled: !!me, staleTime: 10_000 });
  const threads = (threadsQ.data ?? []).slice(0, 6);
  const [delId, setDelId] = useState<number | null>(null);
  const delM = trpc.threads.delete.useMutation({
    onSuccess: () => {
      setDelId(null);
      utils.threads.list.invalidate();
    },
  });
  // V130（罗总 12-02 问题二）：点了「新采购需求」还没发第一句话时，顶部先插一条占位记录；
  // 首条 Prompt 落库后对话页清标记+invalidate，占位被正式记录顶替。跨组件同步走 sb:newchat 事件。
  const [newFlag, setNewFlag] = useState<string | null>(() => {
    try { return sessionStorage.getItem("sb.newchat"); } catch { return null; }
  });
  useEffect(() => {
    const sync = () => {
      try { setNewFlag(sessionStorage.getItem("sb.newchat")); } catch { /* 隐私模式 */ }
    };
    window.addEventListener("sb:newchat", sync);
    return () => window.removeEventListener("sb:newchat", sync);
  }, []);
  const showPlaceholder = !!me && !!newFlag && !threadsQ.isLoading;
  return (
    <>
      <p className="px-1 text-xs font-semibold text-[#7b93b8]">{t("home.sideRecent")}</p>
      {me && (threads.length > 0 || showPlaceholder) ? (
        <div className="mt-2 flex flex-col gap-0.5">
          {showPlaceholder && (
            <Link
              to="/buyer?new=1"
              className="group flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-xs text-[#2F7DED] transition-colors hover:bg-[#f3f7fc]"
            >
              <span className="truncate italic">{t("home.newChatPlaceholder")}</span>
              <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[#2F7DED]" />
            </Link>
          )}
          {threads.map((th) => (
            <Link
              key={th.id}
              to={`/buyer?thread=${th.id}`}
              className="group flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-xs text-[#33475f] transition-colors hover:bg-[#f3f7fc]"
            >
              <span className="truncate">{th.title || `#${th.id}`}</span>
              <span className="flex shrink-0 items-center gap-1">
                <span className="text-[10px] text-[#9aa9bd] group-hover:hidden">
                  {new Date(th.updatedAt).toLocaleDateString(lang !== "zh" ? "en-US" : "zh-CN")}
                </span>
                {/* 删除钮：默认让位给日期，hover 该行时显现（设计稿交互） */}
                <button
                  type="button"
                  aria-label={t("home.threadDelTitle")}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDelId(th.id);
                  }}
                  className="hidden h-4 w-4 items-center justify-center rounded text-[#9aa9bd] transition-colors hover:text-[#33475f] group-hover:flex"
                >
                  <svg width="10" height="10" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                    <path d="M1 1l12 12M13 1 1 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                </button>
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="mt-4 flex flex-col items-center gap-2 py-4">
          {/* 空态盒子（设计稿插图以简洁 SVG 复刻） */}
          <svg width="72" height="60" viewBox="0 0 72 60" fill="none" aria-hidden="true">
            <path d="M14 22 36 12l22 10v22L36 54 14 44V22Z" fill="#eef2f7" />
            <path d="M14 22l22 10 22-10M36 32v22" stroke="#d7e0ea" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M14 22 36 12l22 10v22L36 54 14 44V22Z" stroke="#d7e0ea" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="m52 8 1.2 3.2L56.5 12.4l-3.3 1.2L52 17l-1.2-3.4-3.3-1.2 3.3-1.2L52 8Z" fill="#dde6ef" />
          </svg>
          <span className="text-xs text-[#9aa9bd]">{t("home.sideEmpty")}</span>
        </div>
      )}
      <ThreadDeleteModal
        open={delId !== null}
        pending={delM.isPending}
        onCancel={() => setDelId(null)}
        onConfirm={() => delId !== null && delM.mutate({ threadId: delId })}
      />
    </>
  );
}

/* V139（罗总 12-04 拍板）：···浮窗内容抽公共卡——关于我们/用户中心/帮助中心(二级)/设置/留言箱/切换语言(二级)。
   展开态（AccountRow）与收起态（CollapsedMore）共用；语言切换从全站右上 pill 收进此浮窗（pill 只留首页）。
   onAction=点了会离开/完成动作（跳页或选定语言）时通知外层关浮窗。 */
export function MoreMenuCard({ onAction }: { onAction: () => void }) {
  const { t, lang, setLang } = useT();
  const [helpOpen, setHelpOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const itemCls =
    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-[#33475f] transition-colors hover:bg-[#f3f7fc]";
  const helpChildren: Array<{ to: string; label: string }> = [
    { to: "/contact", label: t("site.contact") },
    { to: "/terms", label: t("site.terms") },
    { to: "/privacy", label: t("site.privacy") },
    { to: "/use", label: t("site.use") },
    { to: "/returns", label: t("site.returns") },
  ];
  return (
    <div className="rounded-xl border border-[#e3ecf7] bg-white p-1.5 shadow-[0_8px_24px_-14px_rgba(21,37,49,0.25)]">
      <Link to="/about" onClick={onAction} className={itemCls}>
        <img src={icAbout} alt="" className="h-5 w-5" />
        {t("site.about")}
      </Link>
      <Link to="/dashboard" onClick={onAction} className={itemCls}>
        <img src={icUserCenter} alt="" className="h-5 w-5" />
        {t("site.userCenter")}
      </Link>
      <button
        type="button"
        aria-expanded={helpOpen}
        onClick={() => setHelpOpen((v) => !v)}
        className={`w-full ${itemCls}`}
      >
        <img src={icHelp} alt="" className="h-5 w-5" />
        <span className="flex-1 text-left">{t("site.helpCenter")}</span>
        <svg
          className={`h-3.5 w-3.5 text-[#7a8aa0] transition-transform duration-150 ${helpOpen ? "rotate-180" : ""}`}
          viewBox="0 0 16 16"
          fill="none"
        >
          <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {helpOpen && (
        <div className="ml-8 flex flex-col border-l border-[#e3ecf7] pl-1">
          {helpChildren.map((c) => (
            <Link
              key={c.to}
              to={c.to}
              onClick={onAction}
              className="rounded-lg px-3 py-2 text-[13px] font-medium text-[#4a6280] transition-colors hover:bg-[#f3f7fc]"
            >
              {c.label}
            </Link>
          ))}
        </div>
      )}
      <Link to="/dashboard" onClick={onAction} className={itemCls}>
        <img src={icSettings} alt="" className="h-5 w-5" />
        {t("home.sideSettings")}
      </Link>
      <Link to="/notifications" onClick={onAction} className={itemCls}>
        <img src={icInbox} alt="" className="h-5 w-5" />
        {t("home.sideInbox")}
      </Link>
      {/* V139：切换语言手风琴（二级六项，当前语言 ✓；语言名保留原名=国际惯例，data-i18n-skip 巡检跳过） */}
      <button
        type="button"
        aria-expanded={langOpen}
        onClick={() => setLangOpen((v) => !v)}
        className={`w-full ${itemCls}`}
      >
        <img src={icGlobe} alt="" className="h-5 w-5" />
        <span className="flex-1 text-left">{t("home.sideLang")}</span>
        <span data-i18n-skip className="text-xs text-[#9aa9bd]">{LANG_PILL_LABEL[lang]}</span>
        <svg
          className={`h-3.5 w-3.5 text-[#7a8aa0] transition-transform duration-150 ${langOpen ? "rotate-180" : ""}`}
          viewBox="0 0 16 16"
          fill="none"
        >
          <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {langOpen && (
        <div className="ml-8 flex flex-col border-l border-[#e3ecf7] pl-1" role="listbox" aria-label={t("home.sideLang")}>
          {LANGS.map((l) => (
            <button
              key={l}
              type="button"
              role="option"
              aria-selected={l === lang}
              data-i18n-skip
              onClick={() => {
                setLang(l);
                onAction();
              }}
              className={`flex items-center justify-between gap-4 rounded-lg px-3 py-2 text-left text-[13px] transition-colors ${
                l === lang ? "font-semibold text-[#1f6dff]" : "font-medium text-[#4a6280] hover:bg-[#f3f7fc]"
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
      )}
    </div>
  );
}

/* V139：侧边栏收起态的 ··· 入口（营销页默认收起，没它语言入口够不着）。
   交互与 AccountRow 同款：悬停展开+250ms 意图缓冲、点击钉住/取消、点击外部关闭。 */
function CollapsedMore() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const clearCloseTimer = () => window.clearTimeout(closeTimer.current);
  const closeAll = () => {
    clearCloseTimer();
    setOpen(false);
    setPinned(false);
  };
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) closeAll();
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return (
    <div
      ref={wrapRef}
      className="relative"
      onMouseEnter={() => {
        clearCloseTimer();
        setOpen(true);
      }}
      onMouseLeave={() => {
        if (pinned) return;
        clearCloseTimer();
        closeTimer.current = window.setTimeout(() => setOpen(false), 250);
      }}
    >
      {open && (
        <div className="absolute bottom-full left-0 w-56 pb-2">
          <MoreMenuCard onAction={closeAll} />
        </div>
      )}
      <button
        type="button"
        aria-label={t("home.sideMore")}
        aria-haspopup="menu"
        aria-expanded={open}
        title={t("home.sideMore")}
        onClick={() => {
          if (pinned) {
            setPinned(false);
            setOpen(false);
          } else {
            clearCloseTimer();
            setPinned(true);
            setOpen(true);
          }
        }}
        className={`flex h-11 w-11 items-center justify-center rounded-lg transition-colors ${
          open ? "bg-[#eef4fb]" : "hover:bg-[#f3f7fc]"
        }`}
      >
        <img src={sbMore} alt="" className="h-6 w-6" />
      </button>
    </div>
  );
}

/* V117.2 设计包第②③条：账号区改造——
   账号行（icon+昵称+右侧 ···）：整行 hover 灰底 #F3F7FC；点账号区：已登录进工作台，未登录弹登录/注册弹窗；
   ···：悬停或点击浮出「设置/留言箱」浮窗（默认隐藏，原常驻卡片收进浮窗），点击外部/移出关闭。 */
function AccountRow({ onLoginClick }: { onLoginClick: () => void }) {
  const { t } = useT();
  const { me } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  const [morePinned, setMorePinned] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  // V134 交互修复：悬停展开后延迟关闭（250ms 意图缓冲，鼠标经浮窗桥区不再闪关）；
  // 点击 ··· = 钉住/取消钉住（钉住后移出不关，再点或点外部才关），不再与悬停态打架
  const closeTimer = useRef<number | undefined>(undefined);
  const clearCloseTimer = () => window.clearTimeout(closeTimer.current);
  const closeAll = () => {
    clearCloseTimer();
    setMoreOpen(false);
    setMorePinned(false);
  };

  // 点击浮窗外部关闭
  useEffect(() => {
    if (!moreOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) closeAll();
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moreOpen]);

  return (
    <div
      ref={wrapRef}
      className="relative"
      onMouseEnter={() => {
        clearCloseTimer();
        setMoreOpen(true);
      }}
      onMouseLeave={() => {
        if (morePinned) return;
        clearCloseTimer();
        closeTimer.current = window.setTimeout(() => setMoreOpen(false), 250);
      }}
    >
      {/* ···浮窗（默认隐藏；悬停/点击出现）：内容=MoreMenuCard（V139 抽公共，收起态同款）。
          V134：mb-2 间隙改为 pb-2 桥区——桥区属于浮窗元素本体，鼠标划过不再触发 mouseleave 闪关 */}
      {moreOpen && (
        <div className="absolute bottom-full left-0 right-0 pb-2">
          <MoreMenuCard onAction={closeAll} />
        </div>
      )}
      <div className="flex items-center rounded-lg transition-colors hover:bg-[#f3f7fc]">
        {me ? (
          <Link
            to="/dashboard"
            className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-sm font-medium text-[#33475f]"
          >
            <img src={sbUser} alt="" className="h-6 w-6 shrink-0" />
            <span className="max-w-36 truncate">{me.displayName || me.email.split("@")[0]}</span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={onLoginClick}
            className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left text-sm font-medium text-[#33475f]"
          >
            <img src={sbUser} alt="" className="h-6 w-6 shrink-0" />
            <span className="max-w-36 truncate">{t("home.sideLogin")}</span>
          </button>
        )}
        {/* ···更多（点击=钉住/取消钉住浮窗；悬停=展开+250ms 延迟关闭） */}
        <button
          type="button"
          aria-label={t("home.sideMore")}
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          onClick={() => {
            if (morePinned) {
              setMorePinned(false);
              setMoreOpen(false);
            } else {
              clearCloseTimer();
              setMorePinned(true);
              setMoreOpen(true);
            }
          }}
          className={`mr-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors ${
            moreOpen ? "bg-[#eef4fb]" : "hover:bg-[#eef4fb]"
          }`}
        >
          <img src={sbMore} alt="" className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

export default function HomeSidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { t } = useT();
  const { pathname } = useLocation();
  const { me } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-[#e3ecf7] bg-white/80 backdrop-blur-md transition-[width] duration-200 lg:flex ${
        collapsed ? "w-16 items-center" : "w-60"
      }`}
    >
      {/* 顶部：logo + 展开/收起（V116.2 交互定稿——收起态不摆独立展开钮：
          logo 位兼任，悬停 logo 变展开图标、点击展开；展开态恢复独立收起钮） */}
      {collapsed ? (
        <div className="flex items-center justify-center px-0 pt-4">
          <button
            type="button"
            onClick={onToggle}
            aria-label="展开侧边栏"
            className="group relative flex h-9 w-9 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-[#eef4fb]"
          >
            <img src={logoIcon} alt="SourcBuy" className="h-9 w-9 transition-opacity duration-150 group-hover:opacity-0" />
            <img src={sbCollapse} alt="" className="absolute h-5 w-5 opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between px-4 pt-5">
          <Link to="/" aria-label="SourcBuy" className="shrink-0">
            <img src={logoHero} alt="SourcBuy AI" className="h-9 w-auto" />
          </Link>
          <button
            type="button"
            onClick={onToggle}
            aria-label="收起侧边栏"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#5b7191] transition-colors hover:bg-[#eef4fb] hover:text-[#1f6dff]"
          >
            <img src={sbCollapse} alt="" className="h-5 w-5 rotate-180 transition-transform duration-200" />
          </button>
        </div>
      )}

      {/* 主导航 */}
      <nav className={`mt-6 flex flex-col gap-1 ${collapsed ? "items-center px-0" : "px-3"}`}>
        {ITEMS.map((it) => {
          // 首页=新采购需求页（设计稿「新采购需求（未登录）」首屏），常驻高亮；其余项按路由命中
          // V120 设计包「全局导航与 AI 对话」：对话页也算新采购需求位；在对话页点击=开新会话（新商品新建会话）
          const active = it.key === "sideNew" ? pathname === "/" || pathname === "/buyer" : pathname.startsWith(it.to);
          const to = it.key === "sideNew" && pathname === "/buyer" ? `/buyer?new=${Date.now()}` : it.to;
          return (
            <Link
              key={it.key}
              to={to}
              title={collapsed ? t(`home.${it.key}`) : undefined}
              className={`relative flex items-center rounded-lg transition-colors ${
                collapsed ? "h-11 w-11 justify-center" : "gap-3 px-3 py-2.5"
              } ${active ? "bg-[#eef4fb] text-[#101f30]" : "text-[#33475f] hover:bg-[#f3f7fc]"}`}
            >
              <img src={it.icon} alt="" className="h-6 w-6 shrink-0" />
              {!collapsed && (
                <span className={`text-sm ${active ? "font-semibold" : "font-medium"}`}>{t(`home.${it.key}`)}</span>
              )}
              {collapsed && active && (
                <span className="absolute -right-[13px] top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-full bg-[#1f6dff]" />
              )}
            </Link>
          );
        })}
      </nav>

      {/* 最近：V117 会话历史落地——登录买家列最近会话（点击跳对话页回放）；
          未登录/无会话保持空态（设计稿原样）；V117.2 每条 ×删除+确认弹窗 */}
      <div className={`mt-7 ${collapsed ? "flex justify-center" : "px-4"}`}>
        {collapsed ? (
          <img src={sbRecent} alt={t("home.sideRecent")} title={t("home.sideRecent")} className="h-6 w-6 opacity-70" />
        ) : (
          <SidebarRecent />
        )}
      </div>

      {/* 底部（V117.2）：账号行（hover 灰底/点击登录弹窗或进工作台）+ ···浮窗（设置/留言箱，默认隐藏）。
          V139：收起态补 ··· 入口（语言切换收进浮窗后，收起态必须够得着）
          CS-M3a：账号行上方补弱化「联系客服」入口——人工统一收口客服中心，采购页本体只有 AI 顾问（拍板口径） */}
      <div className={`mt-auto flex flex-col gap-3 pb-5 ${collapsed ? "items-center" : "px-3"}`}>
        {!collapsed && (
          <Link
            to="/support"
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium text-[#8693AB] transition-colors hover:bg-[#f3f7fc] hover:text-[#1f6dff]"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
              <path d="M14 10.2c0 .9-.8 1.6-1.7 1.6H4.6L2 13.6V3.6c0-.9.7-1.6 1.6-1.6h8.7c.9 0 1.7.7 1.7 1.6v6.6Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
              <path d="M5 6h6M5 8.4h3.6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
            {t("cs.askService")}
          </Link>
        )}
        {collapsed ? (
          <>
            {me ? (
              <Link
                to="/dashboard"
                title={me.displayName || me.email}
                className="flex h-11 w-11 items-center justify-center rounded-lg text-[#33475f] transition-colors hover:bg-[#f3f7fc]"
              >
                <img src={sbUser} alt="" className="h-6 w-6" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                title={t("home.sideLogin")}
                className="flex h-11 w-11 items-center justify-center rounded-lg text-[#33475f] transition-colors hover:bg-[#f3f7fc]"
              >
                <img src={sbUser} alt="" className="h-6 w-6" />
              </button>
            )}
            <CollapsedMore />
          </>
        ) : (
          <AccountRow onLoginClick={() => setAuthOpen(true)} />
        )}
      </div>
      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </aside>
  );
}
