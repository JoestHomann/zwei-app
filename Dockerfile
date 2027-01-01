FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    ZWEI_DB=/data/zwei.sqlite

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force \
    && install -d -m 0700 -o node -g node /data \
    && install -m 0600 -o node -g node /dev/null /data/.zwei-data
COPY server/ ./server/
COPY web/ ./web/
COPY scripts/backup.mjs scripts/verify-deployment.mjs scripts/verify-smtp.mjs scripts/chatgpt.mjs scripts/server-watch.mjs ./scripts/

USER node
EXPOSE 3000
CMD ["node", "server/index.mjs"]
