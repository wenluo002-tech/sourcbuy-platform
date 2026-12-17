/**
 * cs.ts — AI 客服查询层（M1：会话/消息/工单/后台）
 * 拍板口径：采购页只有 AI 顾问、人工统一客服中心；客服中心一个长期会话关联多工单；
 * 防重复建单（leaveContact 幂等：同 thread 同问题摘要未结工单直接返回原工单）。
 */
import { getDb } from "./connection";
import { csThreads, csMessages, csTickets, factories } from "../../db/schema";
import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { buildProductContext, suggestQuestions } from "../cs/context";
import type { ProductContext } from "../cs/context";
import { runCsTurn } from "../cs/pipeline";
import { makeTicketNo, slaDueFrom } from "../cs/ticketNo";

export { buildProductContext, suggestQuestions };

export interface CsActor {
  userId: number | null;
  anonKey: string | null;
}

function actorWhere(a: CsActor) {
  return a.userId != null ? eq(csThreads.userId, a.userId) : and(isNull(csThreads.userId), eq(csThreads.anonKey, a.anonKey ?? ""))!;
}

/** 打开会话（幂等）：product=每(人,商品)一条；support=每人一条长期会话。
 *  support 长期会话带 offerId/memberId 且与现值不同 → 切换"当前咨询对象"（拍板：关联对象一期三种，商品随问随换），
 *  落系统消息 context_switched，前端渲染"已切换到 XX，无需重复描述"。 */
export async function openThread(a: CsActor, input: { source: "product" | "support"; offerId?: string; memberId?: string; factoryId?: number }) {
  const db = getDb();
  // factoryId（内部主键，不暴露上游 join 键）→ memberId 服务端解析
  if (input.factoryId != null && !input.memberId) {
    const [f] = await db.select({ memberId: factories.memberId }).from(factories).where(eq(factories.id, input.factoryId)).limit(1);
    if (f?.memberId) input = { ...input, memberId: f.memberId };
  }
  const conds = [actorWhere(a), eq(csThreads.source, input.source), eq(csThreads.status, "open")];
  if (input.source === "product") conds.push(eq(csThreads.offerId, input.offerId ?? ""));
  const [existing] = await db
    .select()
    .from(csThreads)
    .where(and(...conds))
    .orderBy(desc(csThreads.lastMessageAt))
    .limit(1);
  let thread = existing;
  if (!thread) {
    await db.insert(csThreads).values({
      userId: a.userId,
      anonKey: a.anonKey,
      source: input.source,
      offerId: input.offerId ?? null,
      memberId: input.memberId ?? null,
    });
    const [created] = await db
      .select()
      .from(csThreads)
      .where(and(...conds))
      .orderBy(desc(csThreads.id))
      .limit(1);
    thread = created;
  }

  let productSnapshot: Awaited<ReturnType<typeof buildProductContext>> | null = null;
  let suggestions: ReturnType<typeof suggestQuestions> = [];
  const wantOffer = input.offerId ?? null;
  const wantMember = input.memberId ?? null;
  // support 长期会话：咨询对象切换（商品/工厂入口带参跳入时）
  if (thread && input.source === "support" && (wantOffer || wantMember)) {
    const changed = (wantOffer && thread.offerId !== wantOffer) || (wantMember && thread.memberId !== wantMember);
    if (changed) {
      await db
        .update(csThreads)
        .set({ offerId: wantOffer ?? thread.offerId, memberId: wantMember ?? thread.memberId })
        .where(eq(csThreads.id, thread.id));
      await db.insert(csMessages).values({
        threadId: thread.id,
        role: "system",
        intent: null,
        content: "context_switched",
        payload: { offerId: wantOffer ?? thread.offerId, memberId: wantMember ?? thread.memberId },
      });
      thread = { ...thread, offerId: wantOffer ?? thread.offerId, memberId: wantMember ?? thread.memberId };
    }
  }
  const ctxOfferId = input.source === "product" ? input.offerId : (wantOffer ?? thread?.offerId ?? undefined);
  if (ctxOfferId) {
    productSnapshot = await buildProductContext(ctxOfferId);
    suggestions = suggestQuestions(productSnapshot);
    if (productSnapshot.factory && thread && !thread.memberId) {
      await db.update(csThreads).set({ memberId: productSnapshot.factory.memberId }).where(eq(csThreads.id, thread.id));
      thread = { ...thread, memberId: productSnapshot.factory.memberId };
    }
  }
  return { thread, productSnapshot, suggestions };
}

