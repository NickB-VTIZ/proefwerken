# ---- build: frontend (React + Vite) ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY beheer ./beheer
COPY public ./public
COPY src ./src
RUN npm run build

# ---- runtime: enkel server + productie-dependencies ----
FROM node:22-alpine
ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data/files \
    STATIC_DIR=/app/dist
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY CHANGELOG.md ./
COPY --from=build /app/dist ./dist
# De container start als root enkel om de rechten van de gekoppelde datamap goed te zetten
# (Synology/VPS maken bind mounts als root aan) en draait de app daarna als gebruiker 'node'.
RUN apk add --no-cache su-exec && mkdir -p /data/files && chown -R node:node /data
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1
CMD ["node", "server/index.js"]
