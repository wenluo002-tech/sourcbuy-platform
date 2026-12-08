// 货源服务层：同一商品永不重复花钱
// getOfferDetail 链路：MySQL 缓存(24h) → 万邦 item_get_app(0.05) → 点金 1688xq3(0.28,纯灾备) → 旧聚合 API
// searchOffers 链路：30min 防刷缓存 → 产品池(长期,零成本) → 万邦 item_search(0.022,结果回填产品池)
// 每一笔真实调用都落 sourcingApiLogs（万邦下架/无效也计费，必须可审计）
import { eq, and, desc, gt, inArray, sql } from "drizzle-orm";
import { getDb } from "../queries/connection";
import { offers, offerSearchCache, offerPool, sourcingApiLogs, factories, legacyProducts } from "@db/schema";
import { wbGetOfferApp, wbSearchItems, WANBANG_COST } from "./wanbang";
import { djGetOffer, DIANJIN_COST } from "./dianjin";
import { fetchOffer } from "../queries/products";
import { expandQuery, LEXICON } from "../../contracts/lexicon";
import { lookupCategories } from "../../contracts/categoryMap";
import { looksLikeAccessory, prioritizeWholeMachines, queryWantsAccessory, synonymTerms } from "../../contracts/productForm";
import type { OfferDetail, OfferSearchItem, OfferSearchResult } from "../../contracts/offer";

const OFFER_TTL_MS = 24 * 3600 * 1000; // 详情缓存 24h
const SEARCH_TTL_MS = 30 * 60 * 1000; // 搜索缓存 30min

async function logApi(e: {
  provider: string;
  endpoint: string;
  offerId?: string;
  query?: string;
  costCny: number;
  billed: boolean;
  ok: boolean;
  durationMs: number;
  error?: string;
}) {
  try {
    await getDb().insert(sourcingApiLogs).values({
      provider: e.provider,
      endpoint: e.endpoint,
      offerId: e.offerId ?? null,
      query: e.query ?? null,
      costCny: String(e.costCny),
      billed: e.billed,
      ok: e.ok,
      durationMs: e.durationMs,
      error: e.error?.slice(0, 250) ?? null,
    });
  } catch {
    /* 台账失败不阻断主流程 */
  }
}

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function rowToDetail(r: typeof offers.$inferSelect): OfferDetail {
  return {
    offerId: r.offerId,
    title: r.title,
    images: r.images ?? [],
    priceTiers: r.priceTiers ?? [],
    priceMin: num(r.priceMin),
    priceMax: num(r.priceMax),
    moq: r.moq,
    skus: r.skus ?? [],
    sales: r.sales,
    unitWeightKg: num(r.unitWeightKg),
    sellerName: r.sellerName,
    memberId: r.memberId,
    sellerLoginId: r.sellerLoginId ?? null,
    dispatchHours: r.dispatchHours,
    dispatchNote: r.dispatchNote,
    specImages: r.specImages ?? {},
    source: "cache",
    fetchedAt: r.fetchedAt.toISOString(),
  };
}

// 三键 join：严选库 81% 用 b2b-xxx 会员 ID、19% 用老登录名；
// 另有图片 CDN 提取的卖家 userId —— member_id 以 'b2b-{userId}' 为前缀（常量前缀 LIKE 走 uq_factories_member 索引）
async function joinFactory(memberId: string | null, sellerLoginId?: string | null, sellerUserId?: string | null) {
  const keys = [...new Set([memberId, sellerLoginId].filter((k): k is string => !!k))];
  const conds: ReturnType<typeof sql>[] = [];
  if (keys.length) conds.push(sql`${factories.memberId} IN (${sql.join(keys.map((k) => sql`${k}`), sql`,`)})`);
  if (sellerUserId) conds.push(sql`${factories.memberId} LIKE ${`b2b-${sellerUserId}%`}`);
  if (!conds.length) return null;
  const rows = await getDb()
    .select({
      id: factories.id,
      name: factories.name,
      tier: factories.tier,
      score: factories.score,
      years: factories.years,
      location: factories.location,
      cert: factories.cert,
    })
    .from(factories)
    .where(sql`(${sql.join(conds, sql` OR `)})`)
    .limit(1);
  return rows[0] ?? null;
}

