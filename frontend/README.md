# Vibe — Social Communication Copilot (Frontend)

Production-ready modern Web Application built with **React 19 + TypeScript + Vite + Tailwind CSS**, designed for high-conversion conversational chemistry, anti-dry banter generation, and anti-ban automation over persistent Chromium sessions.

Optimized for deployment on **Cloudflare Workers** and responsive on both mobile phones and laptops.

---

## 🚀 Key Features

1. **Anti-Dry Conversation Copilot (Flagship Engine)**:
   - Displays incoming messages with real-time dryness risk assessment.
   - Generates 3 distinct tailored reply vectors:
     - **Playful & Teasing**: Creates tension, challenges the recipient playfully, avoids flat answers.
     - **Smooth & Chill**: Confident, relaxed, low-pressure micro-agreements.
     - **Deep & Connecting**: Origin stories, callbacks to personal memories, authentic rapport.
   - Includes tactical breakdown (*"Why this works"*) and anti-dry strategy badges (*"Switches interview to banter"*, *"Leaves open hook"*).
   - 1-click **Send via Remote Browser** or **Copy Draft** with customizable manual editor.

2. **Contact Trajectory & Tone Tuning Card**:
   - Current Stage vs Desired Stage visual progression stepper (`talking_stage` ➔ `dating`).
   - Sliders for **Flirtiness (0-100%)**, **Friendliness (0-100%)**, **Humor (0-100%)**, **Formality (0-100%)**, Message Length, and Emoji intensity.
   - Anti-Ban Automation Controls: Auto-reply toggle, natural delay timer presets (3m, 5m, 8m, 12m), and mode selection.
   - Persistent **Memory Facts & Inside Jokes Drawer** for callbacks (e.g. favorite cafes, pet names, boundaries).

3. **Remote Browser Drawer (Oracle ARM VPS Chromium Session)**:
   - Slide-out drawer connecting to the persistent headless Chromium runner on your Oracle Cloud ARM VPS.
   - Live Chromium view with manual navigation, pointer, and keyboard controls. When WebSocket streaming is unavailable, the browser tab refreshes authenticated JPEG snapshots about every two seconds and sends manual controls over HTTP.
   - Platform session health: Instagram (`@alex.codes`), WhatsApp Web, Telegram MTProto.
   - Real-time hardware telemetry: Latency (38ms), Memory (412 MB / 24GB), anti-ban human typing curve (42 WPM).

4. **Intelligence Reports & Coaching**:
   - Tabs: **Daily**, **Weekly**, **Monthly**, **Yearly**.
   - Metric gauges: **Chemistry Score (0-100%)**, **Initiator Ratio**, **Avg Response Latency**, and Message Volume.
   - AI Narrative Synthesis & milestone tracking.
   - Conversation Coaching: Identifies interview traps (e.g. asking dry job questions) and turns them into banter opportunities.

5. **Heuristics & Rules Engine**:
   - Deterministic zero-latency anti-dry triggers (e.g. "One-Word Reply Defuser", "Question Ping-Pong Flip", "Late-Night Closer").
   - Filter, toggle, and add custom regular expression rules with priority levels.

6. **Settings & BYOK (Bring Your Own Key)**:
   - Supabase connection settings with instant status verification.
   - BYOK support for Gemini, OpenRouter, Anthropic, Mistral, Qwen, DeepSeek and OpenAI, plus Ollama and heuristics-only mode. Choose a provider and model in Settings.
   - Strict Non-Explicit Flirtiness guardrails enforced.
   - Anti-ban delay jitter ranges and Quiet Hours blackout (23:30 - 08:30).

---

## Local development

Follow the [local quick start](../README.md#local-quick-start) to run the backend and frontend together and try a simulated send. The frontend can also be started independently with `npm ci` and `npm run dev`.

## Cloudflare Workers deployment

The frontend is a static single-page application served by Workers Static Assets. Use Node.js 22.24.0 (see `.nvmrc`).

1. Set `VITE_BACKEND_URL` to the HTTPS URL of the backend tunnel in `frontend/.env.local` or the shell used for the build. The build includes this origin in the frontend content security policy. Optional public Supabase settings are `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
2. Add the exact Worker frontend origin to the backend's `ALLOWED_ORIGINS` for API and WebSocket access.
3. Build and deploy from `frontend`.

   ```bash
   npm ci
   npm run build
   npm run deploy
   ```

Run `npm run deploy -- --dry-run` to validate the configuration locally. `frontend/wrangler.toml` names the Worker `vibe-frontend`, serves `dist`, and configures SPA fallback. Wrangler requires Cloudflare authentication for a live deployment. Deploy the new Worker and verify its URL before moving an existing custom domain to it. Configure a custom domain and disable `workers.dev` if appropriate for your installation.

Vite embeds all `VITE_*` values in the public bundle. Keep the backend API key and provider secrets in the backend or enter the backend key in Settings.

See the [Cloudflare guide](../deployment/cloudflare/README.md) for CI, access, and tunnel setup.

## Offline / demo fallback

If the backend is unavailable, the frontend offers a local store and sample data. A local draft does not establish that a message was delivered.
