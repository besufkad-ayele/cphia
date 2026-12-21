// Sends the text an admin wrote. Up to 100 emails go in one provider call, and calls are
// spaced out to stay under the provider's per-second limit.

export type NoticeEmail = { to: string; subject: string; text: string };
export type NoticeResult = 'sent' | 'failed';

const BATCH = 100;
const GAP_MS = 600;

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function noticeEmailConfigured() {
  const from = process.env.EMAIL_FROM?.trim() ?? '';
  return Boolean(process.env.RESEND_API_KEY?.trim()) && Boolean(from) && !from.includes('yourdomain.com');
}

export function noticeHtml(subject: string, text: string) {
  const body = escapeHtml(text).replace(/\r?\n/g, '<br>');
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f4f7f6;font-family:Arial,sans-serif;color:#122623;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
      <tr><td align="center">
        <table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #d7e3e0;">
          <tr><td style="background:#0A3F3A;color:#ffffff;padding:20px 24px;">
            <p style="margin:0;font-size:12px;letter-spacing:0.16em;font-weight:700;">CPHIA 2026</p>
            <p style="margin:6px 0 0;font-size:18px;">${escapeHtml(subject)}</p>
          </td></tr>
          <tr><td style="padding:24px;font-size:15px;line-height:1.55;">${body}</td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}

/**
 * Sends every email and returns one result per input, in the same order.
 * `key` makes a retried call safe: the provider sends each batch only once.
 */
export async function sendNoticeEmails(
  emails: NoticeEmail[],
  key: string,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<NoticeResult[]> {
  const results: NoticeResult[] = emails.map(() => 'failed');
  if (!noticeEmailConfigured()) return results;
  const from = process.env.EMAIL_FROM!.trim();
  for (let start = 0; start < emails.length; start += BATCH) {
    if (start) await wait(GAP_MS);
    const batch = emails.slice(start, start + BATCH);
    try {
      const response = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + process.env.RESEND_API_KEY!.trim(),
          'Content-Type': 'application/json',
          'Idempotency-Key': key + '-' + start / BATCH,
        },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify(
          batch.map((e) => ({
            from,
            to: [e.to],
            subject: e.subject,
            text: e.text,
            html: noticeHtml(e.subject, e.text),
          })),
        ),
      });
      if (response.ok) batch.forEach((_, i) => (results[start + i] = 'sent'));
    } catch {
      // The batch stays failed. Nothing is retried automatically.
    }
  }
  return results;
}
