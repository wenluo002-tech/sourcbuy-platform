/**
 * cs/cs.test.ts — M1 单元测试：证据装配 / 意图路由 / 置信闸 / 工单编号与 SLA
 * 硬卡点：置信闸必须拦住"引用了不存在的字段"和"引用字段但改了数字"两类幻觉。
 */
import { describe, it, expect } from "vitest";
import { productEvidence, factoryEvidence, suggestQuestions, type ProductContext } from "./context";
import { classifyLevel1, matchPolicy } from "./intent";
import { validateCitations, findUngroundedPrices, extractCitations } from "./gate";
import { makeTicketNo, slaDueFrom } from "./ticketNo";

const sampleProduct = {
  title: "瑜伽裤",
  priceMin: "3.80",
  priceMax: "5.20",
  priceTiers: [
    { minQty: 100, price: 5.2 },
    { minQty: 500, price: 4.5 },
    { minQty: 1000, price: 3.8 },
  ],
  moq: 100,
  sales: 2300,
  skus: [
    { specText: "黑色/L", price: 4.5, stock: 800, weightKg: 0.22 },
    { specText: "灰色/XL", price: 4.5, stock: 600, weightKg: 0.22 },
  ],
  dispatchHours: 48,
  unitWeightKg: "0.220",
  status: "active",
  fetchedAt: "2026-12-15 08:00:00",
};

const sampleFactory = {
  memberId: "b2b-123",
  name: "某某服饰有限公司",
  location: "广东 东莞",
  years: "8.0",
  tier: "金标",
  score: "4.8",
  cert: "ISO9001",
  employeeCount: 120,
  areaSqm: 6000,
  oemMode: "OEM/ODM",
  productionType: "生产厂家",
  deepInspected: true,
  replyRate: "95.0",
  repurchaseRate: "32.0",
  near90dSales: "1万+",
  productCount: 86,
};

describe("证据装配", () => {
  it("商品证据：价格阶梯/起订量/规格/时效齐全，无缺口", () => {
    const { evidence, gaps } = productEvidence(sampleProduct);
    const fields = evidence.map((e) => e.field);
    expect(fields).toContain("product.price_tiers");
    expect(fields).toContain("product.moq");
    expect(fields).toContain("product.skus");
    expect(fields).toContain("product.dispatch_hours");
    expect(gaps).toEqual([]);
    const tiers = evidence.find((e) => e.field === "product.price_tiers")!;
    expect(tiers.value).toContain("¥3.8");
    expect(tiers.updatedAt).toBe("2026-12-15 08:00:00");
  });

  it("缺口可见：缺价格与起订量时如实进 gaps", () => {
    const { gaps } = productEvidence({ ...sampleProduct, priceMin: null, priceMax: null, priceTiers: null, moq: null });
    expect(gaps).toContain("价格");
    expect(gaps).toContain("起订量");
  });

  it("工厂证据：近90天销量原样字符串不换算", () => {
    const ev = factoryEvidence(sampleFactory);
    const s = ev.find((e) => e.field === "factory.near90d_sales")!;
    expect(s.value).toBe("1万+");
  });

  it("猜你想问：只生成有数据支撑的问题", () => {
    const ctx = {
      found: true,
      offerId: "x",
      product: sampleProduct,
      factory: sampleFactory,
      evidence: [
        ...productEvidence(sampleProduct).evidence,
        ...factoryEvidence(sampleFactory),
      ],
      gaps: [],
    } as unknown as ProductContext;
    const qs = suggestQuestions(ctx).map((q) => q.key);
    expect(qs).toEqual(["price", "moq", "custom", "factory"]);
  });

  it("猜你想问：无价格数据不出价格胶囊", () => {
    const bare = { ...sampleProduct, priceMin: null, priceMax: null, priceTiers: null };
    const ctx = {
      found: true,
      offerId: "x",
      product: bare,
      factory: null,
      evidence: productEvidence(bare).evidence,
      gaps: [],
    } as unknown as ProductContext;
    const qs = suggestQuestions(ctx).map((q) => q.key);
    expect(qs).not.toContain("price");
    expect(qs).not.toContain("factory");
  });
});

