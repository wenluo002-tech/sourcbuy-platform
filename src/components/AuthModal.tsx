// V143 登录/注册弹窗双栏版（设计包10，罗总 12-05 拍板第一刀）：
// 桌面左右双栏（左品牌插画右表单）、移动端塌单列隐藏插画；关闭按钮移至面板最右上角。
// 表单=共享 AuthForm（与 Login 页同源）。报备不在本刀：邮箱验证码/忘记密码（等邮件通道）、
// OAuth 三方（选型 LinkedIn/Google/FB 已拍板，平台应用未注册前不放死按钮）。
// 门户到 body：侧边栏带 backdrop-blur，会把 fixed 后代收进自己的包含块（弹窗被压进 240px 栏内的教训）
import { createPortal } from "react-dom";
import AuthForm from "@/components/AuthForm";
import bgImg from "@/assets/auth/auth-bg.png";
import closeIcon from "@/assets/auth/close.svg";

export default function AuthModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#152531]/45 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-[880px] overflow-hidden rounded-2xl bg-white shadow-[0_24px_64px_-16px_rgba(21,37,49,0.45)] sm:min-h-[600px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 左栏品牌插画：移动端隐藏，塌为纯表单单列。
            V143.3 罗总要求填充满：V143.2 统一 600px 高后容器呈竖向，object-cover 只左右各裁 ~22px
            纯渐变背景（逐列像素验证零内容损失），机器人全高完整；渐变底兜底防加载缝隙 */}
        <div className="relative hidden w-[46%] bg-gradient-to-b from-[#99d6fe] to-white sm:block">
          <img src={bgImg} alt="" className="absolute inset-0 h-full w-full object-cover" />
        </div>

        {/* 关闭按钮：弹窗面板最右上角（设计稿口径，脱离内容流） */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-[#f3f7fc]"
        >
          <img src={closeIcon} alt="" className="h-5 w-5" />
        </button>

        {/* 右栏表单：V143.2 桌面端最小高 600px 与注册 tab 统一弹窗大小（罗总反馈登录 tab 矮弹窗视觉差），
            my-auto 垂直居中避免 justify-center+overflow 裁顶 */}
        <div className="flex flex-1 flex-col overflow-y-auto p-6 sm:p-9">
          <div className="my-auto">
            <AuthForm afterOk={onClose} />
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
