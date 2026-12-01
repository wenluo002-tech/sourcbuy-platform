// 探源引擎文案单一事实源（词条表 v1.0，2026-11-17 罗总终审生效）
// Owner：罗总终审。任何词条改动须经 owner 批准，本文件是唯一事实源——前台文案、QA 扫描、报告模板全从这里读。
// 硬卡点：db/qa-copy-scan.ts 以本文件为基准扫描六语言字典，命中禁用词/内部数字/两档误用即 FAIL，不允许存版本。
// 状态：zh/en 已终审可直接用；es/fr/pt/ka 为初译，上线前须母语者盲审抽检（词条表 v1.0 附挂账）。

// ─── A. 两档命名（全站锁死，禁变体）───
export const TIER_LABELS = {
  // 严选直供：可立即询价档
  vettedDirect: {
    zh: "严选直供",
    en: "Vetted Direct",
    es: "Directo Verificado",
    fr: "Direct Vérifié",
    pt: "Direto Verificado",
    ka: "შემოწმებული პირდაპირი",
  },
  // 探源入围：已人工核验、可议价档
  sourcedVerified: {
    zh: "探源入围",
    en: "Sourced & Verified",
    es: "Seleccionado y Verificado",
    fr: "Sourcé et Vérifié",
    pt: "Selecionado e Verificado",
    ka: "მოძიებული და შემოწმებული",
  },
} as const;

// 四语待母语盲审（上线前必须闭环）；zh/en 已终审
export const PENDING_NATIVE_REVIEW = ["es", "fr", "pt", "ka"] as const;

export const TIER_CTA = {
  vettedDirect: { zh: "立即询价", en: "Get a Quote" },
  sourcedVerified: { zh: "获取核验报告", en: "Get Verification Report" },
} as const;

// ─── B. 规模口径（唯一说法）───
// 2026-11-25 V114 升档 7,000+→9,000+：采集入库后 NOT_DUP 可见 9,576 家，向下取整保守喊 9,000+（罗总提 10,000+，
// 负责人顶回：过万需把贸易商+重复店计入"工厂"，对账风险撞"算法公开接受对账"铁律；突破真实线后第一时间升 10,000+）
// 2026-12-01 V117.3 升档 9,000+→10,000+：NOT_DUP 可见口径 10,451 家（最严口径也过万，含在册 10,501/深验 2,048），
// 兑现 V114 注释承诺；GEO 战役已拍板「10,000+ 在册工厂」可喊（罗总 12-01 主动提出并确认）
export const SCALE_CLAIM = {
  vettedCount: { zh: "10,000+ 家严选工厂", en: "10,000+ vetted factories" },
  // 短口径：数据墙/计数位等大数字展示位用（语言中立，内部精确数字永不进前台）
  scale: "10,000+",
  coverage: { zh: "覆盖中国主要产业带在产工厂", en: "covering active factories across China's major industrial belts" },
  // 「可探源档案」仅允许出现在 gap 场景（用户查不到时的引导），禁止用于 hero/常规介绍
  gapOnly: { zh: "可探源档案", en: "traceable profiles" },
} as const;

// 内部台账数字（永不进前台，QA 反向扫描命中即 FAIL）
export const INTERNAL_NUMBER_PATTERNS: RegExp[] = [
  /8[,，]?682/,
  /7[,，]?760/,
  /9[,，]?576/, // 2026-11-25 采集入库后 NOT_DUP 可见口径
  /10[,，]?451/, // 2026-12-01 NOT_DUP 可见口径（V117.3 升档依据）
  /10[,，]?501/, // 2026-11-25 采集入库后全库总量
  /480\s*万/,
  /4\.8\s*million/i,
];

// ─── C. 时效话术：品类 SLA 表（{N} 只从这里读，禁止硬编码小时数进前台）───
// 建材桶为首发实证品类，第一行必须来自实测数据；未跑通的品类前台显示「预计时效」不显示倒计时。
export interface CategorySla {
  categoryKey: string; // 品类桶 key
  slaHours: number; // 实测承诺时效（小时）
  measuredFrom: string; // 实测依据（报告编号/日期）
}
export const CATEGORY_SLA: CategorySla[] = [
  // 待建材桶实测数据回填——回填前任何品类不得显示承诺时效，只显示「预计时效」
];
export const SLA_FALLBACK_COPY = { zh: "预计时效", en: "Estimated turnaround" } as const;

