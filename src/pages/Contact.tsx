import { useT } from "@/i18n";
import { useReveal } from "@/hooks/useReveal";
import banner from "@/assets/site/legal-banner.png";
import companyIcon from "@/assets/site/company.svg";
import mailIcon from "@/assets/site/mail.svg";
import addressIcon from "@/assets/site/address.svg";

const EMAIL = "support@sourcbuy.com";

export default function Contact() {
  const { t } = useT();
  const ref = useReveal<HTMLDivElement>();

  const cards = [
    { icon: companyIcon, label: t("site.companyNameLabel"), value: t("site.companyName") },
    { icon: mailIcon, label: t("site.emailLabel"), value: EMAIL, href: `mailto:${EMAIL}` },
    { icon: addressIcon, label: t("site.addressLabel"), value: t("site.companyAddr") },
  ];

  return (
    <div ref={ref} className="mx-auto w-full max-w-[1200px] px-4 pb-16 pt-8">
      {/* V142（罗总拍板）：banner 与卡片统一收 960px 内层容器，消除宽度割裂（对齐 V135 法律页收口模式） */}
      <div className="mx-auto max-w-[960px]">
      <div className="relative overflow-hidden rounded-2xl">
        {/* V134：移动端加高到 190px——160px 下标题+副标题挤在下半区、副标题贴底边 */}
        <img src={banner} alt="" className="h-[190px] w-full object-cover sm:h-[220px]" />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-[#0b1f3a]/45 px-4 sm:gap-2">
          <h1 className="text-center text-[26px] font-bold tracking-wide text-white sm:text-[34px]">
            {t("site.contactTitle")}
          </h1>
          <p className="max-w-[640px] text-center text-[12.5px] leading-snug text-white/85 sm:text-[15px]">
            {t("site.contactSub")}
          </p>
        </div>
      </div>

      <div className="mt-10 grid gap-5 sm:grid-cols-3">
        {cards.map((c, i) => (
          <div
            key={i}
            className="sb-reveal flex flex-col items-center rounded-2xl border border-[#e3ecf7] bg-white p-7 text-center transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_38px_-18px_rgba(21,37,49,0.3)]"
            style={{ ["--sb-delay" as string]: `${i * 90}ms` }}
          >
            <img src={c.icon} alt="" className="h-11 w-11" />
            <div className="mt-4 text-[13px] font-medium text-[#7a8aa0]">{c.label}</div>
            {c.href ? (
              <a
                href={c.href}
                className="mt-2 break-all text-[14px] font-semibold text-[#2F7DED] hover:underline sm:text-[15px]"
              >
                {c.value}
              </a>
            ) : (
              <div className="mt-2 text-[14px] font-semibold leading-relaxed text-[#22364e] sm:text-[15px]">
                {c.value}
              </div>
            )}
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}
