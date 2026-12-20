# WA-AI Microservice

> **Part of the Manzoma Microservices Suite** — modular, production-ready open-source building blocks crafted by **Manzoma Studio**.

**Plug-and-play WhatsApp + Gemini AI + Self-Learning RAG + Admin Escalation + Generic MCP Client Microservice.**

A lightweight, single-binary-feel Node.js microservice you can drop next to **any** project (ERP, Clinic, Academy, E-Commerce, SaaS) to get an intelligent WhatsApp assistant, deterministic reminders, and live tool-calling — with **zero external database required** (uses Node's built-in `node:sqlite`).

> **Using an AI coding assistant?** Point it to [`llms.txt`](./llms.txt) for an instant architecture map and integration recipes.

---

## Architecture

```mermaid
flowchart LR
  User["WhatsApp User\n(Text / Voice Note)"] <--> WA["Baileys v7 Engine\n(QR, Anti-Ban Queue, @lid)"]
  WA --> HT{"Human Takeover\n(Muted 2h?)"}
  HT -- "No" --> AI["Gemini AI Agent\n(gemini-3.5-flash-lite)"]
  AI <--> KB["SQLite RAG\n(search_kb)"]
  AI <--> MCP["Any External MCP Server\n(Your Project Tools)"]
  AI -- "Unknown / Needs Decision" --> ESC["Escalate Ticket\nto Admin WhatsApp"]
  ESC -- "Admin Reply (+ #حفظ)" --> POL["Gemini Polish &\nAuto-Save to RAG"]
  POL --> WA
  APP["Your App / Backend"] -- "REST API (x-api-key)" --> API["Express API\n/api/send · /api/reminders · /api/kb"]
  API --> WA
```

---

## Key Features

- **Built-in WhatsApp (`Baileys v7`):** QR Code pairing, safe Anti-Ban send queue (3–6s random pacing), deduplication (`dedupKey`), `@lid` support, and **Voice Notes** understanding.
- **Human Takeover (Auto-Mute):** When a human replies directly from the phone, the bot automatically mutes itself in that chat for 2 hours (configurable).
- **Gemini AI + Lightweight RAG:** Editable Knowledge Base stored in SQLite (`node:sqlite`, zero MySQL/Redis/Vector-DB overhead).
- **Admin Escalation & Self-Learning (`#حفظ`):**
  1. When a question isn't in the KB, the bot opens a ticket and forwards it to Admin on WhatsApp.
  2. Admin simply hits **Reply** on WhatsApp with a quick raw answer.
  3. Gemini polishes the reply into a polite message and delivers it to the customer.
  4. Adding **`#حفظ`** automatically extracts a generalized Q&A card and saves it to the RAG KB for future customers!
- **Zero-AI-Cost Reminders:** Schedule exact future WhatsApp reminders via `POST /api/reminders` (processed deterministically without spending AI tokens).
- **Generic MCP Client:** Point `MCP_SERVER_COMMAND` + `MCP_SERVER_ARGS` to any `stdio` MCP Server and Gemini automatically discovers and calls your project's tools.
- **Built-in Admin Dashboard:** Ready-to-use UI at `http://localhost:3900/` to scan QR, manage `Gemini API Key`, answer tickets, and edit the Knowledge Base.

---

## Quick Start

### Option 1: Local (Node.js 22.5+ or 24+)
```bash
git clone https://github.com/kareemkhaalil/wa-ai-microservice.git
cd wa-ai-microservice
cp .env.example .env
# Edit .env and set a strong API_SECRET
npm install
npm run build
npm test        # Runs built-in SQLite, RAG, ticket & reminder self-checks
npm start       # Opens Admin UI on http://127.0.0.1:3900
```

### Option 2: Docker
```bash
docker build -t wa-ai-microservice .
docker run -d \
  --name wa-ai-hub \
  -p 3900:3900 \
  -e API_SECRET="your_strong_secret" \
  -e TENANT_NAME="My Business" \
  -v wa_ai_data:/app/data \
  wa-ai-microservice
```

Open `http://localhost:3900`, enter your `API_SECRET`, add your `Gemini API Key` in Settings, and scan the WhatsApp QR Code.

---

## Real-World Use Cases

| Domain | How to Use WA-AI Microservice |
|---|---|
| **Medical Clinics & Labs** | Load clinic hours, doctor schedules & pricing into RAG. Schedule appointment reminders via `POST /api/reminders` (zero AI cost). Escalate medical questions to the clinic manager. |
| **E-Commerce & ERP** | Connect your store's MCP server so Gemini checks live stock, order status, or invoices. Send order/delivery notifications via `POST /api/send` with `dedupKey`. |
| **Academies & EdTech** | Answer parent FAQs automatically (Arabic text + voice notes), schedule class reminders, and escalate custom requests to coordinators with `#حفظ` self-learning. |
| **SaaS & Customer Support** | Drop it in front of your support number. Common questions are answered from RAG; edge cases become tickets answered right from WhatsApp. |

---

## REST API Examples

Pass your secret in the `x-api-key: <API_SECRET>` header on all `/api/*` endpoints.

### 1. Send a WhatsApp Message (Immediate or Queued)
```bash
curl -X POST http://127.0.0.1:3900/api/send \
  -H "Content-Type: application/json" \
  -H "x-api-key: your_strong_secret" \
  -d '{
    "phone": "01012345678",
    "message": "Your order #1042 has been shipped!",
    "queued": true,
    "dedupKey": "order:1042:shipped"
  }'
```

### 2. Schedule a Future Reminder (Zero AI Cost)
```javascript
await fetch('http://127.0.0.1:3900/api/reminders', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-api-key': process.env.WA_API_SECRET,
  },
  body: JSON.stringify({
    phone: '01012345678',
    message: 'Reminder: Your appointment is tomorrow at 5:00 PM.',
    sendAt: '2026-12-25T15:00:00+02:00',
    dedupKey: 'apt:501',
  }),
});
```

### 3. Add a Knowledge Base (RAG) Entry
```python
import requests

requests.post(
    "http://127.0.0.1:3900/api/kb",
    headers={"x-api-key": "your_strong_secret"},
    json={
        "category": "pricing",
        "question": "What are your working hours?",
        "answer": "Daily from 10:00 AM to 10:00 PM.",
        "keywords": "hours open schedule time",
    },
)
```

### 4. Connect Any External MCP Server
Add these two lines to `.env` and restart:
```env
MCP_SERVER_COMMAND=node
MCP_SERVER_ARGS=/absolute/path/to/your-project/dist/mcpServer.js
```
All tools exposed by your MCP server are automatically prefixed (`mcp__<tool>`) and made available to Gemini during WhatsApp conversations.

---

## API Endpoints Summary

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Public health check (WhatsApp & MCP status) |
| `GET` | `/api/status` | Full hub status, open tickets count, KB count |
| `POST` | `/api/connect` | Initialize WhatsApp & generate QR code |
| `POST` | `/api/disconnect` | Disconnect (`{ "clearAuth": true }` to reset session) |
| `POST` | `/api/send` | Send immediate or Anti-Ban queued message |
| `GET/POST` | `/api/reminders` | List or schedule deterministic future reminders |
| `GET/POST` | `/api/settings` | Read (masked key) or update runtime settings |
| `GET/POST/DELETE` | `/api/kb` | Manage RAG Knowledge Base entries |
| `GET` | `/api/tickets` | List escalated support tickets |
| `POST` | `/api/tickets/:id/reply` | Reply to a ticket (with optional `saveToKb: true`) |
| `GET` | `/api/logs` | Recent inbound/outbound message logs |

---

## Production & Security Notes

- Always set a strong random `API_SECRET` in `.env` and keep `HOST=127.0.0.1` behind a reverse proxy (Nginx/Caddy) with HTTPS if exposed.
- Never commit `.env` or the `data/` directory (contains `hub.db` and `whatsapp-session/`).
- WhatsApp Web (`Baileys`) is an unofficial client; always use `queued: true` for bulk messages and respect WhatsApp's anti-spam policies.

---

## About Manzoma Microservices

**Manzoma Studio** builds focused, zero-bloat, open-source microservices designed to drop cleanly into any modern stack (ERP, clinics, academies, e-commerce, and SaaS) without heavy infrastructure lock-in.

- **Philosophy:** Small surface area, embedded storage where practical, standard REST + MCP interfaces, and real-world production ergonomics.
- **First in the suite:** `wa-ai-microservice` (WhatsApp + Gemini AI + RAG + Escalation + MCP).

---

## Contributing & Support

If this microservice saved you time, please consider giving the repository a **Star** on GitHub and sharing your use case or feedback in **Issues / Discussions**! Pull requests are welcome.

Crafted by **Manzoma Studio** · Licensed under the [MIT License](./LICENSE).
