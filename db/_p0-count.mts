import mysql from "mysql2/promise";
import fs from "node:fs";
import * as dotenv from "dotenv";
dotenv.config();
const c = await mysql.createConnection(process.env.DATABASE_URL!);
const [rows] = await c.query("SELECT member_id FROM factories") as any[];
const members = new Set((rows as any[]).map((r: any) => String(r.member_id ?? "").toLowerCase()).filter(Boolean));
await c.end();
let total = 0, p0 = 0;
const p0Members = new Set<string>();
for (const f of fs.readdirSync("/tmp/products_sample")) {
  const lines = fs.readFileSync("/tmp/products_sample/" + f, "utf8").split("\n");
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    total++;
    // 会员ID 是第 6 列（0-based index 5），CSV 含引号字段，用简单解析：商品ID 到会员ID 之间可能有逗号在引号里——用正则切前 6 列不稳妥，改为找 ",会员ID," 锚点不行。
    // 稳妥：只取 spec_json 结束后的列太重；改用 split('",') 容忍引号
    const m = line.match(/^\d+,/);
    // 直接全列解析成本高——用 memberId 在 factories 集合里做子串命中更高效：遍历 members 太慢。
    // 折中：提取所有连续数字/字母串候选太重。改为 csv 解析（单行无换行问题假设）
    const cols = line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
    const mid = (cols[5] ?? "").replace(/^"|"$/g, "").toLowerCase();
    if (members.has(mid)) { p0++; p0Members.add(mid); }
  }
}
console.log(`商品总数 ${total}，P0（会员ID 命中严选库）${p0} 条，涉及工厂 ${p0Members.size} 家`);
console.log(`P0 成本预估: ${(p0 * 0.008).toFixed(0)} 元 / 4 并发约 ${(p0 * 0.21 / 3600).toFixed(1)} 小时`);
