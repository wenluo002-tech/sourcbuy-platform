/**
 * 天眼查企业信息平台通道（2026-11-18，核查报告兜底数据源）
 * 通道：服务端 fetch agent-gw /tools（call_data_source_tool → tianyancha_api_call）
 *   ——凭证 KIMI_AGENTGW_* 只在服务端 .env，绝不入记忆/git/浏览器（全员凭证纪律）
 * 口径纪律：天眼查=工商公示数据的聚合平台，报告角标用「官方公示」但 detail 必须注明
 *   「经企业信息平台查询」，不冒充官方公示本尊；风险标签（被执行人/司法案件）只列
 *   「待人工核实」，结论永不评级（报告五段防打架铁律）
 * 台账：每次调用写 tyc_calls；日熔断 TYC_DAILY_MAX=300 次防失控
 */
import { getDb } from "../queries/connection";
import { sql as dsql } from "drizzle-orm";

export interface TycBaseInfo {
  name: string;
  queriedAs?: string;          // 实际用于命中的注册全名（与调用输入不一致时填——报告须显式标注，不编数据铁律）
  regStatus: string;            // 存续/在业/注销…
  creditCode: string | null;    // 统一社会信用代码
  regCapital: string | null;    // "500万人民币"
  establishDate: string | null; // YYYY-MM-DD（由 estiblishTime 毫秒换算）
  legalPerson: string | null;
  socialStaffNum: number | null; // 年报社保参保人数
  staffNumRange: string | null;  // "500-999人"
  businessScope: string | null;
  regLocation: string | null;
  industry: string | null;       // 行业门类（如 家具制造业）
  tags: string[];                // 存续;高新技术企业;被执行人;司法案件…
}

const TYC_DAILY_MAX = 300;

/** 引号感知 CSV 单行解析（天眼查 data_preview 为 CSV 文本） */
function parseCsvRow(line: string): string[] {
  const out: string[] = [];
  let cur = "", inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

function msToDate(ms: string | undefined): string | null {
  const n = Number(ms);
  if (!n || Number.isNaN(n)) return null;
  return new Date(n).toISOString().slice(0, 10);
}

/** 从 agent-gw 响应里抠 CSV 文本：优先 files[].content，退回 result 文本里的 data_preview JSON */
function extractCsv(raw: Record<string, unknown>): string | null {
  const files = raw.files as { content?: string }[] | undefined;
  if (Array.isArray(files) && files[0]?.content?.includes(",")) return files[0].content;
  const result = raw.result as { user?: { text?: string }[]; assistant?: { text?: string }[] } | undefined;
  for (const blk of [...(result?.assistant ?? []), ...(result?.user ?? [])]) {
    const t = blk?.text;
    if (!t) continue;
    // 文本本身是 JSON 串（含 data_preview 字段）
    try {
      const j = JSON.parse(t) as { data_preview?: string };
      if (j.data_preview?.includes(",")) return j.data_preview;
    } catch { /* 非 JSON 文本块跳过 */ }
  }
  return null;
}

async function logCall(name: string, ok: boolean, err?: string) {
  const db = getDb();
  await db.execute(dsql`INSERT INTO tyc_calls (company_name, ok, err) VALUES (${name}, ${ok ? 1 : 0}, ${err?.slice(0, 200) ?? null})`).catch(() => {});
}

/** 查企业基本信息；未收录返回 null；通道故障/熔断抛错（调用方 catch 后按未收录降级，绝不阻塞报告） */
/** 单次直查：工商信息-企业基本信息（keyword 对行政区划前缀敏感，少个"中山市"就可能查不到） */
async function basicInfoOnce(companyName: string): Promise<TycBaseInfo | null> {
  const base = (process.env.KIMI_AGENTGW_BASE_URL ?? "").replace(/\/$/, "");
  const key = process.env.KIMI_AGENTGW_API_KEY;
  if (!base || !key) return null; // 通道未配置=降级，不炸报告

  // 日熔断
  const db = getDb();
  const cntRes = (await db.execute(dsql`SELECT COUNT(*) AS n FROM tyc_calls WHERE created_at >= CURDATE()`).catch(() => null)) as unknown as [Array<{ n: number | string }>] | null;
  const today = Number(cntRes?.[0]?.[0]?.n ?? 0);
  if (today >= TYC_DAILY_MAX) { await logCall(companyName, false, "daily_fuse"); return null; }

  const res = await fetch(`${base}/tools`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      method: "call_data_source_tool",
      params: {
        data_source_name: "tianyancha",
        api_name: "tianyancha_api_call",
        params: {
          api_call_name: "工商信息-企业基本信息",
          api_call_params: { keyword: companyName },
          file_path: "/tmp/tyc_call.csv",
        },
      },
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) { await logCall(companyName, false, `http_${res.status}`); return null; }
  const raw = (await res.json()) as Record<string, unknown>;
  if (raw.is_success !== true) { await logCall(companyName, false, String(raw.error ?? "not_success").slice(0, 120)); return null; }

  const csv = extractCsv(raw);
  if (!csv) { await logCall(companyName, false, "no_csv"); return null; }
  const lines = csv.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) { await logCall(companyName, false, "empty_rows"); return null; }
  const head = parseCsvRow(lines[0]);
  const row = parseCsvRow(lines[1]);
  const val = (k: string) => { const i = head.indexOf(k); return i >= 0 ? (row[i] ?? "") : ""; };
  const name = val("name").trim();
  if (!name) { await logCall(companyName, false, "not_found"); return null; } // 未收录

  const staffRaw = val("socialStaffNum").trim();
  await logCall(companyName, true);
  return {
    name,
    regStatus: val("regStatus").trim() || "—",
    creditCode: val("creditCode").trim() || null,
    regCapital: val("regCapital").trim() || null,
    establishDate: msToDate(val("estiblishTime")),
    legalPerson: val("legalPersonName").trim() || null,
    socialStaffNum: staffRaw !== "" && !Number.isNaN(Number(staffRaw)) ? Number(staffRaw) : null,
    staffNumRange: val("staffNumRange").trim() || null,
    businessScope: val("businessScope").trim() || null,
    regLocation: val("regLocation").trim() || null,
    industry: (val("industryAll.categoryMiddle") || val("industry")).trim() || null,
    tags: val("tags").split(";").map((s) => s.trim()).filter(Boolean),
  };
}