// 批量三键匹配：一组池子行 → 命中的严选厂（userId 前缀全部常量化，走索引）
async function joinFactoriesBatch(rows: { offerId: string; memberId: string | null; sellerLoginId: string | null; sellerUserId: string | null }[]) {
  const keys = new Set<string>();
  const uids = new Set<string>();
  for (const r of rows) {
    if (r.memberId) keys.add(r.memberId);
    if (r.sellerLoginId) keys.add(r.sellerLoginId);
    if (r.sellerUserId) uids.add(r.sellerUserId);
  }
  const conds: ReturnType<typeof sql>[] = [];
  if (keys.size) conds.push(sql`${factories.memberId} IN (${sql.join([...keys].map((k) => sql`${k}`), sql`,`)})`);
  for (const u of uids) conds.push(sql`${factories.memberId} LIKE ${`b2b-${u}%`}`);
  const hitByOffer = new Map<string, { id: number; name: string; tier: string | null; score: string | null; years: string | null; location: string | null; cert: string | null }>();
  if (!conds.length) return hitByOffer;
  const frows = await getDb()
    .select({ id: factories.id, name: factories.name, tier: factories.tier, score: factories.score, years: factories.years, location: factories.location, cert: factories.cert, memberId: factories.memberId })
    .from(factories)
    .where(sql`(${sql.join(conds, sql` OR `)}) AND ${factories.isTrader} = 0 AND ${factories.dupOf} IS NULL`);
  const byMember = new Map(frows.map((f) => [f.memberId, f]));
  for (const r of rows) {
    const f =
      (r.memberId && byMember.get(r.memberId)) ||
      (r.sellerLoginId && byMember.get(r.sellerLoginId)) ||
      (r.sellerUserId && frows.find((x) => x.memberId.startsWith(`b2b-${r.sellerUserId}`))) ||
      null;
    if (f) hitByOffer.set(r.offerId, f);
  }
  return hitByOffer;
}

/* V145 AI优选卡推荐理由（罗总拍板：规则拼装，顶回 LLM）——零 API 成本：
   offerId → offer_pool（member_id 三键 + hit_count 热度）→ joinFactoriesBatch 严选库比对，
   每条卡按优先级出 1 条主理由：严选厂在售 > 组内销量王 > 低于组内中位价 > 有促销价 > 多次被命中 > 在册兜底。
   每条理由都指回真实字段，无命中不落假理由；组内统计（中位价/最大销量）只在传入的这批卡内计算。 */
export async function attachReasons(items: OfferSearchItem[]): Promise<OfferSearchItem[]> {
  if (!items.length) return items;
  let poolRows: { offerId: string; memberId: string | null; sellerLoginId: string | null; sellerUserId: string | null; hitCount: number }[] = [];
  try {
    const rows = await getDb()
      .select({
        offerId: offerPool.offerId,
        memberId: offerPool.memberId,
        sellerLoginId: offerPool.sellerLoginId,
        sellerUserId: offerPool.sellerUserId,
        hitCount: offerPool.hitCount,
      })
      .from(offerPool)
      .where(inArray(offerPool.offerId, items.map((p) => p.offerId)));
    poolRows = rows.map((r) => ({ ...r, hitCount: r.hitCount ?? 1 }));
  } catch { /* 池子查询失败按无池数据处理——理由降级为价格/销量口径，绝不阻塞主流程 */ }
  let linked = new Map<string, { tier: string | null; years: string | null }>();
  try {
    const hits = await joinFactoriesBatch(poolRows);
    for (const [oid, f] of hits) linked.set(oid, { tier: f.tier, years: f.years });
  } catch { /* 严选比对失败同上降级 */ }
  const hitByOffer = new Map(poolRows.map((r) => [r.offerId, r]));
  const prices = items.map((p) => p.promotionPrice ?? p.price).filter((n) => n > 0).sort((a, b) => a - b);
  const median = prices.length ? (prices.length % 2 ? prices[(prices.length - 1) / 2] : (prices[prices.length / 2 - 1] + prices[prices.length / 2]) / 2) : 0;
  const maxSales = Math.max(0, ...items.map((p) => p.sales));
  // 销量王只在唯一最大值时授予——并列同喊「走量最大」观感假话（实测保温杯组 4 张并列），并列降级后续规则
  const maxCount = maxSales > 0 ? items.filter((p) => p.sales === maxSales).length : 0;
  for (const p of items) {
    const price = p.promotionPrice ?? p.price;
    const f = linked.get(p.offerId);
    if (f) {
      p.reason = { code: "linked", tier: f.tier, years: f.years != null ? Number(f.years) : null };
    } else if (maxCount === 1 && p.sales === maxSales) {
      p.reason = { code: "topSales", sales: p.sales };
    } else if (price > 0 && median > 0 && price < median) {
      p.reason = { code: "belowMedian", price };
    } else if (p.promotionPrice != null && p.price > 0 && p.promotionPrice < p.price) {
      p.reason = { code: "promo", promoPrice: p.promotionPrice };
    } else if ((hitByOffer.get(p.offerId)?.hitCount ?? 0) >= 2) {
      p.reason = { code: "hot", hits: hitByOffer.get(p.offerId)!.hitCount };
    } else {
      p.reason = { code: "onSale" };
    }
  }
  return items;
}

// 详情接口没有平台总销量时，从搜索缓存里捞回该商品的搜索级销量（本地查询，零成本）
async function salesFromSearchCache(offerId: string): Promise<number | null> {
  try {
    const rows = await getDb()
      .select({ items: offerSearchCache.items })
      .from(offerSearchCache)
      .where(sql`JSON_SEARCH(${offerSearchCache.items}, 'one', ${offerId}, NULL, '$[*].offerId') IS NOT NULL`)
      .orderBy(desc(offerSearchCache.createdAt))
      .limit(5);
    let best: number | null = null;
    for (const r of rows) {
      const hit = (r.items ?? []).find((i) => i.offerId === offerId);
      if (hit && hit.sales > 0) best = Math.max(best ?? 0, hit.sales);
    }
    return best;
  } catch {
    return null;
  }
}

