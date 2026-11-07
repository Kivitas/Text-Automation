# Vibe — Social Communication Copilot (Frontend)

Production-ready modern Web Application built with **React 19 + TypeScript + Vite + Tailwind CSS**, designed for high-conversion conversational chemistry, anti-dry banter generation, and anti-ban automation over persistent Chromium sessions.

Optimized for deployment on **Cloudflare Pages** and responsive on both mobile phones and laptops.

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
   - Live simulated screencast frame with viewport controls (reload frame, test keystroke curve, take screenshot, audit DOM).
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
   - BYOK Support for **Google Gemini (Free tier)**, OpenRouter (Llama 3.3 Free), Anthropic (Claude 3.5 Sonnet), or Heuristics-only.
   - Strict Non-Explicit Flirtiness guardrails enforced.
   - Anti-ban delay jitter ranges and Quiet Hours blackout (23:30 - 08:30).

---

## 🛠️ Local Development

```bash
# Navigate to frontend
cd frontend

# Install dependencies
npm install

# Run Vite dev server
npm run dev
```

Visit `http://localhost:5173` in your browser.

---

## 📦 Cloudflare Pages Deployment

### Option A: Cloudflare Dashboard (Git Integration)
1. Push your repository to GitHub / GitLab.
2. In Cloudflare Dashboard, go to **Workers & Pages** > **Create application** > **Pages** > **Connect to Git**.
3. Select your repository.
4. Configure build settings:
   - **Framework preset**: `Vite`
   - **Root directory**: `frontend`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
5. Under **Environment variables**, optionally configure:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_VPS_ENDPOINT`
6. Click **Save and Deploy**.

### Option B: Direct CLI Deployment (`wrangler`)
```bash
cd frontend
npm run build
npx wrangler pages deploy dist --project-name vibe-copilot
```

---

## 💾 Offline / Demo Fallback
If no Supabase credentials or backend are configured, the frontend gracefully operates using its comprehensive **Local Reactive Store**, pre-populated with realistic contacts (Sofia Martinez, Chloe Chen, Maya Brooks), sample chat threads, suggestions, and reports.
