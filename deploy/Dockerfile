FROM node:24-alpine

WORKDIR /app
COPY package.json server.js ./
COPY src ./src
COPY public ./public

RUN mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=4000
ENV HOST=0.0.0.0
ENV DB_PATH=/app/data/crm.db

EXPOSE 4000
CMD ["node", "server.js"]
