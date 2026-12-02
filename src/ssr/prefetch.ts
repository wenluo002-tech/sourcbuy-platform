// V131 GEO/SSR 服务端数据预取：SSR 渲染前把公开页要用的 tRPC 查询预取进独立 QueryClient，
// 脱水（dehydrate）后随 HTML 下发——爬虫拿到的 HTML 含真实内容，买家客户端水合零重复请求。
// 数据走 loopback HTTP 打自己进程的 /api/trpc（同一份业务代码，零逻辑复制）；
// 全程 Promise.allSettled——预取失败绝不挡 SSR，客户端会按常规流程重取。
import { QueryClient, dehydrate } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import { createTRPCQueryUtils } from "@trpc/react-query";
import superjson from "superjson";
import type { AppRouter } from "../../api/router";

export type SsrPrefetch = {
  dehydrated: string; // superjson 序列化后的 TanStack 脱水状态
  factoryName: string | null; // /factories/:id 的 <title> 用
};

export async function prefetchForPath(urlPathname: string, locale: string): Promise<SsrPrefetch | null> {
  const queryClient = new QueryClient();
  const client = createTRPCClient<AppRouter>({
    links: [
      httpBatchLink({
        url: `http://127.0.0.1:${process.env.PORT || "3000"}/api/trpc`,
        transformer: superjson,
      }),
    ],
  });
  const utils = createTRPCQueryUtils({ queryClient, client });

  let factoryName: string | null = null;
  const jobs: Promise<unknown>[] = [];

  if (urlPathname === "/") {
    // 与 src/pages/Home.tsx 的查询入参严格一致（key 对齐才能命中缓存）
    jobs.push(utils.factories.stats.prefetch());
    jobs.push(utils.factories.match.prefetch({ minScore: 90, limit: 6, locale }));
    jobs.push(utils.radar.list.prefetch({ locale }));
  } else {
    const m = /^\/factories\/(\d+)\/?$/.exec(urlPathname);
    if (m) {
      const input = { id: Number(m[1]), locale };
      jobs.push(utils.factories.detail.prefetch(input));
    } else {
      return null; // 非 SSR 页（兜底，正常不会被调到）
    }
  }

  await Promise.allSettled(jobs);

  if (urlPathname.startsWith("/factories/")) {
    try {
      const m = /^\/factories\/(\d+)\/?$/.exec(urlPathname)!;
      const d = utils.factories.detail.getData({ id: Number(m[1]), locale }) as any;
      factoryName = d?.name ?? null;
    } catch { /* 标题取不到就用默认 */ }
  }

  return { dehydrated: superjson.stringify(dehydrate(queryClient)), factoryName };
}
