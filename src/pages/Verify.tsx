// P4 供应商核查报告：申请页（兑换入口 + 我的报告列表）
// 纪律：余额与兑换价都来自服务端；生成是异步管线（1–2 分钟），提交后轮询状态；
//   失败自动退分——前端只如实展示，不做任何客户端假设。
// V127（设计包 5、罗总 12-02 拍板）：
//   ①页面入侧边栏壳（Layout 承担，含 /verify/:id）②标题区=四角形icon+修饰文案+大标题+副标题+3 能力胶囊
//   ③三态表单区（未登录引导卡/新建核查卡/内部账号标签）④结果区=报告icon列表+状态pill+分页器（10/页）
//   ⑤底部「先比对严选工厂」CTA 卡 ⑥底色=全壳统一纯色 #F3F8FC（罗总拍板弃用包内渐变图）
//   数据口径（罗总拍板）：报告列表全量展示（≤50），计数标签只写「共 N 份报告」不按 30 天过滤
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/auth";
import { useT } from "@/i18n";
import kickerDiamond from "@/assets/verify/kicker-diamond.svg";
import pillCheck from "@/assets/verify/pill-check.svg";
import reportDoc from "@/assets/verify/report-doc.svg";
import arrowRightBlue from "@/assets/verify/arrow-right-blue.svg";
import arrowRightWhite from "@/assets/verify/arrow-right-white.svg";
import pagePrev from "@/assets/verify/page-prev.svg";
import pageNext from "@/assets/verify/page-next.svg";

const PAGE_SIZE = 10;

