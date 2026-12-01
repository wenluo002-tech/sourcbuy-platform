import { Link } from "react-router";
import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { useReveal } from "@/hooks/useReveal";
import { useT } from "@/i18n";
import loadingIcon from "@/assets/radar-loading.svg";
import doneIcon from "@/assets/radar-done.svg";

type RadarItem = {
  id: number;
  title: string;
  titleEn: string | null;
  signalSource: "amazon" | "tiktok";
  signalText: string;
  signalUrl: string | null;
  signalDate: string;
  imageUrl: string | null;
  retailPriceUsd: number | null;
  factoryPriceMin: number | null;
  factoryPriceMax: number | null;
  upstreamCount: number | null;
  vettedCount: number | null;
  topSales: number | null;
  note: string | null;
  trendDirection: string | null;
  trendCheckedAt: string | null;
};

// Google Trends 五年趋势链接——买家点开自己验证，来源真实、永不依赖非官方抓取
function gtUrl(titleEn: string | null, fallback: string): string {
  return `https://trends.google.com/trends/explore?date=today%205-y&q=${encodeURIComponent(titleEn || fallback)}`;
}

const SOURCE_DOT = { amazon: "#e07b39", tiktok: "#6d28d9" } as const;

// V118 设计包第④条：初始 12 条（4列×3行），「智能加载更多」每次追加 12 条
const PAGE_SIZE = 12;