/** 会话历史（含消息 payload 里的证据/卡片快照） */
export async function threadHistory(a: CsActor, threadId: number) {
  const db = getDb();
  const [thread] = await db.select().from(csThreads).where(and(eq(csThreads.id, threadId), actorWhere(a))).limit(1);
  if (!thread) return null;
  const messages = await db.select().from(csMessages).where(eq(csMessages.threadId, threadId)).orderBy(csMessages.createdAt);
  const tickets = await db.select().from(csTickets).where(eq(csTickets.threadId, threadId)).orderBy(desc(csTickets.createdAt));
  return { thread, messages, tickets };
}

export interface LeaveContactInput {
  threadId: number;
  type: "verify" | "handoff" | "message";
  question: string;
  summary?: string;
  offerId?: string;
  memberId?: string;
  orderId?: string;
  threadRefId?: number;
  whatsapp?: string;
  email?: string;
  notifyChannel?: "site" | "email" | "whatsapp";
  whatsappConsent?: boolean;
  context?: Record<string, unknown>;
}

/** 留资建工单（幂等防重：同会话同类型未结工单存在则直接返回，连点不重复建单——拍板硬卡点） */
export async function leaveContact(a: CsActor, input: LeaveContactInput) {
  const db = getDb();
  const [thread] = await db.select().from(csThreads).where(and(eq(csThreads.id, input.threadId), actorWhere(a))).limit(1);
  if (!thread) throw new Error("thread_not_found");

  const [dup] = await db
    .select()
    .from(csTickets)
    .where(
      and(
        eq(csTickets.threadId, thread.id),
        eq(csTickets.type, input.type),
        eq(csTickets.question, input.question),
        sql`${csTickets.status} IN ('pending_platform','pending_buyer','verifying')`
      )
    )
    .orderBy(desc(csTickets.id))
    .limit(1);
  if (dup) return { ticket: dup, duplicated: true };

  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [{ cnt }] = await db
    .select({ cnt: sql<number>`COUNT(*)` })
    .from(csTickets)
    .where(gte(csTickets.createdAt, dayStart));
  const ticketNo = makeTicketNo(now, Number(cnt) + 1);
  const summary = (input.summary ?? input.question).slice(0, 120);

  await db.insert(csTickets).values({
    ticketNo,
    threadId: thread.id,
    userId: a.userId,
    anonKey: a.anonKey,
    type: input.type,
    offerId: input.offerId ?? thread.offerId,
    memberId: input.memberId ?? thread.memberId,
    orderId: input.orderId ?? null,
    threadRefId: input.threadRefId ?? null,
    question: input.question,
    summary,
    context: input.context ?? null,
    contactWhatsapp: input.whatsapp ?? null,
    contactEmail: input.email ?? null,
    notifyChannel: input.notifyChannel ?? "site",
    whatsappConsent: input.whatsappConsent ?? false,
    slaDue: slaDueFrom(now),
  });
  await db.update(csThreads).set({ status: "ticketed", lastMessageAt: now }).where(eq(csThreads.id, thread.id));
  await db.insert(csMessages).values({
    threadId: thread.id,
    role: "system",
    intent: null,
    content: `ticket_created:${ticketNo}`,
    payload: { ticketNo, type: input.type, status: "pending_platform", summary },
  });
  const [ticket] = await db.select().from(csTickets).where(eq(csTickets.ticketNo, ticketNo)).limit(1);
  return { ticket, duplicated: false };
}

/** 买家自己的工单列表（工单记录页） */
export async function listMyTickets(a: CsActor) {
  const db = getDb();
  const cond = a.userId != null ? eq(csTickets.userId, a.userId) : and(isNull(csTickets.userId), eq(csTickets.anonKey, a.anonKey ?? ""))!;
  return db.select().from(csTickets).where(cond).orderBy(desc(csTickets.createdAt)).limit(50);
}

