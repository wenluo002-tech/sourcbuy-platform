// V131：客户端挂载。SSR 页水合（hydrateRoot）服务端渲染的 HTML；CSR 页（catch-all）
// 空壳上 createRoot 纯客户端渲染。判定依据是 #root 里有没有内容——SSR 失败的极端情况
// 自动降级为 CSR，不出白屏。
import "@/lib/logger";
import { StrictMode } from "react";
import { hydrateRoot, createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "@/index.css";
import { TRPCProvider } from "@/providers/trpc";
import { I18nProvider } from "@/i18n";
import { AuthProvider } from "@/auth";
import type { PageContextClient } from "vike/types";

export function onRenderClient(pageContext: PageContextClient) {
  const { Page } = pageContext;
  if (!Page) throw new Error("onRenderClient: Page missing");
  const container = document.getElementById("root");
  if (!container) throw new Error("onRenderClient: #root missing");
  const tree = (
    <StrictMode>
      <BrowserRouter>
        <TRPCProvider>
          <I18nProvider>
            <AuthProvider>
              <Page />
            </AuthProvider>
          </I18nProvider>
        </TRPCProvider>
      </BrowserRouter>
    </StrictMode>
  );
  if (container.hasChildNodes()) hydrateRoot(container, tree);
  else createRoot(container).render(tree);
}
