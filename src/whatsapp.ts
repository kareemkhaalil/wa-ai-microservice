import fs from 'node:fs';
import path from 'node:path';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  WAMessage,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import pino from 'pino';
import QRCode from 'qrcode';
import {
  addKbItem,
  findOpenTicketByAdminMsg,
  getSession,
  getSettings,
  insertLog,
  isDedupSent,
  markTicketAnswered,
  muteSession,
} from './db.js';
import { extractKbFromTicket, handleIncomingWithAI, polishAdminReply, registerEscalationSender } from './aiAgent.js';

export type WhatsAppStatus = 'DISCONNECTED' | 'INITIALIZING' | 'QR_READY' | 'CONNECTED' | 'ERROR';

interface QueuedJob {
  id: string;
  target: string;
  message: string;
  type: string;
  dedupKey?: string;
}

const SESSION_DIR = path.resolve(process.cwd(), 'data', 'whatsapp-session');

let sock: ReturnType<typeof makeWASocket> | null = null;
let status: WhatsAppStatus = 'DISCONNECTED';
let qrCodeDataUrl: string | null = null;
let errorMessage: string | null = null;
let deviceInfo: { phone?: string; name?: string } | null = null;
let reconnectAttempts = 0;
let reconnectTimer: NodeJS.Timeout | null = null;
let isConnecting = false;
let totalSent = 0;
let totalFailed = 0;
const queue: QueuedJob[] = [];
let isProcessingQueue = false;
const botSentIds = new Set<string>();

function rememberBotMsgId(id?: string | null) {
  if (!id) return;
  botSentIds.add(id);
  if (botSentIds.size > 500) {
    const first = botSentIds.values().next().value;
    if (first) botSentIds.delete(first);
  }
}

export function normPhone(raw: string): string {
  const cc = getSettings().default_country_code || '20';
  const arabic = raw
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776));
  let d = arabic.replace(/[^\d]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0') && d.length >= 10) d = `${cc}${d.slice(1)}`;
  return d;
}

function phonesMatch(a: string, b: string): boolean {
  const na = normPhone(a);
  const nb = normPhone(b);
  return Boolean(na && nb && (na === nb || na.slice(-10) === nb.slice(-10)));
}

export function toJid(target: string): string | null {
  const t = target.trim();
  if (!t) return null;
  if (t.includes('@g.us') || t.includes('@s.whatsapp.net') || t.includes('@lid')) return t;
  const digits = normPhone(t);
  return digits.length >= 10 ? `${digits}@s.whatsapp.net` : null;
}

export function getWhatsAppStatus() {
  return {
    status,
    qrCode: qrCodeDataUrl,
    errorMessage,
    deviceInfo,
    stats: { totalSent, totalFailed, queueLength: queue.length },
  };
}

export async function disconnectWhatsApp(clearAuth = false): Promise<void> {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  reconnectAttempts = 0;
  isConnecting = false;

  if (sock) {
    try {
      if (clearAuth) await sock.logout().catch(() => null);
      else sock.end(undefined);
    } catch {
      // ignore
    }
    sock = null;
  }
  qrCodeDataUrl = null;
  deviceInfo = null;
  errorMessage = null;
  status = 'DISCONNECTED';

  if (clearAuth && fs.existsSync(SESSION_DIR)) {
    fs.rmSync(SESSION_DIR, { recursive: true, force: true });
  }
}

export async function sendWhatsAppDirect(
  target: string,
  message: string,
  type = 'CUSTOM',
  dedupKey?: string
): Promise<{ ok: boolean; msgId?: string | null; error?: string }> {
  const jid = toJid(target);
  if (!jid) return { ok: false, error: 'رقم أو معرف واتساب غير صالح.' };
  if (!sock || status !== 'CONNECTED') return { ok: false, error: 'الواتساب غير متصل حالياً.' };
  if (dedupKey && isDedupSent(dedupKey)) return { ok: true, msgId: null };

  try {
    const sent = await sock.sendMessage(jid, { text: message });
    const msgId = sent?.key?.id || null;
    rememberBotMsgId(msgId);
    totalSent++;
    insertLog({ direction: 'out', phone: jid.split('@')[0], type, message, dedupKey, status: 'SUCCESS' });
    return { ok: true, msgId };
  } catch (err) {
    totalFailed++;
    const msg = (err as Error).message || 'send_failed';
    insertLog({ direction: 'out', phone: jid.split('@')[0], type, message, status: 'FAILED', errorMsg: msg });
    return { ok: false, error: msg };
  }
}

