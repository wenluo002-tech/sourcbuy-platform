/**
 * 探源步骤条卡（P1，2026-11-18）：挂在 AI 答卡下方，跟随本轮对话触发的探源单。
 * 两端同源：只读 sourcing.get（主表+events 流水），与 Admin 看板一份真相。
 * 纪律：零假动画——每步只显示真实数量+状态；failed 必亮安抚话术+「转人工」入口（死胡同违法）。
 */
import { Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { useT } from "@/i18n";

const STEPS = ["received", "scanned", "screened", "verifying", "shortlisted", "delivered"] as const;
const STEP_LABEL: Record<string, string> = {
  received: "sr.stepReceived", scanned: "sr.stepScanned", screened: "sr.stepScreened",
  verifying: "sr.stepVerifying", shortlisted: "sr.stepShortlisted", delivered: "sr.stepDelivered",
};
const COUNT_LABEL: Record<string, string> = {
  scanned: "sr.countScan", screened: "sr.countPass", shortlisted: "sr.countShortlist",
};
const FAIL_COPY: Record<string, string> = {
  no_keyword: "sr.failNoKeyword", upstream_error: "sr.failUpstream",
  zero_candidates: "sr.failZero", manual_pending_timeout: "sr.failManualTimeout",
};

export function SourcingProgressCard({ requestId, liveOfferCount = 0 }: { requestId: number; liveOfferCount?: number }) {
  const { t } = useT();
  const q = trpc.sourcing.get.useQuery(
    { id: requestId },
    { refetchInterval: (query) => { const s = query.state.data?.status; return s && s !== "delivered" && s !== "failed" ? 8000 : false; } },
  );
  const esc = trpc.sourcing.escalate.useMutation({ onSuccess: () => void q.refetch() });
  const v = q.data;
  if (!v) return null;

  if (v.status === "failed" && esc.isSuccess) {
    // 转人工成功：状态已流转 verifying，等下一轮 refetch 自然切到步骤条
    return (
      <div className="max-w-[94%] rounded-2xl border border-[var(--sb-line)] bg-white p-4 text-[13px] text-[var(--sb-ink)]">
        {t("sr.handoffDone")}
      </div>
    );
  }

  if (v.status === "failed") {
    return (
      <div className="max-w-[94%] rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <div className="text-[13px] font-semibold text-amber-900">{t("sr.failedTitle")}</div>
        <p className="mt-1.5 text-[13px] leading-relaxed text-amber-800">
          {t(FAIL_COPY[v.failReason ?? "upstream_error"] ?? "sr.failUpstream")}
        </p>
        <button
          onClick={() => esc.mutate({ id: requestId })}
          disabled={esc.isPending}
          className="mt-3 rounded-lg bg-[var(--sb-brand)] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:opacity-90 disabled:opacity-50"
        >
          {t("sr.handoff")}
        </button>
      </div>
    );
  }

  // V106 图2（罗总拍板，两处对齐）：
  // ① 状态语义修正——transition() 在动作「完成后」写入状态，所以 status 是"已完成到哪一步"，
  //    指针应落在下一步：scanned=扫描已完成→扫描步打勾亮计数、指针停在 AI 初筛（P3 未上线前如实显示排队中）。
  //    旧映射把 scanned 当"扫描进行中"，探源单终身停在扫描步——罗总截图说的"形同虚设"根因。
  // ② 与商品墙对齐——本轮聊天已真实搜到 N 款在售、探源单还停在 received（TXGC 扫描未回）时，
  //    扫描步按本轮真实搜索结果显示完成（计数=N 款在售）；后端事件流水写入后以其为准。
  const STATUS_IDX: Record<string, number> = {
    received: 1, scanned: 2, screened: 3, verifying: 3, shortlisted: 4, delivered: 5,
  };
  const rawIdx = STATUS_IDX[v.status] ?? STEPS.indexOf(v.status as (typeof STEPS)[number]);
  const stageIdx = v.status === "received" && liveOfferCount > 0 ? STEPS.indexOf("screened") : rawIdx;
  const lastCountOf = (stage: string) => {
    const ev = [...v.events].reverse().find((e) => e.stage === stage);
    return ev?.count ?? null;
  };
  const done = (i: number) => i < stageIdx;
  const current = (i: number) => i === stageIdx;

  return (
    <div className="max-w-[94%] rounded-2xl border border-[var(--sb-line)] bg-white p-4">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold text-[var(--sb-ink)]">
          {t(v.status === "delivered" ? "sr.cardTitleDone" : "sr.cardTitle")}
        </span>
        <span className="text-[11px] text-[var(--sb-ink-40)]">{v.requestNo}</span>
      </div>
      {/* V122：横向胶囊步骤条——当前步骤高亮、已完成亮蓝勾、未到步骤置灰 */}
      <div className="mt-3 flex items-start gap-1 overflow-x-auto pb-1">
        {STEPS.map((s, i) => {
          const cnt = lastCountOf(s);
          const labelKey = COUNT_LABEL[s];
          // 对齐态：扫描步的事件流水还没写入，用本轮搜索的真实款数（口径=在售款，不是档案家数）
          const liveCnt = s === "scanned" && cnt == null && done(i) && liveOfferCount > 0 ? liveOfferCount : null;
          const pillCls = done(i)
            ? "bg-[var(--sb-brand)]/10 text-[var(--sb-brand)]"
            : current(i)
              ? "bg-[var(--sb-brand)] text-white shadow-[0_2px_6px_rgba(47,125,237,0.35)]"
              : "bg-[#e2e8f0] text-[#94a3b8]";
          return (
            <div key={s} className="flex min-w-[64px] flex-1 flex-col items-center text-center">
              <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] leading-tight font-medium ${pillCls}`}>
                {done(i) && (
                  <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M2.5 6.2 4.8 8.5 9.5 3.5" />
                  </svg>
                )}
                {t(STEP_LABEL[s])}
              </span>
              <span className={`mt-1 text-[10px] leading-tight ${done(i) || current(i) ? "text-[var(--sb-ink-40)]" : "text-[#b6c2d1]"}`}>
                {liveCnt != null
                  ? t("sr.countOffer").replace("{n}", String(liveCnt))
                  : done(i) && cnt != null && labelKey
                    ? t(labelKey).replace("{n}", String(cnt))
                    : current(i) && v.status !== "delivered"
                      // 扫描已完成、粗筛未启动（P3 未上线）：如实说"排队中"，不谎称"进行中"
                      ? v.status === "scanned" && s === "screened"
                        ? t("sr.pending")
                        : t("sr.running")
                      : done(i) || current(i)
                        ? ""
                        : t("sr.pending")}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-[var(--sb-line)] pt-2.5">
        <span className="text-[11px] text-[var(--sb-ink-40)]">
          {v.slaHours != null ? t("sr.promised").replace("{n}", String(v.slaHours)) : t("sr.etaOnly")}
        </span>
        {/* V122（罗总 12-02 拍板）：蓝色渐变填充按钮——#6CA7FE→#317FEE、投影 rgba(90,155,249,0.3) Y4 模糊4、16px Bold 白字 */}
        <Link
          to={`/sourcing/${v.id}`}
          className="rounded-xl bg-[linear-gradient(180deg,#6CA7FE_0%,#317FEE_100%)] px-5 py-2 text-[16px] font-bold text-white shadow-[0_4px_4px_rgba(90,155,249,0.3)] transition-opacity hover:opacity-90"
        >
          {t("sr.viewDetail")}
        </Link>
      </div>
    </div>
  );
}
