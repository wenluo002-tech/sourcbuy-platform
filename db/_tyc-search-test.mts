process.loadEnvFile();
const base = (process.env.KIMI_AGENTGW_BASE_URL ?? "").replace(/\/$/, "");
const key = process.env.KIMI_AGENTGW_API_KEY;
const res = await fetch(`${base}/tools`, {
  method: "POST",
  headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
  body: JSON.stringify({
    method: "call_data_source_tool",
    params: { data_source_name: "tianyancha", api_name: "tianyancha_company_search",
      params: { search_keyword: "利华干果", file_path: "/tmp/tyc_search.csv" } },
  }),
  signal: AbortSignal.timeout(45_000),
});
const raw = await res.json();
const files = raw.files as { content?: string }[] | undefined;
if (files?.[0]?.content) {
  console.log(files[0].content.split(/\r?\n/).slice(0, 8).join("\n").slice(0, 1200));
} else {
  console.log(JSON.stringify(raw).slice(0, 1200));
}
process.exit(0);