/** 企业模糊搜索（tianyancha_company_search）：返回候选注册名列表（存续优先、公司主体优先） */
async function companySearchCandidates(keyword: string): Promise<string[]> {
  const base = (process.env.KIMI_AGENTGW_BASE_URL ?? "").replace(/\/$/, "");
  const key = process.env.KIMI_AGENTGW_API_KEY;
  if (!base || !key) return [];
  const db = getDb();
  const cntRes = (await db.execute(dsql`SELECT COUNT(*) AS n FROM tyc_calls WHERE created_at >= CURDATE()`).catch(() => null)) as unknown as [Array<{ n: number | string }>] | null;
  if (Number(cntRes?.[0]?.[0]?.n ?? 0) >= TYC_DAILY_MAX) return [];
  try {
    const res = await fetch(`${base}/tools`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        method: "call_data_source_tool",
        params: {
          data_source_name: "tianyancha",
          api_name: "tianyancha_company_search",
          params: { search_keyword: keyword, file_path: "/tmp/tyc_search.csv" },
        },
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) { await logCall(keyword, false, `search_http_${res.status}`); return []; }
    const raw = (await res.json()) as Record<string, unknown>;
    if (raw.is_success !== true) { await logCall(keyword, false, "search_not_success"); return []; }
    const csv = extractCsv(raw);
    if (!csv) { await logCall(keyword, false, "search_no_csv"); return []; }
    const lines = csv.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) { await logCall(keyword, false, "search_empty"); return []; }
    const head = parseCsvRow(lines[0]);
    const idx = { name: head.indexOf("name"), status: head.indexOf("regStatus") };
    if (idx.name < 0) return [];
    const rows = lines.slice(1).map(parseCsvRow);
    await logCall(keyword, true);
    const alive = (s: string) => /存续|在业|开业|在营|正常/.test(s);
    const sorted = rows
      .map((r) => ({ name: (r[idx.name] ?? "").trim(), alive: idx.status >= 0 && alive(r[idx.status] ?? "") }))
      .filter((r) => r.name);
    // 存续优先，保持原相关度顺序
    return [...sorted.filter((r) => r.alive), ...sorted.filter((r) => !r.alive)].map((r) => r.name).slice(0, 3);
  } catch {
    return [];
  }
}

/**
 * 相似度闸（不编数据铁律）：模糊搜索的候选必须与用户输入指向同一家主体才接受，
 * 否则「查不到」会被张冠李戴成无关公司——核查报告里这比未命中更糟。
 * 规则：输入与候选分别剥掉行政区划前缀与组织形式后缀得到「商号核」，候选（剥区划后）必须包含输入商号核。
 * 「利华干果食品」⊂「利华干果食品」✓；「…甲乙丙丁测试」⊄「甲乙丙丁装饰工程」✗
 */
function companyCore(s: string): string {
  let s2 = s.replace(/[\s()（）]/g, "");
  // 迭代表层剥行政区划（至多两段：省+市/区）
  for (let i = 0; i < 2; i++) {
    const m = s2.match(/^[一-龥]{2,6}?(省|市|区|县|盟|州|旗)/);
    if (m) s2 = s2.slice(m[0].length); else break;
  }
  // 剥组织形式后缀
  s2 = s2.replace(/(有限责任公司|股份有限公司|有限公司|集团公司|集团|公司|工厂|制造厂|制品厂|加工厂|商行|经营部|门市部|种植基地|摊床|专卖店|店|行|部)+$/i, "");
  // 英文组织形式
  s2 = s2.replace(/(co\.,?\s*ltd\.?|ltd\.?|limited|inc\.?|llc|corp\.?|corporation|company)$/i, "");
  return s2;
}

function acceptCandidate(input: string, candidate: string): boolean {
  const coreIn = companyCore(input);
  if (coreIn.length < 3) return false; // 商号核太短（提取失败或纯区划输入）——宁拒不错配
  const candBody = companyCore(candidate);
  // 单向：候选商号必须盖住输入商号核。反向包含（长输入含短候选）会把「…甲乙丙丁测试」配给真叫「甲乙丙丁」的无关公司，禁止
  return candBody.includes(coreIn);
}

/**
 * 工商基本信息（带模糊纠错 fallback）：直查未命中时，走企业搜索拿候选注册全名重查。
 * 罗总 2026-11-26 实测痛点：「利华干果食品有限公司」查不到，实际注册名「中山市利华干果食品有限公司」——
 * 买家很少记得精确行政区划前缀，直查接口又吃全名，必须兜这一层；候选过相似度闸，宁缺毋滥。
 */
export async function tycBaseInfo(companyName: string): Promise<TycBaseInfo | null> {
  const direct = await basicInfoOnce(companyName);
  if (direct) return direct;
  const candidates = await companySearchCandidates(companyName);
  for (const cand of candidates) {
    if (cand === companyName || !acceptCandidate(companyName, cand)) continue;
    const r = await basicInfoOnce(cand);
    if (r) { r.queriedAs = cand; return r; }
  }
  return null;
}
