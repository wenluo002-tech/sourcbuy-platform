// V131 GEO/SSR 夹层（罗总 2026-12-02 拍板：Vike 动静分离）。
// 架构：react-router 仍是唯一前端路由，组件零改动；Vike 只做两件事——
//   1) 决定哪些 URL 服务端渲染（默认 SSR，catch-all 买家区/后台 ssr:false）；
//   2) 装配 SSR HTML 与客户端资源（+onRenderHtml / +onRenderClient）。
// 全部页面共享同一个 +Page（= 整个 <App/>），路由归属仍由 App.tsx 的 <Routes> 决定。
import type { Config } from "vike/types";

export default {
  // 不用 Vike 客户端路由：水合后 react-router 接管全部站内跳转（SPA 体验不变），
  // Vike 只处理直接访问/爬虫/刷新时的首屏文档。
  clientRouting: false,
} satisfies Config;
