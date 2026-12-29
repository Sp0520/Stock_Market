# Deployment Guide for Render.com

This repository is pre-configured for automated deployment on **Render.com** using **Node.js 22 + Express + React 18 (Vite)** with **MySQL** (`mysql2/promise`).

> **Important:** The platform is ready to launch as a **paper-trading, educational, and portfolio-tracking app**. It uses unofficial Yahoo Finance feeds with simulated fallbacks and simulated order/ASBA workflows by default—it is **not** SEBI-registered or licensed for real-money public brokerage.

---

## 🚀 Deployment Instructions (Step-by-Step)

### Option 1: Automatic Blueprint Deployment (Recommended)

1. Push your latest code to GitHub.
2. Log into [Render.com Dashboard](https://dashboard.render.com/).
3. Click **New +** → **Blueprint**.
4. Connect your GitHub repository.
5. Render will detect `render.yaml` and configure:
   - **Name**: `indian-stock-market-platform`
   - **Runtime**: `Node` (version `22`)
   - **Build Command**: `npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
   - **Auto-generated secrets**: `JWT_SECRET`, `ENCRYPTION_KEY`, `ADMIN_PASSWORD`
   - **Strict mode**: `STRICT_ENV=true` (fails fast if required secrets are missing or weak)
6. Click **Apply**.

---

### Option 2: Manual Web Service Setup

1. On Render Dashboard, click **New +** → **Web Service**.
2. Select your repository.
3. Configure:
   - **Runtime**: `Node`
   - **Build Command**: `npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
4. Add the required environment variables listed below, then click **Create Web Service**.

---

## 💾 Connecting MySQL (Required for Persistence)

The Node.js backend uses **MySQL** (`mysql2/promise`, configured in [`server/config/db.js`](file:///c:/xampp/htdocs/stock_market/server/config/db.js)). If no database is configured, it falls back to an **in-memory store** and all data resets on every restart or deploy.

1. Provision a managed MySQL instance (e.g., Aiven, PlanetScale, Railway, TiDB Cloud, or Clever Cloud).
2. Import the base schema from `stock_market_application.sql`.
3. Set these environment variables in Render:
   - `DB_HOST`: Your MySQL hostname
   - `DB_USER`: Database username
   - `DB_PASS`: Database password
   - `DB_NAME`: Database name (e.g. `stock_market_application`)
   - `DB_PORT`: `3306` (or your provider's port)
   - `DB_SSL`: `true` (recommended for cloud MySQL)
   - `DB_SSL_REJECT_UNAUTHORIZED`: `true` (set `false` only if your provider uses a self-signed certificate)
4. Run SQL migrations once from Render Shell (or a one-off job):
   ```bash
   npm run migrate
   ```

---

## 🔐 Required & Recommended Environment Variables

| Variable | Required | Notes |
| :--- | :---: | :--- |
| `NODE_ENV` | Yes | `production` |
| `STRICT_ENV` | Recommended | `true` — refuses to start with weak/missing secrets |
| `JWT_SECRET` | Yes | Auto-generated in `render.yaml` (`openssl rand -hex 32`) |
| `ENCRYPTION_KEY` | Yes | Auto-generated in `render.yaml` (AES-256-GCM broker credentials) |
| `ADMIN_PASSWORD` | Yes | Auto-generated in `render.yaml`; rotate to a strong custom password |
| `CORS_ORIGIN` | Optional | Comma-separated allowlist for cross-origin frontends; leave blank for same-origin |
| `DB_HOST`, `DB_USER`, `DB_PASS`, `DB_NAME`, `DB_PORT`, `DB_SSL` | Yes (for persistence) | Managed MySQL connection |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` or `RESEND_API_KEY` | Recommended | Enables real email OTP delivery (otherwise OTP is `SIMULATED`) |
| `TWILIO_*` or `FAST2SMS_API_KEY` | Optional | Enables real SMS OTP delivery |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Optional | Verification fails closed in production when `RAZORPAY_KEY_SECRET` is blank |

---

## Legacy PHP Platform Note

The root directory still contains the original PHP/MySQL app (`index.php`, `login.php`, `conn.php`, etc.).
- **`render.yaml`** deploys **only the Node.js + React** platform (recommended).
- **`Dockerfile`** bundles PHP 8.2 + Apache + Node.js together with Apache proxying `/api` to Node.

---

## ✅ Pre-Launch Verification Checklist

- [ ] `npm test` passes (backend & security tests)
- [ ] `npm --prefix client run lint -- --max-warnings=0` passes
- [ ] `npm --prefix client run build` succeeds
- [ ] Managed MySQL provisioned, `stock_market_application.sql` imported, and `npm run migrate` executed
- [ ] `STRICT_ENV=true`, `JWT_SECRET`, `ENCRYPTION_KEY`, and `ADMIN_PASSWORD` set
- [ ] Email/SMS OTP provider configured and tested
- [ ] `/api/health` returns `200 OK` with database connected
- [ ] Clear **Paper Trading / Educational — Not SEBI Registered** disclaimer, Terms of Service, and Privacy Policy published
- [ ] Automated DB backups and uptime monitoring enabled