function fmtSales(n: number | null, lang: string): string | null {
  if (n == null || n <= 0) return null;
  if (lang !== "zh") {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M+`;
    if (n >= 1000) return `${Math.floor(n / 1000)}K+`;
    return `${n}`;
  }
  if (n >= 100000) return "10万+";
  if (n >= 10000) return `${(n / 10000).toFixed(1).replace(/\.0$/, "")}万+`;
  return `${n}`;
}

export function RadarCard({ it, i }: { it: RadarItem; i: number }) {
  const { lang, t } = useT();
  const dot = SOURCE_DOT[it.signalSource];
  const srcLabel = it.signalSource === "amazon" ? t("radar.sourceAmazon") : t("radar.sourceTiktok");
  const sales = fmtSales(it.topSales, lang);
  return (
    <article
      className="sb-reveal flex flex-col rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-[0_4px_20px_rgba(47,125,237,0.1)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#2F7DED] hover:shadow-[0_10px_28px_rgba(47,125,237,0.18)]"
      style={{ ["--sb-delay" as string]: `${Math.min(i, 8) * 60}ms` }}
    >
      {/* 产品代表图：上游实时搜索首图，加载失败整块隐藏（宁可没图，不摆破图）；V118 图高 230px */}
      {it.imageUrl && (
        <div className="-mx-6 -mt-6 mb-3 h-[230px] overflow-hidden rounded-t-xl border-b border-[#E2E8F0] bg-[#F6F9FE]">
          <img
            src={it.imageUrl}
            alt={it.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
            onError={(e) => {
              const wrap = e.currentTarget.parentElement;
              if (wrap) wrap.style.display = "none";
            }}
          />
        </div>
      )}

      {/* 顶行：台账序号 + 信号源 */}
      <div className="flex items-center justify-between gap-3">
        <span className="sb-index text-[11px] text-[var(--sb-ink-40)]">
          {String(i + 1).padStart(2, "0")}
        </span>
        <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--sb-ink-60)]">
          <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: dot }} />
          {srcLabel}
        </span>
      </div>

      {/* 品名 */}
      <h3 className="sb-display mt-3 line-clamp-2 min-h-[2.6em] text-base font-semibold leading-snug text-[#1B2337]">{it.title}</h3>
      {it.titleEn && lang !== "en" && (
        <p className="mt-1 line-clamp-1 text-[11px] tracking-[0.04em] text-[var(--sb-ink-40)]">{it.titleEn}</p>
      )}

      {/* 海外信号：真实出处 + 日期，可点击验证 */}
      <p className="mt-3 line-clamp-2 min-h-[2.6em] text-xs leading-relaxed text-[var(--sb-ink-60)]">
        {it.signalUrl ? (
          <a href={it.signalUrl} target="_blank" rel="noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-[#2F7DED]">
            {it.signalText}
          </a>
        ) : (
          it.signalText
        )}
      </p>

      {/* V118 设计包第④条：「Google Trends 五年趋势」标签化（14px / #2F7DED / 底 #EBF2FE）。
          趋势徽章（人工标注 涨/平/跌）保留条件渲染，没查过不显示 */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <a
          href={gtUrl(it.titleEn, it.title)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-full bg-[#EBF2FE] px-3 py-1 text-sm text-[#2F7DED] transition-colors hover:bg-[#DCE9FD]"
        >
          {t("radar.gtLink")}
        </a>
        {it.trendDirection && (
          <span
            className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${
              it.trendDirection === "rising"
                ? "bg-emerald-50 text-emerald-700"
                : it.trendDirection === "falling"
                  ? "bg-red-50 text-red-600"
                  : "bg-black/5 text-[var(--sb-ink-60)]"
            }`}
          >
            {t(`radar.trend.${it.trendDirection}`)}
            {it.trendCheckedAt ? ` · ${it.trendCheckedAt}` : ""}
          </span>
        )}
      </div>

      {/* 价格底板：两格数据区 */}
      <div className="mt-3 grid grid-cols-2 gap-x-3 rounded-lg bg-[#F6F9FE] px-3.5 py-3">
        {it.factoryPriceMin != null && it.factoryPriceMax != null ? (
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--sb-ink-40)]">{t("radar.exwBand")}</span>
            <div className="sb-num mt-1 text-[15px] font-semibold leading-none text-[#1B2337]">
              ¥{it.factoryPriceMin}–{it.factoryPriceMax}
            </div>
          </div>
        ) : (
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--sb-ink-40)]">{t("radar.exwAsk")}</span>
            <div className="mt-1 text-sm font-semibold leading-none text-[#1B2337]">{t("radar.askMe")}</div>
          </div>
        )}
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--sb-ink-40)]">
            {it.retailPriceUsd != null ? t("radar.retailRef") : t("radar.vettedRef")}
          </span>
          <div className="sb-num mt-1 text-[15px] font-semibold leading-none text-[#1B2337]">
            {it.retailPriceUsd != null ? `$${it.retailPriceUsd}` : t("radar.vettedCount", { n: it.vettedCount ?? 0 })}
          </div>
        </div>
      </div>

      {it.note && (
        <p className="mt-3 line-clamp-2 border-l-2 border-[#2F7DED]/50 pl-3 text-[11px] leading-relaxed text-[var(--sb-ink-60)]">
          <span className="font-semibold text-[#1B2337]">{t("radar.buyerNote")}</span>
          {it.note}
        </p>
      )}

      <div className="mt-auto pt-3">
        <div className="border-t border-[#E2E8F0] pt-3">
          <span className="mb-3 block text-[10px] text-[var(--sb-ink-40)]">
            {t("radar.signalLine", { date: it.signalDate })}
            {sales ? t("radar.topSalesSuffix", { n: sales }) : ""}
          </span>
          {/* V118 设计包第④条：CTA 整行 18px Bold、#2F7DED、描边 1px #C1D8FA */}
          <Link
            to={`/buyer?radar=${it.id}&prefill=${encodeURIComponent(t("radar.ctaPrefill", { title: lang !== "zh" && it.titleEn ? it.titleEn : it.title }))}`}
            className="flex h-12 items-center justify-center rounded-lg border border-[#C1D8FA] text-lg font-bold text-[#2F7DED] transition-colors duration-150 hover:bg-[#2F7DED] hover:text-white"
          >
            {t("radar.cta")}
          </Link>
        </div>
      </div>
    </article>
  );
}

