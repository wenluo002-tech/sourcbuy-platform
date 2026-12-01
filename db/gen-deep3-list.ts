/** 深采第三批名单生成 v2：home 为完整 URL，提取二级域名前缀或 b2b id */
import { getDb } from "../api/queries/connection";
import { sql } from "drizzle-orm";
import * as fs from "node:fs";

try { process.loadEnvFile(); } catch { /* noop */ }
const db = await getDb();

const [rows]: any = await db.execute(sql.raw(`
SELECT f.id, f.name, f.home, f.member_id, f.score
FROM factories f
LEFT JOIN factory_deep_profiles d ON d.factory_id = f.id
WHERE d.factory_id IS NULL
  AND f.dup_of IS NULL
  AND ((f.home IS NOT NULL AND f.home <> '') OR (f.member_id IS NOT NULL AND f.member_id <> ''))
ORDER BY f.score IS NULL, f.score DESC, f.id`));
console.log(`候选 ${rows.length} 家`);

const RESERVED = new Set(["www", "m", "sale", "1688", "winport", "factory", "page", "club", "s"]);
const seen = new Set<string>();
const main: string[] = [];
const guess: string[] = [];
let noWin = 0, dupWin = 0;
for (const r of rows) {
  const home = String(r.home || "").trim().toLowerCase();
  const mid = String(r.member_id || "").trim();
  let win = "";
  const sub = home.match(/^https?:\/\/([a-z0-9][a-z0-9-]{1,30})\.1688\.com/);
  if (sub && !RESERVED.has(sub[1])) win = sub[1];
  else {
    const b2b = home.match(/b2b-[a-z0-9]+/) || mid.match(/^b2b-[a-z0-9]+$/);
    if (b2b) win = b2b[0];
  }
  if (!win) { noWin++; continue; }
  if (seen.has(win)) { dupWin++; continue; }
  seen.add(win);
  const line = `${r.id}\t${r.name}\t${win}`;
  if (sub && !RESERVED.has(sub[1])) main.push(line); else guess.push(line);
}

const MAIN_LIMIT = 3200;
const mainOut = main.slice(0, MAIN_LIMIT);
const overflow = main.slice(MAIN_LIMIT);
fs.writeFileSync("/mnt/agents/output/采集名单-深采第三批-主名单.tsv", mainOut.join("\n") + "\n");
fs.writeFileSync("/mnt/agents/output/采集名单-深采第三批补充-b2b域名待验.txt",
  `说明：以下 ${guess.length} 家 home 非标准二级域名（m.1688.com/winport 或 sale.1688.com 卡片页形态），winport 用 member_id(b2b-*) 推测，采集器请按 https://<winport>.1688.com 尝试，采不到记 error 跳过即可\n` + guess.join("\n") + "\n");
if (overflow.length) fs.writeFileSync("/mnt/agents/output/采集名单-深采第三批-主名单溢出续后.tsv", overflow.join("\n") + "\n");
console.log(`主名单 ${mainOut.length} 家（溢出续后 ${overflow.length}）｜b2b 推测补充 ${guess.length} 家｜无 winport ${noWin}｜winport 重复去重 ${dupWin}`);
process.exit(0);
