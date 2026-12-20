import { Content, FunctionDeclaration, GoogleGenAI, Part, Type } from '@google/genai';
import {
  createTicket,
  getSession,
  getSettings,
  saveSessionHistory,
  searchKb,
  setTicketAdminMsgId,
} from './db.js';
import { callExternalMcpTool, getExternalGeminiDeclarations } from './mcpClient.js';

export type EscalationSender = (target: string, text: string) => Promise<string | null>;
let escalationSender: EscalationSender | null = null;
export function registerEscalationSender(fn: EscalationSender): void {
  escalationSender = fn;
}

const BUILTIN_TOOLS: FunctionDeclaration[] = [
  {
    name: 'search_kb',
    description: 'Search the verified Knowledge Base (RAG) for answers, policies, pricing, hours, and FAQs.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Search query in Arabic or English' },
      },
      required: ['query'],
    },
  },
  {
    name: 'escalate_to_admin',
    description: 'Forward a question or request to Admin on WhatsApp when the answer is not in the KB or requires an admin decision.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        question: { type: Type.STRING, description: 'Clear summary of the customer question or request' },
      },
      required: ['question'],
    },
  },
];

async function executeBuiltinOrMcpTool(
  ctx: { phone: string; jid: string; name: string },
  toolName: string,
  args: Record<string, unknown>
): Promise<Record<string, unknown>> {
  if (toolName === 'search_kb') {
    const items = searchKb(String(args.query || ''), 5);
    return {
      found: items.length,
      results: items.map((i) => ({ id: i.id, category: i.category, question: i.question, answer: i.answer })),
    };
  }

  if (toolName === 'escalate_to_admin') {
    const question = String(args.question || '').trim();
    const ticketId = createTicket({
      customerJid: ctx.jid,
      customerPhone: ctx.phone,
      customerName: ctx.name,
      question,
    });
    const cfg = getSettings();
    const target = cfg.admin_group_jid.trim() || (cfg.admin_phones.split(/[,\s;]+/).filter(Boolean)[0] || '');
    if (target && escalationSender) {
      const msg =
        `📩 *تذكرة #${ticketId}* | ${ctx.name || 'عميل'} (${ctx.phone})\n` +
        `*السؤال:* ${question}\n` +
        `────────────────────\n` +
        `↩️ اعمل *Reply* على الرسالة دي بردك وهوصّله للعميل منسّق فوراً.\n` +
        `💡 أضف *#حفظ* في آخر الرد لو عاوز البوت يتعلّم الإجابة دي للمستقبل.`;
      const sentId = await escalationSender(target, msg);
      if (sentId) setTicketAdminMsgId(ticketId, sentId);
    }
    return { ok: true, ticket_id: ticketId, note: 'تم تحويل السؤال للإدارة؛ أبلغ العميل بلطف أن الإدارة سترد قريباً.' };
  }

  if (toolName.startsWith('mcp__')) {
    return callExternalMcpTool(toolName, args, ctx.phone);
  }

  return { error: `Unknown tool: ${toolName}` };
}