export default function Verify() {
  const { me, loading } = useAuth();
  const { t } = useT();
  const nav = useNavigate();
  const [company, setCompany] = useState("");
  const [product, setProduct] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const balQ = trpc.points.balance.useQuery(undefined, { enabled: !!me });
  const myQ = trpc.verify.my.useQuery(undefined, { enabled: !!me });
  const reqM = trpc.verify.request.useMutation();

  if (loading) return null;

  const exempt = !!balQ.data?.exempt;
  const balance = balQ.data?.balance ?? 0;
  const cost = balQ.data?.reportCost ?? 1000;
  const enough = exempt || balance >= cost;

  const submit = async () => {
    setErr(null);
    if (company.trim().length < 4 || company.trim().length > 100) { setErr(t("verify.invalidName")); return; }
    if (!enough) { setErr(t("verify.notEnough")); return; }
    try {
      const r = await reqM.mutateAsync({ companyName: company.trim(), productWord: product.trim() || undefined });
      nav(`/verify/${r.reportId}`);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setErr(msg.includes("not_enough_points") ? t("verify.notEnough") : msg.includes("invalid_company_name") ? t("verify.invalidName") : msg);
    }
  };

  const reports = myQ.data ?? [];
  const pages = Math.max(1, Math.ceil(reports.length / PAGE_SIZE));
  const cur = Math.min(page, pages);
  const rows = reports.slice((cur - 1) * PAGE_SIZE, cur * PAGE_SIZE);

  return (
    <div className="mx-auto w-full max-w-[960px] px-4 py-8 lg:py-10">
      {/* ③ 标题区&能力标签（三态共用） */}
      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#2F7DED]">
        <img src={kickerDiamond} alt="" className="h-4 w-4" />
        {t("verify.kicker")}
      </p>
      <h1 className="mt-2 font-[var(--sb-font-display)] text-[28px] font-bold leading-tight text-[#101f30] lg:text-[32px]">
        {t("verify.title")}
      </h1>
      <p className="mt-2.5 max-w-2xl text-sm leading-6 text-[var(--sb-ink-60)]">{t("verify.sub")}</p>
      <div className="mt-4 flex flex-wrap gap-2.5">
        {(["pill1", "pill2", "pill3"] as const).map((k) => (
          <span
            key={k}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#e3ecf7] bg-white px-3.5 py-1.5 text-[13px] text-[#33475f]"
          >
            <img src={pillCheck} alt="" className="h-4 w-4 shrink-0" />
            {t(`verify.${k}`)}
          </span>
        ))}
      </div>

      {/* ④ 表单/操作区（页面状态机：未登录引导卡 / 已登录新建核查卡） */}
      {!me ? (
        <div className="mt-7 rounded-2xl border border-[var(--sb-line)] bg-white px-5 py-8 text-center">
          <p className="text-sm text-[var(--sb-ink-60)]">{t("verify.loginFirst")}</p>
          <Link
            to="/login?next=/verify"
            className="mt-5 inline-block w-full max-w-md rounded-xl bg-[var(--sb-brand)] py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--sb-brand-hover)]"
          >
            {t("verify.publicCta")}
          </Link>
        </div>
      ) : (
        <div className="mt-7 rounded-2xl border border-[var(--sb-line)] bg-white p-5 lg:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[#101f30]">{t("verify.newReport")}</h2>
            {balQ.data &&
              (exempt ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d8e7fb] bg-[#f2f7fd] px-3 py-1 text-xs font-medium text-[#2F7DED]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
                  {t("verify.unlimited")}
                </span>
              ) : (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#f2f7fd] px-3 py-1.5 text-xs font-medium text-[var(--sb-ink)]">
                    {t("verify.balance")}: <b className="tabular-nums text-[var(--sb-brand)]">{balance.toLocaleString()}</b> {t("verify.pointsUnit")}
                  </span>
                  <span className="rounded-full bg-[#f2f7fd] px-3 py-1.5 text-xs font-medium text-[var(--sb-ink)]">
                    {t("verify.cost")}: <b className="tabular-nums">{cost.toLocaleString()}</b> {t("verify.pointsUnit")}
                  </span>
                </span>
              ))}
          </div>
          <label className="mt-4 block text-xs font-medium text-[var(--sb-ink-60)]">{t("verify.companyLabel")}</label>
          <input
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            placeholder={t("verify.companyPh")}
            className="mt-1.5 w-full rounded-xl border border-[var(--sb-line)] px-4 py-2.5 text-sm outline-none focus:border-[var(--sb-brand)]"
          />
          <p className="mt-1.5 text-xs text-[var(--sb-ink-40)]">{t("verify.companyHint")}</p>
          <label className="mt-3 block text-xs font-medium text-[var(--sb-ink-60)]">{t("verify.productLabel")}</label>
          <input
            value={product}
            onChange={(e) => setProduct(e.target.value)}
            placeholder={t("verify.productPh")}
            className="mt-1.5 w-full rounded-xl border border-[var(--sb-line)] px-4 py-2.5 text-sm outline-none focus:border-[var(--sb-brand)]"
          />
          {err && <p className="mt-3 text-xs text-[#b00020]">{err}</p>}
          <button
            onClick={submit}
            disabled={reqM.isPending || !enough}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--sb-brand)] py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--sb-brand-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {/* 提交按钮文档 icon：设计包未给切图，按报告 icon 风格内联复刻 */}
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9l-6-6Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
              <path d="M13 3v6h6M9 14h6M9 17h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {reqM.isPending ? t("verify.generating") : t("verify.submit")}
          </button>
          {!enough && <p className="mt-2 text-center text-xs text-[var(--sb-ink-40)]">{t("verify.notEnough")}</p>}
        </div>
      )}

      {/* ⑤ 核查结果区（已登录；无记录=标题行+共0份，不渲染列表/分页器） */}
      {me && (
        <>
          <div className="mt-10 flex items-end justify-between gap-3">
            <h2 className="text-lg font-semibold text-[#101f30]">{t("verify.myReports")}</h2>
            <span className="text-xs text-[var(--sb-ink-40)]">{t("verify.reportCount", { n: reports.length })}</span>
          </div>
          {reports.length > 0 && (
            <div className="mt-4 rounded-2xl border border-[var(--sb-line)] bg-white px-3 py-2 lg:px-4">
              {rows.map((r) => (
                <Link
                  key={r.id}
                  to={`/verify/${r.id}`}
                  className="flex items-center gap-3 border-b border-[#eef3f9] px-1 py-3.5 transition-colors last:border-b-0 hover:bg-[#f8fbfe] lg:gap-4 lg:px-2"
                >
                  <img src={reportDoc} alt="" className="h-10 w-10 shrink-0 rounded-lg lg:h-[50px] lg:w-[50px]" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#101f30]">{r.company_name}</p>
                    <p className="mt-1 text-xs text-[var(--sb-ink-40)]">{r.report_no} · {String(r.created_at).slice(0, 10)}</p>
                  </div>
                  <span className="flex shrink-0 items-center gap-3 lg:gap-5">
                    {r.status === "ready" ? (
                      <>
                        <span className="hidden items-center gap-1.5 rounded-full bg-[#EAFFF2] px-3 py-1 text-[13px] text-[#22C55E] sm:inline-flex lg:text-base">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
                          {t("verify.successBadge")}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[13px] text-[#2F7DED] lg:text-base">
                          {t("verify.view")}
                          <img src={arrowRightBlue} alt="" className="h-4 w-4" />
                        </span>
                      </>
                    ) : r.status === "failed" ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF2F2] px-3 py-1 text-[13px] text-[#FF334F] lg:text-base">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#FF334F]" />
                        {t("verify.failedBadge")}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fdf6e3] px-3 py-1 text-[13px] text-[#92610a] lg:text-base">
                        {t("verify.generatingBadge")}
                      </span>
                    )}
                  </span>
                </Link>
              ))}
              {/* 分页器（>1 页才渲染）：页数组件切图 + 当前页蓝底白字 */}
              {pages > 1 && (
                <div className="flex items-center justify-center gap-2 py-4">
                  <button
                    type="button"
                    disabled={cur <= 1}
                    onClick={() => setPage(cur - 1)}
                    aria-label="上一页"
                    className="disabled:opacity-35"
                  >
                    <img src={pagePrev} alt="" className="h-11 w-11" />
                  </button>
                  {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPage(p)}
                      className={`h-9 w-9 rounded-lg text-sm font-medium transition-colors ${
                        p === cur ? "bg-[#2F7DED] font-semibold text-white" : "bg-[#F5F7FA] text-[#33475f] hover:bg-[#e8eef6]"
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={cur >= pages}
                    onClick={() => setPage(cur + 1)}
                    aria-label="下一页"
                    className="disabled:opacity-35"
                  >
                    <img src={pageNext} alt="" className="h-11 w-11" />
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* ⑥ 底部引导卡（三态保留） */}
      <div className="mt-10 flex flex-col gap-4 rounded-2xl border border-[var(--sb-line)] bg-white p-5 sm:flex-row sm:items-center sm:justify-between lg:p-6">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-[#101f30]">{t("verify.bottomCtaTitle")}</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--sb-ink-60)]">{t("verify.bottomCtaDesc")}</p>
        </div>
        <Link
          to="/factories"
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--sb-brand)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--sb-brand-hover)]"
        >
          {t("verify.bottomCtaBtn")}
          <img src={arrowRightWhite} alt="" className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
