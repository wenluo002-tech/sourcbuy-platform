// M3a 登录/注册页（2026-11-05）：邮箱+密码，双语，登录后 anon 会话归并到账号
// V143：表单换共享 AuthForm（与 AuthModal 同源）——移动端 header 登录入口落点是本页，
// 两个入口字段/校验不再漂移；页面壳（标题/副标题/返回链接）保留。
import { Link, useNavigate, useSearchParams } from "react-router";
import { useT } from "@/i18n";
import AuthForm from "@/components/AuthForm";

export default function Login() {
  const { t } = useT();
  const nav = useNavigate();
  const [sp] = useSearchParams();

  return (
    <div className="mx-auto max-w-md py-10">
      <h1 className="sb-display text-2xl font-semibold tracking-tight">{t("auth.welcome")}</h1>
      <p className="mt-2 text-sm leading-relaxed text-[var(--sb-ink-60)]">{t("auth.welcomeSub")}</p>

      <div className="mt-6 rounded-xl border border-[var(--sb-line)] bg-white p-5">
        <AuthForm afterOk={() => nav(sp.get("next") || "/buyer")} />
      </div>

      <p className="mt-4 text-center text-xs text-[var(--sb-ink-40)]">
        <Link to="/buyer" className="underline-offset-4 hover:underline">← {t("nav.sourcing")}</Link>
      </p>
    </div>
  );
}
