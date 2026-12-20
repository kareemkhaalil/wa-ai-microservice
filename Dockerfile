FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY tsconfig.json ./
COPY src ./src
COPY public ./public
RUN npm install -D typescript @types/node @types/express @types/qrcode && npm run build && npm prune --omit=dev
ENV PORT=3900 HOST=0.0.0.0
EXPOSE 3900
VOLUME ["/app/data"]
CMD ["node", "dist/index.js"]
