FROM node:22-alpine

WORKDIR /app

COPY --chown=node:node package.json server.mjs ./
COPY --chown=node:node shared ./shared
COPY --chown=node:node public ./public

ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0

EXPOSE 3000

USER node

CMD ["node", "server.mjs"]
