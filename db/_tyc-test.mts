process.loadEnvFile();
const { tycBaseInfo } = await import("../api/lib/tyc");
for (const kw of ["利华干果食品有限公司", "利华干果", "中山市利华干果食品有限公司", "一个不存在的公司名甲乙丙丁测试"]) {
  const r = await tycBaseInfo(kw);
  console.log(kw, "=>", r ? `命中: ${r.name} | ${r.regStatus} | ${r.creditCode}${r.queriedAs ? " | queriedAs=" + r.queriedAs : ""}` : "NULL(诚实未命中)");
}
process.exit(0);
