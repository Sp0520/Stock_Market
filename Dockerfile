# Stage 1: Build React client bundle with Node 22 LTS
FROM node:22-slim AS client-builder
WORKDIR /build/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# Stage 2: Production runtime (PHP 8.2 + Apache + Node.js 22 LTS)
FROM php:8.2-apache

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    gnupg \
    ca-certificates \
    && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && docker-php-ext-install mysqli pdo pdo_mysql \
    && apt-get clean && rm -rf /var/lib/apt/lists/*

# Enable Apache modules and reverse proxy /api to Node server
RUN a2enmod rewrite headers proxy proxy_http \
    && printf "ProxyPass /api http://127.0.0.1:5000/api retry=0 timeout=60\nProxyPassReverse /api http://127.0.0.1:5000/api\nProxyPreserveHost On\n" > /etc/apache2/conf-available/node-api-proxy.conf \
    && a2enconf node-api-proxy

WORKDIR /var/www/html

# Install backend production dependencies first for better layer caching
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund

# Copy application sources (filtered by .dockerignore)
COPY . /var/www/html/
COPY --from=client-builder /build/client/dist /var/www/html/client/dist

# Permissions & log directory
RUN mkdir -p /var/www/html/logs \
    && chown -R www-data:www-data /var/www/html \
    && chmod -R 755 /var/www/html \
    && chmod +x /var/www/html/start.sh

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fsS http://127.0.0.1:5000/api/health || exit 1

CMD ["/var/www/html/start.sh"]
