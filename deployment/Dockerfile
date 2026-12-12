# Stage 1: Build TypeScript application with development dependencies
FROM node:22-bookworm-slim AS builder

WORKDIR /app/backend

# Copy package manifests from backend
COPY backend/package*.json ./
RUN npm ci

# Copy tsconfig and backend source files
COPY backend/tsconfig.json ./
COPY backend/src ./src
COPY shared /app/shared

# Compile TypeScript to dist/
RUN npm run build


# Stage 2: Minimal production runtime with native ARM64 / x86_64 Chromium
FROM node:22-bookworm-slim AS runner

# Prevent interactive prompts during apt install
ENV DEBIAN_FRONTEND=noninteractive
ENV TZ=UTC

# Node.js and Chromium environment flags for ARM64 and x86_64
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
ENV CHROME_BIN=/usr/bin/chromium
ENV PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium
ENV PORT=3001
ENV HOST=0.0.0.0
ENV NODE_ENV=production
ENV HOME=/home/vibeuser
ENV BROWSER_PROFILE_DIR=/app/browser-profile
ENV VIBE_DATA_DIR=/app/data

# 1. Install native Chromium and required shared runtime libraries
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    chromium \
    fonts-liberation \
    fonts-noto-color-emoji \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libc6 \
    libcairo2 \
    libcups2 \
    libdbus-1-3 \
    libdrm2 \
    libexpat1 \
    libfontconfig1 \
    libgbm1 \
    libglib2.0-0 \
    libgtk-3-0 \
    libnspr4 \
    libnss3 \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libx11-6 \
    libx11-xcb1 \
    libxcb1 \
    libxcomposite1 \
    libxcursor1 \
    libxdamage1 \
    libxext6 \
    libxfixes3 \
    libxi6 \
    libxrandr2 \
    libxrender1 \
    libxss1 \
    libxtst6 \
    xdg-utils \
    && rm -rf /var/lib/apt/lists/*

# 2. Create app directory & non-root user with home directory and required volume dirs
WORKDIR /app

RUN groupadd -r vibeuser && \
    useradd -r -g vibeuser -d /home/vibeuser -m -G audio,video vibeuser && \
    mkdir -p /home/vibeuser/.cache /home/vibeuser/.config /home/vibeuser/.pki /app/data /app/browser-profile && \
    chown -R vibeuser:vibeuser /home/vibeuser /app

# 3. Copy package manifests and install production dependencies only
COPY backend/package*.json ./
RUN npm ci --omit=dev

# 4. Copy compiled dist from builder stage
COPY --from=builder /app/backend/dist ./dist

# Ensure non-root ownership of application files and directories
RUN chown -R vibeuser:vibeuser /app /home/vibeuser

# Expose HTTP REST API and WebSocket port
EXPOSE 3001

# Healthcheck
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -f http://127.0.0.1:3001/api/health || exit 1

# Switch to non-root user
USER vibeuser

# Start Vibe Copilot
CMD ["node", "dist/backend/src/server.js"]