export default function Radar() {
  const { t, lang } = useT();
  const q = trpc.radar.list.useQuery({ locale: lang }, { staleTime: 60_000 });
  const [filter, setFilter] = useState<"all" | "amazon" | "tiktok">("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loadingMore, setLoadingMore] = useState(false);
  const pageRef = useReveal<HTMLDivElement>();

  const items = (q.data?.items ?? []) as RadarItem[];
  const filtered = filter === "all" ? items : items.filter((x) => x.signalSource === filter);
  const shown = filtered.slice(0, visibleCount);
  const hasMore = visibleCount < filtered.length;

  const switchFilter = (k: "all" | "amazon" | "tiktok") => {
    setFilter(k);
    setVisibleCount(PAGE_SIZE);
  };

  const loadMore = () => {
    // 数据已全量在前端，短暂 loading 仅为体感反馈（设计包 icon-加载中.svg 的用途位）
    setLoadingMore(true);
    window.setTimeout(() => {
      setVisibleCount((n) => n + PAGE_SIZE);
      setLoadingMore(false);
    }, 300);
  };

  return (
    <div ref={pageRef} className="mx-auto w-full max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* V118 设计包第⑤条：标题区——✦修饰文案（#2F7DED 14px）+ 32px Bold 主标题 + #8693AB 16px 副标题。
          修饰文案按定稿「溯源工厂」，设计稿上的「原」字是 V115.1 已修过的错字回潮，不采用 */}
      <header className="sb-reveal pt-2">
        <span className="flex items-center gap-2 text-sm text-[#2F7DED]">
          <span aria-hidden="true">✦</span>
          {t("radar.eyebrowTitle")}
        </span>
        <h1 className="sb-display mt-4 text-[32px] font-bold tracking-tight text-[#1B2337]">
          {t("radar.h1")}
        </h1>
        <p className="mt-4 max-w-3xl text-base leading-relaxed text-[#8693AB]">
          {t("radar.intro")}
        </p>
      </header>

      {/* V118 设计包第③条：Tab——高44px、间距12px；选中=渐变底 #6CA7FE~#317FEE + 白字 16px Bold + 投影；
          默认=描边 #E2E8F0 + #1B2337 16px Regular */}
      <div className="sb-reveal flex flex-wrap items-center gap-3">
        {([
          ["all", t("radar.filterAll")],
          ["amazon", t("radar.filterAmazon")],
          ["tiktok", t("radar.filterTiktok")],
        ] as const).map(([k, label]) => (
          <button
            key={k}
            onClick={() => switchFilter(k)}
            className={`h-11 rounded-full px-6 text-base transition-all duration-150 ${
              filter === k
                ? "bg-gradient-to-r from-[#6CA7FE] to-[#317FEE] font-bold text-white shadow-[0_4px_4px_rgba(90,155,249,0.3)]"
                : "border border-[#E2E8F0] bg-white font-normal text-[#1B2337] hover:border-[#2F7DED]/50"
            }`}
          >
            {label}
          </button>
        ))}
        <span className="ml-auto whitespace-nowrap text-xs text-[var(--sb-ink-40)]">
          {q.isLoading ? t("radar.loading") : t("radar.countLine", { n: filtered.length })}
        </span>
      </div>

      {q.isError ? (
        <p className="sb-reveal pt-4 text-sm text-[var(--sb-ink-60)]">
          {t("radar.error")}
        </p>
      ) : (
        <>
          {/* V118 设计包第④条：1行4列、卡片间距 24px */}
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {shown.map((it, i) => (
              <RadarCard key={it.id} it={it} i={i} />
            ))}
          </div>

          {/* 智能加载更多 / 全部加载完成 */}
          {!q.isLoading && filtered.length > 0 && (
            <div className="flex justify-center pt-2">
              {hasMore ? (
                <button
                  type="button"
                  onClick={loadMore}
                  disabled={loadingMore}
                  className="flex h-11 items-center gap-2 rounded-full border border-[#C1D8FA] bg-white px-8 text-base font-bold text-[#2F7DED] transition-colors duration-150 hover:bg-[#EBF2FE] disabled:opacity-70"
                >
                  {loadingMore ? (
                    <img src={loadingIcon} alt="" className="h-5 w-5 animate-spin" />
                  ) : null}
                  {loadingMore ? t("radar.loading") : t("radar.loadMore")}
                </button>
              ) : (
                <span className="flex items-center gap-2 text-sm text-[#8693AB]">
                  <img src={doneIcon} alt="" className="h-4 w-4" />
                  {t("radar.loadedAll", { n: filtered.length })}
                </span>
              )}
            </div>
          )}
        </>
      )}

      <p className="border-t border-[#E2E8F0] pt-4 text-[11px] leading-relaxed text-[var(--sb-ink-40)]">
        {t("radar.footnote")}
      </p>
    </div>
  );
}