/** 买家确认「已解决/仍需帮助」：仍需帮助回到原工单不新建（拍板） */
export async function resolveTicket(a: CsActor, ticketId: number, solved: boolean) {
  const db = getDb();
  const cond = a.userId != null ? eq(csTickets.userId, a.userId) : eq(csTickets.anonKey, a.anonKey ?? "");
  const [t] = await db.select().from(csTickets).where(and(eq(csTickets.id, ticketId), cond)).limit(1);
  if (!t) throw new Error("ticket_not_found");
  if (solved) {
    await db.update(csTickets).set({ status: "resolved", resolvedByBuyer: true }).where(eq(csTickets.id, t.id));
  } else {
    await db.update(csTickets).set({ status: "verifying", resolvedByBuyer: false }).where(eq(csTickets.id, t.id));
  }
  return { ok: true };
}

// ---------- M2 对话端点：buyer 发消息 → 编排 → ai 回复落库 ----------

/**
 * 发送一条买家消息并取得 AI 回复（M2 主端点）。
 * 硬纪律：agentOnline=true（人工已接管）时 AI 退居幕后，只落库买家消息不出声（拍板口径）。
 */
export async function sendMessage(a: CsActor, input: { threadId: number; text: string; lang?: string }) {
  const db = getDb();
  const text = input.text.trim().slice(0, 2000);
  if (!text) throw new Error("empty_message");
  const [thread] = await db.select().from(csThreads).where(and(eq(csThreads.id, input.threadId), actorWhere(a))).limit(1);
  if (!thread) throw new Error("thread_not_found");

  await db.insert(csMessages).values({ threadId: thread.id, role: "buyer", content: text });

  // 人工接管中：AI 静默，专员在后台看到买家消息（M4 工单后台消费）
  if (thread.agentOnline) {
    await db.update(csThreads).set({ lastMessageAt: new Date() }).where(eq(csThreads.id, thread.id));
    return { agentOnline: true as const, ai: null };
  }

  const ctx: ProductContext = thread.offerId
    ? await buildProductContext(thread.offerId)
    : { found: false, offerId: "", product: null, factory: null, evidence: [], gaps: [] };
  const turn = await runCsTurn({ question: text, ctx, lang: input.lang });

  await db.insert(csMessages).values({
    threadId: thread.id,
    role: "ai",
    intent: turn.intent,
    content: turn.aiText,
    payload: turn.payload,
  });
  await db.update(csThreads).set({ lastMessageAt: new Date() }).where(eq(csThreads.id, thread.id));
  return { agentOnline: false as const, ai: { intent: turn.intent, route: turn.route, text: turn.aiText, payload: turn.payload } };
}

/** 专员接管/交还（M4 后台用）：接管后 AI 退居幕后 */
export async function setAgentOnline(threadId: number, online: boolean) {
  const db = getDb();
  await db.update(csThreads).set({ agentOnline: online }).where(eq(csThreads.id, threadId));
  await db.insert(csMessages).values({
    threadId,
    role: "system",
    content: online ? "agent_joined" : "agent_left",
    payload: { agentOnline: online },
  });
  return { ok: true };
}

// ---------- 后台（ops）----------

/** 工单详情（后台）：工单 + 会话消息上下文 + 商品档案快照（AI 预填的数据源） */
export async function adminTicketDetail(ticketId: number) {
  const db = getDb();
  const [t] = await db.select().from(csTickets).where(eq(csTickets.id, ticketId)).limit(1);
  if (!t) throw new Error("ticket_not_found");
  const messages = await db
    .select()
    .from(csMessages)
    .where(eq(csMessages.threadId, t.threadId))
    .orderBy(desc(csMessages.createdAt))
    .limit(20);
  const productSnapshot = t.offerId ? await buildProductContext(t.offerId) : null;
  return { ticket: t, messages: messages.reverse(), productSnapshot };
}

/** AI 预填回复草稿（拍板：AI 起草、人工过目一键发——发出去的是人定的稿）。
 *  走同一套 runCsTurn 编排+置信闸：闸不过的题不产草稿（返回 verify 口径），防止 AI 草稿把幻觉递给专员。 */
