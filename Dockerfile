FROM node:24-bookworm-slim
WORKDIR /app
COPY api/package*.json ./
RUN npm ci --omit=dev && mkdir /data && chown node:node /data
COPY api/*.mjs ./
USER node
WORKDIR /data
ENV PORT=8787
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1))"
CMD ["node","/app/server.mjs"]
