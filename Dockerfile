FROM node:22-slim AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install

COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build

FROM node:22-slim

RUN addgroup --system app && adduser --system --group app

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install --omit=dev && chown -R app:app /app

COPY --from=builder --chown=app:app /app/dist ./dist

USER app

ENV NODE_ENV=production
ENV TRANSPORT=http
ENV PORT=3000

EXPOSE 3000

CMD ["node", "dist/index.js"]
