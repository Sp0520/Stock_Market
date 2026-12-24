# FinNexa Architecture Guide

## Repository Layout

FinNexa contains the active **Node.js + Express + React (Vite)** platform alongside retained legacy PHP entrypoints.

| Path | Purpose |
| --- | --- |
| `server/` | Express API server, SSE streaming, modular routers, domain engines, MySQL persistence, and tests |
| `client/` | React + Vite frontend (`CanvasChart`, Trading Terminal, Portfolio, F&O, IPO, Mutual Funds, SIP, Wallet & Broker, Admin) |
| `docs/` | Architecture notes and historical reports (legacy `docs/reports/` files are preserved and not imported at runtime) |
| `*.php` (root) | Legacy PHP files retained for compatibility with `Dockerfile` / historical references — not used by the Render Node.js service |

## Modular Backend Routers (`server/routes/`)

| Router | Mounted At | Responsibilities |
| --- | --- | --- |
| `health.js` | `/api` | `GET /api/health` readiness & uptime check |
| `news.js` | `/api` | `GET /api/news` (headlines + corporate actions), `GET /api/news/live` |
| `fno.js` | `/api` | `GET /api/fno/underlyings`, `GET /api/fno/chain`, `POST /api/fno/estimate`, `GET /api/fno/positions`, `POST /api/fno/order` (open, add, partial/full square-off) |
| `broker.js` | `/api` | `/api/broker/supported`, `/feed/status`, `/status`, `/connect`, `/mode`, `/disconnect`, `/funds`, `/holdings`, `/order` |
| `triggers.js` | `/api/orders/triggers` | Stop-loss, target, and GTT order trigger management |
| `logos.js` | `/api/logo` | SSRF-safe cached stock logo proxy |
| `analytics.js` | `/api` | Portfolio tax report (STCG/LTCG), equity curve performance, admin audit logs |
| `announcements.js` | `/api` | Public announcements listing and admin management |

## Core Backend Services (`server/services/`)

- `marketEngine.js` — Trade charges calculation, market status, SSE `marketEvents` bus
- `fnoEngine.js` — F&O underlyings, Black-Scholes-style option chain builder, F&O charges
- `brokerEngine.js` — REST adapters for DhanHQ, Upstox v2, Zerodha Kite, Angel One SmartAPI, and Razorpay orders
- `brokerFeedBridge.js` — Unified normalizer and tick ingestion bridge (`DHAN` / `UPSTOX` / `ZERODHA`) emitting `BROKER_LIVE` ticks onto `marketEvents`
- `portfolioHydrator.js` — Hydrates extended MySQL records (`mutual_fund_holdings`, `sip_plans`, `ipo_applications`, `bank_accounts`, `fno_positions`)
- `dataRepo.js` & `persistenceService.js` — Extended schema migrations (`001_extended_schema.sql`) and DB write-through repositories
- `sipScheduler.js` — Hourly due-SIP runner (skipped when `NODE_ENV=test`, cleared on graceful shutdown)
- `xirrService.js` — Real CAGR/XIRR portfolio return calculation
- `taxReportService.js` & `equityCurveService.js` — Capital gains reporting and equity curve analytics
- `orderTriggers.js` — Evaluates stop-loss/target/GTT triggers and emits SSE `trigger` events
- `auditService.js` — Structured security/order audit logging (`req.ip` safe behind proxy)
- `aiEngine.js` — Stock insights and portfolio health analysis

## Modular Frontend API Layer (`client/src/services/api/`)

New and migrated views import from the barrel module `client/src/services/api/index.js`:

- `core.js` — Base URL resolution, auth headers, `401` token-expiry event dispatch (`finnexa:auth-expired`)
- `auth.js` — Login, signup, logout, forgot/reset password OTP
- `market.js` — Indices, equity directory search, quotes, historical charts
- `orders.js` — Charge estimator, order placement, transactions
- `fno.js` — F&O underlyings, option chain, positions, orders
- `wealth.js` — Mutual fund and SIP redemption/withdrawal
- `news.js` — News headlines + corporate actions with offline fallback
- `broker.js` — Supported brokers, WebSocket feed status, broker connect/mode/disconnect, funds, holdings, live order

Legacy `client/src/services/api.js` remains during incremental migration for views relying on heavy client-side offline fallbacks (such as the full NSE/BSE master directory fallback).

## Real Broker WebSocket Feed Bridge

`server/services/brokerFeedBridge.js` normalizes live tick payloads from **DhanHQ**, **Upstox**, and **Zerodha Kite** into the unified FinNexa SSE tick schema:

```js
const { ingestBrokerTicks } = require('./server/services/brokerFeedBridge');
ingestBrokerTicks('ZERODHA', rawTicks);
```

- When no broker WebSocket stream is connected, the bridge stays in `SIMULATED_FALLBACK` mode and `GET /api/broker/feed/status` reports `active: false`.
- Once a broker WebSocket client feeds ticks into `ingestBrokerTicks(brokerId, rawTicks)`, `dataMode` switches to `BROKER_LIVE` and ticks fan out to all SSE clients.
- Broker credentials are encrypted at rest with AES via `server/utils/crypto.js`.

## Required Production Environment Variables (Render)

| Variable | Purpose |
| --- | --- |
| `JWT_SECRET` | Persistent signing secret so tokens stay valid across redeploys |
| `ENCRYPTION_KEY` | Persistent key for encrypting broker API credentials |
| `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL` | MySQL persistence connection (with optional TLS) |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Enables live Razorpay Checkout for deposits; without them, the built-in simulated payment method modal is used |
| `CORS_ORIGINS` | Allowed frontend origins |

Check **Admin → System Health** (`AdminHealthPanel`) to confirm `JWT_SECRET` and `ENCRYPTION_KEY` persistence status at runtime.

## Charting Engine Note

`client/src/components/dashboard/CanvasChart.jsx` is a zero-dependency interactive HTML5 Canvas chart supporting candlestick/area/line modes, `ResizeObserver`, wheel zoom, drag-to-pan, latest-price line, EMA/SMA/RSI/BB/MACD indicators, and BUY/SELL trade markers.

To optionally swap in TradingView's `lightweight-charts` in an environment with npm registry access:

```bash
npm --prefix client install lightweight-charts
```