async function upsertOffer(d: OfferDetail) {
  const db = getDb();
  const values = {
    title: d.title.slice(0, 500),
    images: d.images,
    priceMin: d.priceMin != null ? String(d.priceMin) : null,
    priceMax: d.priceMax != null ? String(d.priceMax) : null,
    priceTiers: d.priceTiers,
    moq: d.moq,
    sales: d.sales,
    skus: d.skus,
    sellerName: d.sellerName?.slice(0, 250) ?? null,
    memberId: d.memberId,
    sellerLoginId: d.sellerLoginId ?? null,
    dispatchHours: d.dispatchHours,
    dispatchNote: d.dispatchNote?.slice(0, 250) ?? null,
    unitWeightKg: d.unitWeightKg != null ? String(d.unitWeightKg) : null,
    specImages: d.specImages ?? {},
    source: d.source === "cache" ? "legacy" : d.source,
    status: "active" as const,
    fetchedAt: new Date(),
  };
  await db
    .insert(offers)
    .values({ offerId: d.offerId, ...values })
    .onDuplicateKeyUpdate({ set: values });
}

export async function getOfferDetail(offerId: string) {
  // 无效 ID 直接拦截——万邦对不存在的商品也照扣 0.05，绝不能白烧
  if (!/^\d{6,20}$/.test(offerId)) return { offer: null, factory: null };
  const db = getDb();
  const finish = async (o: OfferDetail, extra?: Record<string, unknown>) => {
    if (o.sales == null) o.sales = await salesFromSearchCache(offerId);
    return { offer: o, factory: await joinFactory(o.memberId, o.sellerLoginId), ...extra };
  };

  // 1. 缓存命中（24h 内）→ 零成本
  const cached = await db.select().from(offers).where(eq(offers.offerId, offerId)).limit(1);
  const row = cached[0];
  if (row && row.status !== "delisted" && Date.now() - row.fetchedAt.getTime() < OFFER_TTL_MS) {
    return finish(rowToDetail(row));
  }

  // 2. 万邦（主力）
  let detail: OfferDetail | null = null;
  let t0 = Date.now();
  try {
    const r = await wbGetOfferApp(offerId);
    await logApi({ provider: "wanbang", endpoint: "item_get_app", offerId, costCny: r.billed ? WANBANG_COST.item_get_app : 0, billed: r.billed, ok: !!r.offer, durationMs: Date.now() - t0, error: r.offer ? undefined : "商品不存在或已下架" });
    detail = r.offer;
    if (!detail && row) {
      // 万邦确认下架：标记并仍返回过期缓存（页面顶部提示），不反复烧钱复查
      await db.update(offers).set({ status: "delisted", fetchedAt: new Date() }).where(eq(offers.offerId, offerId));
      return finish(rowToDetail(row), { delisted: true });
    }
  } catch (e: any) {
    await logApi({ provider: "wanbang", endpoint: "item_get_app", offerId, costCny: 0, billed: false, ok: false, durationMs: Date.now() - t0, error: e?.message ?? "unknown" });
  }

  // 3. 点金（纯灾备）
  if (!detail) {
    t0 = Date.now();
    try {
      detail = await djGetOffer(offerId);
      await logApi({ provider: "dianjin", endpoint: "1688xq3", offerId, costCny: detail ? DIANJIN_COST : 0, billed: !!detail, ok: !!detail, durationMs: Date.now() - t0, error: detail ? undefined : "no data" });
    } catch (e: any) {
      await logApi({ provider: "dianjin", endpoint: "1688xq3", offerId, costCny: 0, billed: false, ok: false, durationMs: Date.now() - t0, error: e?.message ?? "unknown" });
    }
  }

  // 4. 旧聚合 API（最后的底裤，字段不全但免费）
  if (!detail) {
    try {
      const o = await fetchOffer(offerId);
      if (o) {
        detail = {
          offerId: o.offerId,
          title: o.title,
          images: o.images ?? [],
          priceTiers: (o.priceTiers ?? []).map((p: any) => ({ minQty: Number(p.minQty ?? p.beginAmount ?? 0), price: Number(p.price ?? 0) })),
          priceMin: num((o as any).priceMin),
          priceMax: num((o as any).priceMax),
          moq: num((o as any).moq),
          skus: [],
          sales: num((o as any).amountOnSale),
          unitWeightKg: null,
          sellerName: o.shopName ?? null,
          memberId: o.memberId ?? null,
          sellerLoginId: null,
          dispatchHours: null,
          dispatchNote: null,
          specImages: {},
          source: "legacy",
          fetchedAt: new Date().toISOString(),
        };
      }
    } catch {
      /* 三级都失败 */
    }
  }

  if (!detail) {
    // 上游全挂但有过期缓存：兜底返回，页面顶部提示数据可能过时
    if (row) return finish(rowToDetail(row), { stale: true });
    return { offer: null, factory: null };
  }

  await upsertOffer(detail);
  return finish(detail);
}

