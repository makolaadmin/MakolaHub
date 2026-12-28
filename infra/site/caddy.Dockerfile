# Caddy with the Cloudflare DNS plugin (ADR-157): the certificates are proved through DNS,
# so nothing in the shop has to be reachable from the internet.
FROM caddy:2-builder AS build
RUN xcaddy build --with github.com/caddy-dns/cloudflare

FROM caddy:2
COPY --from=build /usr/bin/caddy /usr/bin/caddy
COPY infra/site/Caddyfile /etc/caddy/Caddyfile
# The sync agent (user 1000) fills this folder; whichever container starts first makes the volume.
RUN mkdir -p /srv/pictures && chown 1000:1000 /srv/pictures
