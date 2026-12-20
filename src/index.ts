#!/usr/bin/env node
import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { NextFunction, Request, Response } from 'express';
import {
  addKbItem,
  deleteKbItem,
  getSettings,
  getTicketById,
  listKb,
  listLogs,
  listReminders,
  listTickets,
  markTicketAnswered,
  saveSettings,
  scheduleReminder,
} from './db.js';
import { extractKbFromTicket, polishAdminReply } from './aiAgent.js';
import { getMcpStatus, initExternalMcp } from './mcpClient.js';
import {
  autoResumeSession,
  disconnectWhatsApp,
  enqueueWhatsAppMessage,
  getWhatsAppStatus,
  initializeWhatsApp,
  sendWhatsAppDirect,
} from './whatsapp.js';
import { startReminderScheduler } from './scheduler.js';

const app = express();
app.use(express.json({ limit: '2mb' }));

const PORT = Number(process.env.PORT || 3900);
const HOST = process.env.HOST || '127.0.0.1';
const API_SECRET = process.env.API_SECRET || 'change_me_to_a_strong_secret';

// Serve standalone Admin Dashboard UI (works both locally and via `npx wa-ai-microservice`)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.resolve(__dirname, '..', 'public')));

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    whatsapp: getWhatsAppStatus().status,
    mcp: getMcpStatus(),
  });
});

function requireApiSecret(req: Request, res: Response, next: NextFunction): void {
  const key = req.header('x-api-key') || req.header('x-bot-secret') || '';
  if (key !== API_SECRET) {
    res.status(401).json({ error: 'Unauthorized: invalid x-api-key' });
    return;
  }
  next();
}

const api = express.Router();
api.use(requireApiSecret);

api.get('/status', (_req, res) => {
  const s = getSettings();
  const tickets = listTickets(50);
  const kb = listKb(false);
  res.json({
    tenantName: s.tenant_name,
    whatsapp: getWhatsAppStatus(),
    mcp: getMcpStatus(),
    hasGeminiKey: Boolean(s.gemini_api_key.trim()),
    aiEnabled: s.ai_enabled === '1',
    openTickets: tickets.filter((t) => t.status === 'open').length,
    kbCount: kb.length,
  });
});

api.post('/connect', async (req, res) => {
  res.json(await initializeWhatsApp(Boolean(req.body?.forceFresh)));
});

api.post('/disconnect', async (req, res) => {
  await disconnectWhatsApp(Boolean(req.body?.clearAuth));
  res.json(getWhatsAppStatus());
});

// Send immediate or queued WhatsApp message (used by ANY external project!)
api.post('/send', async (req, res) => {
  const target = String(req.body?.phone || req.body?.target || '').trim();
  const message = String(req.body?.message || '').trim();
  const dedupKey = req.body?.dedupKey ? String(req.body.dedupKey) : undefined;
  const queued = Boolean(req.body?.queued);
  if (!target || !message) {
    res.status(400).json({ error: 'phone/target and message are required.' });
    return;
  }
  if (queued) {
    res.json({ ok: true, ...enqueueWhatsAppMessage(target, message, String(req.body?.type || 'API'), dedupKey) });
    return;
  }
  const r = await sendWhatsAppDirect(target, message, String(req.body?.type || 'API'), dedupKey);
  if (!r.ok) {
    res.status(400).json({ error: r.error });
    return;
  }
  res.json({ ok: true, msgId: r.msgId });
});

// Schedule a future deterministic reminder (zero AI cost!)
api.get('/reminders', (_req, res) => {
  res.json(listReminders(50));
});

api.post('/reminders', (req, res) => {
  const target = String(req.body?.phone || req.body?.target || '').trim();
  const message = String(req.body?.message || '').trim();
  const sendAtRaw = req.body?.sendAt; // ISO string or epoch ms
  const sendAtMs = typeof sendAtRaw === 'number' ? sendAtRaw : Date.parse(String(sendAtRaw || ''));
  if (!target || !message || !Number.isFinite(sendAtMs)) {
    res.status(400).json({ error: 'phone/target, message, and valid sendAt (ISO or ms) are required.' });
    return;
  }
  const id = scheduleReminder({
    target,
    message,
    sendAtMs,
    dedupKey: req.body?.dedupKey ? String(req.body.dedupKey) : undefined,
  });
  res.json({ ok: true, id });
});

api.get('/settings', (_req, res) => {
  const s = getSettings();
  res.json({
    ...s,
    gemini_api_key_masked: s.gemini_api_key ? `${s.gemini_api_key.slice(0, 6)}...${s.gemini_api_key.slice(-4)}` : '',
    gemini_api_key: '',
  });
});

api.post('/settings', (req, res) => {
  const body = { ...(req.body || {}) } as Record<string, string>;
  if (!body.gemini_api_key || !String(body.gemini_api_key).trim()) delete body.gemini_api_key;
  const updated = saveSettings(body);
  res.json({ ok: true, hasGeminiKey: Boolean(updated.gemini_api_key.trim()) });
});

api.get('/kb', (_req, res) => res.json(listKb(false)));
api.post('/kb', (req, res) => {
  const question = String(req.body?.question || '').trim();
  const answer = String(req.body?.answer || '').trim();
  if (!question || !answer) {
    res.status(400).json({ error: 'question and answer are required.' });
    return;
  }
  const id = addKbItem({
    category: String(req.body?.category || 'general'),
    question,
    answer,
    keywords: String(req.body?.keywords || ''),
    source: String(req.body?.source || 'manual'),
  });
  res.json({ ok: true, id });
});
api.delete('/kb/:id', (req, res) => {
  deleteKbItem(Number(req.params.id));
  res.json({ ok: true });
});

api.get('/tickets', (_req, res) => res.json(listTickets(50)));
api.post('/tickets/:id/reply', async (req, res) => {
  const id = Number(req.params.id);
  const reply = String(req.body?.reply || '').trim();
  const saveToKb = Boolean(req.body?.saveToKb) || reply.includes('#حفظ');
  if (!reply) {
    res.status(400).json({ error: 'reply is required.' });
    return;
  }
  const ticket = getTicketById(id);
  if (!ticket) {
    res.status(404).json({ error: 'Ticket not found.' });
    return;
  }
  const polished = await polishAdminReply({
    question: ticket.question,
    rawAdminReply: reply,
    customerName: ticket.customer_name,
  });
  const sent = await sendWhatsAppDirect(ticket.customer_jid, polished, 'TICKET_REPLY');
  if (!sent.ok) {
    res.status(400).json({ error: sent.error });
    return;
  }
  if (saveToKb) {
    const kb = await extractKbFromTicket(ticket.question, reply);
    addKbItem({ ...kb, source: 'admin_reply' });
  }
  markTicketAnswered({ id, adminReply: reply, polishedReply: polished, savedToKb: saveToKb });
  res.json({ ok: true, polished });
});

api.get('/logs', (_req, res) => res.json(listLogs(50)));

app.use('/api', api);

await initExternalMcp();
app.listen(PORT, HOST, () => {
  console.log(`[WA-AI-Microservice] Running on http://${HOST}:${PORT}`);
  autoResumeSession();
  startReminderScheduler();
});