export function enqueueWhatsAppMessage(target: string, message: string, type = 'REMINDER', dedupKey?: string) {
  if (dedupKey && queue.some((j) => j.dedupKey === dedupKey)) {
    return { queued: false, queueLength: queue.length };
  }
  queue.push({ id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, target, message, type, dedupKey });
  void processQueue();
  return { queued: true, queueLength: queue.length };
}

async function processQueue(): Promise<void> {
  if (isProcessingQueue || !sock || status !== 'CONNECTED') return;
  isProcessingQueue = true;
  try {
    while (queue.length > 0 && sock && status === 'CONNECTED') {
      const job = queue.shift()!;
      await sendWhatsAppDirect(job.target, job.message, job.type, job.dedupKey);
      await new Promise((r) => setTimeout(r, 3000 + Math.floor(Math.random() * 3000)));
    }
  } finally {
    isProcessingQueue = false;
  }
}

function extractText(msg: WAMessage): string {
  const m = msg.message;
  if (!m) return '';
  return (m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption || m.videoMessage?.caption || '').trim();
}

async function onIncomingMessage(msg: WAMessage): Promise<void> {
  const remoteJid = msg.key.remoteJid || '';
  if (!remoteJid || remoteJid === 'status@broadcast' || remoteJid.endsWith('@newsletter') || remoteJid.endsWith('@broadcast')) {
    return;
  }
  const msgId = msg.key.id || '';
  const altJid = String((msg.key as unknown as { remoteJidAlt?: string }).remoteJidAlt || '');
  const altPart = String((msg.key as unknown as { participantAlt?: string }).participantAlt || '');

  // Human Takeover: mute bot if a human replies from the phone
  if (msg.key.fromMe) {
    if (botSentIds.has(msgId)) return;
    if (remoteJid.endsWith('@s.whatsapp.net') || remoteJid.endsWith('@lid')) {
      const phone = normPhone((altJid || remoteJid).split('@')[0]);
      if (phone) muteSession(phone, Number(getSettings().human_mute_minutes) || 120);
    }
    return;
  }

  const text = extractText(msg);
  const isAudio = Boolean(msg.message?.audioMessage);
  if (!text && !isAudio) return;

  const isGroup = remoteJid.endsWith('@g.us');
  const senderJid = isGroup ? altPart || msg.key.participant || '' : altJid || remoteJid;
  const senderPhone = normPhone(senderJid.split('@')[0]);

  const cfg = getSettings();
  const adminPhones = (cfg.admin_phones || '').split(/[,\s;]+/).map(normPhone).filter(Boolean);
  const isAdmin = adminPhones.some((ap) => phonesMatch(ap, senderPhone));
  const isAdminGroup = Boolean(cfg.admin_group_jid && remoteJid === cfg.admin_group_jid.trim());

  // Admin Reply to an escalation ticket
  const quotedId = msg.message?.extendedTextMessage?.contextInfo?.stanzaId || '';
  if (quotedId && (isAdmin || isAdminGroup) && text) {
    const ticket = findOpenTicketByAdminMsg(quotedId);
    if (ticket) {
      const saveKb = text.includes('#حفظ');
      const polished = await polishAdminReply({
        question: ticket.question,
        rawAdminReply: text,
        customerName: ticket.customer_name,
      });
      const res = await sendWhatsAppDirect(ticket.customer_jid, polished, 'TICKET_REPLY');
      if (res.ok) {
        let kbNote = '';
        if (saveKb) {
          const kb = await extractKbFromTicket(ticket.question, text);
          const kbId = addKbItem({ ...kb, source: 'admin_reply' });
          kbNote = `\n🧠 تم حفظ المعلومة في قاعدة المعرفة (#${kbId}).`;
        }
        markTicketAnswered({ id: ticket.id, adminReply: text, polishedReply: polished, savedToKb: saveKb });
        await sendWhatsAppDirect(remoteJid, `✅ تم تنسيق وإرسال الرد للعميل (تذكرة #${ticket.id}).${kbNote}`, 'SYSTEM');
      } else {
        await sendWhatsAppDirect(remoteJid, `⚠️ تعذّر إرسال الرد (تذكرة #${ticket.id}): ${res.error}`, 'SYSTEM');
      }
      return;
    }
  }

  if (isGroup || !senderPhone) return;

  insertLog({ direction: 'in', phone: senderPhone, type: isAudio ? 'VOICE_IN' : 'CHAT_IN', message: text || '[Voice Note]' });

  const sess = getSession(senderPhone);
  if (sess.mutedUntil && sess.mutedUntil > Date.now()) return;

  let audioBase64: string | undefined;
  let audioMime: string | undefined;
  if (isAudio && sock) {
    try {
      const buf = (await downloadMediaMessage(msg, 'buffer', {})) as Buffer;
      audioBase64 = buf.toString('base64');
      audioMime = msg.message?.audioMessage?.mimetype || 'audio/ogg';
    } catch {
      // ignore
    }
  }

  const reply = await handleIncomingWithAI({
    phone: senderPhone,
    jid: remoteJid,
    name: msg.pushName || 'عميل',
    text,
    audioBase64,
    audioMime,
  });

  if (reply) await sendWhatsAppDirect(remoteJid, reply, 'AI_REPLY');
}

