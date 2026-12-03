import { sendBrevoEmail } from "./email.js";
const TALK_SASA_DEFAULT_URL = "https://bulksms.talksasa.com/api/sms/send";
const FLARE_SEND_DEFAULT_URL = "https://api.flaresend.com/send-message";

function normalizeKenyanPhone(value) {
  const digits = String(value || "").replace(/[^0-9]/g, "");
  if (digits.startsWith("254") && digits.length === 12) return digits;
  if (digits.startsWith("0") && digits.length === 10) return "254" + digits.slice(1);
  if ((digits.startsWith("7") || digits.startsWith("1")) && digits.length === 9) return "254" + digits;
  return null;
}

async function postJson(url, token, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000)
  });
  const raw = await response.text();
  let payload = {};
  try { payload = raw ? JSON.parse(raw) : {}; } catch { payload = { message: raw.slice(0, 300) }; }
  const rejected = payload?.success === false || payload?.status === false ||
    (payload?.responseCode && !["0200", "200", "0"].includes(String(payload.responseCode))) ||
    (Array.isArray(payload?.failed_recipients) && payload.failed_recipients.length > 0) ||
    (Array.isArray(payload?.invalid_recipients) && payload.invalid_recipients.length > 0);
  if (!response.ok || rejected) {
    const detail = String(payload?.message || payload?.error || payload?.responseMessage || payload?.responseCode || (payload?.failed_recipients?.length ? "provider rejected the recipient" : "") || (payload?.invalid_recipients?.length ? "recipient is not a valid WhatsApp number" : "") || "request rejected").slice(0, 180);
    throw new Error(`Provider HTTP ${response.status}: ${detail}`);
  }
  return payload;
}

/**
 * Sends the same school notification over every configured channel.
 * Provider failures are logged without exposing tokens or interrupting the
 * school action that triggered the notification.
 */
export async function sendSchoolNotification(phone, message) {
  const recipient = normalizeKenyanPhone(phone);
  if (!recipient || !message) return { skipped: true, reason: "invalid_recipient_or_message" };

  const smsToken = process.env.TALKSASA_API_KEY;
  const smsUrl = process.env.TALKSASA_API_URL || TALK_SASA_DEFAULT_URL;
  const smsSender = process.env.TALKSASA_SENDER_ID;
  const whatsappToken = process.env.FLARESEND_API_KEY;
  const whatsappBaseUrl = process.env.FLARESEND_BASE_URL || "https://api.flaresend.com";
  const whatsappUrl = process.env.FLARESEND_SEND_URL || ((whatsappBaseUrl.endsWith("/") ? whatsappBaseUrl.slice(0, -1) : whatsappBaseUrl) + "/send-message");

  const tasks = [
    {
      channel: "sms",
      configured: Boolean(smsToken && smsSender),
      missing: "TalkSasa API key or sender ID is missing",
      send: async () => {
        const legacyTalkSasa = smsUrl.includes("/api/v3/sms/send");
        const smsBody = legacyTalkSasa
          ? { message: String(message).slice(0, 4000), recipient, sender_id: smsSender, type: "plain" }
          : { message: String(message).slice(0, 4000), to: recipient, sender_id: smsSender };
        const payload = await postJson(smsUrl, smsToken, smsBody);
        return { channel: "sms", ok: true, messageId: payload?.messageId || payload?.message_id || null };
      }
    },
    {
      channel: "whatsapp",
      configured: Boolean(whatsappToken),
      missing: "FlareSend API key is missing",
      send: async () => {
        const payload = await postJson(whatsappUrl, whatsappToken, {
          recipients: [recipient],
          type: "text",
          text: String(message).slice(0, 4000)
        });
        return {
          channel: "whatsapp",
          ok: true,
          messageId: payload?.messageId || payload?.message_id || null
        };
      }
    }
  ];

  const results = await Promise.all(tasks.map(async task => {
    if (!task.configured) return { channel: task.channel, ok: false, skipped: true, error: task.missing };
    try {
      return await task.send();
    } catch (error) {
      const reason = String(error?.message || "provider error")
        .replace(/(?:Bearer\\s+)[A-Za-z0-9._-]+/gi, "Bearer [redacted]")
        .slice(0, 220);
      console.error(`[notifications] ${task.channel} delivery failed: ${reason}`);
      return { channel: task.channel, ok: false, error: reason };
    }
  }));

  return { recipient, results };
}

export async function sendSchoolNotifications(phones, message) {
  const unique = [...new Set((phones || []).map(normalizeKenyanPhone).filter(Boolean))];
  const results = [];
  // Sequential sends avoid bursts against low-volume school messaging plans.
  for (const phone of unique) results.push(await sendSchoolNotification(phone, message));
  return { recipients: unique.length, results };
}


export async function sendSchoolEmailNotifications(recipients, subject, message) {
  const unique = [...new Map((recipients || [])
    .filter(x => x?.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(x.email)))
    .map(x => [String(x.email).toLowerCase(), { email: String(x.email).toLowerCase(), name: x.name || "" }])).values()];
  const results = [];
  for (const recipient of unique) {
    try {
      const sent = await sendBrevoEmail({
        to: recipient.email,
        name: recipient.name,
        subject,
        textContent: message,
        htmlContent: "<p>" + String(message).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>") + "</p>"
      });
      results.push({ email: recipient.email, ok: true, messageId: sent.messageId || null });
    } catch (error) {
      console.error("[notifications] email delivery failed:", String(error?.message || "provider error").slice(0, 220));
      results.push({ email: recipient.email, ok: false, error: String(error?.message || "provider error").slice(0, 220) });
    }
  }
  return { recipients: unique.length, results };
}


export async function sendSchoolSmsNotification(phone, message) {
  const recipient = normalizeKenyanPhone(phone);
  if (!recipient || !message) return { channel: "sms", ok: false, error: "Invalid guardian phone number or message." };
  const token = process.env.TALKSASA_API_KEY;
  const url = process.env.TALKSASA_API_URL || TALK_SASA_DEFAULT_URL;
  const sender = process.env.TALKSASA_SENDER_ID;
  if (!token || !sender) return { channel: "sms", ok: false, error: "TalkSasa SMS credentials or sender ID are not configured." };
  const legacy = url.includes("/api/v3/sms/send");
  const body = legacy
    ? { message: String(message).slice(0, 4000), recipient, sender_id: sender, type: "plain" }
    : { message: String(message).slice(0, 4000), to: recipient, sender_id: sender };
  try {
    const payload = await postJson(url, token, body);
    return { channel: "sms", ok: true, messageId: payload?.messageId || payload?.message_id || null };
  } catch (error) {
    const reason = String(error?.message || "SMS provider error").replace(/(?:Bearer\\s+)[A-Za-z0-9._-]+/gi, "Bearer [redacted]").slice(0, 220);
    console.error("[notifications] SMS delivery failed:", reason);
    return { channel: "sms", ok: false, error: reason };
  }
}
