import type { Locale } from "../types.js";

interface EmailTemplate {
  sceneLabels: Record<string, string>;
  defaultLabel: string;
  greeting: string;
  codePrompt: (label: string) => string;
  expiryNote: string;
}

const templates: Record<Locale, EmailTemplate> = {
  "zh-CN": {
    sceneLabels: { register: "注册验证", reset_password: "重置密码" },
    defaultLabel: "验证",
    greeting: "您好，",
    codePrompt: (label) => `您的${label}码为：`,
    expiryNote: "有效期 5 分钟，请勿泄露。",
  },
  "en-US": {
    sceneLabels: { register: "Registration Verification", reset_password: "Password Reset" },
    defaultLabel: "Verification",
    greeting: "Hello,",
    codePrompt: (label) => `Your ${label} code is:`,
    expiryNote: "Valid for 5 minutes. Do not share this code.",
  },
  "zh-TW": {
    sceneLabels: { register: "註冊驗證", reset_password: "重設密碼" },
    defaultLabel: "驗證",
    greeting: "您好，",
    codePrompt: (label) => `您的${label}碼為：`,
    expiryNote: "有效期 5 分鐘，請勿洩露。",
  },
  "ja-JP": {
    sceneLabels: { register: "登録確認", reset_password: "パスワードリセット" },
    defaultLabel: "確認",
    greeting: "こんにちは、",
    codePrompt: (label) => `${label}コード：`,
    expiryNote: "有効期限は5分間です。共有しないでください。",
  },
  "ko-KR": {
    sceneLabels: { register: "가입 확인", reset_password: "비밀번호 재설정" },
    defaultLabel: "확인",
    greeting: "안녕하세요,",
    codePrompt: (label) => `${label} 코드:`,
    expiryNote: "유효기간 5분. 공유하지 마세요.",
  },
};

export function buildEmailContent(
  locale: Locale,
  scene: string,
  code: string,
): { subject: string; html: string } {
  const tpl = templates[locale] || templates["en-US"];
  const label = tpl.sceneLabels[scene] || tpl.defaultLabel;

  return {
    subject: `${label} - VNext`,
    html: `<div style="font-family:sans-serif;padding:24px;max-width:400px;margin:0 auto">
<p style="font-size:14px;color:#555">${tpl.greeting}</p>
<p style="font-size:14px;color:#555">${tpl.codePrompt(label)}</p>
<div style="font-size:32px;font-weight:700;letter-spacing:8px;text-align:center;margin:24px 0;color:#111">${code}</div>
<p style="font-size:12px;color:#999">${tpl.expiryNote}</p>
</div>`,
  };
}
