const FROM = "vnext <vnext@paypo.cc>";

export async function sendEmail(options: {
  env: { RESEND_API_KEY?: string };
  to: string;
  subject: string;
  html: string;
}): Promise<{ provider: string; status: string; errorCode?: string }> {
  const { env, to, subject, html } = options;

  if (!env.RESEND_API_KEY) {
    return { provider: "resend", status: "failed", errorCode: "MISSING_API_KEY" };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from: FROM, to: [to], subject, html }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    return {
      provider: "resend",
      status: "failed",
      errorCode: String((body as any).statusCode || res.status),
    };
  }

  return { provider: "resend", status: "success" };
}
