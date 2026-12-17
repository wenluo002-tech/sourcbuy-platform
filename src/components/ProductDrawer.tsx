import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/auth";
import { useT } from "@/i18n";
import { FX_SETTLEMENT } from "@contracts/fx";

/* V117 对话页产品抽屉（设计稿蓝本吸收）：点商品不离开会话，右侧滑出详情。
   拆雷口径：无购物车按钮（代理非商城）；不抛上游库存假数；推荐理由不带上游平台名。
   复用件：detailV2 接口（mask/翻译/图片代理已内置）、履约链 product.chain、
   「背后的厂」诚实卡 product.notVetted*（六语言现成）。 */

export default function ProductDrawer({
  offerId,
  quantity,
  onClose,
}: {
  offerId: string;
  quantity?: string | null;
  onClose: () => void;
}) {
  const { t, lang } = useT();
  const { me } = useAuth();
  const nav = useNavigate();
  const q = trpc.products.detailV2.useQuery({ offerId, locale: lang }, { retry: false });
  const offer = q.data?.offer ?? null;
  const factory = q.data?.factory ?? null;
  const [skuIdx, setSkuIdx] = useState(0);
  const [imgIdx, setImgIdx] = useState(0);
  const inquireMut = trpc.orders.create.useMutation({
    onSuccess: (r) => nav(`/orders/${r.orderId}`),
  });

  // Esc 关闭 + 开抽屉时锁背景滚动
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const tiers = offer ? [...offer.priceTiers].sort((a, b) => a.minQty - b.minQty) : [];
  const qty = Math.max(0, parseInt(quantity ?? "", 10) || 0);
  const main = qty > 0 ? [...tiers].reverse().find((p) => qty >= p.minQty) ?? tiers[0] : tiers[0];
  const calcUrl = `/calculator?price=${main?.price ?? ""}${qty ? `&qty=${qty}` : ""}`;
  const skus = offer?.skus ?? [];

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true">
      {/* 遮罩 */}
      <button type="button" aria-label={t("chat.drawerClose")} onClick={onClose} className="absolute inset-0 bg-[#0b1e32]/35 backdrop-blur-[2px]" />
      {/* 面板：移动端全屏，桌面右侧 480px */}
      <div
        className="absolute right-0 top-0 flex h-full w-full flex-col bg-white shadow-[-24px_0_64px_-24px_rgba(11,30,50,0.35)] sm:w-[480px]"
        style={{ animation: "sb-drawer-in .22s ease both" }}
      >
        <div className="flex items-center justify-between border-b border-[var(--sb-line)] px-5 py-3.5">
          <p className="text-sm font-semibold">{t("chat.drawerTitle")}</p>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("chat.drawerClose")}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--sb-ink-60)] transition-colors hover:bg-[var(--sb-paper)] hover:text-[var(--sb-ink)]"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M2 2l10 10M12 2 2 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="sb-scroll flex-1 overflow-y-auto px-5 pb-8 pt-4">
          {q.isLoading || !offer ? (
            q.isError ? (
              <p className="py-16 text-center text-sm text-[var(--sb-ink-40)]">{t("chat.errorRetry")}</p>
            ) : (
              <div className="animate-pulse space-y-4">
                <div className="aspect-square rounded-2xl bg-[var(--sb-paper)]" />
                <div className="h-5 w-3/4 rounded bg-[var(--sb-paper)]" />
                <div className="h-8 w-1/3 rounded bg-[var(--sb-paper)]" />
              </div>
            )
          ) : (
            <>
              {/* 图集：主图 + 缩略图横排 */}
              {offer.images.length > 0 && (
                <div>
                  <img
                    src={offer.images[Math.min(imgIdx, offer.images.length - 1)]}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={(e) => { e.currentTarget.style.display = "none"; }}
                    className="aspect-square w-full rounded-2xl border border-[var(--sb-line)] object-cover"
                  />
                  {offer.images.length > 1 && (
                    <div className="mt-2 flex gap-1.5 overflow-x-auto">
                      {offer.images.slice(0, 8).map((src, j) => (
                        <button
                          key={j}
                          type="button"
                          onClick={() => setImgIdx(j)}
                          className={`h-12 w-12 shrink-0 overflow-hidden rounded-lg border transition-colors ${j === imgIdx ? "border-[var(--sb-brand)]" : "border-[var(--sb-line)]"}`}
                        >
                          <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = "none"; }} className="h-full w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <p className="mt-4 text-[15px] font-semibold leading-snug">{offer.title}</p>

              {/* 出厂价 + 阶梯档（拆解/费率/议价卡留在完整详情页，抽屉只给主价） */}
              {main && (
                <div className="mt-3 rounded-xl border border-[var(--sb-line)] bg-[var(--sb-paper)] px-4 py-3">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-2xl font-bold tracking-tight">¥{main.price}</span>
                    <span className="text-xs tabular-nums text-[var(--sb-ink-40)]">≈ US${(main.price / FX_SETTLEMENT).toFixed(2)}</span>
                    {qty > 0 && (
                      <span className="rounded bg-[var(--sb-brand-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--sb-brand)]">
                        ×{qty.toLocaleString()}
                      </span>
                    )}
                  </div>
                  {tiers.length > 1 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {tiers.map((p, j) => (
                        <span key={j} className={`rounded-md border px-2 py-1 text-[11px] tabular-nums ${p === main ? "border-[var(--sb-brand)]/40 bg-[var(--sb-brand-soft)] font-medium text-[var(--sb-brand)]" : "border-[var(--sb-line)] text-[var(--sb-ink-60)]"}`}>
                          ≥{p.minQty} · ¥{p.price}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* SKU 规格（纯前端点选，选中态高亮） */}
              {skus.length > 0 && (
                <div className="mt-4">
                  <div className="flex flex-wrap gap-1.5">
                    {skus.slice(0, 24).map((s, j) => (
                      <button
                        key={j}
                        type="button"
                        onClick={() => setSkuIdx(j)}
                        className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${j === skuIdx ? "border-[var(--sb-brand)] bg-[var(--sb-brand-soft)] font-medium text-[var(--sb-brand)]" : "border-[var(--sb-line)] text-[var(--sb-ink-60)] hover:border-[var(--sb-brand)]/50"}`}
                      >
                        {s.specText}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* CTA：发起询价（主）+ 算到手价（次）——不做购物车（采购代理定位，非商城） */}
              <div className="mt-5 flex gap-2.5">
                <button
                  type="button"
                  disabled={inquireMut.isPending}
                  onClick={() => {
                    if (!me) { nav("/login?next=/buyer"); return; }
                    inquireMut.mutate({
                      offerId: String(offer.offerId),
                      productTitle: offer.title,
                      productImage: offer.images[0] ?? undefined,
                      quantity: qty || undefined,
                    });
                  }}
                  className="flex-1 rounded-xl bg-[var(--sb-brand)] py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--sb-brand-hover)] disabled:opacity-40"
                >
                  {t("orders.ctaInquire")}
                </button>
                <Link
                  to={calcUrl}
                  className="flex-1 rounded-xl border border-[var(--sb-brand)] py-3 text-center text-sm font-semibold text-[var(--sb-brand)] transition-colors hover:bg-[var(--sb-brand-soft)]"
                >
                  {t("chat.calcLink")}
                </Link>
              </div>
              {/* 咨询客服入口（拍板：商品/工厂弹窗首屏右下角，跳客服中心并自动携带该商品上下文，无需重复描述） */}
              <div className="mt-2.5 flex justify-end">
                <Link
                  to={`/support?offerId=${offer.offerId}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--sb-line)] bg-white px-3 py-1.5 text-[12px] font-medium text-[var(--sb-ink-60)] transition-colors hover:border-[var(--sb-brand)]/50 hover:text-[var(--sb-brand)]"
                >
                  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M14 10.2c0 .9-.8 1.6-1.7 1.6H4.6L2 13.6V3.6c0-.9.7-1.6 1.6-1.6h8.7c.9 0 1.7.7 1.7 1.6v6.6Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                    <path d="M5 6h6M5 8.4h3.6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                  </svg>
                  {t("cs.askService")}
                </Link>
              </div>

              {/* 履约链路（复用 product.chain 六语言现成文案） */}
              <section className="mt-7">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--sb-ink-40)]">{t("chat.drawerChainTitle")}</p>
                <ol className="mt-2.5 grid gap-2">
                  {(t("product.chain") as { t: string; d: string }[]).map((s, i) => (
                    <li key={s.t} className="flex gap-3 rounded-xl border border-[var(--sb-line)] bg-white px-3.5 py-2.5">
                      <span className="text-[10px] font-semibold text-[var(--sb-brand)]">0{i + 1}</span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold">{i === 0 && offer.dispatchNote ? s.t : s.t}</p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--sb-ink-60)]">{i === 0 && offer.dispatchNote ? offer.dispatchNote : s.d}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>

              {/* 背后的厂（诚实口径卡，六语言现成）：在库=档位+代号+查档案；不在库=劝验厂不劝下单 */}
              <section className="mt-7">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--sb-ink-40)]">{t("product.behindTitle")}</p>
                {factory ? (
                  <div className="mt-2.5 rounded-xl border border-[var(--sb-line)] bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <Link to={`/factories/${factory.id}`} className="text-sm font-semibold hover:text-[var(--sb-brand)]">
                        {(factory as any).masked ? t("chat.maskedName", { n: String(factory.id).padStart(4, "0") }) : factory.name}
                      </Link>
                      {factory.tier && (
                        <span className="shrink-0 rounded bg-[var(--sb-brand-soft)] px-1.5 py-0.5 text-xs font-semibold text-[var(--sb-brand)]">
                          {t(`home.tierName.${factory.tier}`)}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[var(--sb-ink-40)]">
                      {[factory.location, factory.years ? t("product.yearsOld", { n: factory.years }) : null].filter(Boolean).join(" · ")}
                    </p>
                    <p className="mt-2.5 border-t border-[var(--sb-line)] pt-2.5 text-xs leading-relaxed text-[var(--sb-ink-60)]">
                      {t("product.vettedNote")}
                      <Link to={`/factories/${factory.id}`} className="ml-1 font-medium text-[var(--sb-brand)] underline-offset-4 hover:underline">
                        {t("product.viewProfile")}
                      </Link>
                    </p>
                  </div>
                ) : (
                  <div className="mt-2.5 rounded-xl border border-dashed border-[var(--sb-line)] bg-[var(--sb-paper)] p-4">
                    <p className="text-sm font-semibold">{t("product.notVettedTitle")}</p>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--sb-ink-60)]">{t("product.notVettedBody")}</p>
                  </div>
                )}
              </section>

              <p className="mt-6 text-[10px] leading-relaxed text-[var(--sb-ink-40)]">{t("product.footnote")}</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
