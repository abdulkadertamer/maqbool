# One container: the Express API plus the built dashboard on the same origin.
# Build:  docker build -t maqbool .
# Run:    docker run -p 4000:4000 --env-file server/.env maqbool

FROM node:20-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM node:20-alpine
WORKDIR /app/server
ENV NODE_ENV=production PORT=4000 WEB_DIST=/app/web/dist
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev
COPY server/src ./src
COPY --from=web /web/dist /app/web/dist
COPY db /app/db
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1
CMD ["node", "src/index.js"]
