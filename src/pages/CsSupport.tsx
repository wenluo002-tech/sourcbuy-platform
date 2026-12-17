import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { trpc } from "@/providers/trpc";
import { useT } from "@/i18n";
import { getAnonId, useAuth } from "@/auth";

/* ============================================================================
 * 客服中心（M3b）：一个长期会话 + AI 专员即时答 + 人工接管 + 工单闭环
 * 拍板口径：
 *  - 人工状态一期只上「在线/休息」两态（工作时间 9:00–18:00 北京时间，确定性口径不假造坐席）
 *  - 关联对象一期三种：采购需求/商品/订单；「当前咨询对象」可切换，系统消息明示无需重复描述
 *  - 四类消息身份（我/AI 专员/专员/系统）必须明确文字标识
 *  - 待核实卡：提交即处理中防连点；防重复建单由后端 leaveContact 幂等兜底
 *  - 转人工/工厂核实自动携带上下文；离线留言带 24 小时数字口径，禁模糊话术
 *  - 一期只出现 WhatsApp 通知授权与真实发送状态
 * ========================================================================== */

type Role = "buyer" | "ai" | "agent" | "system";

interface EvidenceEntry {
  field: string;
  label: string;
  value: unknown;
  source: string;
  updatedAt: string | null;
}

interface MsgPayload {
  evidence?: EvidenceEntry[];
  gaps?: string[];
  verifyCard?: { question: string; gapHint?: string };
  orderCard?: { mode: "pick_or_single" };
  cta?: "confirm_qty" | "add_list" | "ask_price" | null;
  ticketNo?: string;
  status?: string;
  summary?: string;
  type?: string;
  offerId?: string | null;
  memberId?: string | null;
  agentOnline?: boolean;
}

interface CsMessage {
  id: number;
  role: Role;
  intent: string | null;
  content: string;
  payload: MsgPayload | null;
  createdAt: string;
}

interface CsTicket {
  id: number;
  ticketNo: string;
  type: "verify" | "handoff" | "message";
  status: "pending_platform" | "pending_buyer" | "verifying" | "answered" | "resolved";
  question: string;
  summary: string;
  slaDue: string | null;
  createdAt: string;
}

const TICKET_FLOW = ["pending_platform", "verifying", "answered", "resolved"] as const;

/** 北京时间小时（确定性口径：9:00–18:00 在线，其余休息——一期无坐席系统，不假造状态） */
function beijingHour(): number {
  return new Date(Date.now() + 8 * 3600_000).getUTCHours();
}
function agentOnlineNow(): boolean {
  const h = beijingHour();
  return h >= 9 && h < 18;
}

