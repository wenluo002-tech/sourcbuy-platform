/**
 * cs/ticketNo.ts — 工单编号生成（CS20261217001 = 日期 + 当日序号 3 位）
 * 唯一索引兜底：冲突时调用方重试 +1。
 */
export function makeTicketNo(date: Date, seq: number): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `CS${y}${m}${d}${String(seq).padStart(3, "0")}`;
}

/** SLA 起算：拍板口径「24 小时（工作时间口径：北京时间 9:00–18:00）」
 * 简化实现：非工作时间（<9 或 ≥18）创建的工单，SLA 顺延到下一工作日 9:00 起 +24h；
 * 工作时间内创建 = 创建时间 +24h。展示话术统一用 24 小时数字（拍板）。 */
export function slaDueFrom(createdAt: Date): Date {
  const cst = new Date(createdAt.getTime() + 8 * 3600 * 1000); // 转北京时间
  const hour = cst.getUTCHours();
  let base = createdAt;
  if (hour >= 18 || hour < 9) {
    // 顺延到下一个北京时间 9:00
    const next9 = new Date(cst);
    if (hour >= 18) next9.setUTCDate(next9.getUTCDate() + 1);
    next9.setUTCHours(9, 0, 0, 0);
    base = new Date(next9.getTime() - 8 * 3600 * 1000);
  }
  return new Date(base.getTime() + 24 * 3600 * 1000);
}
