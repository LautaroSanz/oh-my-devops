# syntax=docker/dockerfile:1

# ── Etapa de build ───────────────────────────────────────────────────────────
FROM node:22-alpine AS build

# corepack lee `packageManager` de package.json, así que la versión de pnpm
# vive en un solo lugar y no se desincroniza con CI.
RUN corepack enable
WORKDIR /app

# Copiar sólo los manifiestos primero: mientras las dependencias no cambien,
# esta capa sale de cache y el install no se vuelve a correr.
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build && test -s build/index.html

# ── Etapa de runtime ─────────────────────────────────────────────────────────
# El juego es 100% estático (adapter-static), así que el runtime no necesita
# Node: un servidor de archivos alcanza y la imagen baja de ~400MB a ~50MB.
FROM nginx:1.27-alpine AS runtime

COPY deploy/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/build /usr/share/nginx/html

# nginx:alpine ya trae el usuario `nginx` (uid 101). Los directorios que nginx
# necesita escribir tienen que ser suyos para poder correr sin root.
RUN touch /var/run/nginx.pid \
 && chown -R nginx:nginx /var/run/nginx.pid /var/cache/nginx /usr/share/nginx/html

USER nginx
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://localhost:8080/healthz || exit 1

CMD ["nginx", "-g", "daemon off;"]
