# Optional hardening: pin a verified SHA256 digest (FROM node:22-slim@sha256:<digest>) before production builds
FROM node:22-slim

WORKDIR /app

# Install production dependencies (includes tailwindcss for CSS build)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy application source and Tailwind config
COPY tailwind.config.js ./
COPY backend ./backend
COPY frontend ./frontend

# Build minified Tailwind CSS and ensure writable data/upload directories
RUN npm run build \
  && mkdir -p /app/backend/data /app/backend/media /app/frontend/static/uploads \
  && chown -R node:node /app

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "start"]
