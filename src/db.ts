import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'hub.db'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS kb (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL DEFAULT 'general',
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  keywords TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_jid TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_name TEXT NOT NULL DEFAULT '',
  question TEXT NOT NULL,
  admin_msg_id TEXT,
  admin_reply TEXT,
  polished_reply TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  saved_to_kb INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  answered_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_tickets_admin_msg ON tickets(admin_msg_id);

CREATE TABLE IF NOT EXISTS sessions (
  phone TEXT PRIMARY KEY,
  history_json TEXT NOT NULL DEFAULT '[]',
  muted_until INTEGER,
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  direction TEXT NOT NULL DEFAULT 'out',
  phone TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'CUSTOM',
  message TEXT NOT NULL,
  dedup_key TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'SUCCESS',
  error_msg TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target TEXT NOT NULL,
  message TEXT NOT NULL,
  send_at INTEGER NOT NULL,
  dedup_key TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending',
  sent_at TEXT,
  error_msg TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_reminders_due ON reminders(status, send_at);
`);

export interface HubSettings {
  tenant_name: string;
  gemini_api_key: string;
  gemini_model: string;
  system_prompt: string;
  admin_phones: string;
  admin_group_jid: string;
  ai_enabled: string;
  polish_admin_reply: string;
  human_mute_minutes: string;
  default_country_code: string;
}

const DEFAULT_SETTINGS: HubSettings = {
  tenant_name: process.env.TENANT_NAME || 'My Business',
  gemini_api_key: '',
  gemini_model: 'gemini-3.5-flash-lite',
  system_prompt:
    'أنت المساعد الذكي الرسمي على واتساب. أجب باللغة العربية بأسلوب ودود ومختصر وواضح. لا تخمّن أي أسعار أو مواعيد؛ اعتمد فقط على قاعدة المعرفة (search_kb) أو الأدوات المتصلة. إذا كان السؤال خارج قاعدة المعرفة أو يحتاج قراراً من الإدارة، استدعِ أداة escalate_to_admin فوراً.',
  admin_phones: '',
  admin_group_jid: '',
  ai_enabled: '1',
  polish_admin_reply: '1',
  human_mute_minutes: '120',
  default_country_code: process.env.DEFAULT_COUNTRY_CODE || '20',
};

const insertSettingStmt = db.prepare(
  "INSERT INTO settings (k, v, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = datetime('now')"
);
const insertDefaultStmt = db.prepare('INSERT OR IGNORE INTO settings (k, v) VALUES (?, ?)');
for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
  insertDefaultStmt.run(k, v);
}

export function getSettings(): HubSettings {
  const rows = db.prepare('SELECT k, v FROM settings').all() as Array<{ k: string; v: string }>;
  const out: Record<string, string> = { ...DEFAULT_SETTINGS };
  for (const r of rows) out[r.k] = r.v;
  return out as unknown as HubSettings;
}

export function saveSettings(patch: Partial<HubSettings>): HubSettings {
  const allowed = new Set(Object.keys(DEFAULT_SETTINGS));
  for (const [k, v] of Object.entries(patch)) {
    if (!allowed.has(k) || v === undefined) continue;
    insertSettingStmt.run(k, String(v));
  }
  return getSettings();
}

export interface KbItem {
  id: number;
  category: string;
  question: string;
  answer: string;
  keywords: string;
  source: string;
  active: number;
  updated_at: string;
}

export function listKb(onlyActive = false): KbItem[] {
  const sql = onlyActive ? 'SELECT * FROM kb WHERE active = 1 ORDER BY id DESC' : 'SELECT * FROM kb ORDER BY id DESC';
  return db.prepare(sql).all() as unknown as KbItem[];
}

export function searchKb(query: string, limit = 5): KbItem[] {
  const items = listKb(true);
  const tokens = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  if (!tokens.length) return items.slice(0, limit);

  return items
    .map((item) => {
      const hay = `${item.question} ${item.keywords} ${item.answer} ${item.category}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 2;
        else if (tok.length >= 4 && hay.includes(tok.slice(0, 4))) score += 1;
      }
      return { item, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.item);
}

export function addKbItem(params: {
  category?: string;
  question: string;
  answer: string;
  keywords?: string;
  source?: string;
}): number {
  const info = db
    .prepare('INSERT INTO kb (category, question, answer, keywords, source, active) VALUES (?, ?, ?, ?, ?, 1)')
    .run(
      (params.category || 'general').slice(0, 40),
      params.question.slice(0, 500),
      params.answer,
      (params.keywords || '').slice(0, 500),
      params.source || 'manual'
    );
  return Number(info.lastInsertRowid);
}

export function deleteKbItem(id: number): void {
  db.prepare('DELETE FROM kb WHERE id = ?').run(id);
}

export interface TicketRow {
  id: number;
  customer_jid: string;
  customer_phone: string;
  customer_name: string;
  question: string;
  admin_msg_id: string | null;
  admin_reply: string | null;
  polished_reply: string | null;
  status: string;
  saved_to_kb: number;
  created_at: string;
  answered_at: string | null;
}

export function createTicket(params: {
  customerJid: string;
  customerPhone: string;
  customerName: string;
  question: string;
}): number {
  const info = db
    .prepare('INSERT INTO tickets (customer_jid, customer_phone, customer_name, question) VALUES (?, ?, ?, ?)')
    .run(params.customerJid, params.customerPhone, params.customerName.slice(0, 120), params.question);
  return Number(info.lastInsertRowid);
}

