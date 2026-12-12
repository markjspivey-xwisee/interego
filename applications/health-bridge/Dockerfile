FROM node:22-slim
WORKDIR /workspace/applications/health-bridge
COPY applications/health-bridge/package.json applications/health-bridge/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY applications/health-bridge/ ./
COPY packages/semantic-query/ /workspace/packages/semantic-query/
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
EXPOSE 8080
CMD ["node", "server.mjs"]
