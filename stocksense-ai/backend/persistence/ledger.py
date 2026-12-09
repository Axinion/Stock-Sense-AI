"""Long-only USD FIFO; Decimal arithmetic, fees in basis/proceeds; missing values remain null."""

from decimal import ROUND_HALF_EVEN, Decimal
from typing import Any

ZERO = Decimal("0")


def number(value: Any) -> Decimal:
    d = Decimal(str(value))
    if not d.is_finite():
        raise ValueError("Finite numeric value required")
    return d


def money(value: Decimal) -> float:
    return float(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_EVEN))


def calculate_pnl(
    trades: list[dict[str, Any]], current_prices: dict[str, Any]
) -> dict[str, Any]:
    grouped: dict[str, list[dict[str, Any]]] = {}
    for trade in trades:
        grouped.setdefault(trade["ticker"], []).append(trade)
    positions = []
    for symbol, rows in grouped.items():
        lots: list[list[Decimal]] = []
        realized = ZERO
        for tr in sorted(rows, key=lambda r: (r["date"], r.get("id", 0))):
            q, px, fee = (
                number(tr["quantity"]),
                number(tr["price_per_share"]),
                number(tr.get("fees", 0)),
            )
            if q <= 0 or px <= 0 or fee < 0:
                raise ValueError(
                    "Positive quantity/price and nonnegative fees required"
                )
            if tr["action"] == "BUY":
                lots.append([q, px + fee / q])
            elif tr["action"] == "SELL":
                if q > sum((lot[0] for lot in lots), ZERO):
                    raise ValueError(f"Oversell rejected for {symbol}; long-only FIFO")
                remaining = q
                realized -= fee
                while remaining > 0:
                    take = min(remaining, lots[0][0])
                    realized += take * (px - lots[0][1])
                    lots[0][0] -= take
                    remaining -= take
                    if lots[0][0] == 0:
                        lots.pop(0)
            else:
                raise ValueError("Unsupported trade side")
        quantity = sum((lot[0] for lot in lots), ZERO)
        basis = sum((q * px for q, px in lots), ZERO)
        current = (
            number(current_prices[symbol])
            if current_prices.get(symbol) is not None
            else None
        )
        value = (
            current * quantity
            if current is not None
            else (ZERO if quantity == 0 else None)
        )
        unrealized = value - basis if value is not None else None
        positions.append(
            {
                "ticker": symbol,
                "status": "open" if quantity else "closed",
                "net_quantity": float(quantity),
                "avg_cost_basis": money(basis / quantity) if quantity else 0,
                "total_invested": money(basis),
                "current_price": money(current) if current is not None else None,
                "current_value": money(value) if value is not None else None,
                "realized_pnl": money(realized),
                "unrealized_pnl": money(unrealized) if unrealized is not None else None,
                "unrealized_pnl_pct": float(unrealized / basis * 100)
                if unrealized is not None and basis
                else (0 if not basis else None),
                "total_pnl": money(realized + unrealized)
                if unrealized is not None
                else None,
            }
        )
    return {"positions": positions}
