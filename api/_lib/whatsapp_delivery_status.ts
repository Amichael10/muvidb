import { whatsappRetryAt } from './whatsapp_retry_policy.js';
import { supabase } from './supabase.js';

async function updateAlertTableDeliveryStatus(
  table: 'whatsapp_movie_alert_log' | 'whatsapp_casting_alert_log',
  status: any,
  previous: string[],
  errors: string,
  failureCode: any,
): Promise<boolean> {
  const { data: existing, error: readError } = await supabase
    .from(table)
    .select('attempts,created_at')
    .eq('message_id', status.id)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!existing) return false;

  const { error } = await supabase
    .from(table)
    .update({
      status: status.status,
      ...(status.status === 'failed'
        ? {
            error_code: failureCode || null,
            next_retry_at: whatsappRetryAt(failureCode, existing?.attempts || 1, Date.now(), existing?.created_at),
          }
        : { next_retry_at: null }),
      error_message: status.status === 'failed' ? errors || 'Meta reported failed delivery' : null,
    })
    .eq('message_id', status.id)
    .in('status', previous);
  if (error) throw new Error(`Cannot save WhatsApp delivery status: ${error.message}`);
  return true;
}

export async function recordWhatsAppDeliveryStatuses(body: any) {
  for (const entry of body?.entry || []) {
    for (const change of entry?.changes || []) {
      for (const status of change?.value?.statuses || []) {
        if (!status.id || !['sent', 'delivered', 'read', 'failed'].includes(status.status)) continue;
        const errors = (status.errors || []).map((error: any) =>
          `${error.code}: ${error.error_data?.details || error.message || error.title || 'Delivery failed'}`
        ).join('; ');
        // Delivery confirmations outrank out-of-order sent events.
        const previous = status.status === 'sent' ? ['sent']
          : status.status === 'delivered' ? ['sent', 'delivered']
          : status.status === 'failed' ? ['sent', 'failed'] : ['sent', 'delivered', 'read'];
        const failureCode = status.errors?.[0]?.code;

        const updatedMovie = await updateAlertTableDeliveryStatus(
          'whatsapp_movie_alert_log',
          status,
          previous,
          errors,
          failureCode,
        );
        if (!updatedMovie) {
          await updateAlertTableDeliveryStatus(
            'whatsapp_casting_alert_log',
            status,
            previous,
            errors,
            failureCode,
          );
        }
        if (status.status === 'failed') console.error('[WhatsApp delivery failed]', status.id, errors);
      }
    }
  }
}
