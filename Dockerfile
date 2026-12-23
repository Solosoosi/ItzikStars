# For hosting services that want a Dockerfile. Render does not need it, it uses render.yaml.
FROM node:24-alpine AS build
WORKDIR /game
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /game
ENV NODE_ENV=production PORT=3000
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server server
COPY shared shared
COPY --from=build /game/dist dist
USER node
EXPOSE 3000
CMD ["node", "server/index.ts"]
