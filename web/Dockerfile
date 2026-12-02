FROM node:24-alpine AS build
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
# rewrites are fixed at build time: point /api at the api container
ARG SNARE_API=http://api:8790
ENV SNARE_API=$SNARE_API
RUN npm run build

FROM node:24-alpine
WORKDIR /web
ENV NODE_ENV=production TZ=UTC PORT=3800 HOSTNAME=0.0.0.0
COPY --from=build /web/.next/standalone ./
COPY --from=build /web/.next/static ./.next/static
COPY --from=build /web/public ./public
USER node
CMD ["node", "server.js"]
