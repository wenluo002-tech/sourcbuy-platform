/**
 * textGate.ts — 闸 2：文本出口闸（机制层，2026-12-17 罗总拍板"建机制"）
 * 病灶：「（刚才话术生成有点慢，我先把真数据给你）」——一句话暴露后台延迟、
 *        拆穿"话术"模板、暗示前文可能不真，专业感当场清零。
 * 机制定位：买家可见文本【出口必经】，模板写的也好 LLM 生成的也好，同一道闸——
 *   ① 内部视角词拦截：后台状态/工程黑话不许出现在买家文本；
 *   ② 虚功检测（辅助）：第一人称"我核对过/我盯着"类无对应系统行为的表述标记告警
 *      ——文哥 P0-2 的根治靠 evidence_ref 结构化绑定（二期对话页接闸），本层是兜底网。
 * 行为：命中句删除（按行/句切分，保住其余内容）+ 告警日志；不阻断整段回复。
 */

/** 内部视角词：后台状态、工程黑话、生成过程暴露——买家可见文本零容忍 */
const FORBID_INTERNAL_RE =
  /话术|生成有点慢|生成失败|正在生成|重新生成|大模型|语言模型|LLM|GPT|prompt|提示词|token|接口超时|调用超时|系统繁忙|服务超时|配额|quota|限流|rate\s*limit|traceback|stack\s*trace|debug|报错信息|异常堆栈|生成中\.\.\.|please\s*wait\s*while\s*(?:i|we)\s*generat/i;

/** 虚功检测（辅助告警，不删句）：无对应系统行为的第一人称核验声明。
 *  允许保留的例外：双检/先行赔付是平台真实服务承诺（服务条款支撑），不在此列。 */
const EMPTY_CLAIM_RE = /(?:我|咱)(?:都)?(?:逐一|一条条|亲自)?(?:核对|核查|核实|查验|检查)过|在售数据我刚核过|I(?:'ve| have) (?:personally )?(?:verified|checked|cross-checked)(?: every| each| all)?/i;

export interface ScrubResult {
  text: string;
  removed: string[];
  emptyClaims: string[];
}

/**
 * 出口清洗：按行切分（话术按 \n 组段），含内部视角词的整行删除；
 * 行内仅部分命中时按句号/感叹号切句删除命中句。全文被删空时返回中性兜底。
 */
export function scrubOutboundText(text: string, lang: string = "zh"): ScrubResult {
  const removed: string[] = [];
  const emptyClaims: string[] = [];
  const lines = text.split("\n");
  const keptLines: string[] = [];

  for (const line of lines) {
    if (FORBID_INTERNAL_RE.test(line)) {
      // 行内切句抢救非命中句（中英文句读都切）
      const segs = line.split(/(?<=[。！？.!?])\s*/);
      const kept = segs.filter((s) => {
        if (FORBID_INTERNAL_RE.test(s)) {
          removed.push(s.trim());
          return false;
        }
        return true;
      });
      if (kept.length) keptLines.push(kept.join(""));
      continue;
    }
    const m = line.match(EMPTY_CLAIM_RE);
    if (m) emptyClaims.push(m[0]);
    keptLines.push(line);
  }

  let out = keptLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!out) {
    out = lang.startsWith("zh")
      ? "数据已经齐了，先给您看。"
      : "The data is ready — here you go.";
  }
  return { text: out, removed, emptyClaims };
}

/** 快速检测：只判断是否存在内部视角泄漏（测试/巡检用） */
export function hasInternalLeak(text: string): boolean {
  return FORBID_INTERNAL_RE.test(text);
}
