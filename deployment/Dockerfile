# Build the TypeScript app and keep production Node dependencies.
FROM node:22-trixie-slim AS builder

WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci

COPY backend/tsconfig.json ./
COPY backend/src ./src
COPY shared /app/shared
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit

# Chromium and the Node executable support both ARM64 and x86_64.
FROM debian:trixie-slim AS runner

ENV TZ=UTC
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
ENV CHROME_BIN=/usr/bin/chromium
ENV PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium
ENV PORT=3001
ENV HOST=0.0.0.0
ENV NODE_ENV=production
ENV HOME=/home/vibeuser
ENV BROWSER_PROFILE_DIR=/app/browser-profile
ENV VIBE_DATA_DIR=/app/data

WORKDIR /app

RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y --no-install-recommends \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      ca-certificates chromium chromium-sandbox fonts-liberation fonts-noto-color-emoji libatomic1 libstdc++6 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd -r vibeuser \
    && useradd -r -g vibeuser -d /home/vibeuser -m -G audio,video vibeuser \
    && mkdir -p /home/vibeuser/.cache /home/vibeuser/.config /home/vibeuser/.pki /app/data /app/browser-profile \
    && chown -R vibeuser:vibeuser /home/vibeuser /app/data /app/browser-profile

# Build tools and their bundled packages stay in the builder image.
COPY --from=builder /usr/local/bin/node /usr/local/bin/node
COPY --from=builder /app/backend/node_modules ./node_modules
COPY --from=builder /app/backend/dist ./dist

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/api/health', { signal: AbortSignal.timeout(3000) }).then(r => { if (!r.ok) process.exit(1) }).catch(() => process.exit(1))"]

USER vibeuser

CMD ["node", "dist/backend/src/server.js"]
