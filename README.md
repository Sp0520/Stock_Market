# FinNexa — Indian Stock Market Trading Platform (NSE & BSE)

A full-stack **Indian Stock Market Trading Platform** inspired by Groww, Zerodha Kite, Upstox, Dhan, and TradingView. Built with **React 18 + Vite + Tailwind CSS** on the frontend and **Node.js + Express + MySQL** (with resilient in-memory sandbox fallback) on the backend.

---

## Key Features

- **NSE & BSE Coverage (7,900+ Listings)**: Live quotes, A-Z paginated directory, fuzzy search, and SSRF-safe cached stock logo proxy (`/api/logo/:symbol`).
- **Interactive Chart Terminal**: Extracted `CanvasChart` with `ResizeObserver` DPR scaling, wheel zoom, drag-to-pan, crosshair scrubbing (mouse & touch), volume overlay, EMA(9), SMA(20), Bollinger Bands, RSI, and MACD.
- **Order Execution & Live Trigger Alerts**: Market, Limit, Stop-Loss, Target, and GTT orders with Indian statutory fee breakdowns (Brokerage ₹20 cap, STT, Exchange fee, GST 18%, SEBI, Stamp Duty). Triggered orders push live via SSE (`event: trigger`) to `NotificationCenter`.
- **F&O, IPOs, Mutual Funds, SIPs & AI Analytics**: Option chain + strategy builder + payoff chart, IPO ASBA applications, AMFI mutual fund comparison, SIP planner, STCG/LTCG tax report with CSV & printable export, equity curve vs NIFTY 50, and portfolio rebalancer.
- **Multi-language & Theme Support**: EN / हिंदी / ગુજરાતી translations (`LanguageContext`), dark/light theme switcher, `Ctrl+K` command palette, PWA service worker (cache-first for hashed `/assets/*`, network-first for HTML shell).
- **Security & Production Hardening**:
  - 2FA OTP login/signup + full **Forgot / Reset Password** OTP flow
  - **Session Token Revocation** (`POST /api/auth/logout`)
  - **Content-Security-Policy (CSP)**, `X-Frame-Options`, `nosniff`, HSTS, and `trust proxy`-safe rate limiting
  - **AES-256-GCM** broker credential encryption & HMAC-verified Razorpay orders with replay protection
  - Zero-dependency **gzip compression**, bounded-concurrency Yahoo Finance batch refresh with circuit breaker, and graceful `SIGTERM`/`SIGINT` shutdown
  - Paper-trading **sandbox reset** for both regular users (`POST /api/portfolio/reset`) and isolated admin preview (`POST /api/admin/personal/reset`)

---

## Technology Stack

- **Frontend**: React 18, Vite 6, Tailwind CSS 3, Lucide Icons, Playwright E2E
- **Backend**: Node.js 22, Express 4, JWT, bcryptjs, Nodemailer, built-in `zlib` gzip compression, Node `--test` runner
- **Database**: MySQL (`mysql2/promise` with optional TLS via `DB_SSL=true`) + automatic in-memory fallback when DB is offline
- **Deployment**: Docker (`Dockerfile`), Render Blueprint (`render.yaml`), and GitHub Actions CI (`.github/workflows/ci.yml`)

---

## Quick Start

### Option A: Modern React + Node.js Platform

```bash
# Install dependencies & build frontend
npm run build

# Start Express API + built React SPA on http://localhost:5000
npm start
```

### Development & Verification

```bash
# Run automated backend, security & Phase 10 tests
npm test

# Lint frontend (zero warnings enforced in CI)
npm --prefix client run lint -- --max-warnings=0

# Build production client bundle
npm --prefix client run build

# Run Playwright E2E smoke & critical flow tests
cd client && npx playwright test
```

### Option B: Legacy PHP + MySQL (XAMPP)

The root directory also retains the original PHP/MySQL implementation (`login.php`, `dashboard.php`, `market.php`, `stock_market_application.sql`) for local Apache/XAMPP usage.

---

## Key REST API Endpoints

| Endpoint | Method | Auth | Description |
| :--- | :--- | :--- | :--- |
| `/api/health` | GET | Public | Health check, DB mode, IST market status & metrics |
| `/api/stream/market` | GET | Public/Token | SSE live ticks & private user trigger notifications |
| `/api/auth/send-otp` | POST | Public | Send OTP for login or signup |
| `/api/auth/signup` | POST | Public | Register user with PAN/mobile/email validation |
| `/api/auth/login` | POST | Public | Password + OTP login issuing JWT |
| `/api/auth/logout` | POST | Bearer | Revoke current session JWT |
| `/api/auth/forgot-password` | POST | Public | Send 6-digit password reset OTP |
| `/api/auth/reset-password` | POST | Public | Verify reset OTP & update password |
| `/api/stocks/directory` | GET | Public | Paginated A-Z NSE/BSE directory (cached + gzip) |
| `/api/stocks/:symbol/chart` | GET | Public | OHLC candle history |
| `/api/orders/estimate` | POST | Public | Indian statutory charges estimate |
| `/api/orders/place` | POST | Bearer | Execute Buy/Sell paper order |
| `/api/orders/triggers` | GET/POST/DELETE | Bearer | Manage SL, Target & GTT trigger orders |
| `/api/portfolio/unified` | GET | Bearer | Unified multi-asset portfolio & P&L |
| `/api/portfolio/tax-report` | GET | Bearer | STCG / LTCG capital gains estimate |
| `/api/portfolio/performance` | GET | Bearer | Equity curve, drawdown, alpha & Sharpe |
| `/api/portfolio/reset` | POST | Bearer | Reset paper-trading sandbox to ₹1,25,000 |
| `/api/fno/underlyings` & `/chain` | GET | Public | F&O underlyings & option chain |
| `/api/ipos`, `/api/mutual-funds`, `/api/sip` | GET/POST | Mixed | IPOs, Mutual Funds & SIP management |
| `/api/razorpay/create-order` & `/verify` | POST | Bearer | HMAC-verified wallet deposit simulation |
| `/api/logo/:symbol` | GET | Public | Cached, SSRF-safe stock logo proxy |
| `/api/admin/*` | GET/POST/PUT/DELETE | Admin | Owner-only console & audit logs |

---

## License

ISC License.
