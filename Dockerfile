# One long-running Node process with private persistent storage.
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4173 MERRYPLATE_DB=/data/workspaces.json
COPY --chown=node:node package.json ./
COPY --chown=node:node server ./server
COPY --chown=node:node dist/index.html dist/style.css dist/engine.js dist/auth.js dist/app.js ./dist/
COPY --chown=node:node dist/assets ./dist/assets
RUN mkdir -p /data && chown node:node /data && chmod 700 /data
USER node
EXPOSE 4173
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/local.mjs"]
