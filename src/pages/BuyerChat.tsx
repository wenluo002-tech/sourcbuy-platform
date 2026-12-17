import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { trpc } from "@/providers/trpc";
import { SCORING_FORMULA } from "@contracts/scoring";
import { FX_SETTLEMENT } from "@contracts/fx";
import type { OfferReason } from "@contracts/offer";
import { useT } from "@/i18n";
import { unitLabel } from "@/lib/unit";
import { getAnonId, useAuth } from "@/auth";
import { AttachButton, PickerBlockedHint } from "@/components/AttachButton";
import ProductDrawer from "@/components/ProductDrawer";
import { SourcingProgressCard } from "@/components/SourcingProgressCard";
import { compressImageToDataURL } from "@/lib/imageCompress";
// V120 AI 对话页设计包资产（包③④切图入库）
// V126（罗总 12-02）：渐变背景图下线，页面底改纯色 #F3F8FC
// V130（罗总 12-02）：输入区四图标全平台统一为一套（白底圆角描边 #EBEFF5 + 图形 #8693AB）
import iconUploadFile from "@/assets/chat/upload-file.svg";
import iconUploadImage from "@/assets/chat/upload-image.svg";
import iconCamera from "@/assets/chat/camera.svg";
import iconMic from "@/assets/chat/mic.svg";
import iconAiPick from "@/assets/chat/AI优选icon.svg";
import iconFactoriesLib from "@/assets/chat/严选工厂库icon.svg";
import iconHot from "@/assets/chat/全球爆款icon.svg";
import iconLock from "@/assets/chat/锁头icon.svg";
import iconLocation from "@/assets/chat/地区icon.svg";
import iconTime from "@/assets/chat/时间icon.svg";
import iconFactoryAttr from "@/assets/chat/工厂icon.svg";
import iconReplyRate from "@/assets/chat/询盘回复率icon.svg";
// 档位徽章复用工厂库页同款默认态 icon（V119 资产）
import iconTierGold from "@/assets/factory/icon-金标-默认.svg";
import iconTierSilver from "@/assets/factory/icon-银标-默认.svg";
import iconTierBronze from "@/assets/factory/icon-铜标-默认.svg";
import iconTierPrime from "@/assets/factory/icon-优选-默认.svg";
import iconTierGrow from "@/assets/factory/icon-培育-默认.svg";

// 档位徽章 icon 映射（与工厂库页同源）
const TIER_ICON: Record<string, string> = {
  金标: iconTierGold, 银标: iconTierSilver, 铜标: iconTierBronze, 优选: iconTierPrime, 培育: iconTierGrow,
};

interface MatchedFactory {
  id: number;
  name: string;
  tier: string | null;
  score: number | null;
  years: number | null;
  location: string | null;
  cert: string | null;
  repurchaseRate: number | null;
  // V120 设计包：工厂大卡属性行 + 在册在售横卡
  areaSqm?: number | null;
  replyRate?: number | null;
  topOffers?: { offerId: string; title: string; image: string | null; price: number | null; sales: number }[] | null;
  reason: string;
  productImages: string[];
  tags: string[];
  subScores: Record<string, number | null> | null;
  matchBasis?: "productLinked" | "direct" | "bucket"; // productLinked=严选库在册且有这款在售货（最硬）；direct=名称/评语/标签含这类产品词；bucket=仅大类高分厂，未核实做这款
  linkedOffer?: { offerId: string; title: string; price: number; sales: number } | null;
  categoryRank: { category: string; rank: number; total: number } | null;
  evidence: string[];
}

interface LinkedProduct {
  offer: {
    offerId: string;
    title: string;
    categoryName: string | null;
    unit: string | null;
    images: string[];
    priceTiers: { minQty: number; price: number }[];
    shopName: string | null;
    shopUrl: string | null;
    amountOnSale: number | null;
  };
  factory: {
    id: number;
    name: string;
    tier: string | null;
    score: string | null;
  } | null;
}

interface SearchProduct {
  offerId: string;
  title: string;
  image: string | null;
  price: number;
  promotionPrice: number | null;
  sales: number;
  reason?: OfferReason | null; // V145 推荐理由（规则拼装结构化 code+参数）
}

interface LinkRef {
  platform: string;
  title: string | null;
  image: string | null;
  priceText: string | null;
  url: string;
  source: "page" | "slug" | null;
  fetchFailed: boolean;
}

/* V111 主推标注（后端单一事实源）：前端大卡推荐理由 chips 与 QA 断言用 */
interface TopPickData {
  id: number;
  linked: boolean; // 最硬证据=严选厂在卖这款
  exactProduct: boolean;
  tier: string | null; // 档位定性，不抛分数（CO-001 口径）
  years: number | null;
  location: string | null;
}

interface Turn {
  role: "user" | "assistant";
  content: string;
  imageUrl?: string;
  factories?: MatchedFactory[];
  topPick?: TopPickData | null; // V111 主推标注
  product?: LinkedProduct | null;
  products?: SearchProduct[];
  linkRef?: LinkRef | null;
  quantity?: string | null;
  echoIntent?: EchoIntent | null; // 「我理解的需求」来源行的展示值（product/quantity/destination/region/budgetNote）
  intentSources?: IntentSourcesData | null;
  followUp?: FollowUpCardData | null;
  followUpDone?: string | null; // 已提交/已跳过后的摘要（卡片变一行灰字）
  confirm?: ConfirmCardData | null; // CO-005-1 路径 B：需求确认卡（缺数量时先确认再开跑）
  confirmDone?: string | null;
  echoChips?: EchoChipsData | null; // CO-005-1 路径 A：答卡顶「我理解的需求」可点改 chips
  echoDone?: string | null;
  manualQuote?: boolean; // 建材工业桶：费率估算不适用，卡片换"人工核价"提示
  sourcingRequestId?: number | null; // 本轮触发的探源单（P0+P1）：挂步骤条卡
  processKw?: string; // V120 设计包⑤：寻源类回合答卡顶挂「已完成…搜索分析」六步折叠卡（仅本轮实时会话，回放不补）
}

/* 补充问题卡（追问卡优化版：多题同卡一次提交 + 跳过直寻，非阻塞——结果已先出） */
interface FollowUpQuestion {
  key: string;
  label: string;
  why: string; // "为什么问这个"——老采购口吻
  options: string[];
}
interface FollowUpCardData {
  questions: FollowUpQuestion[];
}

/* CO-005-1 需求确认卡（决策单 SB-D-2026-11-24-01，罗总拍板 v2 路径分治）：
   路径 B=缺数量先出卡确认再开跑；路径 A=信息齐全直接开跑、答卡顶挂 echoChips 可点改 */
interface ConfirmCardData {
  product: string | null;
  destination: string | null;
  budgetNote: string | null;
  region: string | null;
  custom: boolean | null;
}
interface EchoChipsData {
  product: string | null;
  quantity: number | null;
  destination: string | null;
}

/* 字段级来源标注（四态）：AI 推断的必须亮明身份，缺的不猜 */
interface SourceNoteData {
  source: "user" | "ai" | "derived" | "unknown";
  confidence: number | null;
  note: { zh: string; en: string };
}
interface IntentSourcesData {
  product: SourceNoteData;
  quantity: SourceNoteData;
  destination: SourceNoteData;
  budget: SourceNoteData;
  region: SourceNoteData;
}

/* 「我理解的需求」来源行：逐字段亮明 你说的 / AI推断；unknown 不显示（缺失项由追问卡负责） */
interface EchoIntent {
  product: string | null;
  quantity: number | null;
  destination?: string | null;
  region?: string | null;
  budgetNote?: string | null;
}
function IntentEcho({ sources, intent }: { sources: IntentSourcesData; intent?: EchoIntent | null }) {
  const { t, lang } = useT();
  const items: { label: string; value: string; n: SourceNoteData }[] = [];
  const push = (label: string, value: string | number | null, n: SourceNoteData) => {
    if (value == null || n.source === "unknown") return;
    items.push({ label, value: String(value), n });
  };
  push(t("chat.echoProduct"), intent?.product ?? null, sources.product);
  push(t("chat.echoQty"), intent?.quantity ?? null, sources.quantity);
  push(t("chat.echoDest"), intent?.destination ?? null, sources.destination);
  push(t("chat.echoRegion"), intent?.region ?? null, sources.region);
  push(t("chat.echoBudget"), intent?.budgetNote?.replace(/^(预算|目标价|budget[:：]?\s*)/i, "") ?? null, sources.budget);
  if (!items.length) return null;
  return (
    <div className="max-w-[94%] flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-[var(--sb-ink-40)]">
      <span className="font-semibold uppercase tracking-[0.14em]">{t("chat.echoTitle")}</span>
      {items.map((it, i) => (
        <span key={i} className="inline-flex items-center gap-1">
          <span className="text-[var(--sb-ink-60)]">{it.label} {it.value}</span>
          <span
            title={lang !== "zh" ? it.n.note.en : it.n.note.zh}
            className={
              it.n.source === "user"
                ? "rounded-full border border-[var(--sb-line)] px-1.5 py-px text-[9px] text-[var(--sb-ink-40)]"
                : "rounded-full border border-amber-300/70 bg-amber-50 px-1.5 py-px text-[9px] font-medium text-amber-700"
            }
          >
            {it.n.source === "user" ? t("chat.srcUser") : `${t("chat.srcAi")}${it.n.confidence != null ? ` ${Math.round(it.n.confidence * 100)}%` : ""}`}
          </span>
        </span>
      ))}
    </div>
  );
}

/* 补充问题卡：多题同卡、chips 只选不发、选完一次提交；常驻"跳过，直接寻源"。非阻塞——结果已先出 */
function FollowUpCard({
  card,
  doneSummary,
  onSubmit,
  onSkip,
}: {
  card: FollowUpCardData;
  doneSummary?: string | null;
  onSubmit: (msg: string, doneSummary: string) => void;
  onSkip: () => void;
}) {
  const [sel, setSel] = useState<Record<string, string>>({});
  const { t } = useT();
  if (doneSummary) {
    return (
      <div className="max-w-[94%] text-[11px] text-[var(--sb-ink-40)]">
        {doneSummary}
      </div>
    );
  }
  const toggle = (k: string, o: string) =>
    setSel((prev) => {
      const n = { ...prev };
      if (n[k] === o) delete n[k];
      else n[k] = o;
      return n;
    });
  const picked = Object.keys(sel).length;
  const submit = () => {
    const parts = card.questions
      .filter((q) => sel[q.key])
      .map((q) => `${t(`chat.followKey.${q.key}`) ?? q.label}:${sel[q.key]}`);
    const summary = parts.join(" · ");
    onSubmit(`[补充] ${parts.join("；")}`, `${t("chat.followAddedPrefix")}${summary}`);
  };
  return (
    <div data-testid="followup-card" className="max-w-[94%] rounded-xl border border-[var(--sb-line)] bg-[var(--sb-paper)] p-4">
      <div className="text-[13px] font-semibold text-[var(--sb-ink)]">
        {t("chat.followTitle")}<span className="ml-1.5 font-normal text-[var(--sb-ink-40)]">{t("chat.followHint")}</span>
      </div>
      {card.questions.map((q) => (
        <div key={q.key} className="mt-3">
          <div className="text-[13px] font-medium text-[var(--sb-ink)]">{q.label}</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {q.options.map((o) => {
              const on = sel[q.key] === o;
              return (
                <button
                  key={o}
                  type="button"
                  onClick={() => toggle(q.key, o)}
                  className={`rounded-full border px-3 py-1 text-[12px] transition-colors ${
                    on
                      ? "border-[var(--sb-brand)] bg-[var(--sb-brand)] text-white"
                      : "border-[var(--sb-line)] bg-white text-[var(--sb-ink)] hover:border-[var(--sb-brand)]/50"
                  }`}
                >
                  {o}
                </button>
              );
            })}
          </div>
          <div className="mt-1 text-[11px] leading-relaxed text-[var(--sb-ink-40)]">{q.why}</div>
        </div>
      ))}
      <div className="mt-3.5 flex flex-wrap items-center gap-2.5 border-t border-[var(--sb-line)] pt-3">
        <button
          type="button"
          disabled={!picked}
          onClick={submit}
          className="rounded-lg bg-[var(--sb-brand)] px-4 py-1.5 text-[12.5px] font-medium text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
        >
          {t("chat.followSubmit")}{picked ? t("chat.followSubmitPicked", { n: picked }) : ""}
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="rounded-lg border border-[var(--sb-line)] bg-white px-4 py-1.5 text-[12.5px] text-[var(--sb-ink-60,#666)] transition-colors hover:border-[var(--sb-brand)]/50"
        >
          {t("chat.followSkip")}
        </button>
      </div>
    </div>
  );
}

