// V131：所有 Vike 页面渲染同一个东西——完整的 react-router 应用。
// 服务端渲染时由 +onRenderHtml 用 StaticRouter 包住；客户端由 +onRenderClient 用 BrowserRouter 包住。
// 这里不包 Router/Provider：两个渲染钩子环境不同（Static vs Browser），壳在钩子里。
import App from "@/App";

export default function Page() {
  return <App />;
}
