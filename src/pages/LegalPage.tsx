import { useT } from "@/i18n";
import { useReveal } from "@/hooks/useReveal";
import banner from "@/assets/site/legal-banner.png";
import termsZh from "@/content/legal/terms.zh.json";
import termsEn from "@/content/legal/terms.en.json";
import useZh from "@/content/legal/use.zh.json";
import useEn from "@/content/legal/use.en.json";
import privacyZh from "@/content/legal/privacy.zh.json";
import privacyEn from "@/content/legal/privacy.en.json";
import returnsZh from "@/content/legal/returns.zh.json";
import returnsEn from "@/content/legal/returns.en.json";
import agreementZh from "@/content/legal/agreement.zh.json";
import agreementEn from "@/content/legal/agreement.en.json";

type Block = { t: "h2" | "h3" | "p" | "li"; x: string };
type Doc = { title: string; meta: string[]; blocks: Block[] };

export type LegalKind = "terms" | "use" | "privacy" | "returns" | "agreement";

const DOCS: Record<LegalKind, { zh: Doc; en: Doc }> = {
  terms: { zh: termsZh as unknown as Doc, en: termsEn as unknown as Doc },
  use: { zh: useZh as unknown as Doc, en: useEn as unknown as Doc },
  privacy: { zh: privacyZh as unknown as Doc, en: privacyEn as unknown as Doc },
  returns: { zh: returnsZh as unknown as Doc, en: returnsEn as unknown as Doc },
  agreement: { zh: agreementZh as unknown as Doc, en: agreementEn as unknown as Doc },
};

/** 连续 li 归并成 ul */
function groupBlocks(blocks: Block[]): Array<Block | { t: "ul"; items: string[] }> {
  const out: Array<Block | { t: "ul"; items: string[] }> = [];
  for (const b of blocks) {
    const last = out[out.length - 1];
    if (b.t === "li") {
      if (last && last.t === "ul") (last as { t: "ul"; items: string[] }).items.push(b.x);
      else out.push({ t: "ul", items: [b.x] });
    } else out.push(b);
  }
  return out;
}

export default function LegalPage({ kind }: { kind: LegalKind }) {
  const { t, lang } = useT();
  const ref = useReveal<HTMLDivElement>();
  // 拍板⑤：es/fr/pt/ka 法律正文一律回落英文版，UI 文案照常六语言
  const doc = DOCS[kind][lang === "zh" ? "zh" : "en"];
  const pageName = t(`site.${kind}`);

  return (
    <div ref={ref} className="mx-auto w-full max-w-[1200px] px-4 pb-16 pt-8">
      {/* V135：banner 与正文统一 1000px 同宽容器——原 banner 满宽 ~1152px vs 正文 860px，视觉割裂（罗总截图拍板：banner 对齐文字容器，正文保持最佳阅读宽度 ~1000px） */}
      <div className="mx-auto max-w-[1000px]">
        <div className="relative overflow-hidden rounded-2xl">
          <img src={banner} alt="" className="h-[160px] w-full object-cover sm:h-[220px]" />
          <div className="absolute inset-0 flex items-center justify-center bg-[#0b1f3a]/45">
            <h1 className="px-4 text-center text-[26px] font-bold tracking-wide text-white sm:text-[34px]">
              {pageName}
            </h1>
          </div>
        </div>

        {/* 不加 sb-reveal：长文整体高度远超视口，IntersectionObserver 0.15 阈值永远到不了，正文会整页不可见 */}
        <article className="mt-8 rounded-2xl border border-[#e3ecf7] bg-white p-6 sm:p-10">
          <h2 className="text-[20px] font-bold text-[#152536] sm:text-[24px]">{doc.title}</h2>
          {doc.meta.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-[#7a8aa0]">
              {doc.meta.map((m, i) => (
                <span key={i}>{m}</span>
              ))}
            </div>
          )}
          <div className="mt-6 space-y-4 text-[14px] leading-[1.9] text-[#33475f] sm:text-[15px]">
            {groupBlocks(doc.blocks).map((b, i) => {
              if (b.t === "h2")
                return (
                  <h3 key={i} className="pt-4 text-[17px] font-bold text-[#152536] sm:text-[18px]">
                    {b.x}
                  </h3>
                );
              if (b.t === "h3")
                return (
                  <h4 key={i} className="pt-2 text-[15px] font-semibold text-[#22364e]">
                    {b.x}
                  </h4>
                );
              if (b.t === "ul")
                return (
                  <ul key={i} className="list-disc space-y-1.5 pl-6">
                    {b.items.map((x, j) => (
                      <li key={j}>{x}</li>
                    ))}
                  </ul>
                );
              return <p key={i}>{b.x}</p>;
            })}
          </div>
        </article>
      </div>
    </div>
  );
}
