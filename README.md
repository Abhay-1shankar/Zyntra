# Zyntra

Institutional-style paper trading terminal for live crypto and simulated multi-asset CFDs with real-time charting, margin/leverage accounting, SL/TP risk monitoring, and portfolio analytics.

## Live Deployments

- **Frontend:** `<FRONTEND_DEPLOY_URL>` (e.g., `https://zyntra.vercel.app`)
- **Backend API:** `<BACKEND_DEPLOY_URL>` (e.g., `https://zyntra-api.onrender.com`)
- **Health Check:** `<BACKEND_DEPLOY_URL>/api/v1/health`

## Architecture

- **Frontend (`frontend/`)**: Next.js 16 (App Router, TypeScript, Tailwind CSS), TradingView Lightweight Charts v5 (`<canvas>` imperative updates), Zustand market state, Clerk authentication, and `motion/react` UI transitions.
- **Backend (`backend/`)**: FastAPI + async WebSockets (`/ws/market-data`), Binance REST/WS BFF proxy (`BTCUSD`, `ETHUSD`) alongside synthetic market feeds (`XAUUSD`, `EURUSD`, `US500`), real-time SL/TP and stop-out risk engine, and SQLAlchemy async ORM.
- **Database & Auth**: Neon Serverless PostgreSQL (`asyncpg`) with Clerk JWKS JWT verification.

## Local Development

### 1. Environment Setup

Copy the example environment templates and fill in your credentials (never commit `.env` or `.env.local`):

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

### 2. Backend (`backend/`)

```bash
cd backend
python -m venv venv
# Windows PowerShell: .\venv\Scripts\Activate.ps1
# macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 3. Frontend (`frontend/`)

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.
