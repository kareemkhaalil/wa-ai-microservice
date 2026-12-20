import assert from 'node:assert/strict';
import {
  addKbItem,
  createTicket,
  deleteKbItem,
  findOpenTicketByAdminMsg,
  getDueReminders,
  getSettings,
  markReminderDone,
  markTicketAnswered,
  saveSettings,
  scheduleReminder,
  searchKb,
  setTicketAdminMsgId,
} from './db.js';

// 1. Settings round-trip
saveSettings({ tenant_name: 'SelfCheck Tenant' });
assert.equal(getSettings().tenant_name, 'SelfCheck Tenant');

// 2. KB RAG add -> search -> delete
const kbId = addKbItem({
  category: 'test',
  question: 'ما هي مواعيد عمل العيادة؟',
  answer: 'من 10 صباحاً حتى 10 مساءً يومياً.',
  keywords: 'مواعيد عمل عيادة فتح',
});
const hits = searchKb('مواعيد العيادة');
assert.ok(hits.some((h) => h.id === kbId), 'KB search should find inserted item');
deleteKbItem(kbId);

// 3. Ticket escalation & reply lifecycle
const tId = createTicket({
  customerJid: '201000000000@s.whatsapp.net',
  customerPhone: '201000000000',
  customerName: 'عميل اختبار',
  question: 'هل يوجد توصيل؟',
});
setTicketAdminMsgId(tId, 'MSG_ADMIN_TEST_1');
const openTkt = findOpenTicketByAdminMsg('MSG_ADMIN_TEST_1');
assert.equal(openTkt?.id, tId);
markTicketAnswered({ id: tId, adminReply: 'نعم خلال 24 ساعة', polishedReply: 'نعم بالتأكيد خلال 24 ساعة!', savedToKb: false });
assert.equal(findOpenTicketByAdminMsg('MSG_ADMIN_TEST_1'), null);

// 4. Deterministic reminder scheduling
const remId = scheduleReminder({
  target: '201000000000',
  message: 'تذكير موعدك بعد ساعة',
  sendAtMs: Date.now() - 1000,
  dedupKey: `selfcheck:${Date.now()}`,
});
assert.ok(getDueReminders().some((r) => r.id === remId));
markReminderDone(remId, true);

console.log('ALL SELF-CHECKS PASSED ✓');
