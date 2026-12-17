FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src

USER node
EXPOSE 5000
# The same image runs the API (default) or the worker: `node src/worker.js`
CMD ["node", "src/server.js"]
