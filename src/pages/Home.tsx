import { Link, useNavigate } from "react-router";
import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { useReveal } from "@/hooks/useReveal";
import { useT } from "@/i18n";
import { SCALE_CLAIM } from "@contracts/copy";
import { AttachButton, PickerBlockedHint } from "@/components/AttachButton";
import { compressImageToDataURL } from "@/lib/imageCompress";
import heroBg from "@/assets/home/hero-bg.webp";
import logoHero from "@/assets/home/logo-hero.png";
import checkIcon from "@/assets/home/check.png";
import goldIcon from "@/assets/home/gold.png";
import chipRadar from "@/assets/home/chip-radar.png";
import chipFactories from "@/assets/home/chip-factories.png";
import chipHot from "@/assets/home/chip-hot.png";
import chipCalc from "@/assets/home/chip-calc.png";
import chipVerify from "@/assets/home/chip-verify.png";
import inUpload from "@/assets/chat/upload-file.svg";
import inImage from "@/assets/chat/upload-image.svg";
import inCamera from "@/assets/chat/camera.svg";

const TIER_ORDER = ["金标", "银标", "铜标", "优选", "培育"];

// V115 五功能胶囊（设计稿定稿 1.2.x）：五枚全为白底蓝字+专属 icon。
// 「全球热销」现网无独立页，暂同跳雷达页（交账显性说明，待后续拆 tab）。
const HERO_CHIPS = [
  { key: "chipRadar", to: "/radar", icon: chipRadar },
  { key: "chipFactories", to: "/factories", icon: chipFactories },
  { key: "chipHot", to: "/radar", icon: chipHot },
  { key: "chipCalc", to: "/calculator", icon: chipCalc },
  { key: "chipVerify", to: "/verify", icon: chipVerify },
] as const;

// V121 履约四站图标（罗总拍板流程时间线）：白 stroke on 品牌蓝圆底，与参考图同款视觉
const FLOW_ICONS = [
  // 出厂前质检：放大镜+勾
  <svg key="qc" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" strokeWidth="1.7" />
    <path d="M15.5 15.5 20 20" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <path d="M7.8 10.6l1.9 1.9 3.6-3.9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>,
  // 集货仓二次质检：仓库
  <svg key="wh" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M3.5 9.5 12 4.5l8.5 5v9.5H3.5z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M8 19v-6h8v6" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
  </svg>,
  // 国际运输：卡车
  <svg key="ship" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M2.5 6h11v9.5h-11z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M13.5 9.5h3.6l3 3.2v2.8h-6.6" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <circle cx="6.4" cy="18" r="1.8" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="16.8" cy="18" r="1.8" stroke="currentColor" strokeWidth="1.7" />
  </svg>,
  // 交付：包裹+勾
  <svg key="box" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 3.5 20 7.5v9L12 20.5 4 16.5v-9z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M4 7.5l8 4 8-4M12 11.5v9" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M9.3 14.6l1.8 1.8 3.4-3.7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>,
];

// 量级词：向下取整到百位（≥100）或十位（≥10）加「+」——与「9,000+」同一套口径手法，
// 真实（必超所标）但反推不出精确台账；太少（<10）不显示数字回落纯档位名
const magnitude = (n: number): string | null => {
  if (n >= 100) return `${(Math.floor(n / 100) * 100).toLocaleString("en-US")}+`;
  if (n >= 10) return `${Math.floor(n / 10) * 10}+`;
  return null;
};

