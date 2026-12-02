// V131：catch-all 页与 SSR 页共用同一个 Page（完整的 react-router 应用），只是 ssr:false 时
// +onRenderHtml 返回空壳，客户端 createRoot 纯客户端渲染——等价于 V131 前的 SPA 行为。
export { default } from "../+Page";
