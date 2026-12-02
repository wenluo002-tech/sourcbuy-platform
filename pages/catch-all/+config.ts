import type { Config } from "vike/types";

// 买家区/后台：纯客户端渲染（登录后工作台，爬虫无意义，也不该被索引）
export default {
  ssr: false,
} satisfies Config;
