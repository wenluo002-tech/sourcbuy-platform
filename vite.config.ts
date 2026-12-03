import devServer from "@hono/vite-dev-server"
import path from "path"
const __dirname = import.meta.dirname
import react from "@vitejs/plugin-react"
import vike from "vike/plugin"
import { defineConfig } from "vite"
import { inspectAttr } from 'kimi-plugin-inspect-react'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [
    devServer({ entry: "api/boot.ts", exclude: [/^\/(?!api\/).*$/] }),
    inspectAttr(), react(),
    // V131 GEO/SSR：Vike 仅在生产构建启用（dev 保持纯 CSR 极速迭代，SSR 用生产构建验证）。
    // 一次 vite build 产出 dist/client（浏览器包）+ dist/server（SSR 渲染包）。
    ...(command === "build" ? [vike()] : []),
  ],
  server: {
    port: 3000,
    allowedHosts: true, // 平台预览走反向代理（如 3000.proxy.internal），主机名动态，必须放行
  },
  preview: {
    allowedHosts: true, // vite preview 有独立的 host 白名单，双保险
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@contracts": path.resolve(__dirname, "./contracts"),
      "@db": path.resolve(__dirname, "./db"),
      "db": path.resolve(__dirname, "./db"),
    },
  },
  envDir: path.resolve(__dirname),
  // 部署环境只有 dist/ 没有 node_modules（见 api/lib/ssrServe.ts）——SSR 包必须全量内联依赖。
  // vike 全局上下文挂 globalThis._vike，entry.mjs 内联的 vike 副本与 boot.js 里 esbuild 打包的
  // vike/server 副本通过 globalThis 共享状态，双打包不冲突。
  // 注意：noExternal 仅限 build——dev 下 @hono/vite-dev-server 用 Vite SSR runner 加载 api/boot.ts，
  // 若 noExternal:true 会把 mysql2 等 CJS 依赖强行内联成 ESM，报 "require is not defined"。
  ...(command === "build" ? { ssr: { noExternal: true } } : {}),
  build: {
    outDir: path.resolve(__dirname, "dist"),
    emptyOutDir: true,
  },
}));
