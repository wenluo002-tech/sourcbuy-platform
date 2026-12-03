// V131：SSR HTML 装配。SSR 页（首页/工厂详情）用 StaticRouter 渲染真实内容进 HTML；
// catch-all 页（ssr:false）返回空壳，客户端纯 CSR——与旧 SPA 行为一致。
// 语言：SSR 渲染前把服务端判定的语言写到 globalThis.__SB_LANG_HINT__，i18n detect() 会读到，
// 保证 SSR HTML 的语言 = 服务端判定（cookie 手动选择 > Accept-Language > IP > en）。
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router";
import { QueryClient, hydrate } from "@tanstack/react-query";
import superjson from "superjson";
import { escapeInject, dangerouslySkipEscape } from "vike/server";
import type { PageContextServer } from "vike/types";
import { TRPCProvider } from "@/providers/trpc";
import { I18nProvider } from "@/i18n";
import { AuthProvider } from "@/auth";
import { zh } from "@/i18n/zh";
import { en } from "@/i18n/en";
import { es } from "@/i18n/es";
import { fr } from "@/i18n/fr";
import { pt } from "@/i18n/pt";
import { ka } from "@/i18n/ka";
import { isSsrPath } from "@/ssr/ssrPaths";

const DICTS: Record<string, any> = { zh, en, es, fr, pt, ka };
const HTML_LANG: Record<string, string> = { zh: "zh-CN", en: "en", es: "es", fr: "fr", pt: "pt", ka: "ka" };

// 注入 <script> 的字符串必须防 </script> 闭合逃逸
function safeJson(s: string): string {
  return JSON.stringify(s).replace(/<\//g, "<\\/");
}

export async function onRenderHtml(pageContext: PageContextServer) {
  const { Page } = pageContext;
  const ssr = isSsrPath(pageContext.urlPathname); // URL 白名单判定（src/ssr/ssrPaths.ts），不走 Vike 页面配置
  const data = (pageContext.data ?? null) as { dehydrated?: string; factoryName?: string | null } | null;
  const langHint = ((pageContext as unknown as Record<string, unknown>).langHint as string) ?? "en";
  const dict = DICTS[langHint] ?? en;

  let appHtml = "";
  if (ssr && Page) {
    (globalThis as any).__SB_LANG_HINT__ = langHint; // i18n detect() 读取，SSR 输出即目标语言
    const qc = new QueryClient();
    if (data?.dehydrated) {
      try { hydrate(qc, superjson.parse(data.dehydrated)); } catch { /* 缓存坏了就空渲染，客户端重取 */ }
    }
    appHtml = renderToString(
      <StaticRouter location={pageContext.urlPathname}>
        <TRPCProvider queryClient={qc}>
          <I18nProvider>
            <AuthProvider>
              <Page />
            </AuthProvider>
          </I18nProvider>
        </TRPCProvider>
      </StaticRouter>,
    );
  }

  // 标题与描述复用 i18n 字典里的已审文案（单一事实源，不新造买家可见文案）
  const siteName = "SourcBuy";
  // V133：关于/联系/法律七页标题=对应 site 键（六语言 UI 键）
  const STATIC_TITLE_KEY: Record<string, string> = {
    "/about": "about",
    "/contact": "contact",
    "/terms": "terms",
    "/privacy": "privacy",
    "/use": "use",
    "/returns": "returns",
    "/agreement": "agreement",
  };
  const staticKey = STATIC_TITLE_KEY[pageContext.urlPathname.replace(/\/$/, "") || "/"];
  const title = data?.factoryName
    ? `${data.factoryName} | ${siteName}`
    : staticKey && dict?.site?.[staticKey]
      ? `${dict.site[staticKey]} | ${siteName}`
      : (dict?.home?.heroTitle ? `${dict.home.heroTitle} | ${siteName}` : "SourcBuy AI 采购代理平台");
  const description: string = dict?.home?.slogan ?? "";

  // JSON-LD：让搜索引擎/AI 爬虫拿到结构化实体信息（首页）
  const jsonLd =
    pageContext.urlPathname === "/"
      ? `<script type="application/ld+json">${JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Organization",
          name: siteName,
          url: "https://sourcbuyai.com/",
          description,
        }).replace(/<\//g, "<\\/")}</script>`
      : "";

  const dehydratedScript = data?.dehydrated
    ? `<script>window.__SB_DEHYDRATED__=${safeJson(data.dehydrated)};</script>`
    : "";
  const langScript = `<script>window.__SB_LANG_HINT__=${safeJson(langHint)};</script>`;

  const documentHtml = escapeInject`<!doctype html>
<html lang="${HTML_LANG[langHint] ?? "en"}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/png" href="/favicon.png" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    ${dangerouslySkipEscape(jsonLd)}
    ${dangerouslySkipEscape(langScript)}
    ${dangerouslySkipEscape(dehydratedScript)}
  </head>
  <body>
    <div id="root">${dangerouslySkipEscape(appHtml)}</div>
  </body>
</html>`;

  return { documentHtml };
}