// 设计稿章节标题：大字深色粗体 + 灰色副标同行
function SectionHead({ title, sub, moreTo, moreText }: { title: string; sub?: string; moreTo?: string; moreText?: string }) {
  return (
    <div className="sb-reveal flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="text-[22px] font-bold tracking-tight text-[#101f30] sm:text-[26px]">
        {title}
        {sub && <span className="ml-3 text-sm font-normal text-[#7b93b8]">{sub}</span>}
      </h2>
      {moreTo && (
        <Link to={moreTo} className="text-sm font-medium text-[#1f6dff] transition-colors hover:text-[#1d4ed8]">
          {moreText}
        </Link>
      )}
    </div>
  );
}

export default function Home() {
  const { t, lang } = useT();
  const stats = trpc.factories.stats.useQuery(undefined, { staleTime: 60_000 });
  const featured = trpc.factories.match.useQuery({ minScore: 90, limit: 6, locale: lang });
  const radar = trpc.radar.list.useQuery({ locale: lang }, { staleTime: 60_000 });
  const [kw, setKw] = useState("");
  const navigate = useNavigate();
  const pageRef = useReveal<HTMLDivElement>();

  const goChat = (text: string) => {
    const q = text.trim();
    // V120 设计包③（参考图 3.1）：首页传图停留本页，提交时图+文一起接力对话页
    if (attachedImage) {
      try { sessionStorage.setItem("sb.attach", JSON.stringify({ kind: "image", data: attachedImage })); } catch { /* 隐私模式 */ }
    } else if (attachedDoc) {
      try { sessionStorage.setItem("sb.attach", JSON.stringify({ kind: "doc", name: attachedDoc })); } catch { /* 同上 */ }
    }
    navigate(q ? `/buyer?prefill=${encodeURIComponent(q)}` : "/buyer");
  };

  // 首页附件入口（V120 改版）：图片压缩后【停留本页】挂输入卡缩略图，买家可继续补文案；
  // 图纸/文档只记文件名（内容不入库，走 48h 人工核价通道）；提交时统一接力对话页（sb.attach）
  const [attachError, setAttachError] = useState<string | null>(null);
  const [attachBusy, setAttachBusy] = useState(false); // 大图压缩有耗时，必须立刻亮处理中遮罩——静默=「点了没反应」事故
  const [pickerBlocked, setPickerBlocked] = useState(false); // 选择器被 WebView 系统层拦截时亮逃生门
  const [attachedImage, setAttachedImage] = useState<string | null>(null); // 已挂上的商品图（压缩后 dataURL）
  const [attachedDoc, setAttachedDoc] = useState<string | null>(null); // 已挂上的图纸/文档文件名
  function onPickAttach(f: File) {
    setPickerBlocked(false); // 文件到手=选择器没死，收掉逃生门
    // 超限必须显式告诉买家——静默 return 在演示场合就是"点了没反应"事故
    if (f.size > 20 * 1024 * 1024) { setAttachError(t("chat.imageTooLarge", { n: 20 })); return; }
    setAttachError(null);
    const isImg = f.type.startsWith("image/") || /\.hei[cf]$/i.test(f.name);
    if (!isImg) {
      setAttachedImage(null); // 图/文档互斥：同时只挂一件，提交时带走的和买家看到的一致
      setAttachedDoc(f.name);
      return;
    }
    setAttachBusy(true);
    compressImageToDataURL(f)
      .then((data) => {
        setAttachedDoc(null); // 同上，互斥
        setAttachedImage(data);
        setAttachBusy(false);
      })
      .catch(() => {
        // HEIC 等解不了的格式：显式报错，绝不静默
        setAttachBusy(false);
        setAttachError(t("chat.imageBadFormat"));
      });
  }

  const attachBtnCls =
    "flex h-9 w-9 items-center justify-center rounded-lg text-[#5b7191] transition-colors hover:bg-[#eef4fb] hover:text-[#1f6dff]";

  return (
    <div ref={pageRef}>
      {/* 大图压缩处理中遮罩：选中照片即刻亮出，绝不静默（演示场合静默=「点了没反应」事故） */}
      {attachBusy && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/85 backdrop-blur-sm">
          <div className="flex items-center gap-3 rounded-2xl border border-[var(--sb-rule)] bg-white px-5 py-4 shadow-lg">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--sb-brand)] border-t-transparent" />
            <span className="text-sm text-[var(--sb-ink)]">{t("home.processingPhoto")}</span>
          </div>
        </div>
      )}

      {/* ===== Hero（V115 设计稿定稿落地 2026-11-25）：背景切图 + logo 切图 + 两行式输入卡（副标在卡内）
          + 五胶囊（各带 icon）+ 三信任点。AI 视觉股东会演示期保留，会后收敛 ===== */}
      <section className="sb-reveal relative w-full overflow-hidden">
        {/* 设计稿背景切图：满内容栏出血（栏宽=视口-侧边栏），顶部对齐 */}
        <img
          src={heroBg}
          alt=""
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-top"
        />
        <div className="relative mx-auto max-w-[1240px] px-4 pb-14 pt-16 text-center sm:pt-20">
          {/* 品牌徽标（设计稿切图原样） */}
          <img src={logoHero} alt="SourcBuy AI — Your AI Sourcing Agent" className="mx-auto h-[72px] w-auto sm:h-[88px]" />

          <h1
            className={`mt-7 text-[clamp(30px,4vw,54px)] font-bold leading-[1.2] tracking-tight text-[#101f30] ${
              lang === "zh" ? "lg:whitespace-nowrap" : ""
            }`}
          >
            {t("home.heroTitle")}
          </h1>
          {/* 副标：主标题正下方（V116.1 重设计——原卡内底部悬空位罗总批不美观，回归经典 hero 层级：标题→副标→输入卡） */}
          <p className="mx-auto mt-4 max-w-[720px] px-2 text-center text-[15px] leading-relaxed text-[#4a6280] sm:text-base">
            {t("home.heroSubline")}
          </p>

          {/* 两行式输入卡：上行输入区 / 下行附件图标+提示+提交钮 */}
          <form
            className="mx-auto mt-7 max-w-[960px] rounded-[24px] border border-[#cfe3fb] bg-white text-left shadow-[0_0_0_6px_rgba(147,197,253,0.16),0_24px_60px_-20px_rgba(59,130,246,0.35)]"
            onSubmit={(e) => {
              e.preventDefault();
              goChat(kw);
            }}
          >
            {/* V120 设计包③（参考图 3.1）：传图/传文档停留首页，输入卡内顶部亮缩略图预览——
                传了图看不见=「点了没反应」事故；× 可移除，提交时随文案一起接力对话页（goChat 写 sb.attach） */}
            {(attachedImage || attachedDoc) && (
              <div className="flex items-center gap-2 border-b border-[#F0F4F9] px-5 py-2.5 sm:px-6">
                {attachedImage && (
                  <span className="relative inline-block">
                    <img src={attachedImage} alt={t("chat.imageAlt")} className="h-[60px] w-[60px] rounded-lg border border-[var(--sb-line)] object-cover" />
                    <button
                      type="button"
                      onClick={() => setAttachedImage(null)}
                      aria-label={t("chat.remove")}
                      className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#1B2337] text-white shadow"
                    >
                      <svg width="8" height="8" viewBox="0 0 10 10" fill="none" aria-hidden><path d="M1 1l8 8M9 1 1 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                    </button>
                  </span>
                )}
                {attachedDoc && (
                  <span className="flex min-w-0 items-center gap-2 rounded-lg border border-[var(--sb-line)] px-2.5 py-1.5">
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden className="shrink-0 text-[var(--sb-ink-60)]">
                      <path d="M4 1.5h5.5L12.5 4.5v10H4z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                      <path d="M9.5 1.5v3h3" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                    </svg>
                    <span className="truncate text-xs text-[var(--sb-ink-60)]">{t("chat.docReady", { name: attachedDoc })}</span>
                    <button
                      type="button"
                      onClick={() => setAttachedDoc(null)}
                      aria-label={t("chat.remove")}
                      className="shrink-0 text-[var(--sb-ink-40)] hover:text-[var(--sb-ink)]"
                    >
                      <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden><path d="M1 1l8 8M9 1 1 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
                    </button>
                  </span>
                )}
                {attachedImage && <span className="min-w-0 flex-1 text-xs text-[#8693AB]">{t("chat.imageReady")}</span>}
              </div>
            )}
            <input
              value={kw}
              onChange={(e) => setKw(e.target.value)}
              placeholder={t("home.placeholder")}
              className="w-full bg-transparent px-6 pt-5 text-[15px] placeholder:text-[#9aa9bd] focus-visible:outline-none sm:px-7"
            />
            <div className="mt-3 flex items-center justify-between gap-3 px-4 pb-4 sm:px-5">
              <div className="flex min-w-0 items-center gap-1">
                {/* 三枚附件图标（设计稿切图）：上传文件 / 上传图片 / 拍照——WebView 兼容形态（AttachButton）不动 */}
                <AttachButton
                  title={t("home.attachBtn")}
                  accept="image/*,application/pdf"
                  className={attachBtnCls}
                  onFile={onPickAttach}
                  onChooserBlocked={() => setPickerBlocked(true)}
                >
                  <img src={inUpload} alt="" className="h-6 w-6" />
                </AttachButton>
                <AttachButton
                  title={t("home.uploadHint")}
                  accept="image/*"
                  className={attachBtnCls}
                  onFile={onPickAttach}
                  onChooserBlocked={() => setPickerBlocked(true)}
                >
                  <img src={inImage} alt="" className="h-6 w-6" />
                </AttachButton>
                <AttachButton
                  title={t("home.cameraBtn")}
                  accept="image/*"
                  capture="environment"
                  className={attachBtnCls}
                  onFile={onPickAttach}
                  onChooserBlocked={() => setPickerBlocked(true)}
                >
                  <img src={inCamera} alt="" className="h-6 w-6" />
                </AttachButton>
                <span className="ml-1.5 hidden truncate text-[13px] text-[#9aa9bd] sm:inline">{t("home.uploadHint")}</span>
              </div>
              <button
                type="submit"
                className="flex shrink-0 items-center gap-2 rounded-xl bg-[#2b6fff] px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#1d5be0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b6fff] sm:px-6"
              >
                {t("home.cta")}
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M2 8h11M9 3.5 14 8l-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
          </form>
          {attachError && <p className="mt-2 text-xs text-[#92610a]">{attachError}</p>}
          {pickerBlocked && (
            <div className="mx-auto mt-2 max-w-[960px] text-left">
              <PickerBlockedHint />
            </div>
          )}

          {/* 五功能胶囊三态（V116.2 罗总规格）：默认=白底#FFFFFF/描边#C1D8FA/图文#2F7DED；
              悬停=底#2F7DED/图文白/scale1.05；按下=底#2664BE/scale0.95 松手回弹。
              图标用 PNG alpha 作 mask+背景着色，颜色随态精确切换，无需另切白图。 */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
            {HERO_CHIPS.map((chip) => (
              <Link
                key={chip.key}
                to={chip.to}
                className="group flex items-center gap-2 rounded-full border border-[#C1D8FA] bg-white px-4 py-2 text-[13px] font-semibold text-[#2F7DED] backdrop-blur transition-all duration-150 hover:scale-105 hover:bg-[#2F7DED] hover:text-white active:scale-95 active:bg-[#2664BE] active:text-white sm:px-5 sm:text-sm"
              >
                <span
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 bg-[#2F7DED] transition-colors duration-150 group-hover:bg-white group-active:bg-white"
                  style={{
                    WebkitMaskImage: `url(${chip.icon})`,
                    maskImage: `url(${chip.icon})`,
                    WebkitMaskSize: "contain",
                    maskSize: "contain",
                    WebkitMaskRepeat: "no-repeat",
                    maskRepeat: "no-repeat",
                    WebkitMaskPosition: "center",
                    maskPosition: "center",
                  }}
                />
                {t(`home.${chip.key}`)}
              </Link>
            ))}
          </div>

          {/* 三信任点（设计稿定稿口径） */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-x-8 gap-y-2">
            {(t("home.trustPoints") as string[]).map((pt) => (
              <span key={pt} className="flex items-center gap-2 text-[13px] text-[#5b7191]">
                <img src={checkIcon} alt="" className="h-4 w-4 shrink-0" />
                {pt}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* ===== 全球爆款雷达（设计稿 4 列白卡：图/品名/榜单标签/双统计盒/老采购说/问老采购这款；
          V117.2 设计包第④条：区间间距统一 48px，4px 阶梯） ===== */}
      <div className="mx-auto max-w-[1240px] px-4">
      <section className="mt-12">
        <SectionHead title={t("home.radarTitle")} sub={t("home.radarSub")} moreTo="/radar" moreText={t("home.radarMore")} />
        {radar.isError ? (
          <p className="mt-6 text-sm text-[var(--sb-ink-60)]">{t("home.radarError")}</p>
        ) : (radar.data?.items?.length ?? 0) > 0 ? (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {radar.data!.items.slice(0, 4).map((it, i) => (
              <article
                key={it.id}
                className="sb-reveal flex flex-col rounded-2xl border border-[#e3ecf7] bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_38px_-18px_rgba(21,37,49,0.3)]"
                style={{ ["--sb-delay" as string]: `${Math.min(i, 8) * 60}ms` }}
              >
                {/* 产品代表图：加载失败整块隐藏（宁可没图，不摆破图） */}
                {it.imageUrl && (
                  <div className="-mx-5 -mt-5 mb-4 h-44 overflow-hidden rounded-t-2xl border-b border-[#eef2f7] bg-white">
                    <img
                      src={it.imageUrl}
                      alt={it.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        const wrap = e.currentTarget.parentElement;
                        if (wrap) wrap.style.display = "none";
                      }}
                    />
                  </div>
                )}
                <h3 className="text-[16px] font-bold leading-snug text-[#101f30]">{it.title}</h3>
                {/* 榜单出处行：有链必可点（新窗打开）——真实可验证信号是卖点；海外零售价独占一行，与出厂价带形成对比 */}
                <p className="mt-1 line-clamp-1 text-xs text-[#7b93b8]">
                  {it.signalUrl ? (
                    <a
                      href={it.signalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="underline decoration-dotted underline-offset-2 transition-colors hover:text-[#1f6dff]"
                    >
                      {it.signalText} ↗
                    </a>
                  ) : (
                    it.signalText
                  )}
                </p>
                {it.retailPriceUsd != null && (
                  <p className="mt-1 text-xs text-[#7b93b8]">
                    {t("radar.retailRef")} <span className="sb-num font-semibold text-[#101f30]">${it.retailPriceUsd}</span>
                  </p>
                )}

                {/* 双统计盒：源头出厂价带 / 严选相关工厂 */}
                <div className="mt-3.5 grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-[#f5f7fa] px-3 py-2.5">
                    <div className="text-[11px] text-[#7b93b8]">{t("radar.exwBand")}</div>
                    <div className="sb-num mt-1 text-[15px] font-bold leading-none text-[#101f30]">
                      {it.factoryPriceMin != null && it.factoryPriceMax != null
                        ? `¥${it.factoryPriceMin}–${it.factoryPriceMax}`
                        : t("radar.askMe")}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#f5f7fa] px-3 py-2.5">
                    <div className="text-[11px] text-[#7b93b8]">{t("radar.vettedRef")}</div>
                    <div className="sb-num mt-1 text-[15px] font-bold leading-none text-[#101f30]">
                      {t("radar.vettedCount", { n: it.vettedCount ?? 0 })}
                    </div>
                  </div>
                </div>

                {it.note && (
                  <p className="mt-3.5 line-clamp-3 min-h-[3.9em] text-xs leading-relaxed text-[#5b7191]">
                    <span className="font-semibold text-[#101f30]">{t("radar.buyerNote")}</span>
                    {it.note}
                  </p>
                )}

                <div className="mt-auto pt-4">
                  <Link
                    to={`/buyer?radar=${it.id}&prefill=${encodeURIComponent(t("radar.ctaPrefill", { title: lang !== "zh" && it.titleEn ? it.titleEn : it.title }))}`}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#bfd6f6] py-2.5 text-sm font-medium text-[#1f6dff] transition-colors hover:bg-[#eef4fb]"
                  >
                    {t("radar.cta")}
                  </Link>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="mt-6 text-sm text-[var(--sb-ink-40)]">{t("home.radarLoading")}</p>
        )}
      </section>
      </div>

      {/* ===== 严选在册规模（设计稿：浅蓝灰通栏带 + 蓝色大数字六列）——总数锁 SCALE_CLAIM，五档亮量级词 ===== */}
      <section className="mt-12 bg-[#f3f6fb]">
        <div className="mx-auto max-w-[1240px] px-4 py-10 md:py-12">
          <SectionHead title={t("home.statsTitle")} sub={t("home.statsSub")} />
          <div className="mt-7 grid grid-cols-2 gap-y-8 sm:grid-cols-3 lg:grid-cols-6">
            <div className="sb-reveal">
              <div className="text-[32px] font-bold leading-none tracking-tight text-[#1f6dff] sm:text-[36px]">
                {SCALE_CLAIM.scale}
              </div>
              <div className="mt-2.5 text-sm font-semibold text-[#101f30]">{t("home.statFactories")}</div>
              <div className="mt-1 text-xs leading-snug text-[#7b93b8]">{t("home.statFactoriesSub")}</div>
            </div>
            {TIER_ORDER.map((t2, i) => {
              const mag = stats.data ? magnitude(stats.data.byTier.find((x) => x.tier === t2)?.c ?? 0) : null;
              return (
                <div key={t2} className="sb-reveal" style={{ ["--sb-delay" as string]: `${(i + 1) * 90}ms` }}>
                  {mag && (
                    <div className="text-[32px] font-bold leading-none tracking-tight text-[#1f6dff] sm:text-[36px]">{mag}</div>
                  )}
                  <div className={`text-sm font-semibold text-[#101f30] ${mag ? "mt-2.5" : "text-[20px] font-bold leading-tight"}`}>
                    {t(`home.tierName.${t2}`)}{t("home.tierSuffix") && `${t("home.tierSuffix")}`}
                  </div>
                  <div className="mt-1 text-xs leading-snug text-[#7b93b8]">{t(`home.tierDesc.${t2}`)}</div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===== 服务如何进行（设计稿：三白卡，编号徽章+标题+描述） ===== */}
      <div className="mx-auto max-w-[1240px] space-y-12 px-4 pb-12 pt-12">
      <section>
        <SectionHead title={t("home.howTitle")} />
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          {(t("home.steps") as [string, string][]).map(([title, desc], i) => (
            <div
              key={title}
              className="sb-reveal rounded-2xl border border-[#e3ecf7] bg-white p-6"
              style={{ ["--sb-delay" as string]: `${i * 90}ms` }}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#bfd6f6] text-sm font-semibold text-[#1f6dff]">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="mt-4 text-[17px] font-bold text-[#101f30]">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5b7191]">{desc}</p>
            </div>
          ))}
        </div>

        {/* 履约四站时间线（V121 罗总拍板）：三卡讲下单前、四站讲履约——融入本板块不新增，
            链路完整呈现「从找厂到交付」；参考图同款横向节点+连线，lg 屏一线贯穿 */}
        <div
          className="sb-reveal mt-5 rounded-2xl border border-[#e3ecf7] bg-white p-6"
          style={{ ["--sb-delay" as string]: "270ms" }}
        >
          <p className="text-sm font-semibold text-[#101f30]">{t("home.howFlowLead")}</p>
          <div className="relative mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {/* 贯穿连线：lg 屏虚线横贯，藏在圆点背后；小屏节点折行不连线 */}
            <div aria-hidden="true" className="absolute left-6 right-6 top-6 hidden border-t border-dashed border-[#bfd6f6] lg:block" />
            {(t("home.flow") as [string, string][]).map(([title, desc], i) => (
              <div key={title} className="relative flex flex-col items-start gap-2">
                <span className="z-10 flex h-12 w-12 items-center justify-center rounded-full bg-[#1f6dff] text-white shadow-[0_8px_20px_-8px_rgba(31,109,255,0.55)]">
                  {FLOW_ICONS[i]}
                </span>
                <h4 className="text-[15px] font-bold text-[#101f30]">{title}</h4>
                <p className="text-xs leading-relaxed text-[#7b93b8]">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===== 三条铁律（设计稿：三白卡同款） ===== */}
      <section>
        <SectionHead title={t("home.promiseTitle")} />
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          {(t("home.promises") as [string, string][]).map(([title, desc], i) => (
            <div
              key={title}
              className="sb-reveal rounded-2xl border border-[#e3ecf7] bg-white p-6"
              style={{ ["--sb-delay" as string]: `${i * 90}ms` }}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#bfd6f6] text-sm font-semibold text-[#1f6dff]">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="mt-4 text-[17px] font-bold text-[#101f30]">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5b7191]">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ===== 头部严选工厂（设计稿：六白卡，金标徽章+代号名+meta 行） ===== */}
      <section>
        <SectionHead title={t("home.topTitle")} moreTo="/factories" moreText={t("home.topMore")} />
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {(featured.data ?? []).map((f, i) => (
            <Link
              key={f.id}
              to={`/factories/${f.id}`}
              className="sb-reveal group rounded-2xl border border-[#e3ecf7] bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_38px_-18px_rgba(21,37,49,0.3)]"
              style={{ ["--sb-delay" as string]: `${i * 70}ms` }}
            >
              <div className="flex items-center gap-2.5">
                <span className="flex shrink-0 items-center gap-1 rounded bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700">
                  <img src={goldIcon} alt="" className="h-4 w-4" />
                  {t(`home.tierName.${f.tier}`)}
                </span>
                <h3 className="line-clamp-1 text-[16px] font-bold text-[#101f30] transition-colors group-hover:text-[#1f6dff]">
                  {(f as any).masked ? t("chat.maskedName", { n: String(f.id).padStart(4, "0") }) : f.name}
                </h3>
              </div>
              <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[#5b7191]">{f.reason}</p>
              <p className="sb-num mt-2.5 text-[11px] text-[#7b93b8]">
                {f.location}
                {f.years ? ` · ${f.years}${t("home.yearSuffix")}` : ""}
              </p>
            </Link>
          ))}
        </div>
      </section>
      </div>
    </div>
  );
}
