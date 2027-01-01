# One image: the API server, which also serves the built web app.
#
# The build stages run on the builder's own architecture. Their output is plain
# JavaScript, so only the last stage differs between amd64 and arm64.

FROM --platform=$BUILDPLATFORM node:26-alpine AS frontend
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM --platform=$BUILDPLATFORM node:26-alpine AS backend
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build && npm prune --omit=dev

FROM node:26-alpine
WORKDIR /app
# npm only builds the app, and its own packages carry known flaws.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
# pg_dump copies the database before an update. It reads its own version and older ones, so take the newest.
RUN apk upgrade --no-cache && apk add --no-cache su-exec postgresql19-client && addgroup -g 1001 -S nodejs && adduser -S nodejs -u 1001 -G nodejs
COPY docker-entrypoint.sh /usr/local/bin/
COPY --from=backend /app/package.json ./
COPY --from=backend /app/node_modules ./node_modules
COPY --from=backend /app/migrations ./migrations
COPY --from=backend /app/dist ./dist
COPY --from=frontend /app/dist ./public

COPY LICENSE NOTICE ./

# The release this image is, such as 1.4.2. VITE_APP_VERSION is the older name for it.
ARG VITE_APP_VERSION=dev
ARG VERSION=${VITE_APP_VERSION:-dev}
LABEL org.opencontainers.image.version=$VERSION \
  org.opencontainers.image.source=https://github.com/trajectoryapp/trajectory \
  org.opencontainers.image.licenses=PolyForm-Noncommercial-1.0.0
ENV NODE_ENV=production FRONTEND_DIR=public APP_VERSION=$VERSION
EXPOSE 5017
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --start-interval=1s \
  CMD wget -qO /dev/null http://127.0.0.1:5017/health || exit 1
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "dist/index.js"]
