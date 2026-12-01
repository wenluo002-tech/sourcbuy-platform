/** 深采第二批入库前验证：抽查 jsonl 的 id 与 factories.id 名字对账 */
import { getDb } from "../api/queries/connection";
import { sql } from "drizzle-orm";
import * as fs from "node:fs";

try { process.loadEnvFile(); } catch { /* noop */ }

const JSONL = "/tmp/deep2/result_deep.jsonl";
const rows: any[] = [];
for (const line of fs.readFileSync(JSONL, "utf8").split("\n")) {
  const s = line.trim();
  if (!s) continue;
  try { const r = JSON.parse(s); if (r.status === "ok") rows.push(r); } catch { /* skip */ }
}
console.log(`jsonl ok 记录 ${rows.length} 条`);

// 前 10 + 中间 10 + 尾部 10 + 随机 20
const picks = new Map<number, any>();
const grab = (r: any) => picks.set(r.id, r);
rows.slice(0, 10).forEach(grab);
rows.slice(Math.floor(rows.length / 2), Math.floor(rows.length / 2) + 10).forEach(grab);
rows.slice(-10).forEach(grab);
for (let i = 0; i < 20; i++) grab(rows[Math.floor(Math.random() * rows.length)]);

const ids = [...picks.keys()];
const db = await getDb();
const [dbRows]: any = await db.execute(sql`SELECT id, name, seller_user_id FROM factories WHERE id IN (${sql.join(ids.map((i) => sql`${i}`), sql`,`)})`);
const byId = new Map<number, any>(dbRows.map((r: any) => [Number(r.id), r]));

let hit = 0, nameMatch = 0, miss = 0, mismatch: string[] = [];
for (const [id, r] of picks) {
  const f = byId.get(id);
  if (!f) { miss++; mismatch.push(`id=${id} 库里无此厂 jsonl名=${r.name}`); continue; }
  hit++;
  if (f.name === r.name) nameMatch++;
  else mismatch.push(`id=${id} 库名=${f.name} vs jsonl名=${r.name}`);
}
console.log(`抽查 ${picks.size} 条：库内命中 ${hit}，名字一致 ${nameMatch}，无此 id ${miss}`);
if (mismatch.length) { console.log("--- 不一致明细 ---"); mismatch.forEach((m) => console.log(m)); }

// 全量统计：jsonl id 在 factories 中的命中数
const allIds = rows.map((r) => r.id);
let totalHit = 0, totalNameMatch = 0;
const CH = 400;
for (let i = 0; i < allIds.length; i += CH) {
  const chunk = allIds.slice(i, i + CH);
  const [rs]: any = await db.execute(sql`SELECT id, name FROM factories WHERE id IN (${sql.join(chunk.map((x) => sql`${x}`), sql`,`)})`);
  const m = new Map<number, string>(rs.map((r: any) => [Number(r.id), r.name]));
  for (const cid of chunk) {
    if (m.has(cid)) { totalHit++; }
  }
  // 名字对账
  const byIdJsonl = new Map(rows.filter((r) => chunk.includes(r.id)).map((r) => [r.id, r.name]));
  for (const [fid, nm] of m) { if (byIdJsonl.get(fid) === nm) totalNameMatch++; }
}
console.log(`全量对账：${allIds.length} 条中 id 命中 ${totalHit}，其中名字完全一致 ${totalNameMatch}`);
process.exit(0);
