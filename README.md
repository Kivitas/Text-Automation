# Vibe - AI Social Communication Copilot

> **An open-source, anti-dry texting coach & social communication layer.**
> Designed for individuals who want to stop giving dry replies, build genuine romantic or personal chemistry, and manage conversations with confidence - all hosted **100% free** on an **Oracle Cloud Always Free ARM VPS** and accessible from any phone or laptop via **Cloudflare Pages**.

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
|     Cloudflare Pages (Frontend Web Dashboard)          |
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
|     * BYOK AI Fallback (Gemini Free, OpenRouter, Claude)|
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
- The live screen streams directly into your Cloudflare Pages dashboard side panel via WebSockets.

---

## Quick Start

### 1. Database Setup (Supabase Free Tier)
1. Create a free project at [supabase.com](https://supabase.com).
2. Go to the **SQL Editor** and run the contents of [`database/schema.sql`](file:///database/schema.sql).
3. Copy your **Project URL** and **Anon Key**.

### 2. Frontend Deployment (Cloudflare Pages)
1. Fork or push this repository to GitHub.
2. In Cloudflare Dashboard -> **Workers & Pages** -> **Create Application** -> **Pages**.
3. Set build settings:
   - **Framework preset:** `Vite`
   - **Root directory:** `frontend`
   - **Build command:** `npm run build`
   - **Output directory:** `dist`
4. Set Environment Variables:
   - `VITE_SUPABASE_URL=your_supabase_url`
   - `VITE_SUPABASE_ANON_KEY=your_supabase_anon_key`
   - `VITE_BACKEND_URL=http://your-oracle-vps-ip:3001`

### 3. Backend Deployment (Oracle Cloud Always Free ARM)
1. Launch an **Ampere A1 Compute Instance** (Ubuntu 22.04 or 24.04 ARM64, up to 4 OCPU, 12-24 GB RAM) for free.
2. SSH into your VPS and run:
   ```bash
   git clone https://github.com/your-repo/vibe.git
   cd vibe/deployment
   sudo bash setup-oracle-arm.sh
   ```
3. Your persistent browser engine and API will start running 24/7 on port 3001.

---

## Privacy & BYOK
* **Zero telemetry.**
* **Bring Your Own Keys (BYOK):** Use Google Gemini (100% free tier available), OpenRouter (free community models), or Anthropic.
* Your social session cookies remain strictly inside your private Oracle VPS.

---

## License

Licensed under the [GNU Affero General Public License v3.0 (AGPL-3.0)](LICENSE).
Copyright (C) 2026 kivitas.

