FROM node:22-bookworm-slim

WORKDIR /app

# Dependencias primero para aprovechar la caché de capas
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY clases ./clases
COPY gestor ./gestor
COPY pantalla ./pantalla
COPY persistencia ./persistencia
COPY server.js ./

# La base SQLite vive en un volumen para sobrevivir a reinicios del contenedor
ENV NODE_ENV=production \
    PORT=3000 \
    DB_STORAGE=/app/data/ppai.sqlite
VOLUME ["/app/data"]

EXPOSE 3000
CMD ["node", "server.js"]
