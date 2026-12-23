FROM --platform=$BUILDPLATFORM node:26-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
FROM node:26-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY server.mjs history-player.mjs reports.mjs error-codes.json background-steps.json ./
ENV HOST=0.0.0.0
EXPOSE 8080
USER node
CMD ["node","server.mjs"]