// ============ 产品池（v48）：长期货源资产 + 以货带厂 ============
// 搜索缓存(30min)只是防刷层；产品池把每次真实搜索的在售货源逐条沉淀，跨查询复用。
// 价值一：命中池 = 零成本秒回，数据越攒越厚（滚雪球）。
// 价值二：池里的货拉过详情就有 memberId → join 严选库，"这家厂就在卖这款"是最硬推荐证据。

// 入池过滤：无销量/无价格/价格离谱（运费链接、占位价）的不进池——池子只装能给买家看的货
function poolWorthy(it: OfferSearchItem): boolean {
  const price = it.promotionPrice ?? it.price;
  return !!it.offerId && !!it.title && it.sales > 0 && price > 0.01 && price < 50000;
}

// 图片 CDN URL 内嵌卖家 userId（"!!{userId}"），零成本提取——
// 严选库 81% 的 member_id 是 b2b-{userId}{hex} 格式，前缀 LIKE 即可挂接，不用花钱拉详情。
// 461168 开头是阿里图床内部 id，不是卖家 userId，排除。
function userIdFromImage(image: string | null): string | null {
  if (!image) return null;
  const m = image.match(/!!(\d{6,})/);
  return m && !m[1].startsWith("461168") ? m[1] : null;
}

async function ingestPool(items: OfferSearchItem[]) {
  const db = getDb();
  for (const it of items) {
    if (!poolWorthy(it)) continue;
    const uid = userIdFromImage(it.image);
    try {
      await db
        .insert(offerPool)
        .values({
          offerId: it.offerId,
          title: it.title.slice(0, 500),
          image: it.image,
          price: String(it.price),
          promotionPrice: it.promotionPrice != null ? String(it.promotionPrice) : null,
          sales: it.sales,
          sellerUserId: uid,
        })
        .onDuplicateKeyUpdate({
          set: {
            title: it.title.slice(0, 500),
            image: it.image,
            price: String(it.price),
            promotionPrice: it.promotionPrice != null ? String(it.promotionPrice) : null,
            sales: sql`GREATEST(sales, ${it.sales})`, // 销量只增不减，保住历史峰值
            sellerUserId: uid ?? undefined, // 新图没有 userId 时不覆盖旧值
            hitCount: sql`hit_count + 1`,
            lastSeenAt: new Date(),
          },
        });
    } catch {
      /* 单条入池失败不影响整体 */
    }
  }
}

// 池内检索：query 本身 + query 里命中的词库产品词（"植绒防滑衣架50个装"→"衣架"）做标题子串匹配
// 命中条件同时要求销量>0、价格正常——池里混不进运费链接
// 搜索词分层抽取（poolSearch 与 legacySearch 共用）：
// 层1=查询本体（相关性最高，永远先取足）；层2=词库命中的产品词；层3=整机同义词扩词
// （"液晶电视"→"电视机/智能电视…"补召回）。教训：同义词必须单独成层限量补位——
// 与原词一锅 OR + 无序 LIMIT 会让"电视机柜/电视机窝"这类子串洪水把真整机挤出候选集。
// V116 头词规则（罗总 11-25 实测「抱枕芯」商品墙全是毛绒玩具的事故）：
// 中文产品词头词在尾部（植绒衣架→衣架、抱枕芯→枕芯）。词库词若只是 query 的前缀片段
// （抱枕⊂抱枕芯），那是另一款产品（装饰抱枕/毛绒公仔），扩出去就是类目污染——
// 层2 只保"剥掉数量/包装尾缀后以它结尾"的词（头词）或包含整个 query 的词。
const PACK_TAIL_RE = /[0-9一二两三四五六七八九十百千万]+\s*(?:个|只|条|件|套|双|支|张|片|包|箱|把|台|对|pcs?)\s*装?$/i;
function extractTermTiers(query: string): string[][] {
  const q = query.trim();
  const qCore = q.replace(PACK_TAIL_RE, "").trim() || q; // "植绒衣架50个装"→"植绒衣架"，头词测试用它
  const base: string[] = [];
  if (q.length >= 2 && q.length <= 30 && !/\s/.test(q)) base.push(q);
  if (qCore !== q && qCore.length >= 2 && !/\s/.test(qCore)) base.push(qCore);
  const lex: string[] = [];
  const { category } = expandQuery(qCore);
  if (category && LEXICON[category]) {
    for (const p of LEXICON[category].products) {
      if (p.length < 2 || base.includes(p)) continue;
      if (qCore.endsWith(p) || p.includes(qCore)) lex.push(p); // 头词（抱枕芯→枕芯✓ 衣架✓）；前缀片段（抱枕）出局
    }
  }
  const syns = synonymTerms(q).filter((s) => !base.includes(s) && !lex.includes(s));
  return [base, lex, syns].filter((t) => t.length > 0);
}

// 池内检索（导出：aiSourcing 以货带厂也用它取候选——严选厂货排前）
// V103 类目圈定：命中词→类目导航图时，先在期许类目内召回（cat_path 叶子匹配；
// 475 条 cat_path 为 NULL 的池内货不过滤——实测"立柱"11 条对题货全在 NULL 组）。
// 圈定结果 <min(3,limit) 条自动回落不圈定重查（宁可掺，不能空）。
export async function poolSearch(query: string, limit = 8): Promise<OfferSearchItem[]> {
  const scopeCats = lookupCategories(query);
  if (scopeCats.length) {
    const scoped = await poolSearchInner(query, limit, scopeCats);
    if (scoped.length >= Math.min(3, limit)) return scoped;
  }
  return poolSearchInner(query, limit, undefined);
}