/* ---------- 四类身份文字标识（拍板：必须明确标识） ---------- */
function RoleTag({ role }: { role: Role }) {
  const { t } = useT();
  const map: Record<Role, { key: string; cls: string }> = {
    buyer: { key: "cs.youTag", cls: "bg-[var(--sb-brand)] text-white" },
    ai: { key: "cs.aiTag", cls: "bg-[#EBF2FE] text-[var(--sb-brand)]" },
    agent: { key: "cs.agentTag", cls: "bg-[#FFF4E5] text-[#B25E09]" },
    system: { key: "cs.systemTag", cls: "bg-[var(--sb-paper)] text-[var(--sb-ink-40)]" },
  };
  const m = map[role];
  return (
    <span className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-semibold ${m.cls}`}>
      {t(m.key)}
    </span>
  );
}

/* ---------- 依据区（回答结论的真实出处：字段/值/来源/更新时间） ---------- */
function EvidenceBlock({ evidence, gaps }: { evidence: EvidenceEntry[]; gaps?: string[] }) {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  if (!evidence.length && !(gaps?.length)) return null;
  const fmtTime = (s: string | null) => {
    if (!s) return null;
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return s;
    return d.toLocaleDateString(lang === "zh" ? "zh-CN" : "en-US", { year: "numeric", month: "2-digit", day: "2-digit" });
  };
  return (
    <div className="mt-2 rounded-lg border border-[var(--sb-line)] bg-[var(--sb-paper)] px-3 py-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 text-left text-[11px] font-medium text-[var(--sb-ink-60)]"
      >
        <svg width="9" height="9" viewBox="0 0 12 12" fill="none" aria-hidden className={`shrink-0 transition-transform ${open ? "rotate-90" : ""}`}>
          <path d="m4 2.5 4 3.5-4 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {t("cs.evidenceTitle")}
        <span className="text-[var(--sb-ink-40)]">({evidence.length})</span>
      </button>
      {open && (
        <ul className="mt-2 space-y-1.5 border-t border-[var(--sb-line)] pt-2">
          {evidence.map((e) => (
            <li key={e.field} className="text-[11px] leading-relaxed text-[var(--sb-ink-60)]">
              <span className="font-medium text-[var(--sb-ink)]">{e.label}：</span>
              <span>{typeof e.value === "string" ? e.value : JSON.stringify(e.value)}</span>
              <span className="ml-1.5 text-[10px] text-[var(--sb-ink-40)]">
                {t(`cs.evidenceFrom.${e.source}`) !== `cs.evidenceFrom.${e.source}` ? t(`cs.evidenceFrom.${e.source}`) : e.source}
                {e.updatedAt ? ` · ${t("cs.evidenceUpdated", { t: fmtTime(e.updatedAt) })}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!!gaps?.length && (
        <p className="mt-1.5 text-[10px] leading-relaxed text-[var(--sb-ink-40)]">
          {t("cs.gapTitle")}：{gaps.join("、")}
        </p>
      )}
    </div>
  );
}

/* ---------- 待核实消息卡（提交即处理中防连点；后端幂等兜底不重复建单） ---------- */
function VerifyCard({
  card,
  threadId,
  anonKey,
  onDone,
}: {
  card: { question: string; gapHint?: string };
  threadId: number;
  anonKey: string | undefined;
  onDone: (ticketNo: string) => void;
}) {
  const { t } = useT();
  const [state, setState] = useState<"idle" | "submitting" | "done">("idle");
  const mut = trpc.cs.leaveContact.useMutation({
    onSuccess: (r) => {
      setState("done");
      onDone(r.ticket.ticketNo);
    },
    onError: () => setState("idle"),
  });
  return (
    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5" data-testid="cs-verify-card">
      <p className="text-[12px] font-semibold text-[#8a5a00]">{t("cs.verifyTitle")}</p>
      {card.gapHint && <p className="mt-1 text-[11px] text-[var(--sb-ink-60)]">{card.gapHint}</p>}
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={state !== "idle"}
          onClick={() => {
            setState("submitting");
            mut.mutate({ threadId, anonKey, type: "verify", question: card.question.slice(0, 500) });
          }}
          className="rounded-lg bg-[var(--sb-brand)] px-3.5 py-1.5 text-[12px] font-medium text-white transition-opacity disabled:opacity-50"
        >
          {state === "done" ? t("cs.verifySubmitted") : state === "submitting" ? t("cs.sending") : t("cs.verifySubmit")}
        </button>
      </div>
    </div>
  );
}

