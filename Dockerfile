# Traps, API and analyst share one image (the sensor code, the store, the digest).
FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY sensor ./sensor
COPY api ./api
COPY analyst ./analyst
ENV TZ=UTC NODE_ENV=production TRAP_DB=/data/snare.db GEO_DB=/geo/dbip-city-lite.mmdb
USER node