export async function handleIncomingWithAI(params: {
  phone: string;
  jid: string;
  name: string;
  text: string;
  audioBase64?: string;
  audioMime?: string;
}): Promise<string | null> {
  const cfg = getSettings();
  if (cfg.ai_enabled !== '1' || !cfg.gemini_api_key.trim()) return null;

  const ai = new GoogleGenAI({ apiKey: cfg.gemini_api_key.trim() });
  const model = cfg.gemini_model.trim() || 'gemini-3.5-flash-lite';
  const session = getSession(params.phone);

  const contents: Content[] = session.history.map((turn) => ({
    role: turn.role,
    parts: [{ text: turn.text }],
  }));

  const userParts: Part[] = [];
  if (params.audioBase64) {
    userParts.push({ inlineData: { mimeType: params.audioMime || 'audio/ogg', data: params.audioBase64 } });
    userParts.push({ text: params.text || 'العميل أرسل رسالة صوتية — استمع لها جيداً ورد عليه.' });
  } else {
    userParts.push({ text: params.text });
  }
  contents.push({ role: 'user', parts: userParts });

  const declarations = [...BUILTIN_TOOLS, ...getExternalGeminiDeclarations()];
  const sysInstruction = `${cfg.system_prompt}\n\nاسم النشاط: ${cfg.tenant_name}\nرقم العميل الحالي: ${params.phone}`;

  let finalReply = '';
  for (let step = 0; step < 4; step++) {
    const resp = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction: sysInstruction,
        tools: [{ functionDeclarations: declarations }],
        temperature: 0.3,
      },
    });

    const calls = resp.functionCalls;
    if (calls && calls.length > 0) {
      const modelParts = resp.candidates?.[0]?.content?.parts || [];
      contents.push({ role: 'model', parts: modelParts });

      const responseParts: Part[] = [];
      for (const fc of calls) {
        const name = fc.name || '';
        const args = (fc.args || {}) as Record<string, unknown>;
        let result: Record<string, unknown>;
        try {
          result = await executeBuiltinOrMcpTool(
            { phone: params.phone, jid: params.jid, name: params.name },
            name,
            args
          );
        } catch (err) {
          result = { error: (err as Error).message };
        }
        responseParts.push({ functionResponse: { name, response: result } });
      }
      contents.push({ role: 'user', parts: responseParts });
      continue;
    }

    finalReply = (resp.text || '').trim();
    break;
  }

  if (finalReply) {
    saveSessionHistory(params.phone, [
      ...session.history,
      { role: 'user', text: params.audioBase64 ? '[رسالة صوتية] ' + params.text : params.text },
      { role: 'model', text: finalReply },
    ]);
  }
  return finalReply || null;
}

export async function polishAdminReply(params: {
  question: string;
  rawAdminReply: string;
  customerName: string;
}): Promise<string> {
  const cleanRaw = params.rawAdminReply.replace(/#حفظ/g, '').trim();
  const cfg = getSettings();
  if (cfg.polish_admin_reply !== '1' || !cfg.gemini_api_key.trim()) return cleanRaw;

  try {
    const ai = new GoogleGenAI({ apiKey: cfg.gemini_api_key.trim() });
    const model = cfg.gemini_model.trim() || 'gemini-3.5-flash-lite';
    const resp = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `أنت منسّق رسائل واتساب لدى ${cfg.tenant_name}.
أعد صياغة رد الإدارة التالي بأسلوب مهذب وودود ومختصر للعميل "${params.customerName || 'حضرتك'}".
التزم حرفياً بكل الأرقام والمواعيد والشروط بدون إضافة أو تغيير أي حقيقة. أرجع النص النهائي فقط.

سؤال العميل: ${params.question}
رد الإدارة الخام: ${cleanRaw}`,
            },
          ],
        },
      ],
      config: { temperature: 0.2 },
    });
    return (resp.text || '').trim() || cleanRaw;
  } catch {
    return cleanRaw;
  }
}

export async function extractKbFromTicket(question: string, rawAdminReply: string) {
  const cleanReply = rawAdminReply.replace(/#حفظ/g, '').trim();
  const fallback = {
    category: 'admin_learned',
    question: question.slice(0, 400),
    answer: cleanReply,
    keywords: question.split(/\s+/).slice(0, 10).join(' '),
  };
  const cfg = getSettings();
  if (!cfg.gemini_api_key.trim()) return fallback;

  try {
    const ai = new GoogleGenAI({ apiKey: cfg.gemini_api_key.trim() });
    const model = cfg.gemini_model.trim() || 'gemini-3.5-flash-lite';
    const resp = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `حوّل السؤال والرد التاليين إلى بطاقة معرفة عامة (بدون أسماء أشخاص). أرجع JSON فقط:
{"category":"policy|pricing|schedule|general","question":"...","answer":"...","keywords":"كلمات مفتاحية"}

السؤال: ${question}
الرد: ${cleanReply}`,
            },
          ],
        },
      ],
      config: { responseMimeType: 'application/json', temperature: 0.1 },
    });
    const parsed = JSON.parse(resp.text || '{}');
    if (parsed.question && parsed.answer) {
      return {
        category: String(parsed.category || 'general'),
        question: String(parsed.question),
        answer: String(parsed.answer),
        keywords: String(parsed.keywords || ''),
      };
    }
    return fallback;
  } catch {
    return fallback;
  }
}
