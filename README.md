<div align="center">

<img src="./assets/banner.svg" alt="WA-AI Microservice — Manzoma Microservices Suite" width="100%" />

<br /><br />

[![License: MIT](https://img.shields.io/badge/License-MIT-1528F5?style=for-the-badge)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22.5%2B-0B134D?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Gemini AI](https://img.shields.io/badge/Gemini-3.5%20Flash%20Lite-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white)](https://ai.google.dev)
[![MCP Ready](https://img.shields.io/badge/MCP-Client%20Ready-0284C7?style=for-the-badge)](https://modelcontextprotocol.io)
[![GitHub Stars](https://img.shields.io/github/stars/kareemkhaalil/wa-ai-microservice?style=for-the-badge&color=3B82F6)](https://github.com/kareemkhaalil/wa-ai-microservice/stargazers)
[![PRs Welcome](https://img.shields.io/badge/PRs-Welcome-22C55E?style=for-the-badge)](https://github.com/kareemkhaalil/wa-ai-microservice/pulls)

**Drop-in WhatsApp + Gemini AI + Self-Learning RAG + Admin Escalation + Generic MCP Microservice**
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

---

## 📸 Visual Preview

### Live WhatsApp Flow (RAG + Admin Escalation + `#حفظ` Self-Learning)
<p align="center">
  <img src="./assets/whatsapp-demo.svg" alt="WhatsApp Escalation & Self-Learning Demo" width="100%" />
</p>

### Built-in Admin Dashboard (`http://localhost:3900`)
<p align="center">
  <img src="./assets/dashboard-preview.svg" alt="WA-AI Microservice Admin Dashboard" width="100%" />
</p>

---

## ✨ Why WA-AI Microservice?

Most WhatsApp AI bots require a heavy stack (Redis + Postgres + Vector DB + separate worker queues) just to answer FAQs and send reminders.

**WA-AI Microservice** packs everything into **one lightweight Node.js service** powered by Node's built-in `node:sqlite`:
- **Connect your WhatsApp in 10 seconds** via QR Code in the built-in Admin Dashboard.
- **Let Gemini answer text & voice notes** strictly from your verified RAG Knowledge Base.
- **Never hallucinate:** unknown questions automatically escalate to Admin on WhatsApp → Admin replies → Gemini polishes and delivers → add `#حفظ` and the bot learns it forever.
- **Plug in your own backend tools** via any standard **MCP Server** with 2 lines in `.env`.

> 🤖 **Using ChatGPT, Claude, Gemini, Cursor, or Antigravity?** Send it [`llms.txt`](./llms.txt) so it immediately understands the full architecture and integrates it into your app.

---

## 🚀 Key Features

<table>
  <tr>
    <td width="50%">
      <h3>💬 Production WhatsApp Engine</h3>
      Powered by <b>Baileys v7</b>: QR pairing, Anti-Ban send queue (3–6s random pacing), <code>dedupKey</code> idempotency, <code>@lid</code> support, and <b>Voice Notes</b> understanding.
    </td>
    <td width="50%">
      <h3>🧠 Self-Learning RAG (Zero Vector DB)</h3>
      Editable Knowledge Base stored in embedded <code>node:sqlite</code>. When Admin replies to an escalated ticket with <code>#حفظ</code>, Gemini extracts a reusable Q&A card automatically.
    </td>
  </tr>
  <tr>
    <td width="50%">
      <h3>🙋 Human Takeover Protection</h3>
      Whenever a staff member replies manually from the linked phone, the bot automatically mutes itself in that conversation for 2 hours (configurable).
    </td>
    <td width="50%">
      <h3>⏰ Zero-AI-Cost Reminders</h3>
      Schedule exact future WhatsApp reminders via <code>POST /api/reminders</code>. Delivered deterministically by the built-in scheduler without spending a single AI token.
    </td>
  </tr>
  <tr>
    <td width="50%">
      <h3>🔌 Generic MCP Client</h3>
      Point <code>MCP_SERVER_COMMAND</code> to any <code>stdio</code> MCP server and Gemini automatically discovers and calls your project's live tools (orders, stock, bookings, CRM).
    </td>
    <td width="50%">
      <h3>🖥️ Built-in Admin Dashboard</h3>
      Open <code>http://localhost:3900</code> to scan QR, update your <code>Gemini API Key</code> live, answer open tickets, inspect logs, and manage your Knowledge Base.
    </td>
  </tr>
</table>

---

## 🏗️ Architecture

```mermaid
flowchart LR
  User["WhatsApp User\n(Text / Voice Note)"] <--> WA["Baileys v7 Engine\n(QR · Anti-Ban Queue · @lid)"]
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

---

## ⚡ Quick Start

### Option 1 — Run in One Command (`npx`, after npm publish)

```bash
API_SECRET="your_strong_secret" npx wa-ai-microservice
```

### Option 2 — Local (Node.js 22.5+ or 24+)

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

### Option 3 — Docker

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

Open **`http://localhost:3900`**, enter your `API_SECRET`, paste your `Gemini API Key` in **Settings**, and scan the WhatsApp QR Code.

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
| `POST` | `/api/send` | Send immediate or Anti-Ban queued message |
| `GET/POST` | `/api/reminders` | List or schedule deterministic future reminders |
| `GET/POST` | `/api/settings` | Read (masked key) or update runtime settings |
| `GET/POST/DELETE` | `/api/kb` | Manage RAG Knowledge Base entries |
| `GET` | `/api/tickets` | List escalated support tickets |
| `POST` | `/api/tickets/:id/reply` | Reply to a ticket (with optional `saveToKb: true`) |
| `GET` | `/api/logs` | Recent inbound/outbound message logs |

</details>

---

## 🗺️ Roadmap

- [x] Baileys v7 WhatsApp engine with Anti-Ban queue & `@lid` support
- [x] Gemini multimodal support (Text + Voice Notes)
- [x] Embedded SQLite RAG + Admin Escalation + `#حفظ` self-learning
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

**Manzoma Studio** crafts focused, zero-bloat, open-source microservices designed to drop cleanly into real-world production stacks without heavy infrastructure lock-in.

- **Philosophy:** Small surface area, embedded storage where practical, standard REST + MCP interfaces, and battle-tested production ergonomics.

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
