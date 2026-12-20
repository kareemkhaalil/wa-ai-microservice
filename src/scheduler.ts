import { getDueReminders, markReminderDone } from './db.js';
import { getWhatsAppStatus, sendWhatsAppDirect } from './whatsapp.js';

let timer: NodeJS.Timeout | null = null;
let running = false;

export async function processDueReminders(): Promise<number> {
  if (running || getWhatsAppStatus().status !== 'CONNECTED') return 0;
  running = true;
  let processed = 0;
  try {
    const due = getDueReminders(Date.now());
    for (const r of due) {
      const res = await sendWhatsAppDirect(r.target, r.message, 'REMINDER', r.dedup_key || undefined);
      markReminderDone(r.id, res.ok, res.error);
      processed++;
      await new Promise((ok) => setTimeout(ok, 3000));
    }
  } finally {
    running = false;
  }
  return processed;
}

export function startReminderScheduler(): void {
  if (timer) return;
  timer = setInterval(() => {
    void processDueReminders().catch((e) => console.error('[Reminders] error:', e));
  }, 30_000);
}
