# The sync agent (apps/sync, ADR-133). Node runs its TypeScript directly; the only
# dependency is pg. Built from the repository root:
#   docker build -f infra/site/sync.Dockerfile -t makola-sync .
FROM node:24-slim
WORKDIR /app
COPY apps/sync/package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
COPY apps/sync/src ./src
# The product pictures it copies from the online system (Caddy serves them).
RUN mkdir -p /srv/pictures && chown node:node /srv/pictures
USER node
ENTRYPOINT ["node", "src/main.ts"]
CMD ["run"]
