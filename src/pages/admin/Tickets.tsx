import { useEffect, useMemo, useState } from "react";
import { trpc } from "@/providers/trpc";
import { ADM, fmtTime } from "./ui";

/* ============================================================================
 * CS-M4 工单后台：队列（SLA 倒计时排序+超时红标）/ AI 预填草稿 / 一键发 / 指标看板
 * 拍板口径：AI 起草、人工过目、一键发——发出去的稿是人定的；
 * 置信闸不过的题不产草稿（防止 AI 把幻觉递给专员）；内部状态不外露给买家。
 * ========================================================================== */

const STATUS_LABEL: Record<string, string> = {
  pending_platform: "待平台处理",
  pending_buyer: "待买家补充",
  verifying: "核实中",
  answered: "已答复",
  resolved: "已解决",
};
const TYPE_LABEL: Record<string, string> = { verify: "核实", handoff: "转人工", message: "留言" };
const OPEN_STATUSES = ["pending_platform", "pending_buyer", "verifying"];

function slaInfo(slaDue: string | null, status: string): { text: string; overdue: boolean } {
  if (!slaDue || status === "answered" || status === "resolved") return { text: "—", overdue: false };
  const ms = new Date(slaDue).getTime() - Date.now();
  const overdue = ms < 0;
  const abs = Math.abs(ms);
  const h = Math.floor(abs / 3600_000);
  const m = Math.floor((abs % 3600_000) / 60_000);
  return { text: overdue ? `超时 ${h}h${m}m` : `剩 ${h}h${m}m`, overdue };
}

interface TicketRow {
  id: number;
  ticketNo: string;
  type: string;
  status: string;
  summary: string;
  question: string;
  slaDue: string | null;
  createdAt: string;
  offerId: string | null;
  memberId: string | null;
  orderId: string | null;
  contactWhatsapp: string | null;
  contactEmail: string | null;
  notifyChannel: string;
  whatsappConsent: boolean;
}

