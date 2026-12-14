#!/bin/sh
# Start the Node.js API server in the background with auto-restart supervisor
(
  while true; do
    echo "[$(date)] Starting Node.js API server on port 5000..."
    PORT=5000 node /var/www/html/server/server.js
    EXIT_CODE=$?
    echo "[$(date)] Node.js API server exited with code $EXIT_CODE. Restarting in 2s..."
    sleep 2
  done
) &

# Brief pause to ensure Node.js server starts listening
sleep 2

# Run Apache in the foreground as the primary process
exec apache2-foreground