async function poolSearchInner(query: string, limit: number, scopeCats?: string[]): Promise<OfferSearchItem[]> {
  const tiers = extractTermTiers(query);
  if (!tiers.length) return [];
  const budget = Math.max(limit * 3, 24); // 多取候选，给严选厂货留排前空间
  // 类目圈定条件：叶子类目做 cat_path 子串匹配；NULL 类目放行（池内货本身已过销量/价格门槛）
  const scopeCond = scopeCats?.length
    ? sql`(${sql.join(scopeCats.map((c) => sql`${offerPool.catPath} LIKE ${"%" + c + "%"}`), sql` OR `)} OR ${offerPool.catPath} IS NULL)`
    : undefined;
  // 阶段一：分层取候选——原词层取满再补同义词层，原词命中永远优先进入候选；tier 随行保留，排序要用
  const rows: ((typeof offerPool.$inferSelect) & { _tier: number })[] = [];
  const seenId = new Set<string>();
  for (let ti = 0; ti < tiers.length; ti++) {
    if (rows.length >= budget) break;
    const likeConds = tiers[ti].map((t) => sql`${offerPool.title} LIKE ${"%" + t + "%"}`);
    const part = await getDb()
      .select()
      .from(offerPool)
      .where(
        and(
          sql`(${sql.join(likeConds, sql` OR `)})`,
          gt(offerPool.sales, 0),
          sql`COALESCE(${offerPool.promotionPrice}, ${offerPool.price}) > 0.01`,
          sql`COALESCE(${offerPool.promotionPrice}, ${offerPool.price}) < 50000`,
          ...(scopeCond ? [scopeCond] : []),
        ),
      )
      .orderBy(desc(offerPool.sales), desc(offerPool.lastSeenAt))
      .limit(budget);
    for (const r of part) {
      if (rows.length >= budget) break;
      if (!seenId.has(r.offerId)) {
        seenId.add(r.offerId);
        rows.push({ ...r, _tier: ti });
      }
    }
  }
  if (!rows.length) return [];
  // 阶段二：批量三键匹配严选厂，命中的货排最前——商品墙前几位就是"严选库在册"的货
  const hits = await joinFactoriesBatch(
    rows.map((r) => ({ offerId: r.offerId, memberId: r.memberId, sellerLoginId: r.sellerLoginId, sellerUserId: r.sellerUserId })),
  );
  // 排序：原词命中优先于扩词命中（V116：词层必须最先——「抱枕芯」唯一的真货标题带"珍珠棉"
  // 被误判配件，旧序配件沉底优先级最高，真货被毛绒玩具挤出墙；同层内配件仍沉底，v79 整机纪律不变）
  // → 同层内搜整机词时配件沉底（降级不删除）→ 同组内严选厂货排前
  const wantAcc = queryWantsAccessory(query);
  const sorted = [...rows].sort((a, b) => {
    const t = a._tier - b._tier;
    if (t) return t;
    if (!wantAcc) {
      const d = Number(looksLikeAccessory(a.title)) - Number(looksLikeAccessory(b.title));
      if (d) return d;
    }
    return Number(hits.has(b.offerId)) - Number(hits.has(a.offerId));
  });
  return sorted.slice(0, limit).map((r) => ({
    offerId: r.offerId,
    title: r.title,
    image: r.image,
    price: Number(r.price ?? 0),
    promotionPrice: r.promotionPrice != null ? Number(r.promotionPrice) : null,
    sales: r.sales,
  }));
}

// ─── legacy 商品库召回层（2026-11-10，39.6 万条对方全量资产）───
// 与 offer_pool 的差异：无销量数据（sales=0，前端显示「在售」）、无促销价；
// 但 member_id 直接可 join 严选库——零 API 成本的第二召回层，产品池 miss 时兜底。
interface LegacyHit {
  item: OfferSearchItem;
  memberId: string | null;
  factory: { id: number; name: string; tier: string | null; score: string | null; years: string | null; location: string | null; cert: string | null } | null;
}

// V103 类目圈定：命中导航图的词先圈定 fine_category 召回，<min(3,limit) 条回落不圈定。
// 实证：legacy 层"水烟壶"7 条命中里 3 条是试管滴管——不圈定时排序层救不回来。
async function queryLegacyScoped(query: string, limit: number): Promise<LegacyHit[]> {
  const scopeCats = lookupCategories(query);
  if (scopeCats.length) {
    const scoped = await queryLegacy(query, limit, scopeCats);
    if (scoped.length >= Math.min(3, limit)) return scoped;
  }
  return queryLegacy(query, limit);
}

