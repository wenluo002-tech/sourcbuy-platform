// ═══ 缺陷词典 V1（QC-M1，首版 30 条，2026-12-04 罗总拍板）═══
// 验货员现场只能从词典选择缺陷，禁止自由文本（防主观描述不可审计）。
// 三条护栏（后台维护时强制执行）：
//   ① dict_key 只增、不改、不删——停用走 effective_to，历史报告上的 key 永不失效
//   ② 文案版本化——旧版本不覆写，报告渲染时把当时文案+等级快照进 qc_defect
//   ③ 默认等级不可直接编辑——改等级=停用旧词条+新建词条
// 四类：包装唛头 packing_mark / 标签 label / 印刷 printing / 外观 appearance
// 等级口径（文档 §7.3）：critical=安全隐患/法规不符/功能完全失效（1 个即整批拒收）；
//   major=影响销售/与订单规格明显不符（返工复检）；minor=轻微外观瑕疵（记录为观察项）。
// i18n：zh/en 为源文，其余语言缺失时 en 兜底（降级铁律），渲染层接 translateFields。

export type DefectClass = "critical" | "major" | "minor";
export type DefectCategory = "packing_mark" | "label" | "printing" | "appearance";

export interface DefectDictEntry {
  readonly dictKey: string;          // 只增不改不删（护栏①）
  readonly category: DefectCategory;
  readonly defaultClass: DefectClass; // 默认等级不可直改（护栏③）
  readonly zh: string;
  readonly en: string;
}

export const DEFECT_DICT_V1: readonly DefectDictEntry[] = [
  // ── 包装唛头 packing_mark（8 条）──
  { dictKey: "carton_label_missing_batch", category: "packing_mark", defaultClass: "major",
    zh: "箱唛缺批次号", en: "Carton label missing batch code" },
  { dictKey: "shipping_mark_smudged", category: "packing_mark", defaultClass: "major",
    zh: "唛头印刷模糊/重影", en: "Smudged or ghosted shipping mark" },
  { dictKey: "shipping_mark_wrong", category: "packing_mark", defaultClass: "major",
    zh: "唛头内容与订单不符", en: "Shipping mark inconsistent with order" },
  { dictKey: "carton_wet_damage", category: "packing_mark", defaultClass: "major",
    zh: "外箱受潮/水渍", en: "Carton wet damage or water stain" },
  { dictKey: "carton_torn", category: "packing_mark", defaultClass: "major",
    zh: "外箱破损/撕裂", en: "Carton torn or ruptured" },
  { dictKey: "carton_dent_minor", category: "packing_mark", defaultClass: "minor",
    zh: "箱角压痕（轻微，不影响内容物）", en: "Minor carton corner dent (contents unaffected)" },
  { dictKey: "packing_qty_short", category: "packing_mark", defaultClass: "major",
    zh: "装箱数量短缺", en: "Packed quantity short of order" },
  { dictKey: "packing_mixed_items", category: "packing_mark", defaultClass: "major",
    zh: "混装/错装（串货）", en: "Mixed or wrong items packed" },

  // ── 标签 label（8 条）──
  { dictKey: "label_missing", category: "label", defaultClass: "major",
    zh: "缺产品标签", en: "Product label missing" },
  { dictKey: "label_wrong_country", category: "label", defaultClass: "critical",
    zh: "目的国标签缺失/不符（法规风险）", en: "Destination-country label missing or non-compliant" },
  { dictKey: "label_cert_missing", category: "label", defaultClass: "critical",
    zh: "缺目的国强制认证标识（如 CE）", en: "Mandatory certification mark missing (e.g. CE)" },
  { dictKey: "label_language_missing", category: "label", defaultClass: "critical",
    zh: "缺目的国语言说明（法规风险）", en: "Destination-language instructions missing" },
  { dictKey: "label_barcode_unreadable", category: "label", defaultClass: "major",
    zh: "条码不可扫描", en: "Barcode not scannable" },
  { dictKey: "label_wrong_info", category: "label", defaultClass: "major",
    zh: "标签信息错误（规格/型号不符）", en: "Label info wrong (spec/model mismatch)" },
  { dictKey: "label_peeling", category: "label", defaultClass: "minor",
    zh: "标签脱落/翘边", en: "Label peeling or lifting" },
  { dictKey: "care_label_missing", category: "label", defaultClass: "major",
    zh: "缺洗唛/材质标（纺织品）", en: "Care/material label missing (textiles)" },

  // ── 印刷 printing（7 条）──
  { dictKey: "print_color_deviation", category: "printing", defaultClass: "major",
    zh: "印刷色差明显", en: "Noticeable print color deviation" },
  { dictKey: "print_smudge", category: "printing", defaultClass: "minor",
    zh: "印刷糊字/轻度重影", en: "Smeared or lightly ghosted print" },
  { dictKey: "print_missing_content", category: "printing", defaultClass: "major",
    zh: "印刷内容缺漏", en: "Printed content missing" },
  { dictKey: "print_wrong_artwork", category: "printing", defaultClass: "major",
    zh: "印刷图文与确认稿不符", en: "Print artwork differs from approved version" },
  { dictKey: "print_off_register", category: "printing", defaultClass: "minor",
    zh: "套印错位（轻微）", en: "Slight print misregistration" },
  { dictKey: "print_logo_wrong", category: "printing", defaultClass: "major",
    zh: "Logo 印刷错误（与品牌资产不符）", en: "Logo printed incorrectly (brand asset mismatch)" },
  { dictKey: "print_fading", category: "printing", defaultClass: "major",
    zh: "印刷掉色/耐磨不达标", en: "Print fading or failing rub test" },

  // ── 外观 appearance（7 条）──
  { dictKey: "appearance_scratch", category: "appearance", defaultClass: "minor",
    zh: "表面划痕（明显但不影响功能）", en: "Visible surface scratch (no functional impact)" },
  { dictKey: "appearance_stain", category: "appearance", defaultClass: "minor",
    zh: "表面污渍/油渍", en: "Surface stain or oil mark" },
  { dictKey: "appearance_dent", category: "appearance", defaultClass: "major",
    zh: "凹坑/变形（影响销售）", en: "Dent or deformation affecting saleability" },
  { dictKey: "appearance_rust", category: "appearance", defaultClass: "major",
    zh: "金属件锈蚀", en: "Rust on metal parts" },
  { dictKey: "appearance_crack", category: "appearance", defaultClass: "major",
    zh: "开裂/结构损伤", en: "Crack or structural damage" },
  { dictKey: "appearance_color_wrong", category: "appearance", defaultClass: "major",
    zh: "颜色与订单不符", en: "Color inconsistent with order" },
  { dictKey: "appearance_burr_sharp", category: "appearance", defaultClass: "critical",
    zh: "毛刺/锐边（安全隐患）", en: "Burr or sharp edge (safety hazard)" },
];

const KEY_INDEX = new Map(DEFECT_DICT_V1.map((d) => [d.dictKey, d]));

/** 按 dictKey 取词条；未命中返回 undefined（调用方如实标注，不编造） */
export function defectByKey(dictKey: string): DefectDictEntry | undefined {
  return KEY_INDEX.get(dictKey);
}
