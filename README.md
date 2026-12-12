# Vibe - AI Social Communication Copilot

> **An open-source, anti-dry texting coach & social communication layer.**
> Designed for individuals who want to stop giving dry replies, build genuine romantic or personal chemistry, and manage conversations with confidence - all hosted **100% free** on an **Oracle Cloud Always Free ARM VPS** and accessible from any phone or laptop via **Cloudflare Workers**.

---

## Why Vibe Exists

Texting someone you like shouldn't feel like a job interview or a high-stakes interrogation. Most people don't fail because they have bad intentions; they fail because:
1. **The Interview Trap:** Asking *"How was your day?"* or *"What are you doing?"* over and over with zero personal sharing.
2. **The Dry Text Trap:** Replying with closed remarks (*"Nice"*, *"Cool"*, *"Yeah lol"*) that leave the other person with nothing to respond to.
3. **The Fear of Playfulness:** Being overly polite or formal instead of introducing gentle, witty teasing.

**Vibe is engineered to eliminate dryness** using the **"Hook & Ping-Pong"** method:
* Every suggestion acknowledges what they said, drops a playful personal opinion or story snippet, and serves back an effortless hook for them to hit.
* Supports **Current Relationship -> Desired Relationship** evolution (e.g. *Talking Stage -> Dating*).
* Strictly enforces **Non-Explicit Flirty Banter** (playful, witty, high-chemistry, never creepy or explicit).

---

## Architecture

```
+--------------------------------------------------------+
|     Cloudflare Workers (Frontend Web Dashboard)          |
|     Accessible on iPhone, Android, MacBook, PC         |
|     * Contact Cards & "Current vs Desired" Goal        |
|     * Flirty / Friendly / Humor / Formality Sliders    |
|     * 3-Option Anti-Dry Copilot with "Why This Works"  |
|     * Daily, Weekly, Monthly & Yearly Reports Hub      |
|     * Embedded Slide-out Remote Browser Sidecar        |
+---------------------------+----------------------------+
                            |
               Supabase (Free Tier PostgreSQL)
               Realtime sync of messages, contacts & rules
                            |
+---------------------------+----------------------------+
|     Oracle Cloud Always Free ARM VPS (Ampere A1)       |
|     12-24 GB RAM, 4 OCPUs, 24/7 Always-On Backend      |
|     * Persistent Chromium Instance (Playwright ARM64)  |
|       - Keeps you logged into Instagram & WhatsApp Web |
|       - WebSocket screencast stream to Side Panel      |
|     * Instant Heuristics Engine (Free, 0ms regex)      |
|     * BYOK and Local AI Providers|
|     * Anti-Ban Timers (2-8 min delay + jitter)         |
|     * Memory Extractor & Multi-Period Report Generator |
+--------------------------------------------------------+
```

---

## Key Features

### 1. Anti-Dry Suggestion Engine (3 Options Every Time)
When a message arrives, Vibe prepares three distinct approaches:
- **Playful & Teasing:** Sparks chemistry and flirty tension through lighthearted banter.
- **Smooth & Chill:** Low-pressure, relaxed, and conversational.
- **Deep & Connecting:** Explores personal values, stories, and shared interests.
- **"Why This Works" Explanation:** Explains the psychology behind each suggestion so you learn how to text naturally over time.

### 2. Heuristics-First Rule Engine (Zero-Cost & Instant)
Frequently encountered messages are resolved instantly without spending an AI token:
- **Dry Trap Revival:** Pokes gentle fun at low-effort texts (`k`, `hmm`, `ok`, `lol`) to re-energize the conversation.
- **Morning & Night:** Casual greetings and closers with flirty energy.
- **Boredom Challenge:** Flips *"I'm bored"* into a playful debate or dare.
- Fully editable regex triggers and custom templates in the dashboard.

### 3. Anti-Ban Safety Timers & Guardrails
- **Configurable Human Delay:** Simulates natural reading and typing latency (e.g., 180s to 450s delay with random jitter).
- **Quiet Hours:** Automatically suspends automation between 11:30 PM and 8:30 AM.
- **Manual Review by Default:** The AI drafts the response; you click **"Send"** or edit a word.
- **Non-Explicit Safety Filter:** Prevents NSFW or inappropriate content while keeping banter flirty and charming.

