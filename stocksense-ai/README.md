# StockSense AI 📈

> Personal AI-powered stock market intelligence platform

## Features

- Live stock data with interactive charts
- News sentiment analysis (FinBERT)
- AI research assistant (Groq + Ollama)
- ML price direction prediction (XGBoost)
- Trade journal with P&L tracking
- Personal watchlist

## Quick Start

### Backend

From the `stocksense-ai/backend` directory:

1. Create and activate a virtual environment:

   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   ```

2. Install dependencies:

   ```bash
   pip install -r requirements.txt
   ```

3. Copy environment variables (optional keys for full functionality):

   ```bash
   cp .env.example .env
   ```

   Set `NEWS_API_KEY`, `GROQ_API_KEY`, etc. as needed.

4. Run the API:

   ```bash
   uvicorn main:app --reload --port 8000
   ```

5. Verify: open [http://localhost:8000/health](http://localhost:8000/health) — you should see `status`, `services`, `uptime_seconds`, and `timestamp`.

### Frontend

From `stocksense-ai/frontend`:

1. Install dependencies:

   ```bash
   npm install
   ```

2. Start the dev server (proxies API requests to the backend):

   ```bash
   npm run dev
   ```

3. Open [http://localhost:5173](http://localhost:5173).

Ensure the backend is running on port **8000** so the Vite proxy can reach `/api` and `/health`.

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `⌘/Ctrl` + `D` | Go to Dashboard |
| `⌘/Ctrl` + `J` | Go to Journal |
| `⌘/Ctrl` + `W` | Go to Watchlist |
| `⌘/Ctrl` + `K` | Focus search |
| `/` | Focus search |
| `⌘/Ctrl` + `C` | Toggle AI chat drawer |
| `?` | Keyboard shortcuts help |
| `Esc` | Close overlays / blur search |
| `R` | Refresh (Journal / Watchlist / Chart page) |
| `⌘/Ctrl` + `L` | Open Log Trade (Journal page only) |
| `1`–`6` | Chart timeframe (Chart page only) |

## Stack

| Layer | Technology |
|-------|------------|
| Frontend | React 18, Vite, Tailwind CSS, Zustand, Framer Motion, Recharts, Axios |
| Backend | FastAPI, Python 3.11+, Uvicorn |
| AI | Groq (Llama 3.1), Ollama (local), streaming SSE |
| ML | XGBoost, scikit-learn, joblib (`.pkl` models in `backend/data/`) |
| Sentiment | FinBERT (Hugging Face), NewsAPI |
| Data | yfinance, SQLite (trade journal) |

## Disclaimer

**Not financial advice.** For personal learning and research only. Past performance and model outputs do not guarantee future results.
