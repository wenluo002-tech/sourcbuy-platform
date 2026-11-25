import { Link, useNavigate } from "react-router";
import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { useReveal } from "@/hooks/useReveal";
import { useT } from "@/i18n";
import { SCALE_CLAIM } from "@contracts/copy";
import { catLabel } from "@/i18n/categories";
import { RadarCard } from "@/pages/Radar";
import { AttachButton, PickerBlockedHint } from "@/components/AttachButton";
import { compressImageToDataURL } from "@/lib/imageCompress";
import logoMark from "@/assets/logo-mark.png";

const TIER_ORDER = ["金标", "银标", "铜标", "优选", "培育"];

// V114 五功能胶囊（设计稿落地）：首枚为推荐主入口；「AI优选」= 新采购需求入口（跳新会话，罗总拍板设计师方案）
const HERO_CHIPS = [
  { key: "chipRadar", to: "/radar" },
  { key: "chipFactories", to: "/factories" },
  { key: "chipAiPick", to: "/buyer" },
  { key: "chipCalc", to: "/calculator" },
  { key: "chipVerify", to: "/verify" },
] as const;

// 量级词：向下取整到百位（≥100）或十位（≥10）加「+」——与「7,000+」同一套口径手法，
// 真实（必超所标）但反推不出精确台账；太少（<10）不显示数字回落纯档位名
const magnitude = (n: number): string | null => {
  if (n >= 100) return `${(Math.floor(n / 100) * 100).toLocaleString("en-US")}+`;
  if (n >= 10) return `${Math.floor(n / 10) * 10}+`;
  return null;
};

