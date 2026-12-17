/**
 * gates.test.ts — 闸1数据出口 + 闸2文本出口 单元测试（机制层回归，无 LLM 零成本）
 * 病灶回放：¥0.92 羽绒服 / "话术生成有点慢" / "我都逐一核对过"
 */
import { describe, it, expect } from "vitest";
import { gateByFloor, statsCheck, priceOrNull, priceFloorFor } from "../lib/dataGate";
import { scrubOutboundText, hasInternalLeak } from "../lib/textGate";

describe("闸1 常识阈值（拦截层）", () => {
  it("¥0.92 羽绒服被拦（事故回放）", () => {
    const r = gateByFloor(
      [
        { price: 0.92, title: "男士羽绒服" },
        { price: 89, title: "男士羽绒服" },
        { price: 299, title: "女士长款羽绒服" },
      ],
      "羽绒服"
    );
    expect(r.kept.map((x) => x.price)).toEqual([89, 299]);
    expect(r.dropped).toHaveLength(1);
    expect(r.warns[0].kind).toBe("floor");
  });

  it("类目下限分品类生效：羽绒 30 / 鞋 5 / 未注册回退 1", () => {
    expect(priceFloorFor("男士羽绒服 down jacket")).toBe(30);
    expect(priceFloorFor("运动鞋 sneaker")).toBe(5);
    expect(priceFloorFor("五金螺丝")).toBe(1);
  });

  it("priceOrNull：异常价返回 null（证据保留、价格省略）", () => {
    expect(priceOrNull(0.92, "羽绒服")).toBeNull();
    expect(priceOrNull(89, "羽绒服")).toBe(89);
  });

  it("促销价优先参与判定", () => {
    const r = gateByFloor([{ price: 50, promotionPrice: 0.5, title: "羽绒服" }], "羽绒服");
    expect(r.kept).toHaveLength(0);
  });
});

describe("闸1 统计检测（只告警，冷启动跳过）", () => {
  it("样本 3 直接跳过（文哥 P0-1 冷启动陷阱）", () => {
    expect(statsCheck([0.92, 89, 299], "羽绒服")).toBeNull();
  });

  it("样本 8+ 且存在荒谬离群才告警", () => {
    const prices = [80, 85, 88, 90, 92, 95, 99, 105, 0.43];
    const w = statsCheck(prices, "羽绒服");
    expect(w).not.toBeNull();
    expect(w!.kind).toBe("stats");
    expect(w!.detail).toContain("mode=warn");
  });

  it("正常分布不告警", () => {
    expect(statsCheck([80, 85, 88, 90, 92, 95, 99, 105], "羽绒服")).toBeNull();
  });
});

describe("闸2 文本出口（内部视角拦截）", () => {
  it("删「话术生成有点慢」整句，其余内容保留（事故回放）", () => {
    const r = scrubOutboundText(
      "「男士羽绒服」有个硬证据：3 家严选厂就在卖这款。\n\n（刚才话术生成有点慢，我先把真数据给你，细节咱接着聊。）\n\n下单走平台：双检我盯着。"
    );
    expect(r.text).not.toContain("话术生成");
    expect(r.text).toContain("硬证据");
    expect(r.text).toContain("双检");
    expect(r.removed.length).toBeGreaterThan(0);
  });

  it("hasInternalLeak 识别工程黑话", () => {
    expect(hasInternalLeak("The write-up ran slow just now")).toBe(false); // 慢不是禁词，句式已删
    expect(hasInternalLeak("reply 话术生成失败")).toBe(true);
    expect(hasInternalLeak("调用超时，请重试")).toBe(true);
    expect(hasInternalLeak("出厂价 ¥89 起")).toBe(false);
  });

  it("虚功声明标记告警但不删句", () => {
    const r = scrubOutboundText("在售链接、出厂价、销量我都逐一核对过。");
    expect(r.emptyClaims.length).toBeGreaterThan(0);
    expect(r.text).toContain("核对过"); // 告警不删除（根治靠 evidence_ref，本层是兜底网）
  });

  it("全文命中时回落中性兜底，不白屏", () => {
    const r = scrubOutboundText("话术生成失败");
    expect(r.text.length).toBeGreaterThan(0);
  });
});
