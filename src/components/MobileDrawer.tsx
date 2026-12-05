import { Link, useLocation } from "react-router";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/i18n";
import { useAuth } from "@/auth";
import { trpc } from "@/providers/trpc";
import AuthModal from "@/components/AuthModal";
import { ITEMS, ThreadDeleteModal, MoreMenuCard } from "@/components/HomeSidebar";
import logoHero from "@/assets/home/logo-hero.png";
import sbUser from "@/assets/home/sb-user.png";
import sbMore from "@/assets/home/svg/sb-more.svg";
import drawerCollapse from "@/assets/mobile/drawer-collapse.svg";
import emptyHistory from "@/assets/mobile/empty-history.png";

/* V144（设计包11 H5页面）：移动端侧边抽屉——只在 useSidebar 营销页移动端生效（Layout 顶栏汉堡触发）。
   结构按设计稿 1.2：顶部 logo+收起、菜单四项（复用桌面侧边栏 ITEMS）、最近会话（slice 6、×归档=现状
   数据模型软删 archived_at，罗总 12-05 拍板语义）、空态 empty-history.png、底部账号区。
   拍板口径：底部登录入口直接开 AuthModal（不跳 /login 页）。
   z 层级：抽屉 z-[90]、ThreadDeleteModal z-[95]（HomeSidebar 内）、AuthModal z-[100] 之上无冲突。
   桌面端侧边栏（HomeSidebar）零改动——hover 交互与空态 SVG 是桌面稿，抽屉按 H5 稿各自落地。 */

/* 抽屉版最近会话：移动端无 hover，×常驻可见（设计稿 1.2 有最近=标题+×、选中灰底）。
   逻辑与桌面 SidebarRecent 同源：threads.list slice 6、threads.delete 软删归档、
   sb:newchat 占位（点了新需求还没发话时顶部插占位，首条 Prompt 落库后顶替）。 */
