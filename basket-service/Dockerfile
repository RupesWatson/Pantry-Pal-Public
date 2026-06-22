# Playwright's official image already contains Chromium + all system libs.
# Keep this version pinned to the `playwright` version in package.json.
FROM mcr.microsoft.com/playwright:v1.48.0-jammy

ENV NODE_ENV=production
WORKDIR /app

# Install prod deps only (tsx is a runtime dep so `npm run start` works without
# a separate build step). Skip the postinstall browser download — the base
# image already ships browsers.
COPY package.json package-lock.json* ./
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
RUN npm install --omit=dev --no-audit --no-fund

COPY . .

EXPOSE 8080
ENV PORT=8080 HOST=0.0.0.0

CMD ["npm", "run", "start"]
