/** 深采第四批名单生成：排除已深采（含二批时序缝隙教训——本脚本在全部入库验收后跑）
 *  输出：主名单（标准二级域名，预期≈0 验证采光）+ b2b 推测名单拆「试跑批 200」与「正式批剩余」
 *  口径：winport 名单内去重；不同 id 共享 winport 不排除（采集端复用不重复扣费，罗总已接受该模式） */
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
console.log(`候选 ${rows.length} 家（当前时点未深采）`);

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

const TRIAL = 200;
const trial = guess.slice(0, TRIAL);
const formal = guess.slice(TRIAL);
fs.writeFileSync("/mnt/agents/output/采集名单-深采第四批-主名单.tsv", main.join("\n") + (main.length ? "\n" : ""));
fs.writeFileSync("/mnt/agents/output/采集名单-深采第四批-b2b试跑批200家.tsv",
  `说明：b2b 推测域名试跑批（score 降序前 ${trial.length} 家）。winport 由 member_id(b2b-*) 推测，命中率未验证——先只喂这一批，采完报 ok 率；ok 率过半再喂正式批，不足半数即停待换策略。采集器按 https://<winport>.1688.com 尝试，采不到记 error 跳过\n` + trial.join("\n") + "\n");
fs.writeFileSync("/mnt/agents/output/采集名单-深采第四批-b2b正式批待命中率验证.tsv",
  `说明：b2b 推测域名正式批 ${formal.length} 家。**先喂试跑批 200 家验证命中率，ok 率过半后再喂本批**；winport 系推测，采不到记 error 跳过即可\n` + formal.join("\n") + "\n");
console.log(`主名单 ${main.length} 家｜b2b 试跑批 ${trial.length}｜正式批 ${formal.length}｜无 winport ${noWin}｜winport 重复去重 ${dupWin}`);
process.exit(0);
