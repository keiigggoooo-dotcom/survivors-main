FROM node:24.23.0-alpine3.25
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server/ ./server/
COPY ro-survivors-frontend-2026-12-02/assets/maps/prt_throne/walk.bin ./ro-survivors-frontend-2026-12-02/assets/maps/prt_throne/
COPY ro-survivors-frontend-2026-12-02/assets/maps/anthell02/walk.bin ./ro-survivors-frontend-2026-12-02/assets/maps/anthell02/
COPY ro-survivors-frontend-2026-12-02/assets/maps/moc_fild17/walk.bin ./ro-survivors-frontend-2026-12-02/assets/maps/moc_fild17/
COPY ro-survivors-frontend-2026-12-02/standalone-skill-damage.js ro-survivors-frontend-2026-12-02/standalone-guild-artifacts.js ro-survivors-frontend-2026-12-02/standalone-guild-war-*.js ro-survivors-frontend-2026-12-02/standalone-tower-skills.js ro-survivors-frontend-2026-12-02/standalone-glast-heim.js ro-survivors-frontend-2026-12-02/standalone-advanced-progression.js ro-survivors-frontend-2026-12-02/standalone-abyss-lake.js ro-survivors-frontend-2026-12-02/standalone-nameless-abbey.js ro-survivors-frontend-2026-12-02/standalone-card-triggers.js ro-survivors-frontend-2026-12-02/standalone-awakening.js ./ro-survivors-frontend-2026-12-02/
COPY ro-survivors-frontend-2026-12-02/standalone-stealth.js ./ro-survivors-frontend-2026-12-02/
COPY ro-survivors-frontend-2026-12-02/extensions/pk-arena/protocol.js ./ro-survivors-frontend-2026-12-02/extensions/pk-arena/
COPY ro-survivors-frontend-2026-12-02/extensions/new-year/cards.js ./ro-survivors-frontend-2026-12-02/extensions/new-year/
COPY ro-survivors-frontend-2026-12-02/standalone-guild-war-history.css ./ro-survivors-frontend-2026-12-02/
COPY ro-survivors-frontend-2026-12-02/standalone-pvp-protocol.js ro-survivors-frontend-2026-12-02/standalone-duel-protocol.js ro-survivors-frontend-2026-12-02/standalone-party-protocol.js ro-survivors-frontend-2026-12-02/standalone-world-boss-protocol.js ro-survivors-frontend-2026-12-02/standalone-world-boss-arena-protocol.js ./ro-survivors-frontend-2026-12-02/
# The world boss snapshot lives on a volume; a new named volume takes this owner.
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:8787/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/party-server.mjs"]