function DrawerRecent({ onNavigate }: { onNavigate: () => void }) {
  const { t, lang } = useT();
  const { me } = useAuth();
  const utils = trpc.useUtils();
  const { search } = useLocation();
  const curThread = new URLSearchParams(search).get("thread");
  const threadsQ = trpc.threads.list.useQuery(undefined, { enabled: !!me, staleTime: 10_000 });
  const threads = (threadsQ.data ?? []).slice(0, 6);
  const [delId, setDelId] = useState<number | null>(null);
  const delM = trpc.threads.delete.useMutation({
    onSuccess: () => {
      setDelId(null);
      utils.threads.list.invalidate();
    },
  });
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
              onClick={onNavigate}
              className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-sm text-[#2F7DED] transition-colors hover:bg-[#f3f7fc]"
            >
              <span className="truncate italic">{t("home.newChatPlaceholder")}</span>
              <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[#2F7DED]" />
            </Link>
          )}
          {threads.map((th) => {
            const active = curThread === String(th.id);
            return (
              <Link
                key={th.id}
                to={`/buyer?thread=${th.id}`}
                onClick={onNavigate}
                className={`flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-sm transition-colors ${
                  active ? "bg-[#f3f7fc] text-[#101f30]" : "text-[#33475f] hover:bg-[#f3f7fc]"
                }`}
              >
                <span className="truncate">{th.title || `#${th.id}`}</span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <span className="text-[10px] text-[#9aa9bd]">
                    {new Date(th.updatedAt).toLocaleDateString(lang !== "zh" ? "en-US" : "zh-CN")}
                  </span>
                  {/* 移动端无 hover：×常驻（桌面端是 hover 显现，抽屉按 H5 稿常驻） */}
                  <button
                    type="button"
                    aria-label={t("home.threadDelTitle")}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDelId(th.id);
                    }}
                    className="flex h-5 w-5 items-center justify-center rounded text-[#9aa9bd] transition-colors hover:text-[#33475f]"
                  >
                    <svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                      <path d="M1 1l12 12M13 1 1 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    </svg>
                  </button>
                </span>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="mt-4 flex flex-col items-center gap-2 py-4">
          {/* 设计包11 素材：抽屉空态图（桌面端侧边栏空态是 SVG 盒子，按稿各自落地） */}
          <img src={emptyHistory} alt="" className="h-[120px] w-[120px]" />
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

export default function MobileDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useT();
  const { pathname } = useLocation();
  const { me } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  // 抽屉打开时锁背景滚动（遮罩盖住整屏，背景仍可惯性滚动会穿帮）
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  // Esc 关闭
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[90] lg:hidden" role="dialog" aria-modal="true" aria-label={t("home.drawerOpen")} data-testid="mobile-drawer">
      {/* 深色半透明遮罩：点击关闭 */}
      <div className="absolute inset-0 bg-[#152531]/45" onClick={onClose} aria-hidden="true" />
      {/* 左抽屉 ~70% 宽 */}
      <div className="absolute inset-y-0 left-0 flex w-[70%] max-w-xs flex-col bg-white shadow-[24px_0_64px_-16px_rgba(21,37,49,0.35)]">
        {/* 顶部：logo + 收起 */}
        <div className="flex items-center justify-between px-4 pt-4">
          <Link to="/" aria-label="SourcBuy" className="shrink-0" onClick={onClose}>
            <img src={logoHero} alt="SourcBuy AI" className="h-9 w-auto" />
          </Link>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("home.drawerClose")}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#5b7191] transition-colors hover:bg-[#eef4fb] hover:text-[#1f6dff]"
          >
            <img src={drawerCollapse} alt="" className="h-5 w-5" />
          </button>
        </div>

        {/* 主导航：复用桌面侧边栏 ITEMS 四项与 active 口径 */}
        <nav className="mt-5 flex flex-col gap-1 px-3">
          {ITEMS.map((it) => {
            const active = it.key === "sideNew" ? pathname === "/" || pathname === "/buyer" : pathname.startsWith(it.to);
            const to = it.key === "sideNew" && pathname === "/buyer" ? `/buyer?new=${Date.now()}` : it.to;
            return (
              <Link
                key={it.key}
                to={to}
                onClick={onClose}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors ${
                  active ? "bg-[#eef4fb] text-[#101f30]" : "text-[#33475f] hover:bg-[#f3f7fc]"
                }`}
              >
                <img src={it.icon} alt="" className="h-6 w-6 shrink-0" />
                <span className={`text-sm ${active ? "font-semibold" : "font-medium"}`}>{t(`home.${it.key}`)}</span>
              </Link>
            );
          })}
        </nav>

        {/* 最近会话 */}
        <div className="mt-6 flex-1 overflow-y-auto px-4">
          <DrawerRecent onNavigate={onClose} />
        </div>

        {/* 底部账号区：已登录=头像+昵称+···（点 ··· 浮 MoreMenuCard，移动端 tap 替代桌面 hover）；
            未登录=人形+登录/注册——罗总拍板：直接开 AuthModal，不跳 /login 页 */}
        <div className="relative mt-auto px-3 pb-5 pt-3">
          {moreOpen && (
            <div className="absolute bottom-full left-3 right-3 pb-2">
              <MoreMenuCard onAction={() => setMoreOpen(false)} />
            </div>
          )}
          <div className="flex items-center rounded-lg transition-colors hover:bg-[#f3f7fc]">
            {me ? (
              <Link
                to="/dashboard"
                onClick={onClose}
                className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-sm font-medium text-[#33475f]"
              >
                <img src={sbUser} alt="" className="h-6 w-6 shrink-0" />
                <span className="max-w-36 truncate">{me.displayName || me.email.split("@")[0]}</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left text-sm font-medium text-[#33475f]"
              >
                <img src={sbUser} alt="" className="h-6 w-6 shrink-0" />
                <span className="max-w-36 truncate">{t("home.sideLogin")}</span>
              </button>
            )}
            <button
              type="button"
              aria-label={t("home.sideMore")}
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((v) => !v)}
              className={`mr-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors ${
                moreOpen ? "bg-[#eef4fb]" : "hover:bg-[#eef4fb]"
              }`}
            >
              <img src={sbMore} alt="" className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>
      {/* AuthModal 自带 portal（z 更高），抽屉不关也可在其上操作；登录成功后弹窗自关 */}
      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </div>,
    document.body,
  );
}
