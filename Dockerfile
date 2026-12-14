FROM php:8.2-apache

# Install Node.js (v18), NPM, curl, and PHP extensions
RUN apt-get update && apt-get install -y \
    curl \
    gnupg \
    && curl -fsSL https://deb.nodesource.com/setup_18.x | bash - \
    && apt-get install -y nodejs \
    && docker-php-ext-install mysqli pdo pdo_mysql \
    && apt-get clean && rm -rf /var/lib/apt/lists/*

# Enable Apache modules and configure robust reverse proxy for Node API
RUN a2enmod rewrite headers proxy proxy_http \
    && echo "ProxyPass /api http://127.0.0.1:5000/api retry=0 timeout=60\nProxyPassReverse /api http://127.0.0.1:5000/api\nProxyPreserveHost On" > /etc/apache2/conf-available/node-api-proxy.conf \
    && a2enconf node-api-proxy


# Set working directory
WORKDIR /var/www/html

# Copy application files
COPY . /var/www/html/

# Run React build inside the container to compile client/dist
RUN npm run build

# Set proper permissions for Apache user
RUN chown -R www-data:www-data /var/www/html
RUN chmod -R 755 /var/www/html

# Create logs directory with proper permissions
RUN mkdir -p /var/www/html/logs && chown www-data:www-data /var/www/html/logs && chmod 755 /var/www/html/logs

# Expose port
EXPOSE 80

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD curl -f http://localhost/ || exit 1

# Make start script executable
RUN chmod +x /var/www/html/start.sh

# Run start script as default command
CMD ["/var/www/html/start.sh"]