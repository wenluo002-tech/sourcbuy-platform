// V143 登录/注册共享表单（设计包10，罗总 12-05 拍板第一刀）：AuthModal（桌面双栏弹窗）
// 与 Login 页（移动端 header 登录入口落点）共用同一套表单，杜绝两个入口字段/校验漂移。
// 要素：眼睛明密切换、确认密码、必填红星占位符、协议勾选框（默认勾选、未勾禁提交）、
// 邀请码/业务员编号（选填入库，只写一次）；占位符 zh 按罗总确认口径「请输入密码（至少 8 位）」。
import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { useT } from "@/i18n";
import { getAnonId, setToken, useAuth } from "@/auth";
import eyeOpen from "@/assets/auth/eye-open.svg";
import eyeClosed from "@/assets/auth/eye-closed.svg";

// 红星占位符覆盖层：input 用 placeholder=" " 保住 :placeholder-shown 语义，
// 未输入且未聚焦时显示「*+提示语」（peer-focus / 非 placeholder-shown 时隐藏，行为对齐原生 placeholder）
function Ph({ text, required }: { text: string; required?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 select-none text-sm text-[#9fb0c3] peer-focus:hidden peer-[&:not(:placeholder-shown)]:hidden"
    >
      {required && <span className="mr-0.5 text-[#e5484d]">*</span>}
      {text}
    </span>
  );
}

export const authFieldCls =
  "peer w-full rounded-lg border border-[#dbe5f0] bg-white px-3.5 py-2.5 text-sm text-[#152536] focus-visible:outline-2 focus-visible:outline-[#2F7DED]";

export default function AuthForm({ afterOk }: { afterOk?: () => void }) {
  const { t, lang } = useT();
  const { refresh } = useAuth();
  const utils = trpc.useUtils();
  const [tab, setTab] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [salesmanCode, setSalesmanCode] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [showPwd2, setShowPwd2] = useState(false);
  const [agreed, setAgreed] = useState(true); // 设计稿口径：协议默认勾选，未勾选禁提交
  const [err, setErr] = useState<string | null>(null);

  const onOk = (data?: { token?: string }) => {
    if (data?.token) setToken(data.token);
    refresh();
    utils.threads.list.invalidate();
    afterOk?.();
  };
  const onErr = (e: { message?: string }) => {
    const code = e.message ?? "";
    setErr(
      code === "EMAIL_TAKEN" ? t("auth.errEmailTaken")
      : code === "BAD_CREDENTIALS" ? t("auth.errBadCred")
      : code === "INVALID_INPUT" ? t("auth.errInvalid")
      : t("auth.errGeneric"),
    );
  };
  const loginM = trpc.auth.login.useMutation({ onSuccess: onOk, onError: onErr });
  const registerM = trpc.auth.register.useMutation({ onSuccess: onOk, onError: onErr });
  const pending = loginM.isPending || registerM.isPending;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const anonId = getAnonId();
    if (tab === "login") {
      loginM.mutate({ email, password, anonId });
      return;
    }
    if (password !== confirmPassword) {
      setErr(t("auth.errPasswordMismatch"));
      return;
    }
    registerM.mutate({
      email, password, displayName: displayName || undefined, locale: lang, anonId,
      inviteCode: inviteCode || undefined, salesmanCode: salesmanCode || undefined,
    });
  };

  return (
    <>
      <div className="flex rounded-lg bg-[#f3f7fc] p-1">
        {(["login", "register"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => { setTab(k); setErr(null); }}
            className={`flex-1 rounded-md py-2 text-sm font-medium transition-colors ${
              tab === k ? "bg-[#2F7DED] text-white" : "text-[#5a6b80] hover:text-[#152536]"
            }`}
          >
            {k === "login" ? t("auth.tabLogin") : t("auth.tabRegister")}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="mt-5 flex flex-col gap-3">
        <div className="relative">
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder=" " className={authFieldCls} autoComplete="email" />
          <Ph text={t("auth.emailPh")} required={tab === "register"} />
        </div>

        <div className="relative">
          <input type={showPwd ? "text" : "password"} required minLength={8} value={password}
            onChange={(e) => setPassword(e.target.value)} placeholder=" " className={`${authFieldCls} pr-10`}
            autoComplete={tab === "login" ? "current-password" : "new-password"} />
          <Ph text={t("auth.passwordPh")} required={tab === "register"} />
          <button
            type="button"
            onClick={() => setShowPwd((v) => !v)}
            aria-label={showPwd ? t("auth.a11yHidePassword") : t("auth.a11yShowPassword")}
            className="absolute right-3 top-1/2 -translate-y-1/2 opacity-60 transition-opacity hover:opacity-100"
          >
            <img src={showPwd ? eyeOpen : eyeClosed} alt="" className="h-5 w-5" />
          </button>
        </div>

        {tab === "register" && (
          <>
            <div className="relative">
              <input type={showPwd2 ? "text" : "password"} required minLength={8} value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)} placeholder=" " className={`${authFieldCls} pr-10`}
                autoComplete="new-password" />
              <Ph text={t("auth.confirmPasswordPh")} required />
              <button
                type="button"
                onClick={() => setShowPwd2((v) => !v)}
                aria-label={showPwd2 ? t("auth.a11yHidePassword") : t("auth.a11yShowPassword")}
                className="absolute right-3 top-1/2 -translate-y-1/2 opacity-60 transition-opacity hover:opacity-100"
              >
                <img src={showPwd2 ? eyeOpen : eyeClosed} alt="" className="h-5 w-5" />
              </button>
            </div>

            <div className="relative">
              <input value={displayName} onChange={(e) => setDisplayName(e.target.value)}
                placeholder=" " className={authFieldCls} autoComplete="name" />
              <Ph text={t("auth.displayNamePh")} />
            </div>

            <div className="relative">
              <input value={inviteCode} onChange={(e) => setInviteCode(e.target.value)}
                placeholder=" " className={authFieldCls} maxLength={32} autoComplete="off" />
              <Ph text={t("auth.inviteCodePh")} />
            </div>

            <div className="relative">
              <input value={salesmanCode} onChange={(e) => setSalesmanCode(e.target.value)}
                placeholder=" " className={authFieldCls} maxLength={32} autoComplete="off" />
              <Ph text={t("auth.salesmanCodePh")} />
            </div>

            {/* 协议勾选框（设计稿口径：默认勾选、未勾禁提交）；链接新窗打开不打断流程（V133 拍板④沿用） */}
            <label className="flex items-start gap-2 text-[11px] leading-relaxed text-[#5a6b80]">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#2F7DED]"
              />
              <span>
                {t("site.agreePre")}{" "}
                <a href="/agreement" target="_blank" rel="noreferrer" className="text-[#2F7DED] hover:underline">
                  《{t("site.agreement")}》
                </a>{" "}
                {t("site.agreeAnd")}{" "}
                <a href="/privacy" target="_blank" rel="noreferrer" className="text-[#2F7DED] hover:underline">
                  《{t("site.privacy")}》
                </a>
              </span>
            </label>
          </>
        )}

        {err && <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{err}</p>}
        <button
          type="submit"
          disabled={pending || (tab === "register" && !agreed)}
          className="mt-1 rounded-lg bg-[#2F7DED] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1f6ad8] disabled:opacity-40"
        >
          {tab === "login" ? t("auth.submitLogin") : t("auth.submitRegister")}
        </button>
        <p className="text-center text-[11px] leading-relaxed text-[#9fb0c3]">{t("auth.noAccountNote")}</p>
      </form>
    </>
  );
}
