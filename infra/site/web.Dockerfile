# The till, displays, tablet and Admin as the shop server runs them (ADR-157). Built on the
# server itself, because the shop's address is written into the pages:
#   docker compose build web        (infra/site/update.sh does it)
# No secret goes into the image: the server's own secret key arrives when it starts.
FROM node:24-slim AS build
WORKDIR /repo
ENV CI=true NEXT_TELEMETRY_DISABLED=1
RUN npm install --global --no-audit --no-fund pnpm@11.29.1
COPY . .
RUN --mount=type=cache,id=makola-pnpm,target=/pnpm-store \
  pnpm install --frozen-lockfile --store-dir /pnpm-store --package-import-method copy --filter "@makola/web..."
ARG MAKOLA_SITE_DOMAIN
ARG MAKOLA_SITE_PUBLISHABLE_KEY
ARG MAKOLA_BUILD_SHA=""
ENV MAKOLA_DEPLOYMENT=site \
  MAKOLA_APP_ENV=production \
  NEXT_PUBLIC_MAKOLA_APP_ENV=production \
  NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN=$MAKOLA_SITE_DOMAIN \
  NEXT_PUBLIC_SUPABASE_URL=https://data.$MAKOLA_SITE_DOMAIN \
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$MAKOLA_SITE_PUBLISHABLE_KEY \
  MAKOLA_BUILD_SHA=$MAKOLA_BUILD_SHA
RUN pnpm build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
CMD ["node", "apps/web/server.js"]