export async function initializeWhatsApp(forceFresh = false) {
  if (forceFresh) await disconnectWhatsApp(true);
  if (isConnecting || status === 'CONNECTED') return getWhatsAppStatus();

  isConnecting = true;
  status = 'INITIALIZING';
  errorMessage = null;
  qrCodeDataUrl = null;

  try {
    fs.mkdirSync(SESSION_DIR, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);
    const { version } = await fetchLatestBaileysVersion().catch(() => ({
      version: [2, 3000, 1015901307] as [number, number, number],
    }));

    const nextSock = makeWASocket({
      version,
      auth: state,
      logger: pino({ level: 'silent' }) as never,
      browser: Browsers.ubuntu('WAAIHub'),
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });

    sock = nextSock;
    nextSock.ev.on('creds.update', saveCreds);

    nextSock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
      if (qr) {
        qrCodeDataUrl = await QRCode.toDataURL(qr, { width: 280, margin: 2 }).catch(() => null);
        status = 'QR_READY';
      }
      if (connection === 'open') {
        isConnecting = false;
        reconnectAttempts = 0;
        status = 'CONNECTED';
        qrCodeDataUrl = null;
        errorMessage = null;
        const rawId = nextSock.user?.id || '';
        deviceInfo = { phone: rawId.split(':')[0] || rawId.split('@')[0] || '', name: nextSock.user?.name || '' };
        console.log('[WA-AI-Hub] Connected:', deviceInfo.phone);
        void processQueue();
      }
      if (connection === 'close') {
        isConnecting = false;
        const code = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode;
        status = 'DISCONNECTED';
        qrCodeDataUrl = null;
        deviceInfo = null;
        if (code !== DisconnectReason.loggedOut && reconnectAttempts < 8) {
          reconnectAttempts++;
          reconnectTimer = setTimeout(() => void initializeWhatsApp(false), Math.min(30_000, 3000 * reconnectAttempts));
        } else if (code === DisconnectReason.loggedOut) {
          errorMessage = 'تم تسجيل الخروج من واتساب — امسح QR من جديد.';
          if (fs.existsSync(SESSION_DIR)) fs.rmSync(SESSION_DIR, { recursive: true, force: true });
        }
      }
    });

    nextSock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const m of messages) {
        try {
          await onIncomingMessage(m);
        } catch (err) {
          console.error('[WA-AI-Hub] incoming error:', err);
        }
      }
    });

    registerEscalationSender(async (target, text) => {
      const r = await sendWhatsAppDirect(target, text, 'TICKET_ADMIN');
      return r.msgId || null;
    });

    return getWhatsAppStatus();
  } catch (err) {
    isConnecting = false;
    status = 'ERROR';
    errorMessage = (err as Error).message;
    return getWhatsAppStatus();
  }
}

export function autoResumeSession(): void {
  if (fs.existsSync(path.join(SESSION_DIR, 'creds.json'))) {
    void initializeWhatsApp(false);
  }
}
