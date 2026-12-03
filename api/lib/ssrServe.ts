// V131 GEO/SSR 生产装配（替代 V131 前 lib/vite.ts 的 serveStaticFiles）：
//   1) 静态资源：dist/client（Vike 构建产物布局）；
//   2) HTML 请求：交给 Vike renderPage——首页/工厂详情 SSR 出真实内容（GEO：AI 爬虫不执行 JS），
//      其余页面返回空壳由客户端纯 CSR（买家区/后台，与旧 SPA 行为一致）；
//   3) 语言判定沿用旧逻辑并加 cookie 优先（手动选择 > Accept-Language > IP 兜底 > en），
//      判定结果经 pageContext.langHint 传给 SSR（SSR 直接以该语言渲染，不再只是“提示”）。
// 运行时只有 dist/ 没有 node_modules：dist/server/entry.mjs 为全量内联包（vite ssr.noExternal），
// 显式 import 注册全局上下文（globalThis._vike），renderPage 由 esbuild 打进 boot.js 的
// vike/server 副本提供——两个副本经 globalThis 共享状态，不冲突。
import type { Hono } from "hono";
import type { HttpBindings } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { renderPage } from "vike/server";
import { log } from "./logger";

type App = Hono<{ Bindings: HttpBindings }>;

// geoip-lite 为可选依赖：部署环境只带 dist/ 不带 node_modules，
// 动态加载，失败则 IP 兜底失效，语言检测仍走 Accept-Language + 前端 navigator.language，业务无损。
let geoipLookup: ((ip: string) => { country?: string } | null) | null = null;
try {
  const mod: any = await import("geoip-lite");
  const g = mod.default ?? mod;
  if (typeof g?.lookup === "function") geoipLookup = (ip: string) => g.lookup(ip);
} catch { /* 部署环境无此包，降级即可 */ }

// 界面语言检测（__SB_LANG_HINT__）：
// 手动选择（cookie sb-lang，与前端 localStorage 双写）> Accept-Language > IP 归属地兜底。
// 多语言国家不猜（CA 英法/BE 荷法），回落默认英文。
const GEO_LANG: Record<string, string> = {
  CN: "zh", TW: "zh", HK: "zh", MO: "zh",
  ES: "es", MX: "es", AR: "es", CO: "es", CL: "es", PE: "es", VE: "es", EC: "es", UY: "es", PY: "es", BO: "es", GT: "es", DO: "es", CU: "es", PA: "es", CR: "es",
  FR: "fr", SN: "fr", CI: "fr", ML: "fr", BF: "fr", NE: "fr", TG: "fr", BJ: "fr", GA: "fr", CG: "fr", CD: "fr", CM: "fr", MG: "fr", HT: "fr", MC: "fr",
  PT: "pt", BR: "pt", AO: "pt", MZ: "pt",
};
const LANGS = new Set(["zh", "en", "es", "fr", "pt", "ka"]);

function detectLangHint(acceptLanguage: string | undefined, ip: string | null, cookieHeader: string | undefined): string {
  // 0) 手动选择（cookie 双写，最高优先；SSR 与 CSR 语言一致的关键）
  const m = /(?:^|;\s*)sb-lang=([a-z]{2})/.exec(cookieHeader ?? "");
  if (m && LANGS.has(m[1])) return m[1];
  // 1) 浏览器语言头（用户自己设置的设备语言）
  const al = (acceptLanguage ?? "").toLowerCase();
  for (const code of ["zh", "es", "fr", "pt"]) {
    if (new RegExp(`(?:^|,|;)\\s*${code}(?:[-_;,]|$)`).test(al)) return code;
  }
  // 2) IP 归属地兜底（geoip 不可用时跳过）
  if (geoipLookup && ip && ip !== "127.0.0.1" && ip !== "::1") {
    try {
      const country = geoipLookup(ip)?.country;
      if (country && GEO_LANG[country]) return GEO_LANG[country];
    } catch { /* geoip 失败不阻塞 */ }
  }
  return "en";
}

