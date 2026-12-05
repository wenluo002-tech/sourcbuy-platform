import { useT } from "@/i18n";
import { useReveal } from "@/hooks/useReveal";
import heroBanner from "@/assets/site/about-banner.png";
import buildingImg from "@/assets/site/about-1.png";
import missionImg from "@/assets/site/about-2.png";
import engineCognitionImg from "@/assets/site/about-engine-cognition.png";
import engineDirectImg from "@/assets/site/about-engine-direct.png";
import pr1Icon from "@/assets/site/about-5.png";
import pr2Icon from "@/assets/site/about-6.png";
import pr3Icon from "@/assets/site/about-7.png";
import pr4Icon from "@/assets/site/about-8.png";
import companyIcon from "@/assets/site/company.svg";
import mailIcon from "@/assets/site/mail.svg";
import addressIcon from "@/assets/site/address.svg";

const EMAIL = "support@sourcbuy.com";

export default function About() {
  const { t } = useT();
  const ref = useReveal<HTMLDivElement>();

  const engines = [
    { img: engineCognitionImg, title: t("site.eng1Title"), body: t("site.eng1Body") },
    { img: engineDirectImg, title: t("site.eng2Title"), body: t("site.eng2Body") },
  ];
  const promises = [
    { icon: pr1Icon, title: t("site.pr1Title"), body: t("site.pr1Body") },
    { icon: pr2Icon, title: t("site.pr2Title"), body: t("site.pr2Body") },
    { icon: pr3Icon, title: t("site.pr3Title"), body: t("site.pr3Body") },
    { icon: pr4Icon, title: t("site.pr4Title"), body: t("site.pr4Body") },
  ];
  const contactCards = [
    { icon: companyIcon, label: t("site.companyNameLabel"), value: t("site.companyName") },
    { icon: mailIcon, label: t("site.emailLabel"), value: EMAIL, href: `mailto:${EMAIL}` },
    { icon: addressIcon, label: t("site.addressLabel"), value: t("site.companyAddr") },
  ];

  return (
    <div ref={ref} className="mx-auto w-full max-w-[1200px] px-4 pb-16 pt-8">
      {/* V142（罗总拍板）：banner 与各区块统一收 1020px 内层容器，消除宽度割裂（对齐 V135 法律页收口模式） */}
      <div className="mx-auto max-w-[1020px]">
      {/* Hero */}
      <div className="relative overflow-hidden rounded-2xl">
        <img src={heroBanner} alt="" className="h-[180px] w-full object-cover sm:h-[260px]" />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0b1f3a]/40 px-4">
          <div className="text-[30px] font-extrabold tracking-[0.08em] text-white sm:text-[44px]">
            SourcBuy
          </div>
          <p className="text-center text-[14px] font-medium text-white/90 sm:text-[17px]">
            {t("site.aboutSlogan")}
          </p>
        </div>
      </div>

      {/* Lead */}
      <section className="mt-12 text-center">
        <h1 className="sb-reveal text-[20px] font-bold leading-snug text-[#152536] sm:text-[26px]">
          {t("site.aboutLeadTitle")}
        </h1>
        <div className="mt-6 space-y-4 text-left text-[14px] leading-[1.9] text-[#4a6280] sm:text-[15px]">
          <p className="sb-reveal">{t("site.aboutP1")}</p>
          <p className="sb-reveal">{t("site.aboutP2")}</p>
          <p className="sb-reveal">{t("site.aboutP3")}</p>
        </div>
        <img
          src={buildingImg}
          alt=""
          className="sb-reveal mt-8 w-full rounded-2xl object-cover"
        />
      </section>

      {/* Mission */}
      <section className="mt-16 grid items-center gap-8 sm:grid-cols-2">
        <div className="sb-reveal">
          <div className="text-[13px] font-semibold uppercase tracking-[0.14em] text-[#2F7DED]">
            {t("site.missionTag")}
          </div>
          <h2 className="mt-2 text-[22px] font-bold text-[#152536] sm:text-[28px]">
            {t("site.missionTitle")}
          </h2>
          <p className="mt-4 text-[14px] leading-[1.9] text-[#4a6280] sm:text-[15px]">
            {t("site.missionBody")}
          </p>
        </div>
        <img src={missionImg} alt="" className="sb-reveal mx-auto w-full max-w-[420px]" />
      </section>

      {/* How we serve */}
      <section className="mt-16 text-center">
        <h2 className="sb-reveal text-[22px] font-bold text-[#152536] sm:text-[28px]">
          {t("site.howTitle")}
        </h2>
        <div className="sb-reveal mt-2 text-[14px] font-semibold text-[#2F7DED] sm:text-[15px]">
          {t("site.howTag")}
        </div>
        <p className="sb-reveal mt-4 text-left text-[14px] leading-[1.9] text-[#4a6280] sm:text-center sm:text-[15px]">
          {t("site.howBody")}
        </p>
        <div className="mt-8 grid gap-5 sm:grid-cols-2">
          {engines.map((e, i) => (
            <div
              key={i}
              className="sb-reveal overflow-hidden rounded-2xl border border-[#e3ecf7] bg-white text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_38px_-18px_rgba(21,37,49,0.3)]"
              style={{ ["--sb-delay" as string]: `${i * 90}ms` }}
            >
              <img src={e.img} alt="" className="h-[200px] w-full object-cover" />
              <div className="p-6">
                <h3 className="text-[16px] font-bold text-[#152536] sm:text-[18px]">{e.title}</h3>
                <p className="mt-2 text-[13px] leading-[1.85] text-[#4a6280] sm:text-[14px]">
                  {e.body}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Promises */}
      <section className="mt-16">
        <h2 className="sb-reveal text-center text-[22px] font-bold text-[#152536] sm:text-[28px]">
          {t("site.promiseTitle")}
        </h2>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {promises.map((p, i) => (
            <div
              key={i}
              className="sb-reveal rounded-2xl border border-[#e3ecf7] bg-white p-6 text-center transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_38px_-18px_rgba(21,37,49,0.3)]"
              style={{ ["--sb-delay" as string]: `${i * 80}ms` }}
            >
              <img src={p.icon} alt="" className="mx-auto h-14 w-14" />
              <h3 className="mt-4 text-[15px] font-bold leading-snug text-[#152536]">{p.title}</h3>
              <p className="mt-2 text-[13px] leading-[1.8] text-[#4a6280]">{p.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Contact */}
      <section className="mt-16">
        <h2 className="sb-reveal text-center text-[22px] font-bold text-[#152536] sm:text-[28px]">
          {t("site.contactTitle")}
        </h2>
        <p className="sb-reveal mt-2 text-center text-[14px] text-[#4a6280] sm:text-[15px]">
          {t("site.contactSub")}
        </p>
        <div className="mt-8 grid gap-5 sm:grid-cols-3">
          {contactCards.map((c, i) => (
            <div
              key={i}
              className="sb-reveal flex flex-col items-center rounded-2xl border border-[#e3ecf7] bg-white p-7 text-center"
              style={{ ["--sb-delay" as string]: `${i * 90}ms` }}
            >
              <img src={c.icon} alt="" className="h-11 w-11" />
              <div className="mt-4 text-[13px] font-medium text-[#7a8aa0]">{c.label}</div>
              {c.href ? (
                <a
                  href={c.href}
                  className="mt-2 break-all text-[14px] font-semibold text-[#2F7DED] hover:underline"
                >
                  {c.value}
                </a>
              ) : (
                <div className="mt-2 text-[14px] font-semibold leading-relaxed text-[#22364e]">
                  {c.value}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Band */}
      <div className="sb-reveal mt-16 rounded-2xl bg-[#2F7DED] px-6 py-8 text-center">
        <p className="text-[15px] font-semibold leading-relaxed text-white sm:text-[17px]">
          {t("site.bandTitle")}
        </p>
      </div>
      </div>
    </div>
  );
}
