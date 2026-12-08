FROM node:22.23.5-bookworm-slim AS build
WORKDIR /app
COPY stocksense-ai/frontend/package*.json ./
RUN npm ci --ignore-scripts
COPY stocksense-ai/frontend ./
RUN npm run build
FROM nginxinc/nginx-unprivileged:1.28.0-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY stocksense-ai/frontend/nginx.conf /etc/nginx/conf.d/default.conf
USER 101
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s CMD wget -q -O /dev/null http://127.0.0.1:8080/health/ready || exit 1