async function queryLegacy(query: string, limit: number, scopeCats?: string[]): Promise<LegacyHit[]> {
  const tiers = extractTermTiers(query);
  if (!tiers.length) return [];
  const budget = Math.max(limit * 8, 80);
  // 性能口径：SQL 不做 ORDER BY（39.6 万行全表扫+排序要十几秒）——无序 LIMIT 让 MySQL 找到即停。
  // 分层取候选：原词层先取满（"液晶电视"17 条全进），同义词层只在剩余名额补位——
  // 防止"电视机"同义词的子串洪水（电视机柜/电视机窝…）把真整机挤出候选集。
  type LegacyRow = { productId: string; title: string; image: string | null; priceCny: string | null; memberId: string | null; factoryScore: string | null; _tier: number };
  const rows: LegacyRow[] = [];
  const seenPid = new Set<string>();
  for (let ti = 0; ti < tiers.length; ti++) {
    if (rows.length >= budget) break;
    const likeConds = tiers[ti].map((t) => sql`${legacyProducts.title} LIKE ${"%" + t + "%"}`);
    const part = await getDb()
      .select({
        productId: legacyProducts.productId,
        title: legacyProducts.title,
        image: legacyProducts.image,
        priceCny: legacyProducts.priceCny,
        memberId: legacyProducts.memberId,
        factoryScore: legacyProducts.factoryScore,
      })
      .from(legacyProducts)
      .where(
        and(
          sql`(${sql.join(likeConds, sql` OR `)})`,
          eq(legacyProducts.priceSuspect, 0),
          sql`${legacyProducts.priceCny} > 0.01 AND ${legacyProducts.priceCny} < 50000`,
          sql`${legacyProducts.image} IS NOT NULL AND ${legacyProducts.image} != ''`,
          sql`(${legacyProducts.tierLegacy} IS NULL OR ${legacyProducts.tierLegacy} != '死链')`,
          ...(scopeCats?.length ? [inArray(legacyProducts.fineCategory, scopeCats)] : []),
        ),
      )
      .limit(budget);
    for (const r of part) {
      if (rows.length >= budget) break;
      if (!seenPid.has(r.productId)) {
        seenPid.add(r.productId);
        rows.push({ ...r, _tier: ti });
      }
    }
  }
  if (!rows.length) return [];
  const hits = await joinFactoriesBatch(
    rows.map((r) => ({ offerId: r.productId, memberId: r.memberId, sellerLoginId: null, sellerUserId: null })),
  );
  // 排序：原词命中优先于扩词命中（V116 同 poolSearch：词层最先，配件沉底只在同层内生效）→ 严选厂在册的货排最前 → 其次工厂快照分
  const wantAccLegacy = queryWantsAccessory(query);
  const sorted = [...rows].sort((a, b) => {
    const t = a._tier - b._tier;
    if (t) return t;
    if (!wantAccLegacy) {
      const da = Number(looksLikeAccessory(a.title)) - Number(looksLikeAccessory(b.title));
      if (da) return da;
    }
    const d = Number(hits.has(b.productId)) - Number(hits.has(a.productId));
    if (d) return d;
    return Number(b.factoryScore ?? 0) - Number(a.factoryScore ?? 0);
  });
  return sorted.slice(0, limit).map((r) => ({
    item: { offerId: r.productId, title: r.title, image: r.image, price: Number(r.priceCny ?? 0), promotionPrice: null, sales: 0 },
    memberId: r.memberId,
    factory: hits.get(r.productId) ?? null,
  }));
}

// 商品召回（给 searchOffers）：产品池不足时的零成本补充
export async function legacySearchItems(query: string, limit = 8): Promise<OfferSearchItem[]> {
  const rows = await queryLegacyScoped(query, limit).catch(() => [] as LegacyHit[]);
  return rows.map((r) => r.item);
}

// 以货带厂（legacy 层）：member_id 直接 join 严选库，只返回命中的，同厂不重复
export async function legacyLinkedFactories(query: string, limit = 3): Promise<LinkedOfferFactory[]> {
  const rows = await queryLegacyScoped(query, Math.max(limit * 3, 12)).catch(() => [] as LegacyHit[]);
  const out: LinkedOfferFactory[] = [];
  const seenFactory = new Set<number>();
  for (const r of rows) {
    if (out.length >= limit) break;
    if (r.factory && !seenFactory.has(r.factory.id)) {
      seenFactory.add(r.factory.id);
      out.push({ offerId: r.item.offerId, title: r.item.title, image: r.item.image, price: r.item.price, sales: 0, factory: r.factory });
    }
  }
  return out;
}

export interface LinkedOfferFactory {
  offerId: string;
  title: string;
  image: string | null;
  price: number;
  sales: number;
  factory: { id: number; name: string; tier: string | null; score: number | string | null; years: string | null; location: string | null; cert: string | null };
}