export function setTicketAdminMsgId(id: number, msgId: string): void {
  db.prepare('UPDATE tickets SET admin_msg_id = ? WHERE id = ?').run(msgId, id);
}

export function findOpenTicketByAdminMsg(msgId: string): TicketRow | null {
  return (
    (db.prepare("SELECT * FROM tickets WHERE admin_msg_id = ? AND status = 'open' LIMIT 1").get(msgId) as unknown as TicketRow) ||
    null
  );
}

export function getTicketById(id: number): TicketRow | null {
  return (db.prepare('SELECT * FROM tickets WHERE id = ? LIMIT 1').get(id) as unknown as TicketRow) || null;
}

export function markTicketAnswered(params: {
  id: number;
  adminReply: string;
  polishedReply: string;
  savedToKb: boolean;
}): void {
  db.prepare(
    "UPDATE tickets SET admin_reply = ?, polished_reply = ?, status = 'answered', saved_to_kb = ?, answered_at = datetime('now') WHERE id = ?"
  ).run(params.adminReply, params.polishedReply, params.savedToKb ? 1 : 0, params.id);
}

export function listTickets(limit = 50): TicketRow[] {
  return db.prepare('SELECT * FROM tickets ORDER BY id DESC LIMIT ?').all(Math.min(Math.max(limit, 1), 200)) as unknown as TicketRow[];
}

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

export function getSession(phone: string): { history: ChatTurn[]; mutedUntil: number | null } {
  const row = db.prepare('SELECT history_json, muted_until FROM sessions WHERE phone = ?').get(phone) as
    | { history_json: string; muted_until: number | null }
    | undefined;
  if (!row) return { history: [], mutedUntil: null };
  let history: ChatTurn[] = [];
  try {
    const p = JSON.parse(row.history_json);
    if (Array.isArray(p)) history = p.slice(-8);
  } catch {
    history = [];
  }
  return { history, mutedUntil: row.muted_until };
}

export function saveSessionHistory(phone: string, history: ChatTurn[]): void {
  db.prepare(
    "INSERT INTO sessions (phone, history_json, last_seen_at) VALUES (?, ?, datetime('now')) ON CONFLICT(phone) DO UPDATE SET history_json = excluded.history_json, last_seen_at = datetime('now')"
  ).run(phone, JSON.stringify(history.slice(-8)));
}

export function muteSession(phone: string, minutes: number): void {
  const until = Date.now() + Math.max(1, minutes) * 60_000;
  db.prepare(
    "INSERT INTO sessions (phone, muted_until, last_seen_at) VALUES (?, ?, datetime('now')) ON CONFLICT(phone) DO UPDATE SET muted_until = excluded.muted_until, last_seen_at = datetime('now')"
  ).run(phone, until);
}

export function isDedupSent(dedupKey: string): boolean {
  return Boolean(db.prepare('SELECT 1 FROM logs WHERE dedup_key = ? LIMIT 1').get(dedupKey));
}

export function insertLog(params: {
  direction: 'in' | 'out';
  phone: string;
  type: string;
  message: string;
  dedupKey?: string | null;
  status?: string;
  errorMsg?: string | null;
}): void {
  db.prepare(
    'INSERT OR IGNORE INTO logs (direction, phone, type, message, dedup_key, status, error_msg) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(
    params.direction,
    params.phone.slice(0, 40),
    params.type.slice(0, 32),
    params.message,
    params.dedupKey || null,
    params.status || 'SUCCESS',
    params.errorMsg ? params.errorMsg.slice(0, 500) : null
  );
}

export function listLogs(limit = 50) {
  return db.prepare('SELECT * FROM logs ORDER BY id DESC LIMIT ?').all(Math.min(Math.max(limit, 1), 200));
}

export interface ReminderRow {
  id: number;
  target: string;
  message: string;
  send_at: number;
  dedup_key: string | null;
  status: string;
  sent_at: string | null;
  error_msg: string | null;
}

export function scheduleReminder(params: {
  target: string;
  message: string;
  sendAtMs: number;
  dedupKey?: string;
}): number {
  const info = db
    .prepare('INSERT OR IGNORE INTO reminders (target, message, send_at, dedup_key) VALUES (?, ?, ?, ?)')
    .run(params.target, params.message, params.sendAtMs, params.dedupKey || null);
  return Number(info.lastInsertRowid);
}

export function getDueReminders(nowMs = Date.now()): ReminderRow[] {
  return db
    .prepare("SELECT * FROM reminders WHERE status = 'pending' AND send_at <= ? ORDER BY send_at ASC LIMIT 30")
    .all(nowMs) as unknown as ReminderRow[];
}

export function markReminderDone(id: number, ok: boolean, errorMsg?: string): void {
  db.prepare(
    "UPDATE reminders SET status = ?, sent_at = datetime('now'), error_msg = ? WHERE id = ?"
  ).run(ok ? 'sent' : 'failed', errorMsg || null, id);
}

export function listReminders(limit = 50): ReminderRow[] {
  return db.prepare('SELECT * FROM reminders ORDER BY id DESC LIMIT ?').all(limit) as unknown as ReminderRow[];
}
