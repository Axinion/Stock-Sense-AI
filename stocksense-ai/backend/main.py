import os

# Before numpy/torch/xgboost: limit OpenMP/BLAS threads (reduces macOS segfaults
# when FinBERT + XGBoost share one Python process).
for _k, _v in (
    ("OMP_NUM_THREADS", "1"),
    ("OPENBLAS_NUM_THREADS", "1"),
    ("MKL_NUM_THREADS", "1"),
    ("VECLIB_MAXIMUM_THREADS", "1"),
    ("NUMEXPR_NUM_THREADS", "1"),
):
    os.environ.setdefault(_k, _v)

from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.exceptions import HTTPException, RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from routes.ai_chat import router as ai_chat_router
from routes.health import router as health_router
from routes.journal import router as journal_router
from routes.prediction import router as prediction_router
from routes.sentiment import router as sentiment_router
from routes.stocks import router as stocks_router

load_dotenv()

_DATA_DIR = Path(__file__).resolve().parent / "data"
_AAPL_MODEL = _DATA_DIR / "model_AAPL.pkl"

app = FastAPI()


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    if isinstance(exc, (HTTPException, RequestValidationError)):
        raise exc
    return JSONResponse(
        status_code=500,
        content={"error": str(exc), "type": type(exc).__name__},
    )


app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(stocks_router, prefix="/api/stocks", tags=["stocks"])
app.include_router(sentiment_router, prefix="/api/sentiment", tags=["sentiment"])
app.include_router(ai_chat_router, prefix="/api/chat", tags=["chat"])
app.include_router(prediction_router, prefix="/api/predict", tags=["predict"])
app.include_router(journal_router, prefix="/api/journal", tags=["journal"])
app.include_router(health_router)


@app.on_event("startup")
async def startup():
    print(
        """
╔══════════════════════════════════════╗
║       📈 StockSense AI v1.0.0        ║
║   Personal Stock Intelligence Tool   ║
╠══════════════════════════════════════╣
║  Backend:   http://localhost:8000    ║
║  Frontend:  http://localhost:5173    ║
║  API Docs:  http://localhost:8000/docs║
╚══════════════════════════════════════╝
"""
    )
    if _AAPL_MODEL.exists():
        print("✅ ML models found — predictions ready")
    else:
        print("⚠️  No ML models found. Run: python backend/train_models.py")
