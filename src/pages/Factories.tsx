import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { trpc } from "@/providers/trpc";
import { useT } from "@/i18n";
import { useAuth } from "@/auth";
import { SCALE_CLAIM } from "@contracts/copy";
import AuthModal from "@/components/AuthModal";
import cornerIcon from "@/assets/factory/四角形icon.svg";
import locIcon from "@/assets/factory/地区icon.svg";
import timeIcon from "@/assets/factory/时间icon.svg";
import repurchaseIcon from "@/assets/factory/复购率icon.svg";
import prevIcon from "@/assets/factory/切换页面组件-左箭头icon.svg";
import nextIcon from "@/assets/factory/切换页面组件-右箭头icon.svg";
import statFactoryOn from "@/assets/factory/icon-工厂-选中.svg";
import statFactoryOff from "@/assets/factory/icon-工厂-默认.svg";
import statGoldOn from "@/assets/factory/icon-金标-选中.svg";
import statGoldOff from "@/assets/factory/icon-金标-默认.svg";
import statSilverOn from "@/assets/factory/icon-银标-选中.svg";
import statSilverOff from "@/assets/factory/icon-银标-默认.svg";
import statBronzeOn from "@/assets/factory/icon-铜标-选中.svg";
import statBronzeOff from "@/assets/factory/icon-铜标-默认.svg";
import statPrimeOn from "@/assets/factory/icon-优选-选中.svg";
import statPrimeOff from "@/assets/factory/icon-优选-默认.svg";
import statSeedOn from "@/assets/factory/icon-培育-选中.svg";
import statSeedOff from "@/assets/factory/icon-培育-默认.svg";

const TIERS = ["金标", "银标", "铜标", "优选", "培育"];
const CERTS = [
  { v: "sgs", l: "SGS" },
  { v: "intertek", l: "Intertek" },
  { v: "tuv", l: "TÜV" },
  { v: "cti", l: "CTI" },
];
const PAGE_SIZE = 20;

// V119 设计包④条：档位图标双态（蓝底选中态用白色版，白底默认态用彩色版）
const TIER_ICONS: Record<string, { on: string; off: string }> = {
  金标: { on: statGoldOn, off: statGoldOff },
  银标: { on: statSilverOn, off: statSilverOff },
  铜标: { on: statBronzeOn, off: statBronzeOff },
  优选: { on: statPrimeOn, off: statPrimeOff },
  培育: { on: statSeedOn, off: statSeedOff },
};

// 数据卡概数：向下取整到百位加「+」（设计稿同款概数风格，精确台账数不外露）
function floorHundred(n: number): string {
  if (n >= 100) return `${Math.floor(n / 100) * 100}+`;
  return `${n}`;
}

// 档位徽章配色（设计稿卡片：金标黄底、其余档位各自浅色底，认证/牌级浅蓝底）
const TIER_BADGE: Record<string, string> = {
  金标: "bg-[#FEF6E0] text-[#B7791F]",
  银标: "bg-[#F1F5F9] text-[#64748B]",
  铜标: "bg-[#FDF0E7] text-[#C05621]",
  优选: "bg-[#EBF2FE] text-[#2F7DED]",
  培育: "bg-[#ECFDF5] text-[#059669]",
};