// 以货带厂：对搜到的 top 货源拉详情拿 memberId，join 严选库。
// 命中 = "这家严选厂就在卖这款货"（最硬证据，话术和卡片都给金标）。
// 成本控制：只取销量 top N；详情走 getOfferDetail 的 24h 缓存，同货 24h 内零成本；
// memberId 回写产品池，下次同款货连详情都不用拉。
export async function linkTopOffersToFactories(items: OfferSearchItem[], limit = 3): Promise<LinkedOfferFactory[]> {
  // 候选取前 20：调用方负责排序（poolSearch 严选厂优先 / 搜索结果销量序）。
  // 不看全量只看 top 3 几乎永远 miss（严选库 4,060 家 vs 全平台数百万卖家）
  const candidates = items
    .filter((i) => i.sales > 0 && /^\d{6,20}$/.test(i.offerId))
    .slice(0, 20);
  if (!candidates.length) return [];
  const db = getDb();

  // 快速通道：产品池里已有卖家身份（memberId / loginId / 图片提取的 userId）的，批量三键匹配，零成本
  const poolRows = await db
    .select()
    .from(offerPool)
    .where(sql`${offerPool.offerId} IN (${sql.join(candidates.map((t) => sql`${t.offerId}`), sql`,`)})`);
  const poolMap = new Map(poolRows.map((r) => [r.offerId, r]));
  const hits = await joinFactoriesBatch(
    poolRows
      .filter((r) => r.memberId || r.sellerLoginId || r.sellerUserId)
      .map((r) => ({ offerId: r.offerId, memberId: r.memberId, sellerLoginId: r.sellerLoginId, sellerUserId: r.sellerUserId })),
  );

  const out: LinkedOfferFactory[] = [];
  const seenFactory = new Set<number>(); // 同一家厂只占一个坑，多款货不重复推荐
  const needDetail: OfferSearchItem[] = [];
  for (const it of candidates) {
    if (out.length >= limit) break;
    const f = hits.get(it.offerId);
    if (f) {
      if (!seenFactory.has(f.id)) {
        seenFactory.add(f.id);
        out.push({ offerId: it.offerId, title: it.title, image: it.image, price: it.promotionPrice ?? it.price, sales: it.sales, factory: f });
      }
      continue;
    }
    const p = poolMap.get(it.offerId);
    // 已有 userId 但没匹配上 = 确认不在严选库，不必再花钱拉详情复核
    if (p?.sellerUserId) continue;
    needDetail.push(it);
  }
  // 快速通道已凑够，不再花钱拉详情
  if (out.length >= limit) return out;
  const top = needDetail.slice(0, limit - out.length);

  // 慢速通道：拉详情（24h 缓存内零成本，否则万邦 0.05/条，只补差额）
  const settled = await Promise.allSettled(
    top.map(async (it) => {
      const { offer, factory } = await getOfferDetail(it.offerId);
      if (offer?.memberId || offer?.sellerLoginId) {
        // 卖家身份三键回写产品池（含详情图提取的 userId）——下次以货带厂零成本
        const uid = userIdFromImage(offer.images?.[0] ?? null);
        await db
          .update(offerPool)
          .set({
            memberId: offer.memberId,
            sellerLoginId: offer.sellerLoginId,
            ...(uid ? { sellerUserId: uid } : {}),
            detailFetchedAt: new Date(),
          })
          .where(eq(offerPool.offerId, it.offerId))
          .catch(() => {});
      }
      return factory ? { offerId: it.offerId, title: it.title, image: it.image, price: it.promotionPrice ?? it.price, sales: it.sales, factory } : null;
    }),
  );
  for (const r of settled) {
    if (r.status === "fulfilled" && r.value && !seenFactory.has(r.value.factory.id)) {
      seenFactory.add(r.value.factory.id);
      out.push(r.value);
    }
  }
  return out;
}


// V104 对题率闸口（罗总 11-19 红线：不得轻易说"库里没有"，但也不许拿错类目货充数短路）：
// 词在导航图上时，池内 top 结果里对题条数（期许类目命中；pool NULL 类目放行）<2
// → 判定类目级缺货，放弃零成本短路，继续走万邦实时补搜（2 分钱换真产品，回填池子滚雪球）。
// 实证：马桶（图上归卫浴洁具）池内 top8 全是马桶刷——对题 0 条，旧逻辑会直接展示配件。
async function countOnTopic(poolItems: OfferSearchItem[], legacyItems: OfferSearchItem[], scopeCats: string[]): Promise<number> {
  const db = getDb();
  let n = 0;
  // 两路 IN 查询并行（V104 性能：串行会让缓存命中路径超 3s 阈值）
  const [poolRows, legacyRows] = await Promise.all([
    poolItems.length
      ? db
          .select({ offerId: offerPool.offerId, catPath: offerPool.catPath })
          .from(offerPool)
          .where(inArray(offerPool.offerId, poolItems.map((i) => i.offerId)))
      : Promise.resolve([] as { offerId: string; catPath: string | null }[]),
    legacyItems.length
      ? db
          .select({ productId: legacyProducts.productId, fc: legacyProducts.fineCategory })
          .from(legacyProducts)
          .where(inArray(legacyProducts.productId, legacyItems.map((i) => i.offerId)))
      : Promise.resolve([] as { productId: string; fc: string | null }[]),
  ]);
  {
    const m = new Map(poolRows.map((r) => [r.offerId, r.catPath]));
    for (const it of poolItems) {
      const cp = m.get(it.offerId);
      if (!cp || scopeCats.some((c) => cp.includes(c))) n++;
    }
  }
  {
    const m = new Map(legacyRows.map((r) => [r.productId, r.fc]));
    for (const it of legacyItems) {
      const fc = m.get(it.offerId);
      if (fc && scopeCats.includes(fc)) n++;
    }
  }
  return n;
}