function clientIp(headers: Record<string, string | undefined>): string | null {
  const cf = headers["cf-connecting-ip"];
  if (cf) return cf.trim();
  const xff = headers["x-forwarded-for"];
  if (xff) return xff.split(",")[0].trim();
  return null;
}

export async function serveSsrAndStatic(app: App) {
  // 显式加载 SSR 构建产物（注册 globalThis._vike 全局上下文 + 资源清单）。
  // 失败不炸进程：记录日志，HTML 请求将返回 500（部署验收 curl / 会立刻暴露）。
  let ssrReady = false;
  try {
    const entryPath = path.resolve(import.meta.dirname, "server/entry.mjs");
    await import(pathToFileURL(entryPath).href);
    ssrReady = true;
    log.info("SSR entry loaded", { entryPath });
  } catch (err) {
    log.error("SSR entry 加载失败——HTML 请求将 500", {
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
  }

  // 后端 bundle 不可被静态服务暴露（虽无密钥也不该能下载）
  app.use("/boot.js", async (c) => c.notFound());

  // 静态资源（Vike 客户端产物在 dist/client；cwd 为部署根，与旧 ./dist 约定一致）
  app.use("*", serveStatic({ root: "./dist/client" }));

  // HTML 请求 → Vike renderPage（SSR/CSR 壳由 URL 白名单决定）
  // 判定：Accept 显式要 HTML，或页面路径（无扩展名）+ 通配/空 Accept（curl、监控探针、部分爬虫）。
  // HEAD 同 GET 处理（Hono 自动剥 body）——否则健康检查/预检全部 404。
  app.use("*", async (c, next) => {
    if (c.req.method !== "GET" && c.req.method !== "HEAD") return next();
    const accept = c.req.header("accept") ?? "";
    const lastSeg = c.req.path.split("/").pop() ?? "";
    const looksLikePage = !lastSeg.includes(".");
    const wantsHtml = accept.includes("text/html") || accept === "" || accept === "*/*";
    if (!wantsHtml || !looksLikePage) return next();
    if (!ssrReady) return c.text("Service Unavailable", 503);
    try {
      const langHint = detectLangHint(
        c.req.header("accept-language"),
        clientIp({ "cf-connecting-ip": c.req.header("cf-connecting-ip"), "x-forwarded-for": c.req.header("x-forwarded-for") }),
        c.req.header("cookie"),
      );
      const pageContext = await renderPage({
        urlOriginal: c.req.url,
        headersOriginal: c.req.raw.headers as unknown as Record<string, string>,
        langHint,
      } as Parameters<typeof renderPage>[0]);
      const httpResponse = pageContext.httpResponse;
      if (!httpResponse) return next();
      const headers: Record<string, string> = {};
      const setCookies: string[] = [];
      for (const [k, v] of httpResponse.headers ?? []) {
        if (k.toLowerCase() === "set-cookie") setCookies.push(v);
        else headers[k] = v;
      }
      // HTML 不缓存：语言按请求判定（cookie/Accept-Language/IP），缓存会串语言
      headers["Cache-Control"] = "no-store";
      const body: any = httpResponse.getReadableWebStream
        ? httpResponse.getReadableWebStream()
        : (httpResponse as any).body ?? "";
      const res = c.body(body, httpResponse.statusCode as any, headers);
      for (const sc of setCookies) res.headers.append("Set-Cookie", sc);
      return res;
    } catch (err) {
      log.error("renderPage 失败", {
        path: c.req.path,
        error: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
      });
      return c.text("Internal Server Error", 500);
    }
  });

  // 非 HTML 资源未命中 → 404（HTML 已全部被 renderPage 接管，未知路由由客户端 NotFound 承接）
  app.notFound((c) => c.json({ error: "Not Found" }, 404));
}
