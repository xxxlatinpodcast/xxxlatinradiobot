# ---------- dipendenze ----------
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ---------- runtime ----------
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    TZ=Europe/Rome \
    DATA_DIR=/app/data

COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src

# Utente non root; solo /app/data deve essere scrivibile.
RUN addgroup -S bot && adduser -S bot -G bot \
    && mkdir -p /app/data && chown -R bot:bot /app/data

USER bot

# Nessuna porta: il bot usa long polling verso Telegram.
VOLUME ["/app/data"]

CMD ["node", "src/index.js"]
