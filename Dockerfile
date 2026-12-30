# PikoHaven RP — Unified Production Container (Web 3D Client + Colyseus Multiplayer Server)
FROM node:22-alpine AS builder
WORKDIR /app

COPY shared ./shared
COPY client/package*.json ./client/
COPY server/package*.json ./server/

RUN npm --prefix client ci && npm --prefix server ci

COPY client/index.html client/tsconfig.json client/vite.config.ts ./client/
COPY client/src ./client/src
COPY client/public ./client/public
COPY server/tsconfig.json ./server/
COPY server/src ./server/src

RUN npm --prefix client run build && npm --prefix server run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=2567

COPY server/package*.json ./server/
RUN npm --prefix server ci --omit=dev

COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist

EXPOSE 2567
CMD ["node", "server/dist/server/src/index.js"]
