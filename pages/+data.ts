// V131：SSR 页的数据预取（仅服务端执行）。非 SSR 路径（买家区/后台/待扩展公开页）直接跳过。
import type { PageContextServer } from "vike/types";
import { prefetchForPath } from "@/ssr/prefetch";
import { isSsrPath } from "@/ssr/ssrPaths";

export async function data(pageContext: PageContextServer) {
  if (!isSsrPath(pageContext.urlPathname)) return null;
  const langHint = ((pageContext as unknown as Record<string, unknown>).langHint as string) ?? "en";
  try {
    return await prefetchForPath(pageContext.urlPathname, langHint);
  } catch {
    return null; // 预取失败不挡 SSR——客户端水合后照常取数
  }
}