/* CO-005-1 路径 B 需求确认卡：听懂的部分摆 chips（只读），缺的只问数量一个，点「没错，开跑」才搜。
   不选数量直接点开跑也行（按出厂价先答）——确认不是拦路，是老采购接单前的复述习惯 */
function ConfirmCard({
  card,
  doneSummary,
  originalText,
  onGo,
}: {
  card: ConfirmCardData;
  doneSummary?: string | null;
  originalText: string;
  onGo: (msg: string, doneSummary: string) => void;
}) {
  const [sel, setSel] = useState<string | null>(null);
  const { t } = useT();
  if (doneSummary) {
    return <div className="max-w-[94%] text-[11px] text-[var(--sb-ink-40)]">{doneSummary}</div>;
  }
  const qtyOpts = [t("chat.confirmQtyOpt1"), t("chat.confirmQtyOpt2"), t("chat.confirmQtyOpt3"), t("chat.confirmQtyOpt4")];
  const heard: { icon: string; label: string; value: string }[] = [];
  if (card.product) heard.push({ icon: "🏷", label: t("chat.chipProduct"), value: card.product });
  if (card.destination) heard.push({ icon: "🌍", label: t("chat.chipDest"), value: card.destination });
  if (card.budgetNote) heard.push({ icon: "💰", label: t("chat.chipBudget"), value: card.budgetNote });
  if (card.region) heard.push({ icon: "🏭", label: t("chat.chipRegion"), value: card.region });
  if (card.custom) heard.push({ icon: "✎", label: t("chat.chipCustom"), value: t("chat.customYes") });
  const orig = originalText.slice(0, 120);
  const go = () => {
    if (sel) {
      onGo(t("chat.confirmMsgQty", { qty: sel, orig }), `${t("chat.confirmDonePrefix")}${card.product ?? ""} · ${sel}`);
    } else {
      onGo(t("chat.confirmMsgSkip", { orig }), t("chat.confirmDoneSkip"));
    }
  };
  return (
    <div data-testid="confirm-card" className="max-w-[94%] rounded-xl border border-[var(--sb-line)] bg-[var(--sb-paper)] p-4">
      <div className="text-[13px] leading-relaxed text-[var(--sb-ink)]">{t("chat.confirmIntro")}</div>
      {heard.length > 0 && (
        <div className="mt-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--sb-ink-40)]">{t("chat.confirmHeard")}</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {heard.map((h, i) => (
              <span key={i} className="inline-flex items-center gap-1 rounded-full border border-[var(--sb-line)] bg-white px-2.5 py-1 text-[12px] text-[var(--sb-ink)]">
                <span aria-hidden>{h.icon}</span>
                <span className="text-[var(--sb-ink-40)]">{h.label}</span>
                <span className="font-medium">{h.value}</span>
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="mt-3">
        <div className="text-[13px] font-medium text-[var(--sb-ink)]">{t("chat.confirmQtyLabel")}</div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {qtyOpts.map((o) => {
            const on = sel === o;
            return (
              <button
                key={o}
                type="button"
                onClick={() => setSel(on ? null : o)}
                className={`rounded-full border px-3 py-1.5 text-[12.5px] transition-colors ${
                  on
                    ? "border-[var(--sb-brand)] bg-[var(--sb-brand)] text-white"
                    : "border-[var(--sb-line)] bg-white text-[var(--sb-ink)] hover:border-[var(--sb-brand)]/50"
                }`}
              >
                {o}
              </button>
            );
          })}
        </div>
        <div className="mt-1 text-[11px] leading-relaxed text-[var(--sb-ink-40)]">{t("chat.confirmQtyWhy")}</div>
      </div>
      <div className="mt-3.5 flex flex-wrap items-center gap-2.5 border-t border-[var(--sb-line)] pt-3">
        <button
          type="button"
          onClick={go}
          className="rounded-lg bg-[var(--sb-brand)] px-4 py-1.5 text-[12.5px] font-medium text-white transition-opacity hover:opacity-90"
        >
          {t("chat.confirmGo")}
        </button>
        <span className="text-[11px] text-[var(--sb-ink-40)]">{t("chat.confirmHint")}</span>
      </div>
    </div>
  );
}

/* CO-005-1 路径 A 答卡顶 chips：信息齐全直接开跑，顶部挂「按这个找的」——
   数量/目的地点一下就能改，改即重跑；复述确认的价值保留、零阻塞 */
function EchoChipsBar({
  chips,
  doneSummary,
  originalText,
  onEdit,
}: {
  chips: EchoChipsData;
  doneSummary?: string | null;
  originalText: string;
  onEdit: (msg: string, doneSummary: string) => void;
}) {
  const [mode, setMode] = useState<"qty" | "dest" | null>(null);
  const { t } = useT();
  if (doneSummary) {
    return <div className="max-w-[94%] text-[11px] text-[var(--sb-ink-40)]">{doneSummary}</div>;
  }
  const orig = originalText.slice(0, 120);
  const qtyOpts = [t("chat.confirmQtyOpt1"), t("chat.confirmQtyOpt2"), t("chat.confirmQtyOpt3"), t("chat.confirmQtyOpt4")];
  const destOpts = [t("chat.chipsDestOpt1"), t("chat.chipsDestOpt2"), t("chat.chipsDestOpt3"), t("chat.chipsDestOpt4"), t("chat.chipsDestOpt5"), t("chat.chipsDestOpt6")];
  const chipCls =
    "inline-flex items-center gap-1 rounded-full border border-[var(--sb-line)] bg-white px-2.5 py-1 text-[12px] text-[var(--sb-ink)] transition-colors hover:border-[var(--sb-brand)]/60";
  return (
    <div className="max-w-[94%]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--sb-ink-40)]">{t("chat.chipsTitle")}</span>
        {chips.product && (
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--sb-line)] bg-[var(--sb-paper)] px-2.5 py-1 text-[12px] text-[var(--sb-ink)]">
            🏷 <span className="font-medium">{chips.product}</span>
          </span>
        )}
        {chips.quantity != null && (
          <button type="button" onClick={() => setMode(mode === "qty" ? null : "qty")} className={chipCls}>
            🔢 <span className="font-medium">{chips.quantity}</span>
          </button>
        )}
        <button type="button" onClick={() => setMode(mode === "dest" ? null : "dest")} className={chipCls}>
          🌍 {chips.destination ? <span className="font-medium">{chips.destination}</span> : <span className="text-[var(--sb-brand)]">{t("chat.chipsDestEmpty")}</span>}
        </button>
      </div>
      {mode === "qty" && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {qtyOpts.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => onEdit(t("chat.chipsMsgQty", { qty: o, orig }), `${t("chat.chipsDone")}${o}`)}
              className="rounded-full border border-[var(--sb-line)] bg-white px-3 py-1.5 text-[12.5px] text-[var(--sb-ink)] transition-colors hover:border-[var(--sb-brand)]/60"
            >
              {o}
            </button>
          ))}
        </div>
      )}
      {mode === "dest" && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {destOpts.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => onEdit(t("chat.chipsMsgDest", { dest: o, orig }), `${t("chat.chipsDone")}${o}`)}
              className="rounded-full border border-[var(--sb-line)] bg-white px-3 py-1.5 text-[12.5px] text-[var(--sb-ink)] transition-colors hover:border-[var(--sb-brand)]/60"
            >
              {o}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* 外链识别卡：买家贴的亚马逊/TikTok 等链接，系统读到的真实信息（读不到就明说） */
function LinkRefCard({ link }: { link: LinkRef }) {
  const { t } = useT();
  return (
    <div className="flex max-w-[94%] items-center gap-3 rounded-xl border border-[var(--sb-line)] bg-[var(--sb-paper)] px-3.5 py-2.5">
      {link.image ? (
        <img
          src={link.image}
          alt=""
          referrerPolicy="no-referrer"
          className="h-11 w-11 shrink-0 rounded-lg border border-[var(--sb-line)] bg-white object-cover"
          onError={(e) => (e.currentTarget.style.display = "none")}
        />
      ) : (
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--sb-line)] bg-white text-base">🔗</span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--sb-ink-40)]">
          {link.fetchFailed ? `${link.platform} · ${t("chat.linkOpenFail")}` : `${link.platform} · ${t("chat.linkRecognized")}${link.source === "slug" ? t("chat.linkFromSlug") : ""}`}
        </p>
        <p className="mt-0.5 truncate text-[13px] font-medium text-[var(--sb-ink)]">
          {link.title ?? t("chat.linkNoTitle")}
        </p>
      </div>
      {link.priceText && (
        <span className="shrink-0 text-[13px] font-semibold tabular-nums text-[var(--sb-brand)]">{link.priceText}</span>
      )}
    </div>
  );
}

/* V120 设计包⑤：AI 思考过程可视化——搜索中六步卡（顶部状态文案+蓝色 spinner，卡内六步逐步点亮）。
   诚实口径沿用旧 SourcingStatus：阶段点亮是过程陈述（时间驱动），不虚构接口状态；
   六步语义对齐后端真实管线（解析需求→定策略→匹配货源与厂→核验资质→价值风险→成案推荐）。 */
const PROC_DELAYS = [500, 1400, 2500, 3800, 5300];

/* V138（罗总 12-04 图3-5）：六步大卡只在「真跑」轮播——缺数量的确认卡轮只是理解需求，
   播完整流程=承诺与执行脱节（确认前播一遍、开跑又播一遍的观感根因）。
   判定=消息里有没有数量（数字+量词）；确认卡/补充卡回发的方括号消息=已确认的真跑轮，恒播大卡。
   预判只驱动 loading 皮肤，不影响后端行为；误排放行（播了大卡出确认卡=现状），误收安静（轻量动画出真结果）。 */
const QTY_RE = /\d[\d,，.]*\s*(?:件|个|条|台|套|双|瓶|只|箱|批|pcs?|pieces?|units?|sets?|pairs?|boxes?|cartons?)/i;

/* V138（罗总 12-04 图1-2）：买家点名「找工厂」的回合，结果区默认亮「严选工厂库」tab 而不是 AI优选商品墙 */
const FACTORY_SEEK_RE = /工厂|厂家|厂商|生产商|制造商|源头厂|验厂|factor(?:y|ies)|manufactur|supplier|f[áa]brica|usine|ქარხ/i;

function ProcessStepList({ lit, done }: { lit: number; done?: boolean }) {
  const { t } = useT();
  const steps = t("chat.procSteps") as { label: string; desc: string }[];
  return (
    <div className="rounded-xl bg-white/85 p-6 shadow-[0_4px_16px_rgba(47,125,237,0.08)] backdrop-blur-sm">
      <ul>
        {steps.map((s, i) => {
          const isDone = done || i < lit;
          const isCurrent = !done && i === lit;
          return (
            <li key={s.label} className="relative flex gap-3 pb-5 last:pb-0">
              {/* 步骤间竖向虚线（1px dashed #2F7DED，未到处淡色） */}
              {i < steps.length - 1 && (
                <span
                  aria-hidden
                  className={`absolute left-[7px] top-5 h-[calc(100%-16px)] border-l border-dashed ${isDone ? "border-[#2F7DED]" : "border-[#D6E4F8]"}`}
                />
              )}
              {isDone ? (
                <span className="z-10 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#2F7DED]">
                  <svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden>
                    <path d="m1.5 5.2 2.4 2.4 4.6-4.8" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              ) : isCurrent ? (
                <span className="z-10 h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-[#2F7DED] border-t-transparent" />
              ) : (
                <span className="z-10 h-4 w-4 shrink-0 rounded-full border-2 border-[#D6E4F8] bg-white" />
              )}
              <div className="-mt-0.5 min-w-0">
                <p className={`text-[15px] font-bold leading-snug ${isDone || isCurrent ? "text-[#1B2337]" : "text-[#8693AB]"}`}>{s.label}</p>
                <p className="mt-0.5 text-[13px] leading-snug text-[#8693AB]">{s.desc}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SourcingStatus() {
  const [lit, setLit] = useState(0);
  const { t } = useT();
  useEffect(() => {
    const timers = PROC_DELAYS.map((ms, i) => window.setTimeout(() => setLit(i + 1), ms));
    return () => timers.forEach((x) => window.clearTimeout(x));
  }, []);
  return (
    <div className="space-y-3" data-testid="sourcing-process">
      <div className="flex items-center gap-2 leading-none">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#2F7DED] border-t-transparent" />
        <span className="text-sm font-medium text-[#1B2337]">{t("chat.procTitle")}</span>
      </div>
      <ProcessStepList lit={Math.min(lit, 5)} />
    </div>
  );
}

/* V125「思考过程」折叠面板（罗总 12-02 拍板）：参考 ChatGPT o1 / DeepSeek 思考过程交互——
   默认折叠（「▸ 已完成 6 步采购分析（点击展开）」），置于结果气泡正上方，第一视觉焦点留给结果；
   展开为轻量时间轴（小点+小字+弱色），不做重 ✅ 清单。仅本轮实时会话挂（回放回合不补演）。
   证据链口径：六步描述从本轮真实结果字段（工厂产地/年限/复购、在售货源数、价格带、主推档位）
   拼装——有数据才动态，缺数据回落静态模板，绝不编。 */
function ProcessDoneCard({ turn }: { turn: Turn }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const steps = t("chat.procSteps") as { label: string; desc: string }[];
  // 证据链拼装：每一步的 desc 优先用本轮结构化结果，拿不到的回落静态模板
  const fs = turn.factories ?? [];
  const ev: (string | null)[] = steps.map(() => null);
  // ① 理解需求：意图抽取的真实字段
  const want = [turn.echoIntent?.product, turn.quantity ?? (turn.echoIntent?.quantity != null ? String(turn.echoIntent.quantity) : null), turn.echoIntent?.destination, turn.echoIntent?.region]
    .filter(Boolean) as string[];
  if (want.length) ev[0] = t("chat.procEvNeed", { what: want.join(" · ") });
  // ③ 匹配货源与厂：产地去重 + 家数 + 有这款在售记录的厂数（最硬证据，有才说）
  if (fs.length) {
    const locs = [...new Set(fs.map((f) => f.location).filter(Boolean) as string[])].slice(0, 3);
    const linkedN = fs.filter((f) => f.matchBasis === "productLinked").length;
    ev[2] = t("chat.procEvMatch", {
      n: fs.length,
      locs: locs.length ? locs.join(" / ") : t("chat.procEvLocsFallback"),
      linked: linkedN > 0 ? t("chat.procEvMatchLinked", { k: linkedN }) : "",
      offers: turn.products?.length ? t("chat.procEvMatchOffers", { m: turn.products.length }) : "",
    });
    // ④ 资质核验：年限区间 + 最高复购率（只报真实存在的维度）
    const years = fs.map((f) => f.years).filter((y): y is number => y != null && y > 0);
    const reps = fs.map((f) => f.repurchaseRate).filter((r): r is number => r != null && r > 0);
    const bits: string[] = [];
    if (years.length) bits.push(t("chat.procEvYears", { min: Math.min(...years), max: Math.max(...years) }));
    if (reps.length) bits.push(t("chat.procEvRep", { v: Math.max(...reps) }));
    if (bits.length) ev[3] = t("chat.procEvVerify", { n: fs.length, details: bits.join(" · ") });
  }
  // ⑤ 价值与风险：真实价格带下限（主推大卡阶梯价优先，商品墙兜底）
  const tierPrices = turn.product?.offer.priceTiers.map((p) => p.price).filter((n) => n > 0) ?? [];
  const offerPrices = (turn.products ?? []).map((p) => p.promotionPrice ?? p.price).filter((n) => n > 0);
  const minPrice = [...tierPrices, ...offerPrices].reduce<number | null>((a, b) => (a == null || b < a ? b : a), null);
  if (minPrice != null) ev[4] = t("chat.procEvValue", { p: minPrice });
  // ⑥ 成案推荐：主推档位定性（不抛分数）。topPick.tier 是后端本地化标签（en=Silver 等），
  // 工厂卡 tier 是中文枚举——两种形态都解析，兜死键不吐
  const topTierRaw = turn.topPick?.tier ?? fs[0]?.tier ?? null;
  const TIER_ENUMS = ["金标", "银标", "铜标", "优选", "培育"];
  const tierText = (() => {
    if (!topTierRaw) return null;
    const directKey = `home.tierName.${topTierRaw}`;
    const direct = t(directKey);
    if (direct !== directKey) return direct;
    for (const e of TIER_ENUMS) {
      if (t(`home.tierName.${e}`) === topTierRaw) return t(`home.tierName.${e}`);
    }
    return topTierRaw;
  })();
  if (tierText) ev[5] = t("chat.procEvFinal", { tier: tierText });

  return (
    <div className="max-w-[94%]" data-testid="process-done">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-1.5 text-left text-[13px] font-medium text-[#8693AB] transition-colors hover:text-[#2F7DED]"
      >
        <svg
          width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden
          className={`shrink-0 transition-transform duration-150 ${open ? "rotate-90" : ""}`}
        >
          <path d="m4 2.5 4 3.5-4 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>{t("chat.procDoneShort", { n: steps.length })}</span>
        <span className="text-[11px] text-[#B4C0D4]">{open ? t("chat.procCollapse") : t("chat.procExpand")}</span>
      </button>
      {open && (
        <ol className="mt-2 space-y-2 border-l border-[#D6E4F8] pl-3.5">
          {steps.map((s, i) => (
            <li key={s.label} className="relative">
              <span aria-hidden className="absolute -left-[17.5px] top-[7px] h-[5px] w-[5px] rounded-full bg-[#A8C7F5]" />
              <p className="text-[12px] font-medium leading-snug text-[#5b7191]">{s.label}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-[#8693AB]">{ev[i] ?? s.desc}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}


/* 轻交互等待态（V106 图1，罗总拍板）：寒暄/报称呼不播四步流程卡——UI 不表演不存在的过程 */
function ThinkingLite() {
  const { t } = useT();
  return (
    <div className="flex items-center gap-2 leading-none">
      <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--sb-ink-40)]">
        AI Buyer
      </span>
      <span className="text-[11px] font-medium text-[var(--sb-brand)]">{t("chat.aiBuyerTag")}</span>
      <span className="text-[10px] text-[var(--sb-ink-40)]">{t("chat.thinking")}</span>
      <span className="sb-dot-live h-1.5 w-1.5 rounded-full bg-[var(--sb-brand)]" />
    </div>
  );
}

const REF_RATE = FX_SETTLEMENT; // 与到手价引擎一致的结汇汇率（牌价 − 0.3，见 contracts/fx.ts）

function fmtSales(n: number, lang: string = "zh"): string {
  if (lang !== "zh") return n.toLocaleString("en-US");
  if (n >= 10000) return `${(n / 10000).toFixed(1).replace(/\.0$/, "")} 万`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")} 千`;
  return String(n);
}

/* V145：推荐理由 code → 六语言文案（结构化参数拼装；档位走 home.tierName 枚举映射与工厂卡同口径）。
   linked 徽章=「档位 · 年限」拼接，两个字段都缺时回落无徽章版，绝不拼出「——老厂直供」的空头话术 */
function reasonText(r: OfferReason, t: (k: string, p?: Record<string, unknown>) => string, lang: string): string {
  switch (r.code) {
    case "linked": {
      const badge = [r.tier ? t(`home.tierName.${r.tier}`) : null, r.years ? t("chat.yearsShort", { n: r.years }) : null]
        .filter(Boolean)
        .join(" · ");
      return badge ? t("chat.reasonLinked", { badge }) : t("chat.reasonLinkedBare");
    }
    case "topSales":
      return t("chat.reasonTopSales", { n: fmtSales(r.sales ?? 0, lang) });
    case "belowMedian":
      return t("chat.reasonBelowMedian", { n: r.price ?? 0 });
    case "promo":
      return t("chat.reasonPromo", { n: r.promoPrice ?? 0 });
    case "hot":
      return t("chat.reasonHot");
    default:
      return t("chat.reasonOnSale");
  }
}

/* V120 设计包⑥：AI优选 2×4 平铺商品卡——图 / 标题 / 出厂价（¥ 主展示，与 ProductCard 同口径）/
   销量（offer_pool 自有采集真实值，没有就不显示）+ 详情 / 算到手价双按钮。
   口径变更报备：V106「种草位不抛价格」被本设计包覆盖（罗总已审设计稿并拍板施工），价格显示与
   答卡主推大卡同一口径（¥ 出厂价起，不折算误导）；算到手价接力 /calculator?price= 试算。
   详情仍走右侧抽屉（不离开会话），onOpen 由 BuyerChat 注入。 */
function ProductStrip({
  products,
  manualQuote,
  onOpen,
}: {
  products: SearchProduct[];
  quantity?: string | null;
  manualQuote?: boolean;
  onOpen: (offerId: string) => void;
}) {
  const { t, lang } = useT();
  return (
    <div data-testid="product-strip">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {products.map((p) => {
          const price = p.promotionPrice ?? p.price;
          return (
            <div
              key={p.offerId}
              className="group flex flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white transition-shadow hover:shadow-[0_2px_8px_rgba(11,11,11,0.06)]"
            >
              <button type="button" onClick={() => onOpen(p.offerId)} className="block w-full text-left">
                {p.image ? (
                  <img
                    src={p.image}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                    className="aspect-square w-full object-cover"
                  />
                ) : (
                  <div className="aspect-square w-full bg-[var(--sb-paper)]" />
                )}
              </button>
              <div className="flex flex-1 flex-col p-3">
                <button type="button" onClick={() => onOpen(p.offerId)} className="block w-full text-left">
                  <p className="line-clamp-1 text-sm font-medium leading-snug text-[#1B2337] [@media(hover:hover)]:group-hover:text-[#2F7DED]">
                    {p.title}
                  </p>
                </button>
                <div className="mt-1.5 flex items-baseline gap-2">
                  {price > 0 && (
                    <span className="text-base font-bold tracking-tight text-[#1B2337]">
                      {t("chat.exwFrom", { n: price })}
                    </span>
                  )}
                  <span className="ml-auto text-[11px] text-[#8693AB]">
                    {p.sales > 0 ? t("chat.sold", { n: fmtSales(p.sales, lang) }) : t("chat.onSale")}
                  </span>
                </div>
                {/* V145（罗总拍板：规则拼装顶回 LLM）：推荐理由行——每条指回真实字段，把数据翻译成买家利益点 */}
                {p.reason && (
                  <p data-testid="offer-reason" className="mt-1 flex items-start gap-1 text-[11px] leading-snug text-[#2F7DED]">
                    <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true" className="mt-0.5 shrink-0">
                      <circle cx="7" cy="7" r="6" stroke="currentColor" strokeWidth="1.4" />
                      <path d="m4.4 7.2 1.8 1.8 3.4-3.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span className="line-clamp-2">{reasonText(p.reason, t, lang)}</span>
                  </p>
                )}
                {manualQuote && (
                  // 建材工业桶：不抛价格≠不留核价方式说明——人工核价 48h 是服务承诺不是价格
                  <p className="mt-1 text-[10px] leading-snug text-[#8693AB]">
                    {t("chat.manualQuoteLine")}
                  </p>
                )}
                <div className="mt-auto grid grid-cols-2 gap-2 pt-2.5">
                  <button
                    type="button"
                    onClick={() => onOpen(p.offerId)}
                    className="rounded-lg border border-[#E2E8F0] py-1.5 text-[13px] font-medium text-[#1B2337] transition-colors hover:border-[#C1D8FA] hover:text-[#2F7DED]"
                  >
                    {t("chat.details")}
                  </button>
                  {price > 0 ? (
                    <Link
                      to={`/calculator?price=${price}`}
                      className="rounded-lg border border-[#C1D8FA] py-1.5 text-center text-[13px] font-medium text-[#2F7DED] transition-colors hover:bg-[#EBF2FE]"
                    >
                      {t("chat.calcLink")}
                    </Link>
                  ) : (
                    <span className="rounded-lg border border-[#E2E8F0] py-1.5 text-center text-[13px] text-[#8693AB]">
                      {t("chat.calcLink")}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* V120 设计包④⑤：结果区三胶囊分段控制器——「严选工厂库 / 全球热销 / AI优选」。
   胶囊规格：选中=渐变 #6CA7FE~#317FEE + 投影 rgba(90,155,249,0.3) + 16px Bold 白；
   默认=白底 + 1px #E2E8F0 + 16px #1B2337。全球热销一期置灰（等数据接入排产，罗总拍板）——
   置灰可见但不可点，title 亮「即将上线」，不摆假死按钮。默认选中=AI优选（延续 V117 行为口径）。
   每个回合各自独立 tab 状态。 */
function ResultTabs({ offers, factories, defaultTab = "offers" }: { offers: React.ReactNode; factories: React.ReactNode; defaultTab?: "factories" | "offers" }) {
  const { t } = useT();
  // V138：默认 tab 跟买家意图走（点名找工厂→默认亮工厂库）；每回合独立状态，挂载后买家手自切不受影响
  const [tab, setTab] = useState<"factories" | "offers">(defaultTab);
  const pill = (active: boolean) =>
    active
      ? "rounded-full bg-gradient-to-r from-[#6CA7FE] to-[#317FEE] px-5 py-2 text-base font-bold text-white shadow-[0_4px_4px_rgba(90,155,249,0.3)] transition-all duration-150"
      : "rounded-full border border-[#E2E8F0] bg-white px-5 py-2 text-base text-[#1B2337] transition-all duration-150 hover:border-[#C1D8FA] active:scale-95";
  return (
    <div data-testid="result-tabs">
      <div className="mb-4 flex flex-wrap items-center gap-2.5" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "factories"} onClick={() => setTab("factories")} className={pill(tab === "factories")}>
          {t("home.chipFactories")}
        </button>
        {/* 全球热销：一期置灰占位（罗总拍板），数据接入排产后点亮 */}
        <button
          type="button"
          role="tab"
          aria-disabled="true"
          disabled
          title={t("chat.tabHotSoon")}
          className="flex cursor-not-allowed items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-[#F5F7FA] px-5 py-2 text-base text-[#8693AB]"
        >
          <img src={iconHot} alt="" className="h-4 w-4 opacity-40 grayscale" />
          {t("home.chipHot")}
        </button>
        <button type="button" role="tab" aria-selected={tab === "offers"} onClick={() => setTab("offers")} className={pill(tab === "offers")}>
          {t("chat.tabOffers")}
        </button>
      </div>
      {/* 区块标题带 icon（设计稿：严选工厂库=库徽章 / AI优选=AI 徽章） */}
      <div className="mb-3 flex items-center gap-2">
        <img src={tab === "factories" ? iconFactoriesLib : iconAiPick} alt="" className="h-6 w-6" />
        <h3 className="text-lg font-bold text-[#1B2337]">{tab === "factories" ? t("home.chipFactories") : t("chat.tabOffers")}</h3>
      </div>
      <div role="tabpanel">{tab === "offers" ? offers : factories}</div>
    </div>
  );
}

/* V120 设计包（包④参考图 3.3b/3.3c）：严选工厂库大卡重排——
   标题行（厂名+tier 徽章 icon+锁 hint）→ 在册在售商品三横卡（topOffers，linkedOffer 优先置顶）→
   属性行 icon 化（所在地区/诚信年限/厂房面积/询盘回复率，有才显示绝不凑数）→
   「SourcBuy 推荐理由」浅蓝条。功能元素全保留：primary 主推 chips、bucketNote、
   证据 details、底部链接行。备选/逃生口复用同款。 */
function FactoryCardItem({
  f,
  primary,
  topPick,
}: {
  f: MatchedFactory;
  primary?: boolean;
  topPick?: TopPickData | null;
}) {
  const { t, lang } = useT();
  // 横卡数据：linkedOffer（以货带厂=这款货就在这家，最硬证据）优先置顶；topOffers（在册在售 top3）补足；
  // 都没有时回落 productImages 实拍图条。MOQ 池里没有就不显示（不编数据）。
  const miniOffers: { offerId: string; title: string; image: string | null; price: number | null; sales: number }[] = [];
  if (f.linkedOffer) miniOffers.push({ offerId: f.linkedOffer.offerId, title: f.linkedOffer.title, image: null, price: f.linkedOffer.price, sales: f.linkedOffer.sales });
  for (const o of f.topOffers ?? []) {
    if (miniOffers.length >= 3) break;
    if (!miniOffers.some((x) => x.offerId === o.offerId)) miniOffers.push(o);
  }
  const attrs: { icon: string; label: string; value: string }[] = [];
  if (f.location) attrs.push({ icon: iconLocation, label: t("chat.attrLocation"), value: f.location });
  if (f.years) attrs.push({ icon: iconTime, label: t("chat.attrYears"), value: `${f.years} ${t("chat.yearUnit")}` });
  if (f.areaSqm) attrs.push({ icon: iconFactoryAttr, label: t("chat.attrArea"), value: `${f.areaSqm.toLocaleString()} ㎡` });
  if (f.replyRate) attrs.push({ icon: iconReplyRate, label: t("chat.attrReply"), value: `${f.replyRate}%` });
  return (
    <div
      className={
        primary
          ? "rounded-xl border-2 border-[var(--sb-brand)] bg-white p-4 transition-shadow hover:shadow-[0_2px_8px_rgba(11,11,11,0.06)]"
          : "rounded-xl border border-[#E2E8F0] bg-white p-4 transition-shadow hover:shadow-[0_2px_8px_rgba(11,11,11,0.06)]"
      }
    >
      {primary && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <span className="rounded bg-[var(--sb-brand)] px-1.5 py-0.5 text-xs font-bold text-white">
            {t("chat.topPick")}
          </span>
          {topPick?.linked && (
            <span className="rounded-full bg-[#fdf6e3] px-2 py-0.5 text-[10px] font-medium text-[#92610a] ring-1 ring-[#e9d5a1]">
              {t("chat.topReasonLinked")}
            </span>
          )}
          {topPick?.tier && (
            <span className="rounded-full border border-[var(--sb-line)] px-2 py-0.5 text-[10px] text-[var(--sb-ink-60)]">{topPick.tier}</span>
          )}
          {topPick?.years ? (
            <span className="rounded-full border border-[var(--sb-line)] px-2 py-0.5 text-[10px] text-[var(--sb-ink-60)]">
              {topPick.years}
              {t("chat.yearsSuffix")}
            </span>
          ) : null}
        </div>
      )}
      {/* 标题行：厂名 + tier 徽章（带 icon，工厂库页同款）+ 未解锁锁 hint */}
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to={`/factories/${f.id}`}
          className="text-base font-bold text-[#1B2337] transition-colors hover:text-[#2F7DED]"
        >
          {/* 未解锁代号按界面语言显示（后端 mask 固定中文模板，外语界面这里换 i18n 版） */}
          {(f as any).masked ? t("chat.maskedName", { n: String(f.id).padStart(4, "0") }) : f.name}
        </Link>
        {/* 裸分不外露（v101 口径合规）：亮档位徽章 */}
        {f.tier && (
          <span className="flex shrink-0 items-center gap-1 rounded bg-[var(--sb-brand-soft)] px-1.5 py-0.5 text-xs font-semibold text-[var(--sb-brand)]">
            {TIER_ICON[f.tier] && <img src={TIER_ICON[f.tier]} alt="" className="h-3.5 w-3.5" />}
            {t(`home.tierName.${f.tier}`)}
          </span>
        )}
        {(f as any).masked && (
          <span className="flex items-center gap-1 text-[11px] text-[#8693AB]">
            <img src={iconLock} alt="" className="h-3.5 w-3.5" />
            {t("chat.unlockFull")}
          </span>
        )}
      </div>

      {/* 在册在售商品横卡（设计稿三横卡）：图/标题/出厂价起/已售；链接直达商品页 */}
      {miniOffers.length > 0 ? (
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {miniOffers.map((o) => (
            <Link
              key={o.offerId}
              to={`/products/${o.offerId}`}
              className="flex gap-2.5 rounded-lg border border-[#EEF2F7] bg-[#FAFBFD] p-2.5 transition-colors hover:border-[#C1D8FA]"
            >
              {o.image ? (
                <img
                  src={o.image}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={(e) => { e.currentTarget.style.display = "none"; }}
                  className="h-14 w-14 shrink-0 rounded-md border border-[#EEF2F7] object-cover"
                />
              ) : null}
              <span className="min-w-0">
                <span className="line-clamp-1 block text-xs leading-snug text-[#33475f]">{o.title}</span>
                {o.price != null && o.price > 0 && (
                  <span className="mt-1 block text-sm font-bold text-[#1B2337]">{t("chat.exwFrom", { n: o.price })}</span>
                )}
                {o.sales > 0 && (
                  <span className="mt-0.5 block text-[10px] text-[#8693AB]">{t("chat.sold", { n: fmtSales(o.sales, lang) })}</span>
                )}
              </span>
            </Link>
          ))}
        </div>
      ) : (
        f.productImages && f.productImages.length > 0 && (
          <div className="mt-3 flex gap-1.5">
            {f.productImages.map((src, j) => (
              <img
                key={j}
                src={src}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={(e) => { e.currentTarget.style.display = "none"; }}
                className="h-16 w-16 rounded-lg border border-[var(--sb-line)] object-cover"
              />
            ))}
          </div>
        )
      )}

      {/* 属性行（设计稿：四属性 icon 化横排，有才显示绝不凑数） */}
      {attrs.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5">
          {attrs.map((a) => (
            <span key={a.label} className="flex items-center gap-1.5 text-xs text-[#33475f]">
              <img src={a.icon} alt="" className="h-4 w-4 shrink-0" />
              <span className="text-[#8693AB]">{a.label}：</span>
              {a.value}
            </span>
          ))}
        </div>
      )}

      {/* 「SourcBuy 推荐理由」浅蓝条（设计稿）：reason 由结构化字段生成，出口已过品牌清洗 */}
      {f.reason && (
        <p className="mt-3 rounded-lg bg-[#EBF2FE] px-3 py-2.5 text-xs leading-relaxed text-[#33475f]">
          <span className="font-semibold text-[#2F7DED]">{t("chat.reasonTitle")}：</span>
          {f.reason === "严选库在册 · 有这款在售货" ? t("chat.shopVettedShort") || f.reason : f.reason}
        </p>
      )}
      {f.categoryRank && (
        <p className="mt-2 text-xs font-semibold text-[var(--sb-brand)]">
          {t("chat.rankLine", { cat: f.categoryRank.category, rank: f.categoryRank.rank, total: f.categoryRank.total })}
        </p>
      )}
      {f.matchBasis === "bucket" && (
        <p className="mt-2 text-xs font-medium text-[#b45309]">
          {t("chat.bucketNote")}
        </p>
      )}
      {f.evidence.length > 0 && (
        <details className="mt-2.5 text-xs">
          <summary className="cursor-pointer select-none font-medium text-[var(--sb-brand)] underline-offset-4 hover:underline">
            {t("chat.whyRecommend", { n: f.evidence.length })}
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-4 leading-relaxed text-[var(--sb-ink-60)]">
            {f.evidence.map((e, j) => (
              <li key={j}>{e}</li>
            ))}
          </ul>
          {f.subScores && (
            <div className="mt-2.5 space-y-1">
              {SCORING_FORMULA.dimensions.map((d) => {
                const v = f.subScores?.[d.key];
                if (v == null) return null;
                return (
                  <div key={d.key} className="flex items-center gap-1.5">
                    <span className="w-14 shrink-0 text-[10px] text-[var(--sb-ink-40)]">
                      {t(`chat.scoreDim.${d.key}`)}
                    </span>
                    <div className="h-1.5 flex-1 rounded-full bg-[var(--sb-paper)]">
                      <div
                        className="h-1.5 rounded-full bg-[var(--sb-brand)]/70"
                        style={{ width: `${Math.min(100, v)}%` }}
                      />
                    </div>
                    <span className="w-7 shrink-0 text-right text-[10px] text-[var(--sb-ink-40)]">
                      {v}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </details>
      )}
      <div className="mt-3 flex items-center gap-3 border-t border-[var(--sb-line)] pt-2.5">
        {f.matchBasis === "productLinked" && f.linkedOffer && (
          <Link
            to={`/products/${f.linkedOffer.offerId}`}
            className="text-xs font-semibold text-[var(--sb-brand)] underline-offset-4 hover:underline"
          >
            {t("chat.viewProduct")}
          </Link>
        )}
        <Link
          to={`/factories/${f.id}`}
          className="text-xs font-medium text-[var(--sb-ink-60)] underline-offset-4 hover:text-[var(--sb-brand)] hover:underline"
        >
          {t("chat.factoryProfile")}
        </Link>
        <Link
          to="/calculator"
          className="text-xs font-semibold text-[var(--sb-brand)] underline-offset-4 hover:underline"
        >
          {t("chat.calcLink")}
        </Link>
      </div>
    </div>
  );
}

/* 商品卡：产品优先 —— 图/标题/在售信号 + 出厂价主展示 + 阶梯档 + 工厂背书 + 到手价入口 */
function ProductCard({
  product,
  quantity,
  manualQuote,
  onOpen,
}: {
  product: LinkedProduct;
  quantity?: string | null;
  manualQuote?: boolean;
  onOpen: (offerId: string) => void;
}) {
  const offer = product.offer;
  const qty = Math.max(0, parseInt(quantity ?? "", 10) || 0);
  const { t, lang } = useT();
  const { me } = useAuth();
  const nav = useNavigate();
  const inquireMut = trpc.orders.create.useMutation({
    onSuccess: (r) => nav(`/orders/${r.orderId}`),
  });
  // 佣金费率表 v1.0（单一事实源在后端 commission_rules 表；卡片按 B 档估，显式标注）
  const commissionQ = trpc.pricing.commissionTable.useQuery(undefined, { staleTime: 60 * 60_000 });
  const feeRule = (amtUsd: number) =>
    commissionQ.data?.find(
      (r) => r.riskTier === "B" && r.amountFrom <= amtUsd && (r.amountTo === null || amtUsd < r.amountTo)
    );
  const tiers = [...offer.priceTiers].sort((a, b) => a.minQty - b.minQty);
  // 按采购数量选价档：够得着的最低单价；没给数量则用首档
  const main =
    qty > 0
      ? [...tiers].reverse().find((p) => qty >= p.minQty) ?? tiers[0]
      : tiers[0];
  const calcUrl = `/calculator?price=${main?.price ?? ""}${qty ? `&qty=${qty}` : ""}`;

  return (
    <div data-testid="product-card" className="rounded-xl border border-[var(--sb-line)] bg-[var(--sb-paper)] p-4">
      <div className="flex gap-3.5">
        {offer.images[0] && (
          <img
            src={offer.images[0]}
            alt=""
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
            className="h-24 w-24 shrink-0 rounded-lg object-cover"
          />
        )}
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm font-semibold">{offer.title}</p>
          <p className="mt-0.5 text-xs text-[var(--sb-ink-40)]">
            {[offer.categoryName, offer.shopName].filter(Boolean).join(" · ")}
          </p>
          {offer.amountOnSale != null && offer.amountOnSale > 0 && (
            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[var(--sb-ink-60)]">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
              {t("chat.onSaleStock", { n: offer.amountOnSale.toLocaleString(), unit: unitLabel(offer.unit, lang, t) })}
            </p>
          )}
        </div>
      </div>

      {main && (
        <div className="mt-3 rounded-lg border border-[var(--sb-line)] bg-white px-3.5 py-3">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-xl font-bold tracking-tight">
              ¥{main.price}
            </span>
            <span className="text-xs text-[var(--sb-ink-40)]">
              {t("chat.perUnitExw", { unit: unitLabel(offer.unit, lang, t) })}
            </span>
            <span className="text-xs tabular-nums text-[var(--sb-ink-40)]">
              ≈ US${(main.price / REF_RATE).toFixed(2)}
            </span>
            {qty > 0 && (
              <span className="rounded bg-[var(--sb-brand-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--sb-brand)]">
                {t("chat.qtyTier", { qty: qty.toLocaleString(), unit: unitLabel(offer.unit, lang, t) })}
              </span>
            )}
          </div>
          {tiers.length > 1 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {tiers.map((p, j) => (
                <span
                  key={j}
                  className={`rounded-md border px-2 py-1 text-[11px] tabular-nums ${
                    p === main
                      ? "border-[var(--sb-brand)]/40 bg-[var(--sb-brand-soft)] font-medium text-[var(--sb-brand)]"
                      : "border-[var(--sb-line)] text-[var(--sb-ink-60)]"
                  }`}
                >
                  ≥{p.minQty} · ¥{p.price}
                </span>
              ))}
            </div>
          )}
          {(() => {
            // V110 议价建议卡（罗总 P1）：纯前端阶梯价计算，零 LLM 零成本。
            // 出卡条件：买家给了数量 + 存在下一档 + 省幅≥3% + 加量≤3倍（不现实的建议不出）；
            // 已到顶档 → 引导人工专案价（承诺=既有 48h 人工通道，不吹）。
            // 防呆：起订量全同（上游档位信息缺失，如全 0）时无法判断"当前档/下一档"，
            // 一律不出卡——否则任何数量都会误判"已到最大量价档"，误导买家（不编数据铁律）。
            if (tiers.length < 2 || qty <= 0 || !main) return null;
            if (new Set(tiers.map((p) => p.minQty)).size < 2) return null;
            const top = tiers[tiers.length - 1];
            if (main === top) {
              return (
                <p className="mt-2 rounded-md bg-[var(--sb-brand-soft)] px-2.5 py-1.5 text-[11px] leading-snug text-[var(--sb-brand)]">
                  {t("chat.bargainTop")}
                </p>
              );
            }
            const next = tiers.find((p) => p.minQty > qty);
            if (!next) return null;
            const save = (main.price - next.price) / main.price;
            if (save < 0.03 || next.minQty > qty * 3) return null;
            return (
              <p className="mt-2 rounded-md bg-[var(--sb-brand-soft)] px-2.5 py-1.5 text-[11px] leading-snug text-[var(--sb-brand)]">
                {t("chat.bargainTip", {
                  qty: next.minQty.toLocaleString(),
                  unit: unitLabel(offer.unit, lang, t),
                  from: main.price,
                  to: next.price,
                  pct: Math.round(save * 100),
                })}
              </p>
            );
          })()}
          <p className="mt-2 text-[10px] leading-relaxed text-[var(--sb-ink-40)]">
            {t("chat.fxNote", { rate: REF_RATE })}
          </p>
          {(() => {
            // 建材工业桶：费率估算不适用，换人工核价提示（防伪造精度）
            if (manualQuote) {
              return (
                <p className="mt-1 border-t border-dashed border-[var(--sb-line)] pt-1 text-[10px] leading-snug text-[var(--sb-ink-40)]">
                  {t("chat.manualQuoteLine")}
                </p>
              );
            }
            const rule = feeRule(((qty || 1) * main.price) / REF_RATE);
            if (!rule) return null;
            const minApplied = (((qty || 1) * main.price) / REF_RATE) * rule.rate < rule.minFee;
            return (
              <>
                <p className="mt-1 text-[10px] leading-snug text-[var(--sb-ink-40)]">
                  {t("chat.feeLine", { rate: parseFloat((rule.rate * 100).toFixed(1)) })}
                  {minApplied ? t("chat.feeMin") : ""}
                </p>
                <p className="mt-1 border-t border-dashed border-[var(--sb-line)] pt-1 text-[10px] leading-snug text-[var(--sb-ink-40)]">
                  {t("chat.diyLine")}
                </p>
              </>
            );
          })()}
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--sb-line)] pt-2.5">
        {product.factory ? (
          <Link
            to={`/factories/${product.factory.id}`}
            className="text-xs font-medium text-[var(--sb-brand)] underline-offset-4 hover:underline"
          >
            {t("chat.factoryVetted", { name: product.factory.name, tier: product.factory.tier ?? "", score: product.factory.score ?? "—" })}
          </Link>
        ) : (
          <span className="sb-note rounded-md px-2 py-1 text-xs">
            {t("chat.shopNotVetted")}
          </span>
        )}
        <button
          type="button"
          onClick={() => onOpen(String(offer.offerId))}
          className="shrink-0 text-xs font-medium text-[var(--sb-ink-60)] underline-offset-4 hover:text-[var(--sb-brand)] hover:underline"
        >
          {t("chat.viewDetails")}
        </button>
        <button
          type="button"
          disabled={inquireMut.isPending}
          onClick={() => {
            if (!me) { nav("/login?next=/buyer"); return; }
            inquireMut.mutate({
              offerId: String(offer.offerId),
              productTitle: offer.title,
              productImage: offer.images[0] ?? undefined,
              quantity: qty || undefined,
            });
          }}
          className="shrink-0 rounded-md bg-[var(--sb-brand)] px-2.5 py-1 text-xs font-semibold text-[#eef4f5] hover:bg-[var(--sb-brand-hover)] disabled:opacity-40"
        >
          {t("orders.ctaInquire")}
        </button>
        <Link
          to={calcUrl}
          className="shrink-0 text-xs font-semibold text-[var(--sb-brand)] underline-offset-4 hover:underline"
        >
          {t("chat.calcLink")}
        </Link>
      </div>
    </div>
  );
}

// ---- V105 称谓闭环（方案 B 首轮开口问 + localStorage 匿名记忆）----
// 匿名买家：localStorage "sb.salutation" 记忆，每次请求带给后端（hint）；登录买家：以档案 displayName 为准（后端直读库）
function readStoredSalutation(): string | null {
  try {
    const s = localStorage.getItem("sb.salutation");
    return s && s.trim() && s.length <= 20 ? s.trim() : null;
  } catch {
    return null; // 隐私模式读不了就算了
  }
}

export default function BuyerChat() {
  const { lang, t } = useT();
  // V136（设计包9，罗总拍板）：空态不再是合成开场白消息，改居中 hero——初始即空会话
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [inputFocused, setInputFocused] = useState(false); // V120 设计包⑥：聚焦渐变描边驱动
  const [pendingImage, setPendingImage] = useState<string | null>(null); // 待发送商品图（压缩后的 data URL）
  const [pendingFile, setPendingFile] = useState<string | null>(null); // 待发送图纸/文档文件名（内容不入库不进模型，走 48h 人工核价通道）
  const [imgError, setImgError] = useState<string | null>(null); // 图片问题必须显式可见，绝不静默
  // M3a 会话记忆：threadId 续写；anonId 匿名设备 ID（登录后服务端归并）
  const { me } = useAuth();
  const anonIdRef = useRef<string | undefined>(undefined);
  if (anonIdRef.current === undefined) anonIdRef.current = getAnonId();
  const [threadId, setThreadId] = useState<number | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  // V117：产品抽屉——点商品墙/大卡详情不离开会话，右侧滑出
  const [drawerOfferId, setDrawerOfferId] = useState<string | null>(null);
  const threadsQ = trpc.threads.list.useQuery(undefined, { enabled: !!me && showHistory, staleTime: 10_000 });
  // V136（设计包9）：首次登录判定——名下无任何会话记录（含归档）=首次；加载中默认回头客，避免先「你好」后「欢迎回来」的跳变
  const hasAnyQ = trpc.threads.hasAny.useQuery(undefined, { enabled: !!me, staleTime: 60_000 });
  const utils = trpc.useUtils();
  const chat = trpc.ai.chat.useMutation();
  // V106 图1：loading 分流——发消息时并行预判（零 LLM 纯词库，~10ms）；
  // 预判未回时默认轻量动画（寒暄占多数时不会闪一下四步卡），命中寻源再升级
  const [pendingKind, setPendingKind] = useState<"sourcing" | "light">("light");
  // V120：六步过程卡完成态要写进答卡 turn——onSuccess 时读 ref 现值（classify 异步升级也能捕到）
  const pendingKindRef = useRef<"sourcing" | "light">("light");
  const setKind = (k: "sourcing" | "light") => { pendingKindRef.current = k; setPendingKind(k); };
  // V138：loading 皮肤与完成卡解耦——pendingKind 仍驱动完成卡（classify 语义），
  // 大卡播不播看本轮是否「真跑」：带附件/雷达/确认卡回发恒真跑；纯文字须带数量（缺数量=确认卡轮，只播轻量等待）
  const pendingMsgRef = useRef("");
  const pendingSureRef = useRef(false);
  // V106 图2（罗总拍板）：活跃探源单吸顶单卡——会话内同一时刻最多一张钉在对话流顶部，不被新消息顶走；
  // 完结（delivered/failed）后归档回各自回合内嵌。24h 去重复用旧单时吸顶卡自动指向旧单，不重复挂。
  const latestSrId = useMemo(() => {
    for (let i = turns.length - 1; i >= 0; i--) {
      const id = turns[i].sourcingRequestId;
      if (id) return id;
    }
    return null;
  }, [turns]);
  const latestSrQ = trpc.sourcing.get.useQuery(
    { id: latestSrId ?? 0 },
    {
      enabled: latestSrId != null,
      // 查询中（状态未知）按活跃处理——避免先内嵌后吸顶的布局跳动
      refetchInterval: (q) => {
        const s = q.state.data?.status;
        return s && s !== "delivered" && s !== "failed" ? 8000 : false;
      },
    }
  );
  const srPinned =
    latestSrId != null &&
    latestSrQ.data?.status !== "delivered" &&
    latestSrQ.data?.status !== "failed";
  // 触发该探源单的那一轮真实搜到的在售款数——进度条「扫描货源」步与下方商品墙对齐
  const srLiveOfferCount = useMemo(() => {
    if (!srPinned) return 0;
    for (let i = turns.length - 1; i >= 0; i--) {
      if (turns[i].sourcingRequestId === latestSrId) return turns[i].products?.length ?? 0;
    }
    return 0;
  }, [turns, latestSrId, srPinned]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [params, setParams] = useSearchParams();
  const prefilled = useRef(false);

  // V105：登录买家的档案 displayName 异步到达后——同步进 localStorage（匿名期给的称呼以档案为准）；
  // V136：开场白已改 hero 空态，称谓到达后 hero 响应式换「{name}，欢迎回来！」，不再改写会话消息
  useEffect(() => {
    const name = me?.displayName?.trim();
    if (!name || name.length > 20) return;
    try { localStorage.setItem("sb.salutation", name); } catch { /* 隐私模式写不进就算了 */ }
  }, [me?.displayName]); // eslint-disable-line react-hooks/exhaustive-deps -- 只在称呼到达时同步本地记忆

  // V136（设计包9）：空态判定——无任何回合且未载入既有会话时展示居中 hero；
  // 四态问候语矩阵（罗总拍板）：未登录=自我介绍；首次登录（无任何会话记录）=自我介绍；重复登录=「欢迎回来」；
  // 有称谓变体带称谓（重复登录+昵称定「{name}，欢迎回来！」）；hasAny 加载中默认回头客防跳变
  const isFresh = turns.length === 0 && !threadId;
  // V136.1（罗总 12-04 截图拍板）：未登录不认 localStorage 称谓——无法确认电脑前坐的是谁，
  // 共用设备喊出旧称呼=喊错人+隐私尴尬；未登录一律自我介绍，称谓只在登录后以账号档案为准
  const salName = me ? (me.displayName?.trim() ?? null) : null;
  const isFirstTime = !!me && hasAnyQ.data === false;
  const heroTitle = !me
    ? t("chat.heroTitleAnon")
    : isFirstTime
      ? (salName ? t("chat.heroTitleFirstName", { name: salName }) : t("chat.heroTitleFirst"))
      : (salName ? t("chat.heroTitleBackName", { name: salName }) : t("chat.heroTitleBack"));
  const heroSub = !me ? t("chat.heroSubAnon") : isFirstTime ? t("chat.heroSubFirst") : t("chat.heroSubBack");

  // 图片压缩：最长边 1024、JPEG 0.82——够视觉模型识别，流量友好
  // 两条解码路径：createImageBitmap 优先，失败回退 <img>+canvas（iPhone 拍照默认 HEIC，
  // iOS Safari 的 <img> 能解但 createImageBitmap 不稳）；两条都挂必须明确告诉买家，绝不静默
  // 选中图片即刻亮"处理中"——大图解码有耗时，静默=「点了没反应」事故
  const [imgProcessing, setImgProcessing] = useState(false);
  const [pickerBlocked, setPickerBlocked] = useState(false); // 选择器被 WebView 系统层拦截时亮逃生门
  async function pickImage(file: File) {
    setPickerBlocked(false); // 文件到手=选择器没死，收掉逃生门
    setImgError(null);
    if (file.size > 20 * 1024 * 1024) {
      setPendingImage(null);
      setImgError(t("chat.imageTooLarge", { n: 20 }));
      return;
    }
    if (!file.type.startsWith("image/") && !/\.hei[cf]$/i.test(file.name)) {
      setPendingImage(null);
      setImgError(t("chat.imageBadFormat"));
      return;
    }
    setImgProcessing(true);
    try {
      setPendingImage(await compressImageToDataURL(file));
    } catch {
      setPendingImage(null);
      setImgError(t("chat.imageBadFormat"));
    } finally {
      setImgProcessing(false);
    }
  }

  // 附件/拍照共用入口：图片走视觉识别寻源管线；图纸/文档只记文件名（内容不入库不进模型），走 48h 人工核价通道
  function onPickFile(f: File) {
    {
      setPickerBlocked(false);
      if (f.type.startsWith("image/") || /\.hei[cf]$/i.test(f.name)) {
        pickImage(f);
      } else {
        setImgError(null);
        if (f.size > 20 * 1024 * 1024) {
          setPendingFile(null);
          setImgError(t("chat.imageTooLarge", { n: 20 }));
        } else {
          setPendingFile(f.name);
        }
      }
    }
  }


  // 语音输入：浏览器原生 SpeechRecognition，不支持的浏览器直接不渲染按钮（不摆死按钮）
  const [listening, setListening] = useState(false);
  const recRef = useRef<{ stop: () => void } | null>(null);
  const SpeechRec = typeof window !== "undefined"
    ? ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition)
    : null;
  function toggleVoice() {
    if (!SpeechRec) return;
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const rec = new SpeechRec();
    rec.lang = ({ zh: "zh-CN", en: "en-US", es: "es-ES", fr: "fr-FR", pt: "pt-BR", ka: "ka-GE" } as Record<string, string>)[lang] ?? "en-US";
    rec.interimResults = true;
    rec.onresult = (e: any) => {
      let txt = "";
      for (let i = 0; i < e.results.length; i++) txt += e.results[i][0].transcript;
      if (txt.trim()) setInput(txt);
    };
    rec.onend = () => setListening(false);
    // 构造器存在≠服务可用（无语音服务/麦克风被拒）：显式提示，不装死按钮
    rec.onerror = () => { setListening(false); setImgError(t("chat.voiceFailed")); };
    recRef.current = rec;
    setListening(true);
    try { rec.start(); } catch { setListening(false); setImgError(t("chat.voiceFailed")); }
  }

  // 首页"上传图纸/照片"入口接力：sessionStorage 一次性载荷（图片=压缩 dataURL，图纸=仅文件名）
  // V120 竞态修复：payload 同步落 ref——同轮 prefill 自动发送时 React state 尚未生效，
  // 只读 state 会把首页传过来的图静默丢掉（罗总实测路径：首页传图+文案→提交）
  const attachRelayRef = useRef<{ image?: string; file?: string } | null>(null);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("sb.attach");
      if (!raw) return;
      sessionStorage.removeItem("sb.attach");
      const a = JSON.parse(raw);
      if (a?.kind === "image" && typeof a.data === "string") {
        attachRelayRef.current = { image: a.data };
        setPendingImage(a.data);
      } else if (a?.kind === "doc" && typeof a.name === "string") {
        attachRelayRef.current = { file: a.name };
        setPendingFile(a.name);
      }
    } catch { /* 载荷损坏直接忽略，绝不阻塞对话页 */ }
  }, []);

  // 输入卡自适应高度：内容换行自动撑高，封顶 160px（max-h-40）
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";
  }, [input]);

  // 只滚动聊天容器本身；scrollIntoView 会带着整页滚动，导致吸顶导航压住内容
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [turns, chat.isPending]);

  function send(text: string, radarId?: number, historyOverride?: { role: "user" | "assistant"; content: string }[], forceTid?: number) {
    // 接力载荷优先补位（state 竞态兜底），取出即清，绝不重复使用
    const relay = attachRelayRef.current;
    attachRelayRef.current = null;
    const effFile = pendingFile ?? relay?.file ?? null;
    const fileMarker = effFile ? (lang !== "zh" ? `[Drawing attached: ${effFile}]` : `[图纸附件：${effFile}]`) : "";
    const base = text.trim() || (pendingImage || relay?.image ? t("chat.defaultImageMsg") : effFile ? t("chat.defaultDocMsg") : "");
    const msg = fileMarker ? `${base ? base + " " : ""}${fileMarker}` : base;
    if (!msg || chat.isPending) return;
    const img = pendingImage ?? relay?.image ?? null;
    // V106 图1：附件/雷达直达必是寻源（跳过预判直接四步卡）；纯文字并行预判分流
    const sureSourcing = !!(img || effFile || radarId);
    // V138：确认卡/补充卡回发的方括号消息=已确认的真跑轮，恒播大卡
    pendingMsgRef.current = msg;
    pendingSureRef.current = sureSourcing || msg.startsWith("[补充]") || msg.startsWith("[跳过补充]");
    setKind(sureSourcing ? "sourcing" : "light");
    if (!sureSourcing) {
      // query 用 utils 命令式触发：结果只进本地 state，不占 React Query 缓存位
      utils.ai.classify
        .fetch({ message: msg })
        .then((r) => setKind(r.kind === "sourcing" ? "sourcing" : "light"))
        .catch(() => { /* 预判失败维持轻量动画，答案照常——loading 只是皮肤 */ });
    }
    // V112.1：historyOverride=详情页 CTA 跳入时先恢复的既有会话历史（state 异步来不及，直接显式传）
    const history = historyOverride ?? turns.map((turn) => ({ role: turn.role, content: turn.content }));
    setTurns((ts) => [...ts, { role: "user", content: msg, imageUrl: img ?? undefined }]);
    setInput("");
    setPendingImage(null);
    setPendingFile(null);
    doMutate(msg, history, false, radarId, img ?? undefined, forceTid);
  }

  // 失败静默重试一次（网络/模型抖动大多是瞬时的）；再失败才诚实告诉买家
  // V112.1：forceTid=会话续接时强制写入的既有会话 ID（state 异步来不及，显式传；重试也必须带上，否则续接断掉）
  function doMutate(msg: string, history: { role: "user" | "assistant"; content: string }[], isRetry: boolean, radarId?: number, imageData?: string, forceTid?: number) {
    chat.mutate(
      { message: msg, history, radarId, imageData, locale: lang, threadId: (forceTid ?? threadId) ?? undefined, anonId: anonIdRef.current, salutationHint: me ? undefined : (readStoredSalutation() ?? undefined) },
      {
        onSuccess: (res) => {
          const tid = (res as any).threadId;
          if (typeof tid === "number") {
            setThreadId(tid);
            // 会话 ID 落 sessionStorage：点进商品/工厂详情再返回时，对话原样恢复
            // （sessionStorage 跨页内跳转存活，关标签页即清，正好符合"本次逛店"语义）
            try { sessionStorage.setItem("sb.thread", String(tid)); } catch { /* 隐私模式写不进就算了 */ }
            // V130：首条 Prompt 落库=正式记录生成——清占位标记、刷新侧栏「最近」（标题=首条消息截断，服务端既有逻辑）
            try { sessionStorage.removeItem("sb.newchat"); } catch { /* 同上 */ }
            window.dispatchEvent(new Event("sb:newchat"));
            void utils.threads.list.invalidate();
          }
          // V105 称谓闭环：后端回传的生效称谓（本条新抽取 > 档案 > hint）写回本地——下轮请求与新开场白都用它
          const sal = (res as any).salutation;
          if (typeof sal === "string" && sal) {
            try { localStorage.setItem("sb.salutation", sal); } catch { /* 同上 */ }
          }
          setTurns((ts) => [
            ...ts,
            {
              role: "assistant",
              // CO-005-1：确认卡轮 reply=null——content 用后端占位文本（空消息进 history 会被 LLM 网关 400 拒）；气泡靠 turn.confirm 判定不渲染
              content: res.reply ?? (res as any).replyStored ?? "",
              factories: res.factories,
              topPick: (res as any).topPick ?? null,
              product: (res as any).product ?? null,
              products: (res as any).products?.length ? (res as any).products : undefined,
              linkRef: (res as any).linkContext ?? null,
              quantity: (res as any).intent?.quantity ?? null,
              echoIntent: (res as any).intent ?? null,
              intentSources: (res as any).intentSources ?? null,
              followUp: (res as any).followUp ?? null,
              confirm: (res as any).confirm ?? null, // CO-005-1 路径 B 需求确认卡
              echoChips: (res as any).echoChips ?? null, // CO-005-1 路径 A 答卡顶 chips
              manualQuote: !!(res as any).manualQuote,
              sourcingRequestId: (res as any).sourcingRequestId ?? null,
              // V120：寻源类回合挂完成态六步卡（关键词=本轮买家消息，去掉补充标记前缀）
              // V137（罗总 12-04 实测「背课文」）：确认卡/补充问题卡轮不挂——那两轮根本没跑寻源，
              // 挂「已完成 6 步采购分析」=假完成卡（承诺与执行脱节）；有真实回复内容的寻源轮才挂
              processKw: pendingKindRef.current === "sourcing" && res.reply && !(res as any).confirm && !(res as any).followUp ? msg.replace(/^\[(?:补充|跳过补充)\]\s*/, "").slice(0, 60) : undefined,
            },
          ]);
        },
        onError: () => {
          if (!isRetry) {
            setTimeout(() => doMutate(msg, history, true, radarId, imageData, forceTid), 2000);
            return;
          }
          setTurns((ts) => [
            ...ts,
            {
              role: "assistant",
              content: t("chat.errorRetry"),
            },
          ]);
        },
      }
    );
  }

  // M3a：载入历史会话——卡片数据从 payload 快照原样回放（不重新花钱查询）；追问卡不回放（会话已过期，防旧卡误提交）
  // V112.1：返回恢复的对话内容（供详情页 CTA 续接时作为 LLM 历史显式下传）；载入失败返回 null
  async function loadThread(id: number): Promise<{ role: "user" | "assistant"; content: string }[] | null> {
    try {
      const data = await utils.threads.detail.fetch({ threadId: id, anonId: anonIdRef.current });
      if (!data) return null;
      const restored: { role: "user" | "assistant"; content: string }[] = data.messages.map((m: any) => ({
        role: m.role === "user" ? ("user" as const) : ("assistant" as const),
        content: m.content,
      }));
      setTurns(
        data.messages.map((m: any) => {
          const p = m.payload ?? {};
          return m.role === "user"
            ? { role: "user" as const, content: m.content }
            : {
                role: "assistant" as const,
                content: p.confirm ? "" : m.content, // CO-005-1：确认卡轮次落库的是占位文本，回放还原本卡、不显示占位
                factories: p.factories?.length ? p.factories : undefined,
                topPick: p.topPick ?? null,
                product: p.product ?? null,
                products: p.products?.length ? p.products : undefined,
                linkRef: p.linkContext ?? null,
                quantity: p.intent?.quantity ?? null,
                echoIntent: p.intent ?? null,
                intentSources: p.intentSources ?? null,
                followUp: null,
                confirm: p.confirm ?? null, // CO-005-1 路径 B 卡回放
                echoChips: p.echoChips ?? null, // CO-005-1 路径 A chips 回放
                manualQuote: !!p.manualQuote,
                sourcingRequestId: p.sourcingRequestId ?? null, // 探源步骤条卡回放（读实时 events，非快照）
              };
        }),
      );
      setThreadId(id);
      try { sessionStorage.setItem("sb.thread", String(id)); } catch { /* 同上 */ }
      setShowHistory(false);
      return restored;
    } catch {
      return null; /* 载入失败就停在当前会话 */
    }
  }

  function newChat() {
    // V136：新会话回空态 hero（不再注入合成开场白消息）
    setTurns([]);
    setThreadId(null);
    try { sessionStorage.removeItem("sb.thread"); } catch { /* 同上 */ }
    // V130（罗总 12-02 问题二）：新会话立刻在侧栏「最近」顶部插占位记录；首条 Prompt 落库后占位换正式记录
    try { sessionStorage.setItem("sb.newchat", String(Date.now())); } catch { /* 隐私模式 */ }
    window.dispatchEvent(new Event("sb:newchat"));
    setShowHistory(false);
  }

  // 从首页带过来的第一句话，自动发出；雷达卡直达会带 radar 参数（品类钉死，不依赖意图抽取）
  useEffect(() => {
    const pre = params.get("prefill");
    if (pre && !prefilled.current) {
      prefilled.current = true;
      const radarIdRaw = params.get("radar");
      const radarId = radarIdRaw && /^\d+$/.test(radarIdRaw) ? Number(radarIdRaw) : undefined;
      setParams({}, { replace: true });
      // V112.1 会话续接（罗总实测痛点：详情页点「老采购跟进这一款」新开空白会话，前面聊的 1500 个全忘了）。
      // 本次逛店已有会话（sb.thread）→ 先恢复原会话，再把这句发进同一会话（历史显式下传给 LLM）；
      // 没有既有会话才新起。恢复失败静默退化为新会话，不阻塞买家发话。
      let saved: string | null = null;
      try { saved = sessionStorage.getItem("sb.thread"); } catch { /* 隐私模式 */ }
      if (saved && /^\d+$/.test(saved)) {
        const tid = Number(saved);
        void (async () => {
          const restored = await loadThread(tid);
          send(pre, radarId, restored ?? undefined, restored ? tid : undefined);
        })();
      } else {
        send(pre, radarId);
      }
      return;
    }
    // M4a：URL thread 参数回放交给下方独立 effect（首挂+页内点击侧栏「最近」切换都覆盖，V130）
    if (params.get("thread")) return;
    // 逛店回程恢复：从商品/工厂详情返回对话页时，按 sessionStorage 里的会话 ID 原样回放，
    // 对话不丢（罗总实测痛点：详情页回来对话没了，像被踢回首页）
    if (!prefilled.current) {
      let saved: string | null = null;
      try { saved = sessionStorage.getItem("sb.thread"); } catch { /* 隐私模式 */ }
      if (saved && /^\d+$/.test(saved)) {
        prefilled.current = true;
        loadThread(Number(saved));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // V120 设计包「全局导航与 AI 对话」：侧边栏「新采购需求」在对话页点击=开新会话（新商品新建会话）。
  // 独立 effect 监听参数值变化——首挂 effect 只跑一次，拦不住页面内的再次点击。
  const newReq = params.get("new");
  useEffect(() => {
    if (!newReq) return;
    setParams({}, { replace: true });
    newChat();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newReq]);

  // V130（罗总 12-02 问题一）：会话内点侧栏「最近」的其他会话必须切换——组件不重挂载，
  // 靠监听 thread 参数变化重新拉取渲染（首挂的 ?thread= 直达也由这里统一处理）。
  const threadParam = params.get("thread");
  useEffect(() => {
    if (!threadParam || !/^\d+$/.test(threadParam)) return;
    prefilled.current = true;
    setParams({}, { replace: true });
    void loadThread(Number(threadParam));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadParam]);

  // V136（设计包9）：chips 已并入 hero，输入卡抽变量——空态 hero（居中）与会话流（钉底）两种布局复用同一份
  const inputForm = (
    <form
      className={isFresh ? "" : "mt-3"}
      onSubmit={(e) => {
        e.preventDefault();
        send(input);
      }}
    >
      {/* 附件/相机入口：真实 input 全尺寸覆盖在图标上（opacity-0），指尖直接点在文件控件本体——
          htmlFor 转发和 JS click 在部分 WebView 都会被吞，这是兼容性最强的形态（v81） */}
      {imgProcessing && !pendingImage && (
        <div className="mb-2 flex items-center gap-2 rounded-xl border border-[var(--sb-line)] bg-white px-2.5 py-2">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[var(--sb-brand)] border-t-transparent" />
          <span className="text-xs text-[var(--sb-ink-60)]">{t("chat.processingImage")}</span>
        </div>
      )}
      {pickerBlocked && (
        <div className="mb-2">
          <PickerBlockedHint />
        </div>
      )}
      {/* V120：待发图片/图纸预览已收进输入卡内顶部（缩略图+×），卡外不再摆横条 */}
      {imgError && (
        <div className="mb-2 flex items-center gap-2 rounded-xl border border-[#e9d5a1] bg-[#fdf6e3] px-3 py-2">
          <span className="text-xs leading-relaxed text-[#92610a]">{imgError}</span>
          <button
            type="button"
            onClick={() => setImgError(null)}
            className="ml-auto shrink-0 rounded-md px-2 py-1 text-xs text-[#92610a]/70 hover:text-[#92610a]"
          >
            {t("chat.remove")}
          </button>
        </div>
      )}
      {/* V120 设计包⑥：输入卡圆角 20px、内边距 24px、聚焦蓝色渐变描边（#9BCAF4~#36A0FF 2px 实现——
          标注 5px 视觉过粗，按参考图比例收敛）；图标 32px/间距 12px；发送钮空输入灰禁用、有内容品牌蓝；
          占位按轮次（首轮=完整引导 / 追问=「继续询问后续…」罗总拍板）。看门狗/压缩/粘贴逻辑不变 */}
      <div
        className={`rounded-[22px] p-[2px] transition-all duration-150 ${
          inputFocused ? "bg-gradient-to-r from-[#9BCAF4] to-[#36A0FF] shadow-[0_10px_32px_rgba(54,160,255,0.18)]" : "bg-[#E2E8F0]"
        }`}
      >
      <div className="rounded-[20px] bg-white px-4 pb-3 pt-1.5 shadow-[0_10px_32px_rgba(11,30,50,0.10)]">
        {/* 待发附件内嵌预览（设计稿：输入卡内左上缩略图+×删除） */}
        {(pendingImage || pendingFile) && (
          <div className="flex items-center gap-2 border-b border-[#F0F4F9] py-2">
            {pendingImage && (
              <span className="relative inline-block">
                <img src={pendingImage} alt={t("chat.imageAlt")} className="h-[60px] w-[60px] rounded-lg border border-[var(--sb-line)] object-cover" />
                <button
                  type="button"
                  onClick={() => setPendingImage(null)}
                  aria-label={t("chat.remove")}
                  className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#1B2337] text-white shadow"
                >
                  <svg width="8" height="8" viewBox="0 0 10 10" fill="none" aria-hidden><path d="M1 1l8 8M9 1 1 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                </button>
              </span>
            )}
            {pendingFile && (
              <span className="flex min-w-0 items-center gap-2 rounded-lg border border-[var(--sb-line)] px-2.5 py-1.5">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden className="shrink-0 text-[var(--sb-ink-60)]">
                  <path d="M4 1.5h5.5L12.5 4.5v10H4z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                  <path d="M9.5 1.5v3h3" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                </svg>
                <span className="truncate text-xs text-[var(--sb-ink-60)]">{t("chat.docReady", { name: pendingFile })}</span>
                <button
                  type="button"
                  onClick={() => setPendingFile(null)}
                  aria-label={t("chat.remove")}
                  className="shrink-0 text-[var(--sb-ink-40)] hover:text-[var(--sb-ink)]"
                >
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden><path d="M1 1l8 8M9 1 1 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
                </button>
              </span>
            )}
            {pendingImage && <span className="min-w-0 flex-1 text-xs text-[#8693AB]">{t("chat.imageReady")}</span>}
          </div>
        )}
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onFocus={() => setInputFocused(true)}
          onBlur={() => setInputFocused(false)}
          onPaste={(e) => {
            const f = e.clipboardData?.files?.[0];
            if (f) { e.preventDefault(); onPickFile(f); }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          enterKeyHint="send"
          rows={1}
          placeholder={isFresh ? t("chat.placeholder") : t("chat.placeholderFollow")}
          className="max-h-40 w-full resize-none bg-transparent px-1.5 py-2.5 text-[15px] leading-relaxed placeholder:text-[#8693AB] focus-visible:outline-none"
        />
        {/* 图标行：上传（图纸/文件）/图片/拍照 + 语音（浏览器支持才渲染）——32px 图标、12px 间距 */}
        <div className="flex items-center gap-3">
          <AttachButton
            title={t("chat.attachTitle")}
            accept="image/*,application/pdf"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-[#eef4fb]"
            onFile={onPickFile}
            onChooserBlocked={() => setPickerBlocked(true)}
          >
            <img src={iconUploadFile} alt="" className="h-8 w-8" />
          </AttachButton>
          {/* 图片寻源：从相册选商品图 */}
          <AttachButton
            title={t("chat.imageBtnTitle")}
            accept="image/*"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-[#eef4fb]"
            onFile={onPickFile}
            onChooserBlocked={() => setPickerBlocked(true)}
          >
            <img src={iconUploadImage} alt="" className="h-8 w-8" />
          </AttachButton>
          {/* 拍照寻源：capture=environment 直唤后置相机（桌面回落文件选择） */}
          <AttachButton
            title={t("chat.cameraTitle")}
            accept="image/*"
            capture="environment"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-[#eef4fb]"
            onFile={onPickFile}
            onChooserBlocked={() => setPickerBlocked(true)}
          >
            <img src={iconCamera} alt="" className="h-8 w-8" />
          </AttachButton>
          {SpeechRec && (
            <button
              type="button"
              onClick={toggleVoice}
              title={t(listening ? "chat.voiceStop" : "chat.voiceStart")}
              aria-pressed={listening}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                listening ? "bg-[#2F7DED]" : "hover:bg-[#eef4fb]"
              }`}
            >
              <img src={iconMic} alt="" className="h-8 w-8" />
            </button>
          )}
          <div className="flex-1" />
          {/* V136（设计包9）：空态 hero 内 CTA=「开始AI采购 →」胶囊，恒品牌蓝——空输入点击=聚焦输入框，
              有内容=发送（罗总拍板）；会话中沿用圆形发送钮双态（灰禁用/品牌蓝） */}
          {isFresh ? (
            <button
              type="button"
              title={t("chat.startCta")}
              aria-label={t("chat.startCta")}
              disabled={chat.isPending}
              onClick={() => {
                if (input.trim() || pendingImage || pendingFile) {
                  send(input);
                } else {
                  inputRef.current?.focus();
                }
              }}
              className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#2F7DED] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1d6ae0] active:scale-95 disabled:opacity-60"
            >
              {t("chat.startCta")}
            </button>
          ) : (
          <button
            type="submit"
            title={t("chat.send")}
            aria-label={t("chat.send")}
            disabled={chat.isPending || (!input.trim() && !pendingImage && !pendingFile)}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
              chat.isPending || (!input.trim() && !pendingImage && !pendingFile)
                ? "bg-[#EBEFF5] text-[#8693AB]"
                : "bg-[#2F7DED] text-white hover:bg-[#1d6ae0] active:scale-95"
            }`}
          >
            <svg width="17" height="17" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 12.5v-9M3.5 7 8 2.5 12.5 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          )}
        </div>
      </div>
      </div>

    </form>
  );


  return (
    <div className="w-full bg-[#F3F8FC]">
    {/* V120 设计包③：对话区取消大卡片、内容直接铺在渐变主区，宽度控制 1200px；
        lg 下侧边栏壳无顶栏，对话区占满视口高 */}
    <div className="mx-auto flex h-[calc(100dvh-4rem)] w-full max-w-[1200px] flex-col px-4 py-4 lg:h-dvh lg:py-6">
      {/* M3a 会话工具条：历史回放 + 新对话（V120：桌面端由侧边栏「最近」承担，本工具条仅移动端可见）。
          CS-M3a：右侧补弱化「联系客服」入口——采购页只有 AI 采购顾问，人工统一收口客服中心（拍板口径） */}
      <div className="mb-2 flex items-center justify-between lg:hidden">
        <button
          onClick={() => setShowHistory((v) => !v)}
          className="text-xs font-medium text-[var(--sb-ink-60)] underline-offset-4 hover:text-[var(--sb-brand)] hover:underline"
        >
          {t("history.title")}
        </button>
        <div className="flex items-center gap-4">
          <Link
            to="/support"
            className="text-xs font-medium text-[var(--sb-ink-40)] underline-offset-4 hover:text-[var(--sb-brand)] hover:underline"
          >
            {t("cs.askService")}
          </Link>
          <button
            onClick={newChat}
            className="text-xs font-medium text-[var(--sb-ink-60)] underline-offset-4 hover:text-[var(--sb-brand)] hover:underline"
          >
            {t("history.newChat")}
          </button>
        </div>
      </div>
      {showHistory && (
        <div className="mb-2 max-h-56 overflow-y-auto rounded-xl border border-[var(--sb-line)] bg-white p-2 lg:hidden">
          {!me ? (
            <p className="px-2 py-3 text-center text-xs text-[var(--sb-ink-40)]">
              <Link to="/login?next=%2Fbuyer" className="font-medium text-[var(--sb-brand)] underline-offset-4 hover:underline">{t("nav.signIn")}</Link>
              {" · "}{t("history.loginHint")}
            </p>
          ) : threadsQ.isLoading ? (
            <p className="px-2 py-3 text-center text-xs text-[var(--sb-ink-40)]">…</p>
          ) : !threadsQ.data?.length ? (
            <p className="px-2 py-3 text-center text-xs text-[var(--sb-ink-40)]">{t("history.empty")}</p>
          ) : (
            threadsQ.data.map((th) => (
              <button
                key={th.id}
                onClick={() => loadThread(th.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-[var(--sb-brand-soft)] ${th.id === threadId ? "bg-[var(--sb-brand-soft)] font-medium" : ""}`}
              >
                <span className="truncate">{th.title || `#${th.id}`}</span>
                <span className="shrink-0 text-[10px] text-[var(--sb-ink-40)]">
                  {new Date(th.updatedAt).toLocaleDateString(lang !== "zh" ? "en-US" : "zh-CN")}
                </span>
              </button>
            ))
          )}
        </div>
      )}
      {/* V126（罗总 12-02）：活跃探源卡移出滚动区、固定在滚动口正上方——对话滚动时实时状态始终可见，
          滚动内容结构上不可能从卡片上方露出；渐变尾与纯色底 #F3F8FC 同色，边缘零接缝 */}
      {srPinned && latestSrId != null && (
        <div className="relative z-20">
          <div className="px-1 pb-2 md:px-2">
            <SourcingProgressCard requestId={latestSrId} liveOfferCount={srLiveOfferCount} />
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-full h-4 bg-gradient-to-b from-[#F3F8FC] to-transparent" />
        </div>
      )}
      {/* 对话区（V120 设计包③：取消大卡片，内容直接铺在渐变主区）
          V126：探源卡吸顶时顶 padding 加高至 24px，首条内容起点避开渐变尾 */}
      {/* V136（设计包9）：空态不渲染会话滚动区，hero 占据 flex-1 */}
      {!isFresh && (
      <div ref={scrollRef} className={`sb-scroll flex-1 space-y-6 overflow-y-auto px-1 pb-2 md:px-2 ${srPinned && latestSrId != null ? "pt-6" : "pt-2"}`}>
        {turns.map((turn, i) =>
          turn.role === "user" ? (
            <div key={i} className="flex justify-end">
              {/* V120 设计包④：带图消息=蓝色悬浮气泡卡（#2F7DED），图 60×60 在上、图下文案 16px 白 */}
              <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#2F7DED] px-4 py-2.5 text-sm leading-relaxed text-white shadow-[0_6px_18px_-8px_rgba(47,125,237,0.5)]">
                {turn.imageUrl && (
                  <img src={turn.imageUrl} alt={t("chat.imageAlt")} className="mb-2 h-[60px] w-[60px] rounded-lg border border-white/20 object-cover" />
                )}
                <span className={turn.imageUrl ? "text-base" : ""}>{turn.content.replace(/^\[(?:补充|跳过补充)\]\s*/, "")}</span>
              </div>
            </div>
          ) : (
            <div key={i} className="space-y-3">
              {/* 老采购身份签 */}
              <div className="flex items-center gap-2 leading-none">
                <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--sb-ink-40)]">
                  AI Buyer
                </span>
                <span className="text-[11px] font-medium text-[var(--sb-brand)]">
                  {t("chat.aiBuyerTag")}
                </span>
              </div>
              {/* 外链识别卡：贴链接进来的，先摆读到的真实信息 */}
              {turn.linkRef && <LinkRefCard link={turn.linkRef} />}

              {/* CO-005-1 路径 A：答卡顶「按这个找的」chips（数量/目的地点改即重跑） */}
              {turn.echoChips && (
                <EchoChipsBar
                  chips={turn.echoChips}
                  doneSummary={turn.echoDone}
                  originalText={i > 0 && turns[i - 1].role === "user" ? turns[i - 1].content.replace(/^\[(?:补充|跳过补充)\]\s*/, "") : ""}
                  onEdit={(msg, doneSummary) => {
                    setTurns((ts) => ts.map((x, xi) => (xi === i ? { ...x, echoDone: doneSummary } : x)));
                    send(msg);
                  }}
                />
              )}

              {/* CO-005-1 路径 B：需求确认卡（reply 为空时卡片即回复，不渲染空气泡） */}
              {turn.confirm && (
                <ConfirmCard
                  card={turn.confirm}
                  doneSummary={turn.confirmDone}
                  originalText={i > 0 && turns[i - 1].role === "user" ? turns[i - 1].content : ""}
                  onGo={(msg, doneSummary) => {
                    setTurns((ts) => ts.map((x, xi) => (xi === i ? { ...x, confirmDone: doneSummary } : x)));
                    send(msg);
                  }}
                />
              )}

              {/* V125 思考过程折叠面板：置于结果气泡正上方、默认折叠（信任背书位），第一视觉焦点留给结果 */}
              {turn.processKw && <ProcessDoneCard turn={turn} />}

              {/* V125 过渡引导语：过程与结果之间的衔接句（两框都在时才挂） */}
              {turn.processKw && turn.content && !turn.confirm && (
                <p className="max-w-[94%] text-[12px] text-[var(--sb-ink-40)]">{t("chat.procLead")}</p>
              )}

              {turn.content && !turn.confirm ? (
                <div className="max-w-[94%] border-l-2 border-[var(--sb-brand)]/60 pl-4 text-sm leading-[1.75] whitespace-pre-wrap text-[var(--sb-ink)]">
                  {turn.content}
                </div>
              ) : null}

              {/* 「我理解的需求」来源行：AI 推断的字段亮明身份（不编数据铁律的界面化） */}
              {turn.intentSources && <IntentEcho sources={turn.intentSources} intent={turn.echoIntent} />}

              {/* 探源步骤条卡（P1）：本轮触发探源单时挂载，读实时 events 流水；
                  V106 图2——最新一张活跃单已吸顶，回合内跳过防重复 */}
              {turn.sourcingRequestId && !(srPinned && turn.sourcingRequestId === latestSrId) && (
                <SourcingProgressCard requestId={turn.sourcingRequestId} />
              )}

              {/* 补充问题卡：多题同卡一次提交 / 跳过直寻 */}
              {turn.followUp && (
                <FollowUpCard
                  card={turn.followUp}
                  doneSummary={turn.followUpDone}
                  onSubmit={(msg, doneSummary) => {
                    setTurns((ts) => ts.map((x, xi) => (xi === i ? { ...x, followUpDone: doneSummary } : x)));
                    send(msg);
                  }}
                  onSkip={() => {
                    setTurns((ts) => ts.map((x, xi) => (xi === i ? { ...x, followUpDone: t("chat.followSkippedDone") } : x)));
                    send(t("chat.followSkipMsg"));
                  }}
                />
              )}

              {/* 商品主推大卡：V120 起收进 AI优选 tab 内（见下方 offersBody），此处不再直出 */}

              {/* V117 结果区 tab 化（设计稿蓝本吸收）：商品墙（AI优选）与工厂卡（严选工厂库）收并列 tab，
                  买家按关注点切换，答卡主线不被长列表稀释。「全球热销」tab 等独立页上线再挂（不摆死 tab）。
                  只有一类结果时直出不套 tab。 */}
              {(() => {
                const hasProducts = !!(turn.products && turn.products.length > 0);
                const hasFactories = !!(turn.factories && turn.factories.length > 0);

                const factoryBody = hasFactories ? (() => {
                  const [primary, ...restAll] = turn.factories!;
                  const alternates = restAll.slice(0, 2);
                  const escaped = restAll.slice(2);
                  return (
                    /* V120 设计稿：严选工厂库 tab 内大卡全宽竖排（主推第一张带徽章），超出 3 家折叠 */
                    <div className="space-y-3">
                      <FactoryCardItem f={primary} primary topPick={turn.topPick} />
                      {alternates.map((f) => (
                        <FactoryCardItem key={f.id} f={f} />
                      ))}
                      {escaped.length > 0 && (
                        <details className="rounded-xl border border-[var(--sb-line)] bg-white px-4 py-3">
                          <summary className="cursor-pointer select-none text-xs font-semibold text-[var(--sb-brand)] underline-offset-4 hover:underline">
                            {t("chat.reshowAll", { n: escaped.length })}
                          </summary>
                          <div className="mt-3 space-y-3">
                            {escaped.map((f) => (
                              <FactoryCardItem key={f.id} f={f} />
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  );
                })() : null;

                // V120：AI优选=主推大卡（罗总拍板保留 CO-001 结构）+ 平铺商品墙；两者都在 tab 内
                const offersBody = (hasProducts || turn.product) ? (
                  <div className="space-y-3">
                    {turn.product && (
                      <ProductCard product={turn.product} quantity={turn.quantity} manualQuote={turn.manualQuote} onOpen={setDrawerOfferId} />
                    )}
                    {hasProducts && (
                      <ProductStrip products={turn.products!} quantity={turn.quantity} manualQuote={turn.manualQuote} onOpen={setDrawerOfferId} />
                    )}
                  </div>
                ) : null;

                if ((hasProducts || turn.product) && hasFactories) {
                  // V138：上一条买家消息点名「工厂」→ 默认亮严选工厂库 tab（去 [补充] 前缀再判，开跑轮原需求内嵌同样命中）
                  const prevMsg = i > 0 && turns[i - 1].role === "user" ? turns[i - 1].content.replace(/^\[(?:补充|跳过补充)\]\s*/, "") : "";
                  return (
                    <ResultTabs
                      offers={offersBody}
                      factories={factoryBody!}
                      defaultTab={FACTORY_SEEK_RE.test(prevMsg) ? "factories" : "offers"}
                    />
                  );
                }
                return (
                  <>
                    {offersBody}
                    {factoryBody}
                  </>
                );
              })()}
            </div>
          )
        )}
        {/* V138：六步大卡只在真跑轮播（sureSourcing/方括号回发/消息带数量）；缺数量的确认卡轮播轻量等待，不表演没跑的流程 */}
        {chat.isPending && (pendingKind === "sourcing" && (pendingSureRef.current || QTY_RE.test(pendingMsgRef.current)) ? <SourcingStatus /> : <ThinkingLite />)}
        <div ref={bottomRef} />
      </div>
      )}

      {/* V136（设计包9）：空态 hero——眉题 + 四态问候语 + 建议 chips + 输入卡居中复用 */}
      {isFresh && (
        <div className="sb-scroll flex flex-1 items-center justify-center overflow-y-auto px-1 py-6 md:px-2">
          <div className="mx-auto w-full max-w-[640px]">
            <p className="text-center text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--sb-brand)]">
              {t("chat.heroEyebrow")}
            </p>
            <h1 className="mt-3 text-center text-[26px] font-bold leading-snug text-[var(--sb-ink)] sm:text-[32px]">
              {heroTitle}
            </h1>
            <p className="mx-auto mt-3 max-w-[520px] text-center text-sm leading-relaxed text-[var(--sb-ink-60)]">
              {heroSub}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {(t("chat.suggestions") as string[]).map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  className="rounded-full border border-[var(--sb-line)] bg-white px-3.5 py-1.5 text-xs text-[var(--sb-ink-60)] transition-colors hover:border-[var(--sb-brand)] hover:text-[var(--sb-brand)]"
                >
                  {s} →
                </button>
              ))}
            </div>
            <div className="mt-5">{inputForm}</div>
          </div>
        </div>
      )}
      {!isFresh && inputForm}


      {/* V117 产品抽屉：商品墙/大卡点详情右侧滑出，不离开会话 */}
      {drawerOfferId && (
        <ProductDrawer offerId={drawerOfferId} quantity={null} onClose={() => setDrawerOfferId(null)} />
      )}
    </div>
    </div>
  );
}
