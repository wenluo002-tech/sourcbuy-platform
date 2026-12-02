import { createTRPCReact } from "@trpc/react-query";
import { httpBatchLink } from "@trpc/client";
import { QueryClient, QueryClientProvider, hydrate } from "@tanstack/react-query";
import superjson from "superjson";
import type { AppRouter } from "../../api/router";
import type { ReactNode } from "react";

export const trpc = createTRPCReact<AppRouter>();

// 2026-11-09：iframe 预览里 cookie 不可靠，每个请求补 Bearer token（localStorage sb-token）
function bearerHeaders(): Record<string, string> {
  try {
    const t = localStorage.getItem("sb-token");
    return t ? { Authorization: `Bearer ${t}` } : {};
  } catch {
    return {};
  }
}

const queryClient = new QueryClient();

// V131 GEO/SSR：服务端渲染时预取的查询结果脱水进 HTML（window.__SB_DEHYDRATED__），
// 客户端模块加载即水合——SSR 首屏内容与后续客户端渲染吃同一份数据，不重复请求。
// 水合失败不阻塞：查询会按常规客户端流程重取。
try {
  const raw = (globalThis as any).__SB_DEHYDRATED__;
  if (raw && typeof document !== "undefined") {
    hydrate(queryClient, superjson.parse(raw) as any);
    (globalThis as any).__SB_DEHYDRATED__ = undefined; // 只水合一次
  }
} catch { /* 静默：数据层自愈 */ }

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      fetch(input, init) {
        const headers = new Headers(init?.headers);
        for (const [k, v] of Object.entries(bearerHeaders())) headers.set(k, v);
        return globalThis.fetch(input, {
          ...(init ?? {}),
          headers,
          credentials: "include",
        });
      },
    }),
  ],
});

// V131 GEO/SSR：服务端渲染每次请求用独立 QueryClient（预取结果水合），客户端用模块单例。
// 服务端永不真正发请求（renderToString 不跑 effect，useQuery 只读缓存），复用 trpcClient 仅取 key 形状。
export function TRPCProvider({ children, queryClient: qc }: { children: ReactNode; queryClient?: QueryClient }) {
  const effective = qc ?? queryClient;
  return (
    <trpc.Provider client={trpcClient} queryClient={effective}>
      <QueryClientProvider client={effective}>
        {children}
      </QueryClientProvider>
    </trpc.Provider>
  );
}