export default function Factories() {
  const { t, lang } = useT();
  const [params] = useSearchParams();
  // V119 设计包④条：关键词改为「搜索」按钮/回车显式触发（输入草稿 ≠ 查询条件）
  const [kwDraft, setKwDraft] = useState(params.get("keyword") ?? "");
  const [keyword, setKeyword] = useState(params.get("keyword") ?? "");
  const [tier, setTier] = useState("");
  const [cert, setCert] = useState("");
  const [page, setPage] = useState(1);

  const q = trpc.factories.list.useQuery({
    keyword: keyword || undefined,
    tier: tier || undefined,
    cert: cert || undefined,
    page,
    pageSize: PAGE_SIZE,
    locale: lang,
  });
  // V119 设计包④条：6 数据卡实时取数（五档=factories.stats 接口聚合，总数=SCALE_CLAIM 单一事实源）
  const statsQ = trpc.factories.stats.useQuery();
  const tierCount = (name: string) => statsQ.data?.byTier.find((r) => r.tier === name)?.c ?? 0;

  const totalPages = q.data ? Math.max(1, Math.ceil(q.data.total / PAGE_SIZE)) : 1;
  const applySearch = () => {
    setKeyword(kwDraft.trim());
    setPage(1);
  };
  // 与试算器同一套表单控件语言：1px 细边、圆角、焦点品牌蓝（V119 色板对齐 #E2E8F0/#2F7DED）
  const ctl =
    "h-12 rounded-lg border border-[#E2E8F0] bg-white px-4 text-base text-[#1B2337] transition-colors duration-150 placeholder:text-[#8693AB]/70 hover:border-[#C1D8FA] focus-visible:outline-2 focus-visible:outline-[#2F7DED]";

  const statCards = [
    {
      key: "",
      label: t("factories.statTotal"),
      value: SCALE_CLAIM.scale,
      icon: tier === "" ? statFactoryOn : statFactoryOff,
    },
    ...TIERS.map((name) => ({
      key: name,
      label: t(`home.tierName.${name}`),
      value: statsQ.data ? floorHundred(tierCount(name)) : "…",
      icon: tier === name ? TIER_ICONS[name].on : TIER_ICONS[name].off,
    })),
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* 标题区（V119 设计包③条：左对齐 四角形icon+修饰文案 + 32px 大标题 + 副标题） */}
      <div>
        <p className="flex items-center gap-1.5 text-sm font-medium text-[#2F7DED]">
          <img src={cornerIcon} alt="" className="h-4 w-4" />
          {t("factories.eyebrow")}
        </p>
        <h1 className="mt-3 text-[32px] font-bold text-[#1B2337]">{t("factories.h1")}</h1>
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-[#8693AB]">{t("factories.sub")}</p>
      </div>

      {/* 搜索筛选区（V119 设计包④条：搜索框+认证下拉+搜索按钮横排；地区并入关键词，档位改由数据卡筛选） */}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <input
          value={kwDraft}
          onChange={(e) => setKwDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") applySearch();
          }}
          placeholder={t("factories.searchPh")}
          className={ctl + " min-w-56 flex-1"}
        />
        <select
          value={cert}
          onChange={(e) => {
            setCert(e.target.value);
            setPage(1);
          }}
          className={ctl + " cursor-pointer pr-8"}
        >
          <option value="">{t("factories.allCerts")}</option>
          {CERTS.map((c) => (
            <option key={c.v} value={c.v}>
              {c.l}
            </option>
          ))}
        </select>
        <button
          onClick={applySearch}
          className="h-12 shrink-0 rounded-lg bg-gradient-to-r from-[#6CA7FE] to-[#317FEE] px-8 text-base font-bold text-white shadow-[0_4px_4px_rgba(90,155,249,0.3)] transition-opacity hover:opacity-90"
        >
          {t("factories.searchBtn")}
        </button>
      </div>

      {/* 6 数据卡（V119 设计包④条：选中态蓝底渐变白字 / 默认态白底蓝字；点击=按档位筛选，总数卡=清档位） */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {statCards.map((c) => {
          const active = tier === c.key;
          return (
            <button
              key={c.key || "__all"}
              onClick={() => {
                setTier(c.key);
                setPage(1);
              }}
              className={`flex flex-col items-start gap-2 rounded-xl border border-[#E2E8F0] p-4 text-left shadow-[0_4px_4px_rgba(47,125,237,0.2)] transition-all duration-150 hover:-translate-y-0.5 ${
                active ? "bg-gradient-to-r from-[#6CA8FE] to-[#317FEE]" : "bg-white hover:border-[#C1D8FA]"
              }`}
            >
              <span className={`sb-num text-2xl font-bold ${active ? "text-white" : "text-[#2F7DED]"}`}>{c.value}</span>
              <span className={`flex items-center gap-1.5 text-sm ${active ? "text-white" : "text-[#2F7DED]"}`}>
                <img src={c.icon} alt="" className="h-4 w-4" />
                {c.label}
              </span>
            </button>
          );
        })}
      </div>

      <TempCheck ctl={ctl} />

      {/* 规模口径锁 SCALE_CLAIM 单一事实源；无任何筛选时亮规模口径词，有筛选时亮精确命中数——内部台账总量永不外露。
          V117.3 修复：原实现用「total≥阈值」判断，库总量口径（纯工厂去重 9,576）低于阈值时精确台账数直接泄漏前台。
          V119 设计稿：该行右对齐置于列表上方 */}
      <p className="mt-6 text-right text-sm text-[#8693AB]">
        {q.isLoading
          ? t("factories.loading")
          : t("factories.totalLine", {
              n: !keyword && !tier && !cert ? SCALE_CLAIM.scale : (q.data?.total ?? 0),
            })}
      </p>

      {!q.isLoading && q.data?.total === 0 && (
        <div className="mt-4 rounded-xl border border-dashed border-[#C1D8FA] bg-white p-8 text-center">
          <p className="font-medium text-[#1B2337]">{t("factories.emptyTitle")}</p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#8693AB]">
            {t("factories.emptyBody")}
          </p>
          <button
            onClick={() => { setKwDraft(""); setKeyword(""); setTier(""); setCert(""); setPage(1); }}
            className="mt-5 rounded-lg border border-[#C1D8FA] px-5 py-2 text-sm font-medium text-[#2F7DED] hover:bg-[#EBF2FE]"
          >
            {t("factories.emptyReset")}
          </button>
        </div>
      )}

      <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {(q.data?.rows ?? []).map((f) => (
          // V119 设计包⑥条：整卡不再套 Link（收藏按钮规划期内会回来，避免 a 套 button）；主按钮独占整行跳转档案
          <div
            key={f.id}
            className="group flex flex-col rounded-xl border border-[#E2E8F0] bg-white shadow-[0_4px_20px_rgba(47,125,237,0.1)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#2F7DED] hover:shadow-[0_10px_28px_rgba(47,125,237,0.18)]"
          >
            {/* 一厂一张代表图（2026-11-25 罗总拍板）：懒加载+失败整区隐藏，无图工厂不掉布局；走代理 token 不露上游身份 */}
            {f.mainImage && (
              <div className="overflow-hidden rounded-t-xl">
                <img
                  src={f.mainImage}
                  alt={(f as any).masked ? t("chat.maskedName", { n: String(f.id).padStart(4, "0") }) : f.name}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.currentTarget.parentElement as HTMLDivElement | null)?.style.setProperty("display", "none");
                  }}
                  className="h-[200px] w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                />
              </div>
            )}
            <div className="flex flex-1 flex-col p-5">
              <h3 className="line-clamp-1 text-base font-bold text-[#1B2337]">
                {(f as any).masked ? t("chat.maskedName", { n: String(f.id).padStart(4, "0") }) : f.name}
              </h3>
              {(f as any).masked && (
                <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[#8693AB]">
                  <svg className="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                  {t("factories.maskedHint")}
                </p>
              )}
              <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
                {f.tier && (
                  <span className={`rounded px-2 py-0.5 ${TIER_BADGE[f.tier] ?? "bg-black/[0.05] text-black/60"}`}>
                    {t(`home.tierName.${f.tier}`)}
                  </span>
                )}
                {f.isSuper && (
                  <span className="rounded bg-[#EBF2FE] px-2 py-0.5 text-[#2F7DED]">{t("factories.superFactory")}</span>
                )}
                {f.medal && f.medal !== "无牌工厂" && (
                  <span className="rounded bg-[#EBF2FE] px-2 py-0.5 text-[#2F7DED]">
                    {t(`home.medalName.${f.medal}${f.medalLevel ?? ""}`)}
                  </span>
                )}
              </div>
              {/* 属性行（V119 设计包⑥条+补充icon包：地区/年限/复购率前各挂对应 icon） */}
              <div className="sb-num mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#1B2337]/70">
                {f.location && (
                  <span className="flex items-center gap-1">
                    <img src={locIcon} alt="" className="h-4 w-4" />
                    {f.location}
                  </span>
                )}
                {f.years != null && Number(f.years) > 0 && (
                  <span className="flex items-center gap-1">
                    <img src={timeIcon} alt="" className="h-4 w-4" />
                    {Number(f.years)}{t("factories.yearsSuffix")}
                  </span>
                )}
                {f.repurchaseRate != null && Number(f.repurchaseRate) > 0 && (
                  <span className="flex items-center gap-1">
                    <img src={repurchaseIcon} alt="" className="h-4 w-4" />
                    {t("factories.repurchase", { n: Number(f.repurchaseRate) })}
                  </span>
                )}
              </div>
              {/* 主按钮（V119 设计包⑥条：查看工厂档案 #2F7DED 蓝底 16px 白字；收藏次按钮罗总拍板拆出，等落点再补） */}
              <Link
                to={`/factories/${f.id}`}
                className="mt-4 flex h-12 items-center justify-center rounded-lg bg-[#2F7DED] text-base text-white transition-opacity hover:opacity-90"
              >
                {t("factories.viewProfile")}
              </Link>
            </div>
          </div>
        ))}
      </div>

      {q.data && q.data.total > 0 && (
        <Pagination page={page} totalPages={totalPages} onGo={(p) => setPage(Math.min(Math.max(1, p), totalPages))} />
      )}
    </div>
  );
}