describe("意图路由一级规则", () => {
  it("订单语境优先", () => {
    expect(classifyLevel1("我的货到哪里了")).toBe("order_q");
    expect(classifyLevel1("Where is my order?")).toBe("order_q");
  });
  it("工厂确认类", () => {
    expect(classifyLevel1("可以定制 logo 吗")).toBe("factory_q");
    expect(classifyLevel1("Can we customize the label?")).toBe("factory_q");
    expect(classifyLevel1("有现货吗几天能发")).toBe("factory_q");
  });
  it("政策类", () => {
    expect(classifyLevel1("运费怎么算")).toBe("policy_q");
    expect(classifyLevel1("How do I pay?")).toBe("policy_q");
  });
  it("普通商品问题返回 null 进二级", () => {
    expect(classifyLevel1("这个瑜伽裤是什么面料的")).toBeNull();
  });
  it("政策库匹配", () => {
    expect(matchPolicy("损坏了谁赔")?.ref).toBe("policy.compensation");
    expect(matchPolicy("面料成分是什么")).toBeNull();
  });
});

describe("置信闸（事实红线程序闸）", () => {
  const registry = [
    ...productEvidence(sampleProduct).evidence,
    ...factoryEvidence(sampleFactory),
  ];

  it("引用存在且数值原样 → 通过", () => {
    const r = validateCitations("这款 ≥1000 件阶梯价 ¥3.8，起订量 100 件 (ref:product.price_tiers)(ref:product.moq)", registry);
    expect(r.pass).toBe(true);
  });

  it("引用不存在的字段 → 拦（幻觉）", () => {
    const r = validateCitations("通过 CE 认证 (ref:factory.ce_cert)", registry);
    expect(r.pass).toBe(false);
    expect(r.missing).toContain("factory.ce_cert");
  });

  it("引用对的字段但金额是编的 → 拦", () => {
    const r = validateCitations("阶梯价 ¥9.9 起 (ref:product.price_tiers)", registry);
    expect(r.pass).toBe(false);
    expect(r.ungrounded.length).toBe(1);
  });

  it("自由数字不误伤（'3 个尺码可选'不带量词锚定）", () => {
    const r = validateCitations("有 2 种颜色可选，起订量 100 件 (ref:product.moq)", registry);
    expect(r.pass).toBe(true);
  });

  it("无注册覆盖的裸金额 → 兜底告警", () => {
    const warned = findUngroundedPrices("包邮到手 ¥99.9 一件", registry);
    expect(warned.length).toBe(1);
    const ok = findUngroundedPrices("阶梯价 ¥3.8 (ref:product.price_tiers)", registry);
    expect(ok.length).toBe(0);
  });

  it("extractCitations 提取全部引用", () => {
    expect(extractCitations("a (ref:product.moq) b (ref:factory.tier)")).toEqual(["product.moq", "factory.tier"]);
  });
});

describe("工单编号与 SLA", () => {
  it("编号格式 CS+日期+3位序号", () => {
    expect(makeTicketNo(new Date("2026-12-17T10:00:00Z"), 1)).toBe("CS20261217001");
    expect(makeTicketNo(new Date("2026-12-17T10:00:00Z"), 12)).toBe("CS20261217012");
  });

  it("工作时间内创建：+24h", () => {
    // 北京时间 12-17 10:00 = UTC 02:00
    const due = slaDueFrom(new Date("2026-12-17T02:00:00Z"));
    expect(due.toISOString()).toBe("2026-12-18T02:00:00.000Z");
  });

  it("深夜创建：顺延到次日 9:00（北京时间）起 +24h", () => {
    // 北京时间 12-17 22:00 = UTC 14:00
    const due = slaDueFrom(new Date("2026-12-17T14:00:00Z"));
    // 下一工作日 9:00 北京 = 12-18 01:00Z，+24h = 12-19 01:00Z
    expect(due.toISOString()).toBe("2026-12-19T01:00:00.000Z");
  });
});