export default function AdminTickets() {
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);

  const statsQ = trpc.csAdmin.stats.useQuery(undefined, { refetchInterval: 30_000 });
  const listQ = trpc.csAdmin.tickets.useQuery({ status: status as any, page, pageSize: 20 });

  const s = statsQ.data;
  const autoRate = s && s.buyerMessages > 0 ? Math.round((s.aiMessages / s.buyerMessages) * 100) : null;

  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 600, margin: "0 0 4px" }}>客服工单</h1>
      <p style={{ fontSize: 12, color: ADM.ink40, margin: "0 0 20px" }}>
        SLA 24 小时（工作时间 9:00–18:00 顺延）· AI 预填草稿、人工过目一键发
      </p>

      {/* 指标看板（真实计数，没有就是 0——不摆假数字） */}
      <div className="adm-kpi-grid" style={{ display: "grid", gridTemplateColumns: "repeat(6,1fr)", gap: 12, marginBottom: 22 }}>
        {[
          { label: "买家消息", value: s?.buyerMessages },
          { label: "AI 回复", value: s?.aiMessages },
          { label: "专员回复", value: s?.agentMessages },
          { label: "AI 应答率", value: autoRate != null ? `${autoRate}%` : null },
          { label: "工单总数", value: s?.ticketsTotal },
          { label: "SLA 超时", value: s?.ticketsOverdue, bad: (s?.ticketsOverdue ?? 0) > 0 },
        ].map((k) => (
          <div key={k.label} style={{ background: "#fff", border: `1px solid ${ADM.line}`, borderRadius: 10, padding: "12px 14px" }}>
            <div style={{ fontSize: 11, color: ADM.ink40 }}>{k.label}</div>
            <div style={{ marginTop: 4, fontSize: 20, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: k.bad ? ADM.bad : ADM.ink }}>
              {k.value == null ? "—" : k.value}
            </div>
          </div>
        ))}
      </div>

      {/* 状态筛选 */}
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        {[{ k: undefined, zh: "全部" }, ...OPEN_STATUSES.map((k) => ({ k, zh: STATUS_LABEL[k] })), { k: "answered", zh: "已答复" }, { k: "resolved", zh: "已解决" }].map((f) => (
          <button
            key={f.zh}
            type="button"
            onClick={() => { setStatus(f.k); setPage(1); setSelected(null); }}
            style={{
              padding: "6px 14px", fontSize: 12.5, borderRadius: 999, cursor: "pointer",
              border: `1px solid ${status === f.k ? ADM.brand : ADM.line}`,
              background: status === f.k ? "rgba(47,157,240,0.08)" : "#fff",
              color: status === f.k ? ADM.brandDeep : ADM.ink60,
              fontWeight: status === f.k ? 600 : 400,
            }}
          >
            {f.zh}
          </button>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: selected ? "minmax(340px, 5fr) minmax(380px, 6fr)" : "1fr", gap: 16, alignItems: "start" }}>
        {/* 队列（后端已按 slaDue 升序） */}
        <div style={{ background: "#fff", border: `1px solid ${ADM.line}`, borderRadius: 10, overflow: "hidden" }}>
          {listQ.isLoading ? (
            <p style={{ padding: 24, fontSize: 13, color: ADM.ink40 }}>加载中…</p>
          ) : (listQ.data?.rows.length ?? 0) === 0 ? (
            <p style={{ padding: 24, fontSize: 13, color: ADM.ink40 }}>当前筛选下暂无工单</p>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
              <thead>
                <tr style={{ background: ADM.paper, textAlign: "left" }}>
                  {["工单号", "类型", "摘要", "状态", "SLA", "创建时间"].map((h) => (
                    <th key={h} style={{ padding: "9px 12px", fontWeight: 500, color: ADM.ink40, fontSize: 11 }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(listQ.data!.rows as unknown as TicketRow[]).map((t) => {
                  const sla = slaInfo(t.slaDue, t.status);
                  return (
                    <tr
                      key={t.id}
                      onClick={() => setSelected(t.id)}
                      style={{ cursor: "pointer", borderTop: `1px solid ${ADM.line}`, background: selected === t.id ? "rgba(47,157,240,0.05)" : undefined }}
                    >
                      <td style={{ padding: "10px 12px", fontVariantNumeric: "tabular-nums", fontWeight: 500 }}>{t.ticketNo}</td>
                      <td style={{ padding: "10px 12px", color: ADM.ink60 }}>{TYPE_LABEL[t.type] ?? t.type}</td>
                      <td style={{ padding: "10px 12px", maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.summary}</td>
                      <td style={{ padding: "10px 12px" }}>
                        <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: OPEN_STATUSES.includes(t.status) ? "rgba(47,157,240,0.1)" : "rgba(28,26,22,0.06)", color: OPEN_STATUSES.includes(t.status) ? ADM.brandDeep : ADM.ink60 }}>
                          {STATUS_LABEL[t.status] ?? t.status}
                        </span>
                      </td>
                      <td style={{ padding: "10px 12px", fontVariantNumeric: "tabular-nums", color: sla.overdue ? ADM.bad : ADM.ink60, fontWeight: sla.overdue ? 600 : 400 }}>
                        {sla.text}
                      </td>
                      <td style={{ padding: "10px 12px", color: ADM.ink40, fontVariantNumeric: "tabular-nums" }}>{fmtTime(t.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {(listQ.data?.total ?? 0) > 20 && (
            <div style={{ display: "flex", justifyContent: "center", gap: 10, padding: 12, borderTop: `1px solid ${ADM.line}` }}>
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} style={{ fontSize: 12, color: ADM.brand, background: "none", border: "none", cursor: "pointer" }}>上一页</button>
              <span style={{ fontSize: 12, color: ADM.ink40 }}>{page} / {Math.ceil((listQ.data!.total) / 20)}</span>
              <button type="button" disabled={page * 20 >= (listQ.data?.total ?? 0)} onClick={() => setPage((p) => p + 1)} style={{ fontSize: 12, color: ADM.brand, background: "none", border: "none", cursor: "pointer" }}>下一页</button>
            </div>
          )}
        </div>

        {selected != null && <TicketDetail ticketId={selected} onReplied={() => { listQ.refetch(); statsQ.refetch(); }} />}
      </div>
    </div>
  );
}

function TicketDetail({ ticketId, onReplied }: { ticketId: number; onReplied: () => void }) {
  const detailQ = trpc.csAdmin.detail.useQuery({ ticketId });
  const draftMut = trpc.csAdmin.draft.useMutation();
  const replyMut = trpc.csAdmin.reply.useMutation({ onSuccess: () => { setText(""); onReplied(); detailQ.refetch(); } });
  const [text, setText] = useState("");
  const [draftNote, setDraftNote] = useState<string | null>(null);

  useEffect(() => { setText(""); setDraftNote(null); }, [ticketId]);

  const d = detailQ.data;
  const t = d?.ticket as unknown as TicketRow | undefined;
  const snap = d?.productSnapshot as any;

  const genDraft = () => {
    setDraftNote(null);
    draftMut.mutate({ ticketId }, {
      onSuccess: (r) => {
        if (r.gated || !r.draft) setDraftNote("AI 无法确认这道题（置信闸未过），请人工核实后回复——草稿留空是刻意的。");
        else { setText(r.draft); setDraftNote(`AI 草稿已填入（依据 ${r.evidence.length} 条档案），请过目修改后再发。`); }
      },
      onError: () => setDraftNote("草稿生成失败，请重试或直接手写。"),
    });
  };

  if (!d || !t) return <div style={{ background: "#fff", border: `1px solid ${ADM.line}`, borderRadius: 10, padding: 24, fontSize: 13, color: ADM.ink40 }}>加载中…</div>;

  const contact = [t.contactWhatsapp ? `WhatsApp ${t.contactWhatsapp}${t.whatsappConsent ? "（已授权通知）" : "（未授权通知）"}` : null, t.contactEmail].filter(Boolean).join(" · ");

  return (
    <div style={{ background: "#fff", border: `1px solid ${ADM.line}`, borderRadius: 10, padding: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
        <strong style={{ fontSize: 15, fontVariantNumeric: "tabular-nums" }}>{t.ticketNo}</strong>
        <span style={{ fontSize: 11, color: ADM.ink40 }}>{TYPE_LABEL[t.type]} · {fmtTime(t.createdAt)}</span>
      </div>
      <p style={{ margin: "10px 0 0", fontSize: 13, lineHeight: 1.6 }}>{t.question}</p>
      <div style={{ marginTop: 8, fontSize: 11.5, color: ADM.ink60, display: "grid", gap: 3 }}>
        {t.offerId && <span>关联商品：{t.offerId}{snap?.found && snap.product ? `（${snap.product.title}）` : "（档案缺失）"}</span>}
        {t.orderId && <span>关联订单：{t.orderId}</span>}
        {contact && <span>联系方式：{contact} · 通知渠道 {t.notifyChannel}</span>}
      </div>

      {/* 商品档案要点（AI 预填的数据源，专员一眼核对） */}
      {snap?.found && snap.evidence?.length > 0 && (
        <details style={{ marginTop: 12, border: `1px solid ${ADM.line}`, borderRadius: 8, padding: "8px 12px" }}>
          <summary style={{ fontSize: 12, color: ADM.ink60, cursor: "pointer" }}>商品档案（{snap.evidence.length} 条）</summary>
          <ul style={{ margin: "8px 0 0", padding: 0, listStyle: "none", fontSize: 11.5, color: ADM.ink60, display: "grid", gap: 4 }}>
            {snap.evidence.slice(0, 12).map((e: any) => (
              <li key={e.field}><b style={{ color: ADM.ink }}>{e.label}</b>：{typeof e.value === "string" ? e.value : JSON.stringify(e.value)}</li>
            ))}
          </ul>
        </details>
      )}

      {/* 会话上下文（最近 10 条） */}
      <div style={{ marginTop: 12 }}>
        <div style={{ fontSize: 11, color: ADM.ink40, marginBottom: 6 }}>会话上下文（最近 {Math.min(10, d.messages.length)} 条）</div>
        <div style={{ maxHeight: 180, overflowY: "auto", display: "grid", gap: 5, border: `1px solid ${ADM.line}`, borderRadius: 8, padding: 10, background: ADM.paper }}>
          {d.messages.slice(-10).map((m: any) => (
            <div key={m.id} style={{ fontSize: 11.5, color: ADM.ink60 }}>
              <b style={{ color: m.role === "buyer" ? ADM.brandDeep : m.role === "ai" ? ADM.good : ADM.ink40 }}>
                {m.role === "buyer" ? "买家" : m.role === "ai" ? "AI" : m.role === "agent" ? "专员" : "系统"}
              </b>{" "}
              {m.content.slice(0, 160)}
            </div>
          ))}
        </div>
      </div>

      {/* AI 预填 + 一键发（发出去的稿是人定的——拍板口径） */}
      <div style={{ marginTop: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={genDraft}
            disabled={draftMut.isPending || !OPEN_STATUSES.includes(t.status)}
            style={{ padding: "6px 14px", fontSize: 12.5, borderRadius: 8, border: `1px solid ${ADM.brand}`, background: "rgba(47,157,240,0.08)", color: ADM.brandDeep, cursor: "pointer" }}
          >
            {draftMut.isPending ? "生成中…" : "AI 预填草稿"}
          </button>
          {draftNote && <span style={{ fontSize: 11, color: ADM.ink40 }}>{draftNote}</span>}
          {/* bad case 一键回流（文哥 P1-5：用例库自己长，人工归类零模型依赖） */}
          <BadCaseMarker ticketId={ticketId} />
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          maxLength={5000}
          placeholder="回复内容（可用 AI 预填后修改）"
          style={{ width: "100%", boxSizing: "border-box", border: `1px solid ${ADM.line}`, borderRadius: 8, padding: 10, fontSize: 13, fontFamily: "inherit", resize: "vertical" }}
        />
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
          <button
            type="button"
            disabled={!text.trim() || replyMut.isPending || !OPEN_STATUSES.includes(t.status)}
            onClick={() => replyMut.mutate({ ticketId, text: text.trim() })}
            style={{ padding: "8px 22px", fontSize: 13, fontWeight: 600, borderRadius: 8, border: "none", background: ADM.brand, color: "#fff", cursor: "pointer", opacity: !text.trim() || !OPEN_STATUSES.includes(t.status) ? 0.4 : 1 }}
          >
            {replyMut.isPending ? "发送中…" : "发送答复"}
          </button>
        </div>
        {!OPEN_STATUSES.includes(t.status) && (
          <p style={{ marginTop: 6, fontSize: 11, color: ADM.ink40, textAlign: "right" }}>该工单已关闭，无需回复</p>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * bad case 一键回流（文哥 P1-5 一期口径）：
 * 专员在处理工单时一眼识别 AI 失误 → 选六类枚举 → 落 db/bad_cases.jsonl；
 * 人工归类零模型依赖，二期再上 LLM 自动归类链路。
 * ========================================================================== */
const BAD_CASE_CATEGORIES: { key: string; zh: string }[] = [
  { key: "price_dirty", zh: "价格脏数据" },
  { key: "self_expose", zh: "自我暴露（内部视角泄漏）" },
  { key: "low_conf_hardrun", zh: "低置信硬跑" },
  { key: "retail_misroute", zh: "零售意图误判" },
  { key: "quality_ungrounded", zh: "质量断言无据" },
  { key: "other", zh: "其他" },
];

function BadCaseMarker({ ticketId }: { ticketId: number }) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("price_dirty");
  const [note, setNote] = useState("");
  const [doneAt, setDoneAt] = useState<number | null>(null);
  const mut = trpc.csAdmin.markBadCase.useMutation({
    onSuccess: () => { setDoneAt(Date.now()); setOpen(false); setNote(""); },
  });

  useEffect(() => { setOpen(false); setNote(""); setDoneAt(null); setCategory("price_dirty"); }, [ticketId]);

  if (doneAt != null) {
    return (
      <span style={{ fontSize: 11, color: ADM.good }}>
        ✓ 已回流入库 {fmtTime(new Date(doneAt).toISOString())}
      </span>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{ padding: "6px 14px", fontSize: 12.5, borderRadius: 8, border: `1px solid ${ADM.bad}`, background: "rgba(217,83,79,0.06)", color: ADM.bad, cursor: "pointer" }}
      >
        标记 bad case
      </button>
    );
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 10px", border: `1px dashed ${ADM.bad}`, borderRadius: 8, background: "rgba(217,83,79,0.04)" }}>
      <select
        value={category}
        onChange={(e) => setCategory(e.target.value)}
        style={{ fontSize: 12, padding: "5px 8px", borderRadius: 6, border: `1px solid ${ADM.line}`, background: "#fff" }}
      >
        {BAD_CASE_CATEGORIES.map((c) => (
          <option key={c.key} value={c.key}>{c.zh}</option>
        ))}
      </select>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={500}
        placeholder="备注（可选，如：哪一句有问题）"
        style={{ fontSize: 12, padding: "5px 8px", borderRadius: 6, border: `1px solid ${ADM.line}`, flex: "1 1 160px", minWidth: 140 }}
      />
      <button
        type="button"
        disabled={mut.isPending}
        onClick={() => mut.mutate({ ticketId, category: category as any, note: note.trim() || undefined })}
        style={{ padding: "5px 12px", fontSize: 12, borderRadius: 6, border: "none", background: ADM.bad, color: "#fff", cursor: "pointer", opacity: mut.isPending ? 0.5 : 1 }}
      >
        {mut.isPending ? "写入中…" : "确认标记"}
      </button>
      <button
        type="button"
        onClick={() => { setOpen(false); setNote(""); }}
        style={{ padding: "5px 10px", fontSize: 12, borderRadius: 6, border: `1px solid ${ADM.line}`, background: "#fff", color: ADM.ink60, cursor: "pointer" }}
      >
        取消
      </button>
      {mut.isError && <span style={{ fontSize: 11, color: ADM.bad }}>写入失败，请重试</span>}
    </div>
  );
}
