# =====================================
# Stage 1: Build
# =====================================
FROM node:22-bookworm-slim AS builder

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
    python3 make g++ \
    && rm -rf /var/lib/apt/lists/*


COPY package.json yarn.lock ./

RUN yarn install --frozen-lockfile --non-interactive

COPY . .

RUN yarn build

# =====================================
# Stage 2: Production dependencies
# =====================================
FROM node:22-bookworm-slim AS dependencies

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
    python3 make g++ \
    && rm -rf /var/lib/apt/lists/*


COPY package.json yarn.lock ./

RUN yarn install \
    --production=true \
    --frozen-lockfile \
    --non-interactive

# =====================================
# Stage 3: Production runtime
# =====================================
FROM node:22-bookworm-slim AS runner

WORKDIR /app

ENV NODE_ENV=production

COPY --from=dependencies --chown=node:node /app/node_modules ./node_modules

COPY --from=builder --chown=node:node /app/dist ./dist

COPY --from=builder --chown=node:node /app/public ./public

COPY --chown=node:node package.json ./

USER node

EXPOSE 9000

CMD ["node", "dist/main.js"]