/** V119 设计包分页器：共 N 页 + 页码（首尾+当前±1，中间省略）+ 前往跳页 */
function Pagination({ page, totalPages, onGo }: { page: number; totalPages: number; onGo: (p: number) => void }) {
  const { t } = useT();
  const [jump, setJump] = useState("");
  const pages: (number | "…")[] = [];
  const push = (v: number | "…") => {
    if (pages[pages.length - 1] !== v) pages.push(v);
  };
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= 1) push(p);
    else push("…");
  }
  const numBtn =
    "flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 text-sm transition-colors duration-150";
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 pt-8">
      <span className="mr-1 text-sm text-[#8693AB]">{t("factories.pageTotal", { n: totalPages })}</span>
      <button
        disabled={page <= 1}
        onClick={() => onGo(page - 1)}
        aria-label={t("factories.prev")}
        className={numBtn + " border-[#E2E8F0] bg-white hover:border-[#C1D8FA] disabled:opacity-40"}
      >
        <img src={prevIcon} alt="" className="h-4 w-4" />
      </button>
      {pages.map((p, i) =>
        p === "…" ? (
          <span key={`e${i}`} className="px-1 text-sm text-[#8693AB]">
            …
          </span>
        ) : (
          <button
            key={p}
            onClick={() => onGo(p)}
            className={
              numBtn +
              (p === page
                ? " border-[#317FEE] bg-gradient-to-r from-[#6CA8FE] to-[#317FEE] font-bold text-white"
                : " border-[#E2E8F0] bg-white text-[#1B2337] hover:border-[#C1D8FA]")
            }
          >
            {p}
          </button>
        ),
      )}
      <button
        disabled={page >= totalPages}
        onClick={() => onGo(page + 1)}
        aria-label={t("factories.next")}
        className={numBtn + " border-[#E2E8F0] bg-white hover:border-[#C1D8FA] disabled:opacity-40"}
      >
        <img src={nextIcon} alt="" className="h-4 w-4" />
      </button>
      <span className="ml-1 flex items-center gap-1.5 text-sm text-[#8693AB]">
        {t("factories.pageGoto")}
        <input
          value={jump}
          onChange={(e) => setJump(e.target.value.replace(/[^0-9]/g, ""))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && jump) {
              onGo(Number(jump));
              setJump("");
            }
          }}
          className="h-9 w-16 rounded-lg border border-[#E2E8F0] bg-white text-center text-sm text-[#1B2337] focus-visible:outline-2 focus-visible:outline-[#2F7DED]"
        />
        {t("factories.pageGotoSuffix")}
      </span>
    </div>
  );
}

