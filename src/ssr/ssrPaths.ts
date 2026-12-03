// V131：SSR 路径白名单——首页 + 工厂详情（首版验证范围，罗总 2026-12-02 拍板）。
// 单一事实源：+data（预取）与 +onRenderHtml（渲染）都按它判定，扩展公开页只改这里。
// 判定用 URL 而非 Vike 页面配置：显式、可测、不依赖构建期配置发现。
export const SSR_PATTERNS: RegExp[] = [
  /^\/$/, // 首页
  /^\/factories\/\d+\/?$/, // 工厂详情
  // V133：关于/联系/法律七页为纯静态页（无预取需求，prefetchForPath 返回 null 不影响 SSR）
  /^\/(about|contact|terms|privacy|use|returns|agreement)\/?$/,
];

export function isSsrPath(urlPathname: string): boolean {
  return SSR_PATTERNS.some((r) => r.test(urlPathname));
}