### 4. Multi-Period Relationship Reports
Click any Contact Card to see:
- **Daily Stats:** Message volume, reply speed, who initiated, chemistry index.
- **Weekly Trends:** Conversational rhythm, dominant topics, intimacy progression.
- **Monthly & Yearly Rollups:** Comprehensive milestone recaps and AI coaching recommendations.

### 5. Embedded Persistent Browser Sidecar
Because Instagram and WhatsApp block standard iframes (`X-Frame-Options: DENY`), Vibe runs a headless/headed persistent Chromium browser on your Oracle ARM VPS:
- Log in once with your credentials / 2FA.
- The session stays alive permanently inside `./browser-profile`.
- The dashboard streams Chromium over WebSockets. If streaming is unavailable, the open browser drawer displays authenticated snapshots and sends manual controls over HTTP.

---

## Local quick start

Use Node.js 22.24.0 (see `.nvmrc`). Wrangler requires at least 22.19 for deployment. The backend can use local JSON storage and the built-in heuristic engine without Supabase or an AI provider.

1. Install dependencies and create a local backend configuration.

   ```bash
   cd backend
   npm ci
   cp .env.example .env
   ```

2. Edit `backend/.env` and set `SIMULATE_SEND=true`, `AUTO_START_BROWSER=false`, and a unique `VIBE_API_KEY`. Leave `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` empty for local storage. Keep provider keys empty to use heuristics.
3. Start the backend from the `backend` directory with `npm run dev`. In a second terminal start the frontend.

   ```bash
   cd frontend
   npm ci
   npm run dev
   ```

4. Open `http://localhost:5173`. In Settings, set the backend URL to `http://localhost:3001` and enter the same backend API key. Save the settings.
5. Add and select a test contact. Paste a sample message into the incoming-message field and select **Analyze & Reply**. Choose or edit a suggested draft, then select **Send via Remote Browser** to exercise a simulated send. With simulation enabled the backend does not submit a real platform message.

The backend writes local data in its configured data directory. See [`backend/.env.example`](backend/.env.example) for the remaining settings. To stop the servers, press Ctrl-C in each terminal.

## Production deployment

The React frontend runs on Cloudflare Workers Static Assets. The API, persistent browser, and optional Laya service run on your host. Follow the [Cloudflare deployment guide](deployment/cloudflare/README.md) for the Worker, HTTPS tunnel, and access configuration, and the [host deployment guide](deployment/README.md) for the backend. For an existing Supabase database, apply outstanding migrations in order, including `20261107000006_queue_mirror.sql`, `20261107000007_delivery_uncertain.sql`, and `20261107000008_ai_provider_settings.sql` before starting the updated backend. See the [database guide](database/README.md) for the migration procedure.

## Privacy & BYOK
* **Zero telemetry.**
* **Local model:** Run an Ollama model such as `gemma4:e4b` or `qwen3.5:4b` on your VPS. See the [local AI setup](deployment/README.md#optional-local-ai-with-ollama).
* **Bring your own keys (BYOK):** Obtain your own key from the provider and enter it under **Settings → AI Engines** for Gemini, OpenRouter, Anthropic, Mistral, Qwen, DeepSeek, or OpenAI. Select the provider and model there. Qwen uses the DashScope International endpoint and requires a key for the Singapore region.
* **AI Chat:** The chat uses the selected provider and can include global and per-chat instructions. Chat requests go through the VPS backend to that provider. The frontend keeps the recent conversation in memory until the page reloads or you choose New chat. The backend does not persist AI Chat history. Provider privacy and retention policies apply to text sent to cloud providers.
* Your social session cookies remain strictly inside your private Oracle VPS.

---

## License

Licensed under the [GNU Affero General Public License v3.0 (AGPL-3.0)](LICENSE).
Copyright (C) 2026 kivitas.