export async function searchOffers(query: string, page = 1): Promise<OfferSearchResult> {
  const q = query.trim();
  if (!q) return { items: [], total: null, page, source: "cache" };
  const db = getDb();

  // 30 分钟内同词同页不重查
  const cached = await db
    .select()
    .from(offerSearchCache)
    .where(and(eq(offerSearchCache.query, q), eq(offerSearchCache.page, page), gt(offerSearchCache.createdAt, new Date(Date.now() - SEARCH_TTL_MS))))
    .orderBy(desc(offerSearchCache.createdAt))
    .limit(1);
  if (cached[0]?.items) {
    return { items: prioritizeWholeMachines(q, cached[0].items), total: cached[0].total, page, source: "cache" };
  }

  // 产品池：长期资产，第一页命中 ≥6 条直接零成本秒回（跨查询复用，滚雪球）
  // 池子不足时 legacy 商品库（39.6 万条对方全量资产）补位——同为零成本，且过半商品能挂严选厂
  // 整机口径（v79）：搜整机词时只数整机够不够 6 条——配件凑数不算数，不够就继续上万邦实时搜真整机
  if (page === 1) {
    try {
      const wantAcc = queryWantsAccessory(q);
      const pooled = await poolSearch(q, 8);
      const legacy = pooled.length >= 8 ? [] : await legacySearchItems(q, 8 - pooled.length);
      const seen = new Set(pooled.map((i) => i.offerId));
      const legacyNew = legacy.filter((i) => !seen.has(i.offerId));
      const merged = [...pooled, ...legacyNew];
      const wholeCount = wantAcc ? merged.length : merged.filter((i) => !looksLikeAccessory(i.title)).length;
      if (wholeCount >= 6) {
        // V104 对题率闸口：词在图上时先验对题率，错类目凑数不许短路（马桶→马桶刷的教训）
        const scopeCats = lookupCategories(q);
        if (!scopeCats.length) {
          return { items: merged.slice(0, 8), total: null, page, source: "cache" };
        }
        const onTopic = await countOnTopic(pooled, legacyNew, scopeCats).catch(() => 99); // 闸口自身故障=放行，不阻塞买家
        if (onTopic >= 2) {
          return { items: merged.slice(0, 8), total: null, page, source: "cache" };
        }
        // 对题 <2 条=类目级缺货，落下去走万邦实时补搜
      }
    } catch {
      /* 池查询失败不阻塞，继续走实时搜索 */
    }
  }

  const t0 = Date.now();
  try {
    const r = await wbSearchItems(q, page);
    await logApi({ provider: "wanbang", endpoint: "item_search", query: q, costCny: r.billed ? WANBANG_COST.item_search : 0, billed: r.billed, ok: true, durationMs: Date.now() - t0 });
    const ranked = prioritizeWholeMachines(q, r.items); // 整机词：配件沉底（万邦结果也混入配件/运费链接）
    await db.insert(offerSearchCache).values({ query: q, page, total: r.total, items: ranked, source: "wanbang" }).catch(() => {});
    await ingestPool(r.items).catch(() => {}); // 每次真实搜索都沉淀进产品池
    return { items: ranked, total: r.total, page, source: "wanbang" };
  } catch (e: any) {
    await logApi({ provider: "wanbang", endpoint: "item_search", query: q, costCny: 0, billed: false, ok: false, durationMs: Date.now() - t0, error: e?.message ?? "unknown" });
    // 万邦挂了：先给产品池+legacy（不足 6 条也比白屏强），再给旧缓存，不给买家看白屏
    // V116：兜底也要过对题闸——标题不含原词/头词的货宁可不上墙（罗总 11-25 抱枕芯出毛绒玩具事故），
    // 全不对题就空着，话术层走"库里暂时没有"诚实口径，绝不错类目充数
    try {
      const pooled = await poolSearch(q, 8);
      const legacy = pooled.length >= 8 ? [] : await legacySearchItems(q, 8 - pooled.length).catch(() => [] as OfferSearchItem[]);
      const seen = new Set(pooled.map((i) => i.offerId));
      const merged = [...pooled, ...legacy.filter((i) => !seen.has(i.offerId))];
      const headTerms = extractTermTiers(q).slice(0, 2).flat();
      const relevant = headTerms.length ? merged.filter((i) => headTerms.some((t) => i.title.includes(t))) : merged;
      if (relevant.length) return { items: prioritizeWholeMachines(q, relevant).slice(0, 8), total: null, page, source: "cache" };
      return { items: [], total: null, page, source: "cache" };
    } catch {
      /* ignore */
    }
    const stale = await db
      .select()
      .from(offerSearchCache)
      .where(and(eq(offerSearchCache.query, q), eq(offerSearchCache.page, page)))
      .orderBy(desc(offerSearchCache.createdAt))
      .limit(1);
    if (stale[0]?.items) return { items: prioritizeWholeMachines(q, stale[0].items), total: stale[0].total, page, source: "cache" };
    throw e;
  }
}