/* ---------- 订单选择卡（一期只读：选单出摘要，高风险操作只引导专员） ---------- */
function OrderPickCard({ onPick }: { onPick: (text: string) => void }) {
  const { t } = useT();
  const { me } = useAuth();
  const q = trpc.orders.list.useQuery(undefined, { enabled: !!me });
  if (!me) {
    return (
      <div className="mt-2 rounded-xl border border-[var(--sb-line)] bg-white p-3.5 text-[12px] text-[var(--sb-ink-60)]">
        {t("cs.orderLogin")}
        <Link to="/login?next=/support" className="ml-1.5 font-medium text-[var(--sb-brand)] underline-offset-4 hover:underline">
          {t("cs.orderLoginGo")}
        </Link>
      </div>
    );
  }
  const rows = (q.data ?? []) as { id: number; orderNo?: string; title?: string; status?: string }[];
  return (
    <div className="mt-2 rounded-xl border border-[var(--sb-line)] bg-white p-3.5" data-testid="cs-order-card">
      <p className="text-[12px] font-semibold text-[var(--sb-ink)]">{t("cs.orderPickTitle")}</p>
      {q.isLoading ? (
        <p className="mt-2 text-[11px] text-[var(--sb-ink-40)]">{t("cs.loading")}</p>
      ) : rows.length === 0 ? (
        <p className="mt-2 text-[11px] text-[var(--sb-ink-40)]">{t("cs.orderEmpty")}</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {rows.slice(0, 5).map((o) => (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => onPick(`${o.orderNo ?? o.id}`)}
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--sb-line)] px-3 py-2 text-left text-[12px] transition-colors hover:border-[var(--sb-brand)]/50"
              >
                <span className="min-w-0 truncate font-medium text-[var(--sb-ink)]">{o.orderNo ?? `#${o.id}`}</span>
                <span className="shrink-0 text-[11px] text-[var(--sb-ink-40)]">{o.status ?? ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[10px] leading-relaxed text-[var(--sb-ink-40)]">{t("cs.orderReadonlyNote")}</p>
    </div>
  );
}

/* ---------- 工单进度卡（买家可见五状态，一状态一主按钮；「仍需帮助」回原工单） ---------- */
function TicketCard({ ticket, onResolve }: { ticket: CsTicket; onResolve: (id: number, solved: boolean) => void }) {
  const { t, lang } = useT();
  const idx = ticket.status === "pending_buyer" ? 1 : TICKET_FLOW.indexOf(ticket.status as (typeof TICKET_FLOW)[number]);
  return (
    <div className="rounded-xl border border-[var(--sb-line)] bg-white p-3.5" data-testid="cs-ticket-card">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-semibold text-[var(--sb-ink)]">{ticket.ticketNo}</span>
        <span className="rounded-full bg-[var(--sb-brand-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--sb-brand)]">
          {t(`cs.ticketStatus.${ticket.status}`)}
        </span>
      </div>
      <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-[var(--sb-ink-60)]">{ticket.summary}</p>
      {/* 五状态进度点（pending_buyer 高亮第二步并明示"待您补充"） */}
      <div className="mt-2.5 flex items-center gap-1">
        {TICKET_FLOW.map((s, i) => (
          <span key={s} className="flex flex-1 items-center gap-1">
            <span
              className={`h-1.5 flex-1 rounded-full ${
                ticket.status === "resolved" || i < idx
                  ? "bg-[var(--sb-brand)]"
                  : i === idx
                    ? ticket.status === "pending_buyer"
                      ? "bg-amber-400"
                      : "bg-[var(--sb-brand)]/60"
                    : "bg-[var(--sb-line)]"
              }`}
            />
          </span>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[9px] text-[var(--sb-ink-40)]">
        {TICKET_FLOW.map((s) => (
          <span key={s}>{t(`cs.ticketStatus.${s}`)}</span>
        ))}
      </div>
      {ticket.slaDue && ticket.status !== "answered" && ticket.status !== "resolved" && (
        <p className="mt-2 text-[10px] text-[var(--sb-ink-40)]">
          {t("cs.ticketSla", {
            t: new Date(ticket.slaDue).toLocaleString(lang === "zh" ? "zh-CN" : "en-US", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }),
          })}
        </p>
      )}
      {ticket.status === "answered" && (
        <div className="mt-2.5 flex gap-2 border-t border-[var(--sb-line)] pt-2.5">
          <button
            type="button"
            onClick={() => onResolve(ticket.id, true)}
            className="rounded-lg bg-[var(--sb-brand)] px-3.5 py-1.5 text-[12px] font-medium text-white"
          >
            {t("cs.ticketSolved")}
          </button>
          <button
            type="button"
            onClick={() => onResolve(ticket.id, false)}
            className="rounded-lg border border-[var(--sb-line)] px-3.5 py-1.5 text-[12px] text-[var(--sb-ink-60)]"
          >
            {t("cs.ticketNeedHelp")}
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- 转人工确认卡（在线）/ 离线留言卡（休息）：一期 WhatsApp 授权真实口径 ---------- */
function HandoffCard({
  threadId,
  anonKey,
  online,
  draft,
  onDone,
  onCancel,
}: {
  threadId: number;
  anonKey: string | undefined;
  online: boolean;
  draft: string;
  onDone: (ticketNo: string) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const [question, setQuestion] = useState(draft);
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"idle" | "submitting" | "done">("idle");
  const mut = trpc.cs.leaveContact.useMutation({
    onSuccess: (r) => {
      setState("done");
      onDone(r.ticket.ticketNo);
    },
    onError: () => setState("idle"),
  });
  const submit = () => {
    if (!question.trim() || state !== "idle") return;
    setState("submitting");
    const notifyChannel = whatsapp && consent ? "whatsapp" : email ? "email" : "site";
    mut.mutate({
      threadId,
      anonKey,
      type: online ? "handoff" : "message",
      question: question.trim().slice(0, 500),
      email: email.trim() || undefined,
      whatsapp: whatsapp.trim() || undefined,
      whatsappConsent: consent,
      notifyChannel,
    });
  };
  return (
    <div className="rounded-xl border border-[var(--sb-brand)]/30 bg-white p-4" data-testid="cs-handoff-card">
      <p className="text-[13px] font-semibold text-[var(--sb-ink)]">
        {online ? t("cs.handoffConfirmTitle") : t("cs.leaveTitle")}
      </p>
      <p className="mt-1 text-[11px] leading-relaxed text-[var(--sb-ink-60)]">
        {online ? t("cs.handoffConfirmBody") : t("cs.leaveBody")}
      </p>
      <textarea
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        rows={3}
        maxLength={500}
        className="mt-2.5 w-full rounded-lg border border-[var(--sb-line)] px-3 py-2 text-[12.5px] outline-none focus:border-[var(--sb-brand)]"
      />
      {!online && (
        <div className="mt-2.5 space-y-2">
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            type="email"
            placeholder={t("cs.leaveEmail")}
            className="w-full rounded-lg border border-[var(--sb-line)] px-3 py-2 text-[12.5px] outline-none focus:border-[var(--sb-brand)]"
          />
          <input
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder={t("cs.leaveWhatsapp")}
            className="w-full rounded-lg border border-[var(--sb-line)] px-3 py-2 text-[12.5px] outline-none focus:border-[var(--sb-brand)]"
          />
          {whatsapp.trim() && (
            <label className="flex items-start gap-2 text-[11px] leading-relaxed text-[var(--sb-ink-60)]">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
              {t("cs.leaveConsent")}
            </label>
          )}
        </div>
      )}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={!question.trim() || state !== "idle"}
          onClick={submit}
          className="rounded-lg bg-[var(--sb-brand)] px-4 py-1.5 text-[12.5px] font-medium text-white transition-opacity disabled:opacity-40"
        >
          {state === "done" ? t("cs.leaveDoneBtn") : state === "submitting" ? t("cs.sending") : online ? t("cs.handoffConfirmGo") : t("cs.leaveSubmit")}
        </button>
        {state === "idle" && (
          <button type="button" onClick={onCancel} className="rounded-lg border border-[var(--sb-line)] px-4 py-1.5 text-[12.5px] text-[var(--sb-ink-60)]">
            {t("cs.handoffCancel")}
          </button>
        )}
      </div>
    </div>
  );
}

/* ---------- 系统消息条（context_switched / ticket_created / agent_joined…） ---------- */
function SystemLine({ msg }: { msg: CsMessage }) {
  const { t } = useT();
  let text = msg.content;
  if (msg.content === "context_switched") text = t("cs.contextSwitched");
  else if (msg.content.startsWith("ticket_created:")) text = t("cs.ticketCreated", { no: msg.payload?.ticketNo ?? "" });
  else if (msg.content.startsWith("ticket_answered:")) text = t("cs.ticketAnswered", { no: msg.payload?.ticketNo ?? "" });
  else if (msg.content === "agent_joined") text = t("cs.agentJoined");
  else if (msg.content === "agent_left") text = t("cs.agentLeft");
  return (
    <div className="flex justify-center">
      <span className="rounded-full bg-[var(--sb-paper)] px-3 py-1 text-[10.5px] text-[var(--sb-ink-40)]">{text}</span>
    </div>
  );
}

/* ============================== 主页面 ============================== */

export default function CsSupport() {
  const { t, lang } = useT();
  const { me } = useAuth();
  const anonKey = getAnonId();
  const [params] = useSearchParams();
  const offerId = params.get("offerId") ?? undefined;
  const memberId = params.get("memberId") ?? undefined;
  const factoryIdParam = params.get("factoryId");
  const factoryId = factoryIdParam ? Number(factoryIdParam) : undefined;
  /* 工厂入口：取厂名做关联对象展示（memberId 由服务端解析，不暴露上游 join 键） */
  const factoryQ = trpc.factories.detail.useQuery(
    { id: factoryId!, locale: lang },
    { enabled: factoryId != null, retry: false }
  );
  const factoryName = (factoryQ.data as { name?: string } | undefined)?.name ?? null;

  const [threadId, setThreadId] = useState<number | null>(null);
  const [agentOnline, setAgentOnline] = useState(false);
  const [msgs, setMsgs] = useState<CsMessage[]>([]);
  const [tickets, setTickets] = useState<CsTicket[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [snapshotTitle, setSnapshotTitle] = useState<string | null>(null);
  const [snapshotFound, setSnapshotFound] = useState(true);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [showHandoff, setShowHandoff] = useState(false);
  const [showTickets, setShowTickets] = useState(false);
  const [ctxOpen, setCtxOpen] = useState(false);
  const openedRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const online = agentOnlineNow();

  /* 打开/恢复长期会话（防 StrictMode 双开） */
  const openMut = trpc.cs.openThread.useMutation({
    onSuccess: (r) => {
      if (!r.thread) return;
      setThreadId(r.thread.id);
      setAgentOnline(!!r.thread.agentOnline);
      setSuggestions(r.suggestions ?? []);
      const snap = r.productSnapshot;
      setSnapshotFound(snap ? snap.found : true);
      setSnapshotTitle(snap?.found ? (snap.product?.title ?? null) : null);
    },
  });
  useEffect(() => {
    if (openedRef.current) return;
    openedRef.current = true;
    openMut.mutate({ source: "support", offerId, memberId, factoryId, anonKey });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* 历史回放（含 payload 里的证据/卡片快照） */
  const histQ = trpc.cs.history.useQuery(
    { threadId: threadId!, anonKey },
    { enabled: threadId != null, refetchOnWindowFocus: false }
  );
  useEffect(() => {
    if (histQ.data) {
      setMsgs(histQ.data.messages as unknown as CsMessage[]);
      setTickets(histQ.data.tickets as unknown as CsTicket[]);
    }
  }, [histQ.data]);

  const myTicketsQ = trpc.cs.myTickets.useQuery({ anonKey }, { enabled: showTickets });
  useEffect(() => {
    if (showTickets && myTicketsQ.data) setTickets(myTicketsQ.data as unknown as CsTicket[]);
  }, [showTickets, myTicketsQ.data]);

  const sendMut = trpc.cs.send.useMutation();
  const resolveMut = trpc.cs.resolveTicket.useMutation({
    onSuccess: () => {
      if (threadId) histQ.refetch();
    },
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs.length, sending]);

  const pushSystem = (content: string, payload?: MsgPayload) =>
    setMsgs((prev) => [
      ...prev,
      { id: -(Date.now()), role: "system", intent: null, content, payload: payload ?? null, createdAt: new Date().toISOString() },
    ]);

  const doSend = (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || threadId == null || sending) return;
    setSendError(null);
    setInput("");
    setSending(true);
    setMsgs((prev) => [
      ...prev,
      { id: -Date.now(), role: "buyer", intent: null, content: text, payload: null, createdAt: new Date().toISOString() },
    ]);
    sendMut.mutate(
      { threadId, anonKey, text, lang },
      {
        onSuccess: (r) => {
          setSending(false);
          if (r.agentOnline || !r.ai) return; // 人工接管中：AI 静默（拍板口径）
          setMsgs((prev) => [
            ...prev,
            {
              id: -Date.now() - 1,
              role: "ai",
              intent: r.ai.intent,
              content: r.ai.text,
              payload: r.ai.payload as MsgPayload,
              createdAt: new Date().toISOString(),
            },
          ]);
        },
        onError: () => {
          setSending(false);
          setSendError(text);
        },
      }
    );
  };

  const onResolve = (ticketId: number, solved: boolean) => resolveMut.mutate({ ticketId, anonKey, solved });

  const lastBuyerText = useMemo(() => [...msgs].reverse().find((m) => m.role === "buyer")?.content ?? "", [msgs]);

  const ctxLabel = snapshotTitle ?? factoryName ?? (memberId ? t("cs.contextFactory") : null);

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#F3F8FC]">
      {/* 顶栏：标题 + 人工真实两态 + 工单入口（移动 H5 三件套） */}
      <header className="sticky top-0 z-20 border-b border-[var(--sb-line)] bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-2.5 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[15px] font-bold text-[var(--sb-ink)]">{t("cs.title")}</h1>
            <p className="mt-0.5 truncate text-[10.5px] text-[var(--sb-ink-40)]">{t("cs.aiCan")}</p>
          </div>
          <span
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
              online ? "bg-[#E8F7EE] text-[#1a7f37]" : "bg-[var(--sb-paper)] text-[var(--sb-ink-40)]"
            }`}
            title={t("cs.workHours")}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${online ? "bg-[#1a7f37]" : "bg-[var(--sb-ink-40)]"}`} />
            {online ? t("cs.online") : t("cs.offline")}
          </span>
          <button
            type="button"
            onClick={() => setShowTickets((v) => !v)}
            className="shrink-0 rounded-lg border border-[var(--sb-line)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--sb-ink-60)] transition-colors hover:border-[var(--sb-brand)]/50"
          >
            {t("cs.ticketEntry")}
          </button>
        </div>
        {/* 关联对象条（可折叠）：当前咨询对象一目了然 */}
        <div className="border-t border-[var(--sb-line)] bg-[var(--sb-paper)]/60">
          <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-1.5">
            <button
              type="button"
              onClick={() => setCtxOpen((v) => !v)}
              aria-expanded={ctxOpen}
              className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[11px] text-[var(--sb-ink-60)]"
            >
              <svg width="9" height="9" viewBox="0 0 12 12" fill="none" aria-hidden className={`shrink-0 transition-transform ${ctxOpen ? "rotate-90" : ""}`}>
                <path d="m4 2.5 4 3.5-4 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="shrink-0 font-medium">{t("cs.contextTitle")}：</span>
              <span className="truncate">{ctxLabel ?? t("cs.contextNone")}</span>
            </button>
          </div>
          {ctxOpen && (
            <div className="mx-auto max-w-3xl px-4 pb-2.5">
              <div className="rounded-lg border border-[var(--sb-line)] bg-white px-3 py-2 text-[11px] leading-relaxed text-[var(--sb-ink-60)]">
                {snapshotTitle ? (
                  <>
                    <p className="font-medium text-[var(--sb-ink)]">{t("cs.contextProduct")}：{snapshotTitle}</p>
                    {offerId && (
                      <Link to={`/products/${offerId}`} className="mt-0.5 inline-block text-[var(--sb-brand)] underline-offset-4 hover:underline">
                        {t("cs.contextView")}
                      </Link>
                    )}
                    {!snapshotFound && <p className="mt-1 text-amber-700">{t("cs.productMissing")}</p>}
                  </>
                ) : factoryName ? (
                  <>
                    <p className="font-medium text-[var(--sb-ink)]">{t("cs.contextFactory")}：{factoryName}</p>
                    {factoryId != null && (
                      <Link to={`/factories/${factoryId}`} className="mt-0.5 inline-block text-[var(--sb-brand)] underline-offset-4 hover:underline">
                        {t("cs.contextView")}
                      </Link>
                    )}
                  </>
                ) : (
                  t("cs.contextNoneBody")
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* 消息流 */}
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-3 px-4 pb-40 pt-4">
        {/* 欢迎语（空状态） */}
        {msgs.length === 0 && !histQ.isLoading && (
          <div className="flex gap-2">
            <RoleTag role="ai" />
            <div className="max-w-[94%] rounded-2xl rounded-tl-sm border border-[var(--sb-line)] bg-white px-4 py-3 text-[13.5px] leading-relaxed text-[var(--sb-ink)]">
              {t("cs.welcome")}
            </div>
          </div>
        )}
        {histQ.isError && (
          <div className="flex justify-center">
            <button type="button" onClick={() => histQ.refetch()} className="rounded-full bg-white px-3 py-1 text-[11px] text-[var(--sb-brand)] shadow-sm">
              {t("cs.loadFailRetry")}
            </button>
          </div>
        )}

        {msgs.map((m) => {
          if (m.role === "system") return <SystemLine key={m.id} msg={m} />;
          const mine = m.role === "buyer";
          return (
            <div key={m.id} className={`flex gap-2 ${mine ? "flex-row-reverse" : ""}`}>
              <RoleTag role={m.role} />
              <div className={`min-w-0 max-w-[94%] sm:max-w-[80%] ${mine ? "text-right" : ""}`}>
                <div
                  className={`inline-block rounded-2xl px-4 py-3 text-left text-[13.5px] leading-relaxed ${
                    mine
                      ? "rounded-tr-sm bg-[var(--sb-brand)] text-white"
                      : "rounded-tl-sm border border-[var(--sb-line)] bg-white text-[var(--sb-ink)]"
                  }`}
                >
                  {m.content}
                </div>
                {m.role === "ai" && m.payload && (
                  <div className="mt-0 text-left">
                    {(!!m.payload.evidence?.length || !!m.payload.gaps?.length) && (
                      <EvidenceBlock evidence={m.payload.evidence ?? []} gaps={m.payload.gaps} />
                    )}
                    {m.payload.verifyCard && threadId != null && (
                      <VerifyCard
                        card={m.payload.verifyCard}
                        threadId={threadId}
                        anonKey={anonKey}
                        onDone={(no) => pushSystem(`ticket_created:${no}`, { ticketNo: no })}
                      />
                    )}
                    {m.payload.orderCard && (
                      <OrderPickCard onPick={(ord) => doSend(t("cs.orderPickedMsg", { ord }))} />
                    )}
                    {m.payload.cta === "confirm_qty" && (
                      <button
                        type="button"
                        onClick={() => setInput(t("cs.ctaQtyPrefill"))}
                        className="mt-2 rounded-full border border-[var(--sb-brand)]/40 px-3 py-1 text-[11px] font-medium text-[var(--sb-brand)] transition-colors hover:bg-[var(--sb-brand-soft)]"
                      >
                        {t("cs.ctaConfirmQty")}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {sending && (
          <div className="flex gap-2">
            <RoleTag role="ai" />
            <div className="rounded-2xl rounded-tl-sm border border-[var(--sb-line)] bg-white px-4 py-3 text-[12px] text-[var(--sb-ink-40)]">
              {t("cs.thinking")}
            </div>
          </div>
        )}
        {sendError && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => doSend(sendError)}
              className="rounded-full bg-red-50 px-3 py-1 text-[11px] font-medium text-red-600"
            >
              {t("cs.sendFailed")}
            </button>
          </div>
        )}

        {/* 工单区（入口切换；会话内嵌工单进度卡，五状态买家可见） */}
        {(showTickets || tickets.length > 0) && (
          <section className="mt-1 space-y-2">
            {showTickets && (
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--sb-ink-40)]">{t("cs.ticketEntry")}</p>
            )}
            {(showTickets ? tickets : tickets.slice(0, 1)).map((tk) => (
              <TicketCard key={tk.id} ticket={tk} onResolve={onResolve} />
            ))}
            {showTickets && tickets.length === 0 && (
              <p className="rounded-xl border border-dashed border-[var(--sb-line)] bg-white px-4 py-6 text-center text-[12px] text-[var(--sb-ink-40)]">
                {t("cs.ticketEmpty")}
              </p>
            )}
          </section>
        )}

        {/* 转人工确认卡 / 离线留言卡 */}
        {showHandoff && threadId != null && (
          <HandoffCard
            threadId={threadId}
            anonKey={anonKey}
            online={online}
            draft={lastBuyerText}
            onDone={(no) => {
              setShowHandoff(false);
              pushSystem(`ticket_created:${no}`, { ticketNo: no });
              if (threadId) histQ.refetch();
            }}
            onCancel={() => setShowHandoff(false)}
          />
        )}
        <div ref={bottomRef} />
      </main>

      {/* 输入区（吸底 + 移动 H5 安全区）：关联入口/输入框/发送——表情链接已按拍板删除 */}
      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--sb-line)] bg-white/95 backdrop-blur" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="mx-auto max-w-3xl px-4 py-2.5">
          {/* 预设问题胶囊（只出有数据支撑的题；用后收起） */}
          {suggestions.length > 0 && msgs.length < 2 && (
            <div className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setSuggestions([]);
                    doSend(s);
                  }}
                  className="shrink-0 rounded-full border border-[var(--sb-line)] bg-[var(--sb-paper)] px-3 py-1.5 text-[11.5px] text-[var(--sb-ink-60)] transition-colors hover:border-[var(--sb-brand)]/50 hover:text-[var(--sb-brand)]"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          {agentOnline && (
            <p className="mb-1.5 text-[10.5px] text-[#B25E09]">{t("cs.agentServing")}</p>
          )}
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => setShowHandoff(true)}
              disabled={showHandoff}
              title={online ? t("cs.handoff") : t("cs.leaveTitle")}
              className="shrink-0 rounded-xl border border-[var(--sb-line)] px-3 py-2.5 text-[12px] font-medium text-[var(--sb-ink-60)] transition-colors hover:border-[var(--sb-brand)]/50 hover:text-[var(--sb-brand)] disabled:opacity-40"
            >
              {online ? t("cs.handoff") : t("cs.leaveShort")}
            </button>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  doSend();
                }
              }}
              rows={1}
              maxLength={2000}
              placeholder={t("cs.inputPlaceholder")}
              className="max-h-28 min-h-[42px] flex-1 resize-none rounded-xl border border-[var(--sb-line)] px-3.5 py-2.5 text-[13.5px] outline-none focus:border-[var(--sb-brand)]"
            />
            <button
              type="button"
              onClick={() => doSend()}
              disabled={!input.trim() || sending || threadId == null}
              className="shrink-0 rounded-xl bg-[var(--sb-brand)] px-4 py-2.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              {t("cs.send")}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