export default function Home() {
  const { t, lang } = useT();
  const stats = trpc.factories.stats.useQuery(undefined, { staleTime: 60_000 });
  const catStats = trpc.factories.categoryStats.useQuery({ locale: lang }, { staleTime: 60_000 });
  const featured = trpc.factories.match.useQuery({ minScore: 90, limit: 6, locale: lang });
  const radar = trpc.radar.list.useQuery({ locale: lang }, { staleTime: 60_000 });
  const [kw, setKw] = useState("");
  const navigate = useNavigate();
  const pageRef = useReveal<HTMLDivElement>();

  const goChat = (text: string) => {
    const q = text.trim();
    navigate(q ? `/buyer?prefill=${encodeURIComponent(q)}` : "/buyer");
  };

  // 首页附件入口：图片压缩后接力给对话页；图纸/文档只带文件名（内容不入库，走 48h 人工核价通道）
  const [attachError, setAttachError] = useState<string | null>(null);
  const [attachBusy, setAttachBusy] = useState(false); // 大图压缩有耗时，必须立刻亮处理中遮罩——静默=「点了没反应」事故
  const [pickerBlocked, setPickerBlocked] = useState(false); // 选择器被 WebView 系统层拦截时亮逃生门
  function onPickAttach(f: File) {
    setPickerBlocked(false); // 文件到手=选择器没死，收掉逃生门
    // 超限必须显式告诉买家——静默 return 在演示场合就是"点了没反应"事故
    if (f.size > 20 * 1024 * 1024) { setAttachError(t("chat.imageTooLarge", { n: 20 })); return; }
    setAttachError(null);
    const isImg = f.type.startsWith("image/") || /\.hei[cf]$/i.test(f.name);
    if (!isImg) {
      sessionStorage.setItem("sb.attach", JSON.stringify({ kind: "doc", name: f.name }));
      navigate("/buyer");
      return;
    }
    setAttachBusy(true);
    compressImageToDataURL(f)
      .then((data) => {
        sessionStorage.setItem("sb.attach", JSON.stringify({ kind: "image", data }));
        navigate("/buyer");
      })
      .catch(() => {
        // HEIC 等解不了的格式：显式报错，绝不静默
        setAttachBusy(false);
        setAttachError(t("chat.imageBadFormat"));
      });
  }

  return (
    <div ref={pageRef} className="space-y-14 md:space-y-20">
      {/* 大图压缩处理中遮罩：选中照片即刻亮出，绝不静默（演示场合静默=「点了没反应」事故） */}
      {attachBusy && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/85 backdrop-blur-sm">
          <div className="flex items-center gap-3 rounded-2xl border border-[var(--sb-rule)] bg-white px-5 py-4 shadow-lg">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--sb-brand)] border-t-transparent" />
            <span className="text-sm text-[var(--sb-ink)]">{t("home.processingPhoto")}</span>
          </div>
        </div>
      )}
      {/* ===== Hero（V114 设计稿落地，2026-11-25 罗总拍板）：AI 视觉股东会演示期保留，会后收敛回编辑风 =====
          结构：品牌徽标 → 大标题 → 大圆角输入框（附件/拍照/提交功能不变）→ 副行 → 五功能胶囊 → 三信任点 → 示例/pledge
          「AI优选」= 新采购需求入口（罗总拍板设计师方案）；左图标栏不做——现有顶栏已承担全部导航，双导航并存是设计事故 */}
      <section className="sb-reveal relative overflow-hidden border-y border-[var(--sb-rule)]">
        {/* 浅蓝 AI 渐变背景：径向光斑+纵向柔光，100vw 满屏平铺 */}
        <div
          aria-hidden
          className="absolute inset-y-0 left-1/2 w-screen -translate-x-1/2"
          style={{
            background:
              "radial-gradient(52% 60% at 72% 16%, rgba(147,197,253,0.55) 0%, rgba(147,197,253,0) 70%), radial-gradient(46% 55% at 16% 80%, rgba(191,219,254,0.5) 0%, rgba(191,219,254,0) 70%), linear-gradient(180deg, #e9f3ff 0%, #f3f8ff 55%, #f8fbff 100%)",
          }}
        />
        <div className="relative mx-auto max-w-3xl px-4 py-12 text-center sm:py-16 md:py-20">
          {/* 品牌徽标区 */}
          <div className="flex items-center justify-center gap-2.5">
            <img src={logoMark} alt="SourcBuy" className="h-9 w-auto sm:h-11" />
            <span className="text-[26px] font-bold tracking-tight text-[#1d4ed8] sm:text-[30px]">
              SourcBuy <span className="text-[#f59300]">AI</span>
            </span>
          </div>
          <p className="mt-2 text-[11px] font-semibold uppercase tracking-[0.3em] text-[#3b82f6]">
            {t("home.heroBrandSub")}
          </p>

          <h1 className={`sb-display mt-6 text-[clamp(28px,6.6vw,52px)] font-bold leading-[1.18] tracking-tight text-[#0f1c2e] ${lang === "zh" ? "sm:whitespace-nowrap md:text-[44px]" : ""}`}>
            {t("home.heroTitle")}
          </h1>

          {/* 大圆角输入框：附件/拍照/提交全部保留（WebView 兼容形态不动，仅换皮肤） */}
          <form
            className="mx-auto mt-8 max-w-2xl"
            onSubmit={(e) => {
              e.preventDefault();
              goChat(kw);
            }}
          >
            <div className="flex items-stretch rounded-2xl border border-[#bfdbfe] bg-white shadow-[0_0_0_4px_rgba(147,197,253,0.18),0_18px_45px_-18px_rgba(59,130,246,0.35)]">
              <input
                value={kw}
                onChange={(e) => setKw(e.target.value)}
                placeholder={t("home.placeholder")}
                className="min-w-0 flex-1 bg-transparent px-4 py-4 text-[15px] placeholder:text-[var(--sb-ink-40)] focus-visible:outline-none"
              />
              <AttachButton
                title={t("home.attachBtn")}
                accept="image/*,application/pdf"
                className="flex shrink-0 items-center gap-1.5 border-l border-[#dbeafe] px-3.5 text-xs font-medium text-[var(--sb-ink-60)] transition-colors hover:text-[#2563eb] sm:px-4"
                onFile={onPickAttach}
                onChooserBlocked={() => setPickerBlocked(true)}
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="m10.5 4.5-4.95 4.95a2 2 0 1 0 2.83 2.83l5.3-5.3a3.5 3.5 0 1 0-4.95-4.95L4.4 6.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" transform="translate(-1 2) scale(0.92)" />
                </svg>
                <span className="hidden sm:inline">{t("home.attachBtn")}</span>
              </AttachButton>
              <AttachButton
                title={t("home.cameraBtn")}
                accept="image/*"
                capture="environment"
                className="flex shrink-0 items-center gap-1.5 border-l border-[#dbeafe] px-3.5 text-xs font-medium text-[var(--sb-ink-60)] transition-colors hover:text-[#2563eb] sm:px-4"
                onFile={onPickAttach}
                onChooserBlocked={() => setPickerBlocked(true)}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2L9 4.8A1 1 0 0 1 9.9 4.3h4.2a1 1 0 0 1 .9.5l1.5 2.2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-9Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                  <circle cx="12" cy="13" r="3.2" stroke="currentColor" strokeWidth="1.5" />
                </svg>
                <span className="hidden sm:inline">{t("home.cameraBtn")}</span>
              </AttachButton>
              <button
                type="submit"
                className="flex shrink-0 items-center gap-2 rounded-r-2xl bg-[#2563eb] px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#1d4ed8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563eb] sm:px-7"
              >
                {t("home.cta")}
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M2 8h11M9 3.5 14 8l-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>
            </div>
            {attachError && (
              <p className="mt-2 text-xs text-[#92610a]">{attachError}</p>
            )}
            {pickerBlocked && (
              <div className="mt-2 text-left">
                <PickerBlockedHint />
              </div>
            )}
          </form>

          <p className="mt-4 text-[13px] tracking-[0.08em] text-[#46618a]">
            {t("home.heroSubline")}
          </p>

          {/* 五功能胶囊：首枚实心=推荐主入口；「AI优选」跳新会话（新采购需求入口，罗总拍板） */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
            {HERO_CHIPS.map((chip, i) => (
              <Link
                key={chip.key}
                to={chip.to}
                className={
                  i === 0
                    ? "flex items-center gap-1.5 rounded-full bg-[#2563eb] px-4 py-2 text-[13px] font-semibold text-white shadow-[0_6px_18px_-6px_rgba(37,99,235,0.55)] transition hover:bg-[#1d4ed8]"
                    : "flex items-center gap-1.5 rounded-full border border-[#bfdbfe] bg-white/85 px-4 py-2 text-[13px] font-semibold text-[#2563eb] shadow-[0_4px_14px_-6px_rgba(59,130,246,0.3)] backdrop-blur transition hover:border-[#93c5fd] hover:bg-white"
                }
              >
                <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <path d="M8 0l1.8 6.2L16 8l-6.2 1.8L8 16l-1.8-6.2L0 8l6.2-1.8z" />
                </svg>
                {t(`home.${chip.key}`)}
              </Link>
            ))}
          </div>

          {/* 三信任点（现网终审口径原样保留） */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-7 gap-y-2">
            {(t("home.trustPoints") as string[]).map((pt) => (
              <span key={pt} className="flex items-center gap-2 text-[13px] text-[#46618a]">
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0 text-[#2563eb]">
                  <circle cx="8" cy="8" r="7.25" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M5 8.2 7.2 10.4 11 5.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {pt}
              </span>
            ))}
          </div>

          {/* 示例问题（现网资产保留，改居中版式） */}
          <div className="mt-8 flex flex-wrap items-baseline justify-center gap-x-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#7b93b8]">
              {t("home.tryAsking")}
            </p>
            <p className="text-[11px] text-[#7b93b8]">
              {t("home.linkHint")}
            </p>
          </div>
          <div className="mx-auto mt-1 grid max-w-2xl grid-cols-1 sm:grid-cols-2 sm:gap-x-8">
            {(t("home.examples") as string[]).map((s, i) => (
              <button
                key={s}
                onClick={() => goChat(s)}
                className="group flex items-baseline gap-2.5 border-b border-[#dbeafe] py-2.5 text-left transition-colors duration-150"
              >
                <span className="sb-index shrink-0 text-[10px] text-[#7b93b8] transition-colors duration-150 group-hover:text-[#2563eb]">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="text-[13px] text-[#46618a] transition-colors duration-150 group-hover:text-[#2563eb]">
                  {s}
                </span>
                <span className="ml-auto shrink-0 text-[11px] text-[#7b93b8] opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:text-[#2563eb] group-hover:opacity-100">
                  →
                </span>
              </button>
            ))}
          </div>

          <p className="mx-auto mt-9 max-w-2xl border-t border-[#dbeafe] pt-4 text-[11px] text-[#46618a] sm:text-xs">
            {t("home.pledge")}
          </p>
        </div>
      </section>

      {/* ===== 供应商核查入口（v96 罗总拍板：获客钩子上首页显眼位）——与 /factories 初核、正式报告同一套定位层 ===== */}
      <section className="sb-reveal">
        <Link
          to="/verify"
          className="group block rounded-2xl border border-[var(--sb-brand)]/25 bg-[var(--sb-brand-soft)] p-6 transition hover:border-[var(--sb-brand)]/50 sm:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 max-w-2xl">
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--sb-brand)]">
                {t("home.verifyKicker")}
              </span>
              <h2 className="sb-display mt-2 text-[22px] font-semibold leading-snug text-[var(--sb-ink)] sm:text-[26px]">
                {t("home.verifyTitle")}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-black/55">
                {t("home.verifyLead")}
              </p>
            </div>
            <span className="sb-pill shrink-0 bg-[var(--sb-brand)] px-5 py-2.5 text-sm font-semibold text-white group-hover:opacity-90">
              {t("home.verifyCta")}
            </span>
          </div>
        </Link>
      </section>

      {/* ===== 海外爆款雷达：需求信号 → 产能 → 出厂价带，每周更新 ===== */}
      {/* 区域框架常驻：接口失败/加载中只换内容行，不让整个区块消失 */}
      <section>
        <div className="sb-reveal sb-rule flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pt-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--sb-brand)]">
            {t("home.radarKicker")} · {t("home.radarTitle")}
          </h2>
          <Link
            to="/radar"
            className="text-sm font-medium text-[var(--sb-brand)] underline-offset-4 hover:underline"
          >
            {t("home.radarMore")}
          </Link>
        </div>
        <p className="sb-reveal mt-2 text-xs text-[var(--sb-ink-40)]">
          {t("home.radarDesc")}
        </p>
        {radar.isError ? (
          <p className="mt-6 border-t border-[var(--sb-line)] pt-5 text-sm text-[var(--sb-ink-60)]">
            {t("home.radarError")}
          </p>
        ) : (radar.data?.items?.length ?? 0) > 0 ? (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {radar.data!.items.slice(0, 6).map((it, i) => (
              <RadarCard key={it.id} it={it} i={i} />
            ))}
          </div>
        ) : (
          <p className="mt-6 border-t border-[var(--sb-line)] pt-5 text-sm text-[var(--sb-ink-40)]">
            {t("home.radarLoading")}
          </p>
        )}
      </section>

      {/* ===== 规模与分级：总数锁 7,000+（SCALE_CLAIM 单一事实源），五档亮量级词（magnitude 向下取整+「+」）不露精确计数 ===== */}
      <section>
        <div className="sb-reveal sb-rule flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pt-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--sb-brand)]">
            {t("home.statsKicker")}
          </h2>
          <span className="whitespace-nowrap text-xs text-[var(--sb-ink-40)]">{t("home.statsNote")}</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-y-7 border-t border-[var(--sb-line)] sm:grid-cols-3 lg:grid-cols-6">
          <div className="sb-reveal pt-6 sm:pt-7">
            <div className="sb-display text-[34px] leading-none tracking-tight sm:text-[40px]">
              {SCALE_CLAIM.scale}
            </div>
            <div className="mt-2.5 text-xs font-medium text-[var(--sb-ink)]">{t("home.statFactories")}</div>
            <div className="mt-1 text-[11px] leading-snug text-[var(--sb-ink-40)]">
              {t("home.statFactoriesSub")}
            </div>
          </div>
          {TIER_ORDER.map((t2, i) => {
            const mag = stats.data ? magnitude(stats.data.byTier.find((x) => x.tier === t2)?.c ?? 0) : null;
            return (
            <div key={t2} className="sb-reveal border-l border-[var(--sb-line)] pl-4 pt-6 sm:pl-5 sm:pt-7" style={{ ["--sb-delay" as string]: `${(i + 1) * 90}ms` }}>
              {mag && (
                <div className="sb-display text-[30px] leading-none tracking-tight sm:text-[34px]">{mag}</div>
              )}
              <div className={`text-xs font-medium text-[var(--sb-ink)] ${mag ? "mt-2" : "sb-display text-[22px] leading-tight tracking-tight sm:text-[24px]"}`}>
                {t(`home.tierName.${t2}`)}{t("home.tierSuffix") && ` ${t("home.tierSuffix")}`}
              </div>
              <div className="mt-1 text-[11px] leading-snug text-[var(--sb-ink-40)]">
                {t(`home.tierDesc.${t2}`)}
              </div>
            </div>
            );
          })}
        </div>
      </section>

      {/* ===== 品类覆盖：类目×独立工厂数（真实打标统计），点击直接发起 AI 寻源 ===== */}
      {!catStats.isError && (catStats.data?.byCategory?.length ?? 0) > 0 && (
      <section>
        <div className="sb-reveal sb-rule flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pt-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--sb-brand)]">
            {t("home.catKicker")} · {t("home.catTitle")}
          </h2>
          <span className="whitespace-nowrap text-xs text-[var(--sb-ink-40)]">
            {t("home.catNote")}
          </span>
        </div>
        <div className="mt-4 grid border-t border-[var(--sb-line)] sm:grid-cols-2 lg:grid-cols-3">
          {catStats.data!.byCategory.map((row, i) => {
            const max = Number(catStats.data!.byCategory[0]?.c ?? 1);
            const pct = Math.max(2, Math.round((Number(row.c) / max) * 100));
            const label = catLabel(row.category, lang);
            return (
              <button
                key={row.category}
                type="button"
                onClick={() => goChat(lang !== "zh" ? `I'm looking for factories making ${label}` : `我想找做${label}的工厂`)}
                className="sb-reveal group border-b border-[var(--sb-line)] px-1 py-4 text-left transition-colors duration-300 hover:bg-white/60 sm:px-4"
                style={{ ["--sb-delay" as string]: `${Math.min(i, 8) * 60}ms` }}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium text-[var(--sb-ink)] transition-colors duration-300 group-hover:text-[var(--sb-brand)]">{label}</span>
                  <span className="sb-display text-lg leading-none tracking-tight">{Number(row.c).toLocaleString()}</span>
                </div>
                <div className="mt-2 h-[3px] w-full bg-black/[0.07]">
                  <div className="h-full bg-[var(--sb-brand)] opacity-60 transition-all duration-500 group-hover:opacity-100" style={{ width: `${pct}%` }} />
                </div>
              </button>
            );
          })}
        </div>
      </section>
      )}

      {/* ===== 服务方式（叙事三步） ===== */}
      <section>
        <h2 className="sb-reveal sb-rule pt-3 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--sb-brand)]">
          {t("home.howKicker")} · {t("home.howTitle")}
        </h2>
        <div className="mt-4 border-t border-[var(--sb-line)]">
          {(t("home.steps") as [string, string][]).map(([title, desc], i) => (
            <div
              key={title}
              className="sb-reveal group grid gap-1.5 border-b border-[var(--sb-line)] py-5 transition-colors duration-300 hover:bg-white/60 md:grid-cols-[120px_200px_1fr] md:gap-6 md:py-7"
              style={{ ["--sb-delay" as string]: `${i * 90}ms` }}
            >
              <div className="flex items-baseline gap-3 md:contents">
                <span className="sb-index text-xs font-semibold uppercase text-[var(--sb-ink-40)] transition-colors duration-300 group-hover:text-[var(--sb-brand)]">
                  Step {i + 1}
                </span>
                <h3 className="sb-display text-[17px]">{title}</h3>
              </div>
              <p className="text-sm leading-relaxed text-[var(--sb-ink-60)]">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ===== 三不承诺 ===== */}
      <section>
        <h2 className="sb-reveal sb-rule pt-3 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--sb-brand)]">
          {t("home.promiseKicker")} · {t("home.promiseTitle")}
        </h2>
        <div className="mt-4 border-t border-[var(--sb-line)]">
          {(t("home.promises") as [string, string][]).map(([title, desc], i) => (
            <div
              key={title}
              className="sb-reveal grid gap-1.5 border-b border-[var(--sb-line)] py-5 transition-colors duration-300 hover:bg-white/60 md:grid-cols-[120px_200px_1fr] md:gap-6 md:py-7"
              style={{ ["--sb-delay" as string]: `${i * 90}ms` }}
            >
              <div className="flex items-baseline gap-3 md:contents">
                <span className="sb-index text-xs font-semibold uppercase text-[var(--sb-ink-40)]">
                  0{i + 1}
                </span>
                <h3 className="sb-display text-[17px]">{title}</h3>
              </div>
              <p className="text-sm leading-relaxed text-[var(--sb-ink-60)]">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ===== 头部工厂：台账卡——细线顶规 + 衬线厂名 + 索引号 ===== */}
      <section>
        <div className="sb-reveal sb-rule flex items-baseline justify-between pt-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--sb-brand)]">
            {t("home.topKicker")} · {t("home.topTitle")}
          </h2>
          <Link
            to="/factories"
            className="text-sm font-medium text-[var(--sb-brand)] underline-offset-4 hover:underline"
          >
            {t("home.topMore")}
          </Link>
        </div>
        <div className="mt-4 grid gap-x-6 gap-y-0 border-t border-[var(--sb-line)] sm:grid-cols-2 lg:grid-cols-3">
          {(featured.data ?? []).map((f, i) => (
            <Link
              key={f.id}
              to={`/factories/${f.id}`}
              className="sb-reveal group border-b border-[var(--sb-line)] py-4 transition-colors duration-200 hover:bg-white/60"
              style={{ ["--sb-delay" as string]: `${i * 70}ms` }}
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="sb-index text-[11px] text-[var(--sb-ink-40)]">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="sb-num shrink-0 text-xs font-semibold text-[var(--sb-brand)]">
                  {t(`home.tierName.${f.tier}`)}
                </span>
              </div>
              <h3 className="sb-display mt-1.5 line-clamp-1 text-[16px] leading-snug text-[var(--sb-ink)] [@media(hover:hover)]:group-hover:text-[var(--sb-brand)]">
                {(f as any).masked ? t("chat.maskedName", { n: String(f.id).padStart(4, "0") }) : f.name}
              </h3>
              <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--sb-ink-60)]">
                {f.reason}
              </p>
              <p className="sb-num mt-2 text-[11px] text-[var(--sb-ink-40)]">
                {f.location}
                {f.years ? ` · ${f.years}${t("home.yearSuffix")}` : ""}
              </p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