/** 临时查厂（v66）：库外工厂实时核查。结果绝不写入严选库——大字标注，分数公式全公开。
 *  V119 设计包⑤条：未登录按钮置灰可点（弹 AuthModal 原地登录，不再跳页）；登录态渐变激活；
 *  「下载核查报告」子区块两列（左说明右按钮）。 */
function TempCheck({ ctl }: { ctl: string }) {
  const { t } = useT();
  const { me } = useAuth();
  const [name, setName] = useState("");
  const [authOpen, setAuthOpen] = useState(false);
  const m = trpc.factories.tempCheck.useMutation();
  const r = m.data;

  const factRow = (label: string, value: string | null) => (
    <div key={label} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="shrink-0 text-black/45">{label}</span>
      <span className="text-right font-medium text-black/80">{value ?? t("factories.tempMissing")}</span>
    </div>
  );

  return (
    <div className="mt-6 rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-[0_4px_20px_rgba(47,125,237,0.1)]">
      <h2 className="text-lg font-bold text-[#1B2337]">{t("factories.tempTitle")}</h2>
      <p className="mt-2 text-sm leading-relaxed text-[#8693AB]">{t("factories.tempDesc")}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("factories.tempPh")}
          className={ctl + " min-w-64 flex-1"}
          onKeyDown={(e) => {
            if (e.key === "Enter" && me && name.trim().length >= 4 && !m.isPending) m.mutate({ name: name.trim() });
          }}
        />
        {me ? (
          <button
            disabled={name.trim().length < 4 || m.isPending}
            onClick={() => m.mutate({ name: name.trim() })}
            className="h-12 shrink-0 rounded-lg bg-gradient-to-r from-[#6CA7FE] to-[#317FEE] px-8 text-base font-bold text-white shadow-[0_4px_4px_rgba(90,155,249,0.3)] transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {m.isPending ? t("factories.tempChecking") : t("factories.tempBtn")}
          </button>
        ) : (
          // 置灰不是死按钮：可点，原地弹登录框（V119 改良，核查本就是登录墙内免费功能，注册买家每日 5 次）
          <button
            onClick={() => setAuthOpen(true)}
            className="h-12 shrink-0 cursor-pointer rounded-lg bg-[#EBEFF5] px-8 text-base text-[#8693AB] transition-colors hover:bg-[#E2E8F0]"
          >
            {t("factories.tempLogin")}
          </button>
        )}
      </div>

      {/* 下载核查报告（P4 收口：初核只是免费快筛，正式核查报告带编号+PDF——未登录也可点，落地 /verify 引导注册领报告） */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#EBF2FE] px-5 py-4">
        <div className="min-w-0">
          <p className="text-sm font-bold text-[#1B2337]">{t("factories.reportBlockTitle")}</p>
          <p className="mt-1 text-xs leading-relaxed text-[#8693AB]">{t("factories.reportCtaLine")}</p>
        </div>
        <Link
          to="/verify"
          className="flex h-11 shrink-0 items-center rounded-lg bg-gradient-to-r from-[#6CA7FE] to-[#317FEE] px-6 text-sm font-bold text-white shadow-[0_4px_4px_rgba(90,155,249,0.3)] transition-opacity hover:opacity-90"
        >
          {t("factories.reportCtaBtn")}
        </Link>
      </div>

      {m.isError && (
        <p className="mt-3 text-sm text-[var(--sb-warn)]">{t("factories.tempUpstream")}</p>
      )}

      {r && !r.ok && (
        <p className="mt-3 text-sm text-[var(--sb-warn)]">
          {r.reason === "daily_cap"
            ? t("factories.tempDailyCap")
            : r.reason === "fuse"
              ? t("factories.tempFuse")
              : r.reason === "invalid"
                ? t("factories.tempPh")
                : t("factories.tempUpstream")}
        </p>
      )}

      {r?.ok && (
        <div className="mt-4 rounded-lg border border-black/10">
          {/* 大字免责横幅：非严选库正式评分 */}
          <div className="rounded-t-lg bg-[var(--sb-warn)]/10 px-4 py-2.5 text-xs font-semibold text-[var(--sb-warn)]">
            {t("factories.tempBanner")}
            {r.report.cached && <span className="ml-2 font-normal text-black/45">· {t("factories.tempCached")}</span>}
          </div>

          {r.report.status === "not_found" && (
            <p className="px-4 py-4 text-sm leading-relaxed text-black/60">{t("factories.tempNotFound")}</p>
          )}
          {r.report.status === "mismatch" && (
            <p className="px-4 py-4 text-sm leading-relaxed text-black/60">
              {t("factories.tempMismatch", { title: r.report.matchedTitle ?? "?" })}
            </p>
          )}

          {r.report.status === "ok" && r.report.vettedFactory && (
            <Link
              to={`/factories/${r.report.vettedFactory.id}`}
              className="flex items-center justify-between gap-3 border-b border-black/[0.06] bg-[var(--sb-brand-soft)] px-4 py-3 text-sm transition-colors hover:bg-[var(--sb-brand-soft)]/70"
            >
              <span className="font-medium text-[var(--sb-brand)]">{t("factories.tempVetted")}</span>
              <span className="shrink-0 text-xs font-semibold text-[var(--sb-brand)]">{t("factories.tempVettedCta")} →</span>
            </Link>
          )}

          {r.report.status === "ok" && (
            <div className="grid gap-5 px-4 py-4 sm:grid-cols-2">
              {/* 左：事实 */}
              <div>
                <p className="mb-1 text-sm font-semibold">{r.report.matchedTitle}</p>
                <div className="divide-y divide-black/[0.06]">
                  {factRow(t("factories.tempFactYears"), r.report.facts.years != null ? `${r.report.facts.years}${t("factories.tempYearsSuffix")}` : null)}
                  {factRow(t("factories.tempFactRegion"), r.report.facts.region)}
                  {factRow(t("factories.tempFactLevel"), r.report.facts.level)}
                  {factRow(t("factories.tempFactMode"), r.report.facts.productionType)}
                  {factRow(t("factories.tempFactEmp"), r.report.facts.employeeCount != null ? `${r.report.facts.employeeCount}${t("factories.tempEmpSuffix")}` : null)}
                  {factRow(t("factories.tempFactArea"), r.report.facts.areaSqm != null ? `${r.report.facts.areaSqm}${t("factories.tempAreaSuffix")}` : null)}
                  {factRow(t("factories.tempFactCert"), r.report.facts.cert)}
                  {factRow(t("factories.tempFactCustom"), r.report.facts.customService == null ? null : r.report.facts.customService ? t("factories.tempYes") : t("factories.tempNo"))}
                  {factRow(t("factories.tempFactQc"), r.report.facts.qualityControl)}
                  {factRow(t("factories.tempFactCredit"), r.report.facts.creditCode)}
                  {factRow(t("factories.tempFactHome"), r.report.facts.home)}
                </div>
              </div>
              {/* 右：初核分 + 拆解 */}
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-xs text-black/45">{t("factories.tempScoreLabel")}</span>
                  <span className="sb-num text-3xl font-bold text-[var(--sb-warn)]">{r.report.score}</span>
                  <span className="text-xs text-black/35">/ 100</span>
                </div>
                <p className="mb-2 mt-3 text-xs font-medium text-black/45">{t("factories.tempBreakdown")}</p>
                <div className="space-y-2">
                  {r.report.breakdown.map((b) => (
                    <div key={b.key}>
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="text-black/60">
                          {t(`factories.tempBd${b.key[0].toUpperCase()}${b.key.slice(1)}`)}
                          <span className="ml-1 text-black/35">({b.fact || t("factories.tempMissing")})</span>
                        </span>
                        <span className="sb-num shrink-0 font-medium text-black/70">
                          {b.points}/{b.max}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-black/[0.06]">
                        <div
                          className="h-1.5 rounded-full bg-[var(--sb-brand)]"
                          style={{ width: `${(b.points / b.max) * 100}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}
