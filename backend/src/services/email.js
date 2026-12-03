const BREVO_DEFAULT_URL = "https://api.brevo.com/v3/smtp/email";

export async function sendBrevoEmail({ to, name, subject, textContent, htmlContent }) {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL;
  if (!apiKey || !senderEmail) throw new Error("Brevo email is not configured");
  const base = (process.env.BREVO_API_URL || "https://api.brevo.com/v3").replace(/\\/$/, "");
  const response = await fetch(process.env.BREVO_SEND_URL || (base + "/smtp/email"), {
    method: "POST",
    headers: { "api-key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      sender: { name: process.env.BREVO_SENDER_NAME || "NDERE COMPREHENSIVE SCHOOL", email: senderEmail },
      to: [{ email: to, name }], subject, textContent, htmlContent
    }),
    signal: AbortSignal.timeout(15000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("[email] Brevo delivery failed with HTTP", response.status);
    throw new Error("Brevo could not accept the invitation email");
  }
  return { messageId: payload.messageId || null };
}
