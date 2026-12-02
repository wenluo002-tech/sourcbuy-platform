// V131：工厂详情页 —— 与首页共用根 +Page（react-router 按 URL 渲染 FactoryDetail），
// 此目录存在的唯一意义是让 /factories/:id 成为独立 Vike 页面，从而保持默认 SSR（不进 catch-all）。
export { default } from "../../+Page";
