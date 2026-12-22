<div align="center">

<img src="./assets/manzoma-banner.svg" alt="WA-AI Microservice — Manzoma Microservices Suite" width="100%" />

<br /><br />

[![License: MIT](https://img.shields.io/badge/License-MIT-1528F5?style=for-the-badge)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22.5%2B-0B134D?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Gemini AI](https://img.shields.io/badge/Gemini-3.5%20Flash%20Lite-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white)](https://ai.google.dev)
[![MCP Ready](https://img.shields.io/badge/MCP-Client%20Ready-0284C7?style=for-the-badge)](https://modelcontextprotocol.io)
[![GitHub Stars](https://img.shields.io/github/stars/kareemkhaalil/wa-ai-microservice?style=for-the-badge&color=3B82F6)](https://github.com/kareemkhaalil/wa-ai-microservice/stargazers)
[![PRs Welcome](https://img.shields.io/badge/PRs-Welcome-22C55E?style=for-the-badge)](https://github.com/kareemkhaalil/wa-ai-microservice/pulls)

**WhatsApp + Gemini AI + SQLite Keyword Retrieval + Admin Escalation + Generic MCP Microservice**
<br />
*Built with zero external database dependencies by **Manzoma Studio** — ready for any ERP, clinic, academy, e-commerce store, or SaaS.*

<p>
  <a href="#-key-features">Features</a> •
  <a href="#-architecture">Architecture</a> •
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-real-world-use-cases">Use Cases</a> •
  <a href="#-rest-api">REST API</a> •
  <a href="#-contributing">Contributing</a> •
  <a href="./llms.txt">AI Agent Guide (llms.txt)</a>
</p>

</div>

> **Not an official WhatsApp API.** This service talks to WhatsApp through [Baileys](https://github.com/WhiskeySockets/Baileys), an unofficial client library that implements the WhatsApp Web protocol. It is not affiliated with, endorsed by, or supported by WhatsApp or Meta, and connecting this way is against WhatsApp's Terms of Service. WhatsApp can rate-limit, restrict or ban the number you connect. Use it at your own risk, on a number you can afford to lose. If you need a supported integration, use the official WhatsApp Business Platform (Cloud API).

---

## 📸 Visual Preview

### Built-in Admin Dashboard (`http://localhost:3900`)

<p align="center">
  <img src="./assets/wa-ai-dashboard.png" alt="WA-AI Microservice admin dashboard: WhatsApp connection status, settings, open tickets and the RAG knowledge base" width="100%" />
</p>

### WhatsApp flow: escalation and `#حفظ` knowledge capture

<p align="center">
  <img src="./assets/whatsapp-demo.svg" alt="Illustration of the escalation and knowledge capture flow" width="100%" />
</p>

<sub>An illustration of the flow, not a screenshot of a live conversation.</sub>

---

## ✨ Why WA-AI Microservice?

Most WhatsApp AI bots need a heavy stack (Redis + Postgres + a vector DB + a separate worker) just to answer FAQs and send reminders.

**WA-AI Microservice** keeps all of it in one Node.js process, using Node's built-in `node:sqlite`:
- **Connect by QR code** from the built-in Admin Dashboard.
- **Let Gemini answer text and voice notes.** The system prompt restricts it to your knowledge base and the MCP tools you connect.
- **Grounded answers:** when the answer is not in the knowledge base, the bot opens a ticket and forwards it to an admin on WhatsApp. The admin replies from WhatsApp, Gemini tidies the wording, and adding `#حفظ` saves the exchange as a knowledge-base entry.
- **Plug in your own backend tools** through any `stdio` MCP server, configured with two variables in `.env`.

> 🤖 **Using ChatGPT, Claude, Gemini, Cursor, or Antigravity?** Send it [`llms.txt`](./llms.txt) so it immediately understands the full architecture and integrates it into your app.

---

## 🚀 Key Features

<table>
  <tr>
    <td width="50%">
      <h3>💬 WhatsApp Engine</h3>
      Powered by <b>Baileys v7</b>: QR pairing, a serialized send queue that spaces messages 3–6s apart, <code>dedupKey</code> idempotency, <code>@lid</code> support, and <b>voice-note</b> understanding.
    </td>
    <td width="50%">
      <h3>🧠 SQLite Keyword Retrieval (no vector DB)</h3>
      Knowledge base stored in embedded <code>node:sqlite</code> and retrieved by keyword scoring, not embeddings. When an admin replies to an escalated ticket with <code>#حفظ</code>, Gemini turns the exchange into a reusable Q&amp;A entry.
    </td>
  </tr>
  <tr>
    <td width="50%">
      <h3>🙋 Human Takeover Protection</h3>
      When someone replies manually from the linked phone, the bot mutes itself in that chat for 2 hours (<code>human_mute_minutes</code>). Direct chats only: the bot does not answer in groups.
    </td>
    <td width="50%">
      <h3>⏰ Reminders Without AI Cost</h3>
      Schedule future WhatsApp reminders via <code>POST /api/reminders</code>. A 30-second loop picks up due rows from SQLite and sends them without calling Gemini.
    </td>
  </tr>
  <tr>
    <td width="50%">
      <h3>🔌 Generic MCP Client</h3>
      Point <code>MCP_SERVER_COMMAND</code> at any <code>stdio</code> MCP server and Gemini automatically discovers and calls your project's live tools (orders, stock, bookings, CRM).
    </td>
    <td width="50%">
      <h3>🖥️ Built-in Admin Dashboard</h3>
      Open <code>http://localhost:3900</code> to scan the QR code, set the <code>Gemini API Key</code> live, answer open tickets, read logs, and manage the knowledge base.
    </td>
  </tr>
</table>

---

## 🏗️ Architecture

```mermaid
flowchart LR
  User["WhatsApp User\n(Text / Voice Note)"] <--> WA["Baileys v7 Engine\n(QR · Send Queue · @lid)"]
  WA --> HT{"Human Takeover\n(Muted 2h?)"}
  HT -- "No" --> AI["Gemini AI Agent\n(gemini-3.5-flash-lite)"]
  AI <--> KB["SQLite RAG\n(search_kb)"]
  AI <--> MCP["Any External MCP Server\n(Your Project Tools)"]
  AI -- "Needs Admin" --> ESC["Escalate Ticket\nto Admin WhatsApp"]
  ESC -- "Admin Reply (+ #حفظ)" --> POL["Gemini Polish &\nAuto-Save to RAG"]
  POL --> WA
  APP["Your Backend / App"] -- "REST API (x-api-key)" --> API["Express API\n/api/send · /api/reminders · /api/kb"]
  API --> WA
```

### What the send queue actually does

- `POST /api/send` with `queued: true` appends to an **in-memory FIFO**. One message is sent at a time, with a random **3–6 second gap** between sends.
- That queue lives in process memory, so a restart drops anything still waiting in it. Use the direct (non-queued) path, or your own retry, if a message must not be lost.
- `dedupKey` is checked against the SQLite `logs` table (unique index), so the same key is not sent twice, including across restarts.
- A failed send is **not retried automatically**: the API returns the error and the attempt is logged with status `FAILED`.
- If the WhatsApp connection drops, the Baileys socket reconnects on its own: up to 8 attempts with a growing delay (3s × attempt, capped at 30s). A logout needs a new QR scan.
- Reminders are a separate path: a 30-second loop reads due rows from SQLite and sends them one at a time, 3 seconds apart.

---

## ⚡ Quick Start

Requires **Node.js 22.5 or newer** (for the built-in `node:sqlite` module). On Node 22 it prints an `ExperimentalWarning` for SQLite on startup; that is expected.

### Option 1 — Local (Node.js 22.5+ or 24+)

```bash
git clone https://github.com/kareemkhaalil/wa-ai-microservice.git
cd wa-ai-microservice
cp .env.example .env
# Edit .env and set a strong API_SECRET
npm install
npm run build
npm test        # Runs SQLite, RAG, ticket & reminder self-checks
npm start       # Admin UI -> http://127.0.0.1:3900
```

### Option 2 — Docker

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

### Option 3 — One command (`npx`, once the package is published to npm)

```bash
API_SECRET="your_strong_secret" npx wa-ai-microservice
```

> The package is not published to npm yet. Use Option 1 or Option 2 until the first release.

Open **`http://localhost:3900`**, enter your `API_SECRET`, paste your `Gemini API Key` in **Settings**, and scan the WhatsApp QR Code. The server binds to `127.0.0.1` by default; set `HOST=0.0.0.0` to reach it from another machine.

---

## 🎯 Real-World Use Cases

| Industry | How Teams Use WA-AI Microservice |
| :--- | :--- |
| **🏥 Clinics & Medical Labs** | Load doctor schedules, lab prep instructions & pricing into RAG. Send appointment reminders via `POST /api/reminders` at zero AI cost. Escalate medical inquiries to the clinic manager. |
| **🛒 E-Commerce & ERP** | Connect your store's MCP server so Gemini checks live stock, order status, or invoices. Push shipping alerts via `POST /api/send` with `dedupKey`. |
| **🎓 Academies & EdTech** | Answer parent FAQs automatically (Arabic text + voice notes), schedule class reminders, and train the bot organically using `#حفظ`. |
| **💻 SaaS & Support Teams** | Place it in front of your support number. Routine questions are resolved from RAG; edge cases become WhatsApp tickets answered in seconds. |

---

## 📡 REST API

Include `x-api-key: <API_SECRET>` in the headers of all `/api/*` requests.

<details open>
<summary><b>1. Send a WhatsApp Message (cURL)</b></summary>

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

</details>

<details>
<summary><b>2. Schedule a Future Reminder — Zero AI Cost (Node.js)</b></summary>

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

</details>

<details>
<summary><b>3. Seed the RAG Knowledge Base (Python)</b></summary>

```python
import requests

requests.post(
    "http://127.0.0.1:3900/api/kb",
    headers={"x-api-key": "your_strong_secret"},
    json={
        "category": "hours",
        "question": "What are your working hours?",
        "answer": "Daily from 10:00 AM to 10:00 PM.",
        "keywords": "hours open schedule time",
    },
)
```

</details>

<details>
<summary><b>4. Connect Any External MCP Server (.env)</b></summary>

```env
MCP_SERVER_COMMAND=node
MCP_SERVER_ARGS=/absolute/path/to/your-project/dist/mcpServer.js
```

All tools exposed by your MCP server are automatically discovered, prefixed (`mcp__<tool>`), and callable by Gemini during WhatsApp chats.

</details>

<details>
<summary><b>5. Full Endpoint Reference Table</b></summary>

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Public health check (WhatsApp & MCP status) |
| `GET` | `/api/status` | Full hub status, open tickets count, KB count |
| `POST` | `/api/connect` | Initialize WhatsApp & generate QR code |
| `POST` | `/api/disconnect` | Disconnect (`{ "clearAuth": true }` to reset session) |
| `POST` | `/api/send` | Send a message, immediately or through the send queue |
| `GET/POST` | `/api/reminders` | List or schedule deterministic future reminders |
| `GET/POST` | `/api/settings` | Read (masked key) or update runtime settings |
| `GET/POST/DELETE` | `/api/kb` | Manage RAG Knowledge Base entries |
| `GET` | `/api/tickets` | List escalated support tickets |
| `POST` | `/api/tickets/:id/reply` | Reply to a ticket (with optional `saveToKb: true`) |
| `GET` | `/api/logs` | Recent inbound/outbound message logs |

</details>

---

## 🗺️ Roadmap

- [x] Baileys v7 WhatsApp engine with a serialized send queue & `@lid` support
- [x] Gemini multimodal support (Text + Voice Notes)
- [x] Embedded SQLite knowledge base + admin escalation + `#حفظ` knowledge capture
- [x] Generic `stdio` MCP client integration
- [ ] Optional HTTP/SSE MCP server transport
- [ ] Outgoing webhooks on ticket creation & inbound messages
- [ ] Multi-tenant / multi-number profile support

---

## 🤝 Contributing

Contributions, bug reports, and feature ideas are warmly welcome!

1. **Fork** the repository
2. Create your feature branch (`git checkout -b feat/amazing-feature`)
3. Make your changes and run the test suite (`npm run build && npm test`)
4. Commit your changes (`git commit -m "feat: add amazing feature"`)
5. Push to your branch (`git push origin feat/amazing-feature`)
6. Open a **Pull Request** describing what you built and why

> 💡 First-time contributor? Check the [Issues](https://github.com/kareemkhaalil/wa-ai-microservice/issues) tab or open a new discussion with your use case.

---

## 🏛️ About Manzoma Studio

<p>
  <img src="./assets/manzoma-logo.png" alt="Manzoma — منظومة" height="44" />
</p>

**Manzoma Studio** builds focused, small, open-source microservices that fit into an existing stack without heavy infrastructure lock-in.

- **Philosophy:** Small surface area, embedded storage where practical, standard REST + MCP interfaces, and as few moving parts as possible.

---

## 👨‍💻 Author & Contributors

<div align="center">

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/kareemkhaalil">
        <img src="https://github.com/kareemkhaalil.png" width="88" style="border-radius:50%" alt="Kareem Khalil" />
        <br />
        <sub><b>Kareem Khalil</b></sub>
      </a>
      <br />
      <sub>Creator & Maintainer · Manzoma Studio</sub>
    </td>
  </tr>
</table>

<br />

**⭐ If this microservice saved you time, please give it a Star on GitHub — it helps more developers discover it!**

Licensed under the [MIT License](./LICENSE).

</div>
