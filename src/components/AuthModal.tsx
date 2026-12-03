// V117.2 登录/注册弹窗（设计包第②条：首页侧边栏账号区点击弹出，不跳页打断浏览）。
// 表单逻辑与 Login 页同源（邮箱+密码，登录/注册双 tab），成功后原地关闭并刷新会话列表。
import { useState } from "react";
import { createPortal } from "react-dom";
import { trpc } from "@/providers/trpc";
import { useT } from "@/i18n";
import { getAnonId, setToken, useAuth } from "@/auth";

export default function AuthModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, lang } = useT();
  const { refresh } = useAuth();
  const utils = trpc.useUtils();
  const [tab, setTab] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const onOk = (data?: { token?: string }) => {
    if (data?.token) setToken(data.token);
    refresh();
    utils.threads.list.invalidate();
    onClose();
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
    if (tab === "login") loginM.mutate({ email, password, anonId });
    else registerM.mutate({ email, password, displayName: displayName || undefined, locale: lang, anonId });
  };

  if (!open) return null;
  const inputCls =
    "w-full rounded-lg border border-[var(--sb-line)] bg-white px-3.5 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-[var(--sb-brand)]";

  // 门户到 body：侧边栏带 backdrop-blur，会把 fixed 后代收进自己的包含块（弹窗被压进 240px 栏内的教训）
  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#152531]/45 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-[0_24px_64px_-16px_rgba(21,37,49,0.45)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[#101f30]">{t("auth.welcome")}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#7b93b8] transition-colors hover:bg-[#f3f7fc] hover:text-[#33475f]"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M1 1l12 12M13 1 1 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="mt-4 flex rounded-lg border border-[var(--sb-line)] bg-white p-1">
          {(["login", "register"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => { setTab(k); setErr(null); }}
              className={`flex-1 rounded-md py-2 text-sm font-medium transition-colors ${
                tab === k ? "bg-[var(--sb-brand)] text-[#eef4f5]" : "text-[var(--sb-ink-60)] hover:text-[var(--sb-ink)]"
              }`}
            >
              {k === "login" ? t("auth.tabLogin") : t("auth.tabRegister")}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
          <label className="text-xs font-medium text-[var(--sb-ink-60)]">
            {t("auth.email")}
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder={t("auth.emailPh")} className={`mt-1 ${inputCls}`} autoComplete="email" />
          </label>
          <label className="text-xs font-medium text-[var(--sb-ink-60)]">
            {t("auth.password")}
            <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)}
              placeholder={t("auth.passwordPh")} className={`mt-1 ${inputCls}`}
              autoComplete={tab === "login" ? "current-password" : "new-password"} />
          </label>
          {tab === "register" && (
            <label className="text-xs font-medium text-[var(--sb-ink-60)]">
              {t("auth.displayName")}
              <input value={displayName} onChange={(e) => setDisplayName(e.target.value)}
                placeholder={t("auth.displayNamePh")} className={`mt-1 ${inputCls}`} autoComplete="name" />
            </label>
          )}
          {err && <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{err}</p>}
          <button
            type="submit"
            disabled={pending}
            className="mt-1 rounded-lg bg-[var(--sb-brand)] py-2.5 text-sm font-semibold text-[#eef4f5] transition-colors hover:bg-[var(--sb-brand-hover)] disabled:opacity-40"
          >
            {tab === "login" ? t("auth.submitLogin") : t("auth.submitRegister")}
          </button>
          {/* V133（罗总 12-03 拍板④）：注册即同意《用户注册协议》《隐私政策》，新窗打开不打断弹窗流程 */}
          {tab === "register" && (
            <p className="text-center text-[11px] leading-relaxed text-[var(--sb-ink-60)]">
              {t("site.agreePre")}{" "}
              <a href="/agreement" target="_blank" rel="noreferrer" className="text-[#2F7DED] hover:underline">
                《{t("site.agreement")}》
              </a>{" "}
              {t("site.agreeAnd")}{" "}
              <a href="/privacy" target="_blank" rel="noreferrer" className="text-[#2F7DED] hover:underline">
                《{t("site.privacy")}》
              </a>
            </p>
          )}
          <p className="text-center text-[11px] leading-relaxed text-[var(--sb-ink-40)]">{t("auth.noAccountNote")}</p>
        </form>
      </div>
    </div>,
    document.body,
  );
}