// ─── D. 禁用词清单（QA 硬卡点，命中即 FAIL）───
export interface ForbiddenTerm {
  pattern: RegExp; // 大小写不敏感统一在扫描侧处理
  reason: string;
}
export const FORBIDDEN_TERMS: ForbiddenTerm[] = [
  { pattern: /合作工厂|partner\s+factor/i, reason: "暗示与卖方合作，违只站买方铁律" },
  { pattern: /全球探源|global\s+sourcing\s+network/i, reason: "超出实际覆盖，夸大宣传" },
  { pattern: /认证工厂|certified\s+factor/i, reason: "我方非认证机构" },
  { pattern: /源头直供|厂家直供|factory[- ]?direct/i, reason: "探源入围厂禁用，误导确定性" },
  { pattern: /独家|exclusive/i, reason: "无法证实且易引发排他性误解" },
  { pattern: /最便宜|最低价|best\s+price|lowest\s+price/i, reason: "绝对化用语" },
  { pattern: /100%\s*(正品|genuine)/i, reason: "绝对化承诺" },
  { pattern: /1688|阿里巴巴|alibaba/i, reason: "上游平台品牌名前台禁露" },
  { pattern: /天下工厂|TXGC/i, reason: "内部数据源名禁露" },
];

// 「直供」只允许作为完整名词「严选直供」的组成部分出现；拆用即违规。
// 检测方式：抹掉所有「严选直供」后，残留「直供」即命中。英文对应 Vetted Direct 整体，不拆分检测。
export const ZHIGONG_FULL = "严选直供";
export const ZHIGONG_FRAGMENT = "直供";

// ─── E. 免费露出话术（交付页仪式感模块）───
export const FREE_DELIVERY_COPY = {
  // 顶部温度提示语：按实际档位二选一（变量驱动，禁止写死）
  topNoteAiScreened: { zh: "本次探源已为您完成初筛，以下是入围名单。", en: "Initial screening completed for this sourcing request — here is the shortlist." },
  topNoteHumanVerified: { zh: "本次探源已为您完成人工核验，以下是入围名单。", en: "Human verification completed for this sourcing request — here is the shortlist." },
  // 底部固定位
  freeFooter: { zh: "本次探源免费", en: "This sourcing request is free of charge." },
} as const;

// ─── F. 探源失败安抚话术（2026-11-18 罗总终审批复二.2：failed 不许是死胡同）───
// 探源单状态进 failed 时：原因码 → 本表取安抚话术 + 必渲染「转人工」兜底入口。
// 主表 sourcing_requests.fail_copy_key 存本表键名；copy_key 为空 = 代码评审/QA 打回，运营不临场编文案。
export const FAIL_RECOVERY_COPY = {
  no_keyword: {
    zh: "这句话里我们没能识别出具体的产品，请补充品名或发一张产品图，我们立刻重新探源。",
    en: "We couldn't identify a specific product in your message — add the product name or send a photo and we'll restart sourcing right away.",
  },
  upstream_error: {
    zh: "上游数据服务暂时波动，本次探源未产生任何费用。我们已自动记录，稍后为您自动重试。",
    en: "An upstream data service is temporarily unstable. No charge was incurred — we've logged it and will retry automatically.",
  },
  zero_candidates: {
    zh: "这一轮暂未筛到符合条件的工厂。这不代表没有——转人工后采购团队会用线下渠道继续找。",
    en: "No factories passed this round — that doesn't mean none exist. Hand it to our team and we'll keep looking through offline channels.",
  },
  manual_pending_timeout: {
    zh: "人工核验比预期耗时更长，我们宁可慢一点也不放行存疑的工厂。您可随时催办或转人工了解进度。",
    en: "Human verification is taking longer than expected — we'd rather be slow than pass a doubtful factory. You can nudge us or talk to a human anytime.",
  },
  // 统一兜底入口（所有 failed 态必渲染）
  handoffCta: { zh: "转人工继续处理 →", en: "Hand off to our team →" },
} as const;
