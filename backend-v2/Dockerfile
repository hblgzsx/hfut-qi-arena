FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build:v2 && npm run check:v2 && mkdir -p /backups && chown node:node /backups
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
EXPOSE 8080
USER node
CMD ["node","--import","tsx","backend-v2/main.ts"]
