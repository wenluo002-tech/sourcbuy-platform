import * as dotenv from "dotenv";
dotenv.config();
const BASE = process.env.SUNCLUB_BASE ?? "";
const r = await fetch(`${BASE}/api/alibabaformat/offER?OFFERID=661066154088`, { signal: AbortSignal.timeout(15000) });
const j = await r.json();
if (!j.Success) { console.log("FAIL:", j.Message); process.exit(0); }
const info = j.Data?.Tags?.pieceWeightScale?.pieceWeightScaleInfo ?? [];
console.log(`SKU 条数: ${info.length}`);
for (const x of info.slice(0, 3)) {
  const calc = (x.length ?? 0) * (x.width ?? 0) * (x.height ?? 0);
  console.log(`${x.sku1 ?? ""}/${x.sku2 ?? ""} | ${x.length}×${x.width}×${x.height}cm | weight ${x.weight}g | volume ${x.volume} | 长×宽×高=${calc} | 吻合=${Math.abs(calc - (x.volume ?? 0)) < 1 ? "✓" : "✗"}`);
}