export async function adminDraftReply(ticketId: number) {
  const db = getDb();
  const [t] = await db.select().from(csTickets).where(eq(csTickets.id, ticketId)).limit(1);
  if (!t) throw new Error("ticket_not_found");
  const ctx: ProductContext = t.offerId
    ? await buildProductContext(t.offerId)
    : { found: false, offerId: "", product: null, factory: null, evidence: [], gaps: [] };
  const turn = await runCsTurn({ question: t.question, ctx });
  const gated = !!turn.payload.verifyCard;
  return { draft: gated ? "" : turn.aiText, gated, evidence: turn.payload.evidence ?? [] };
}

/** bad case 一键回流（文哥 P1-5 一期口径：人工归类零模型依赖）。
 *  专员在工单界面一键标记 → 追加 JSONL，验收时按六类失效模式批量转对抗用例——
 *  用例库自己长，不靠谁记得。二期再做自动归类（LLM 分类链路）。 */
export async function markBadCase(
  ticketId: number,
  category: "price_dirty" | "self_expose" | "low_conf_hardrun" | "retail_misroute" | "quality_ungrounded" | "other",
  note: string | undefined,
  agentId: number
) {
  const db = getDb();
  const [t] = await db.select().from(csTickets).where(eq(csTickets.id, ticketId)).limit(1);
  if (!t) throw new Error("ticket_not_found");
  const { appendFileSync, mkdirSync } = await import("node:fs");
  const { dirname, join } = await import("node:path");
  const file = join(process.cwd(), "db", "bad_cases.jsonl");
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(
    file,
    JSON.stringify({
      ts: new Date().toISOString(),
      ticketId: t.id,
      ticketNo: t.ticketNo,
      category,
      note: note ?? null,
      question: t.question.slice(0, 300),
      agentId,
    }) + "\n"
  );
  return { ok: true };
}

/** 工单队列：SLA 倒计时排序，超时红标由前端按 slaDue 判定 */
export async function adminListTickets(input: { status?: string; page?: number; pageSize?: number }) {
  const db = getDb();
  const page = input.page ?? 1;
  const size = input.pageSize ?? 20;
  const conds = [];
  if (input.status) conds.push(eq(csTickets.status, input.status as typeof csTickets.$inferSelect.status));
  const rows = await db
    .select()
    .from(csTickets)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(csTickets.slaDue)
    .limit(size)
    .offset((page - 1) * size);
  const [{ cnt }] = await db
    .select({ cnt: sql<number>`COUNT(*)` })
    .from(csTickets)
    .where(conds.length ? and(...conds) : undefined);
  return { rows, total: Number(cnt) };
}

/** 专员一键回复：写 agent 消息 + 工单 answered + 会话系统消息 */
export async function adminReplyTicket(ticketId: number, agentId: number, text: string) {
  const db = getDb();
  const [t] = await db.select().from(csTickets).where(eq(csTickets.id, ticketId)).limit(1);
  if (!t) throw new Error("ticket_not_found");
  const now = new Date();
  await db.update(csTickets).set({ status: "answered", repliedBy: agentId, repliedAt: now }).where(eq(csTickets.id, t.id));
  await db.insert(csMessages).values({ threadId: t.threadId, role: "agent", content: text, payload: { ticketNo: t.ticketNo } });
  await db.insert(csMessages).values({
    threadId: t.threadId,
    role: "system",
    content: `ticket_answered:${t.ticketNo}`,
    payload: { ticketNo: t.ticketNo, status: "answered" },
  });
  return { ok: true };
}

/** 指标看板：自动化率/留资率/SLA（M5 验收数据源） */
export async function adminCsStats() {
  const db = getDb();
  const [msg] = await db
    .select({
      buyer: sql<number>`SUM(role='buyer')`,
      ai: sql<number>`SUM(role='ai')`,
      agent: sql<number>`SUM(role='agent')`,
    })
    .from(csMessages);
  const [tk] = await db
    .select({
      total: sql<number>`COUNT(*)`,
      resolved: sql<number>`SUM(status='resolved')`,
      overdue: sql<number>`SUM(status NOT IN ('answered','resolved') AND sla_due < NOW())`,
    })
    .from(csTickets);
  return {
    buyerMessages: Number(msg?.buyer ?? 0),
    aiMessages: Number(msg?.ai ?? 0),
    agentMessages: Number(msg?.agent ?? 0),
    ticketsTotal: Number(tk?.total ?? 0),
    ticketsResolved: Number(tk?.resolved ?? 0),
    ticketsOverdue: Number(tk?.overdue ?? 0),
  };
}
