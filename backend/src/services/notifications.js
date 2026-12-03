const TALK_SASA_DEFAULT_URL = "https://bulksms.talksasa.com/api/v3/sms/send";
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
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.success === false) {
    throw new Error(`Provider returned HTTP ${response.status}`);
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

  const jobs = [];
  const smsToken = process.env.TALKSASA_API_KEY;
  const smsUrl = process.env.TALKSASA_API_URL || TALK_SASA_DEFAULT_URL;
  const smsSender = process.env.TALKSASA_SENDER_ID;
  if (smsToken && smsSender) {
    jobs.push(postJson(smsUrl, smsToken, {
      message: String(message).slice(0, 4000),
      recipient,
      sender_id: smsSender,
      type: "plain"
    }).then(() => ({ channel: "sms", ok: true })));
  }

  const whatsappToken = process.env.FLARESEND_API_KEY;
  const whatsappBaseUrl = process.env.FLARESEND_BASE_URL || "https://api.flaresend.com";
  const whatsappUrl = process.env.FLARESEND_SEND_URL || ((whatsappBaseUrl.endsWith("/") ? whatsappBaseUrl.slice(0, -1) : whatsappBaseUrl) + "/send-message");
  if (whatsappToken) {
    jobs.push(postJson(whatsappUrl, whatsappToken, {
      recipients: [recipient],
      type: "text",
      text: String(message).slice(0, 4000)
    }).then(() => ({ channel: "whatsapp", ok: true })));
  }

  if (!jobs.length) return { skipped: true, reason: "no_provider_credentials_configured" };
  const settled = await Promise.allSettled(jobs);
  const results = settled.map((item, index) => {
    if (item.status === "fulfilled") return item.value;
    const channel = jobs.length === 2 ? (index === 0 ? "sms" : "whatsapp") : (smsToken && smsSender ? "sms" : "whatsapp");
    console.error(`[notifications] ${channel} delivery failed: ${item.reason?.message || "provider error"}`);
    return { channel, ok: false };
  });
  return { recipient, results };
}

export async function sendSchoolNotifications(phones, message) {
  const unique = [...new Set((phones || []).map(normalizeKenyanPhone).filter(Boolean))];
  const results = [];
  // Sequential sends avoid bursts against low-volume school messaging plans.
  for (const phone of unique) results.push(await sendSchoolNotification(phone, message));
  return { recipients: unique.length, results };
}
