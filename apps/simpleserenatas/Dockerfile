FROM node:22-bookworm-slim AS base

ENV NEXT_TELEMETRY_DISABLED=1

WORKDIR /app

RUN npm install -g pnpm@10

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl \
  && rm -rf /var/lib/apt/lists/*

FROM base AS deps

COPY package*.json ./
COPY pnpm-lock.yaml ./
COPY pnpm-workspace.yaml ./
COPY .npmrc ./
COPY apps ./apps
COPY packages ./packages
COPY services ./services
COPY docs ./docs
COPY scripts ./scripts
COPY *.mjs ./
COPY *.cjs ./
COPY *.json ./
COPY *.md ./

RUN pnpm install --frozen-lockfile

FROM deps AS builder

# API URL inyectada en Coolify para que next.config.ts la lea durante `next build`.
ARG API_INTERNAL_URL=http://localhost:4000
ENV API_INTERNAL_URL=${API_INTERNAL_URL}
# Analítica: Next la deja escrita en el código durante el build.
ARG NEXT_PUBLIC_META_PIXEL_ID=
ENV NEXT_PUBLIC_META_PIXEL_ID=${NEXT_PUBLIC_META_PIXEL_ID}
ARG NEXT_PUBLIC_RECAPTCHA_SITE_KEY=
ENV NEXT_PUBLIC_RECAPTCHA_SITE_KEY=${NEXT_PUBLIC_RECAPTCHA_SITE_KEY}

RUN pnpm --filter=@simple/types run build
RUN pnpm --filter=@simple/config run build
RUN pnpm --filter=@simple/utils run build
RUN pnpm --filter=@simple/ui run build
RUN pnpm --filter=@simple/auth run build
RUN pnpm --filter=@simple/marketplace-header run build
RUN pnpm --filter=@simple/serenatas run build

FROM node:22-bookworm-slim AS runner

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl wget \
  && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app/apps/simpleserenatas/public ./apps/simpleserenatas/public
COPY --from=builder /app/apps/simpleserenatas/.next/standalone ./
COPY --from=builder /app/apps/simpleserenatas/.next/static ./apps/simpleserenatas/.next/static

EXPOSE 3000

CMD ["node", "apps/simpleserenatas/server.js"]
