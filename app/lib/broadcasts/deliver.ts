import { sendNoticeEmails } from '@/app/lib/email/notice';
import { chunks } from '@/app/lib/supabase/read-all';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

/** Sends the broadcast and records sent or failed on each recipient row. */
export async function deliverBroadcast(
  broadcastId: string,
  emails: Array<{ id: string; to: string; subject: string; text: string }>,
) {
  const supabase = getSupabaseAdmin();
  const results = await sendNoticeEmails(emails, 'broadcast-' + broadcastId);
  for (const status of ['sent', 'failed'] as const) {
    const ids = emails.filter((_, i) => results[i] === status).map((e) => e.id);
    for (const part of chunks(ids, 100)) {
      const { error } = await supabase
        .from('ops_broadcast_recipients')
        .update({ status, error: status === 'sent' ? '' : 'send_failed' })
        .in('id', part);
      if (error) console.error('broadcast_status_failed', error.code);
    }
  }
}
