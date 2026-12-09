import re
from typing import Annotated

from pydantic import AfterValidator

_PATTERN = re.compile(r"(?:[A-Z][A-Z0-9]{0,9}(?:[.-][A-Z0-9]{1,5})?|\^[A-Z]{1,8})\Z")


def canonical_symbol(value: str) -> str:
    symbol = value.strip().upper()
    if not _PATTERN.fullmatch(symbol):
        raise ValueError("Invalid ticker; use a symbol such as AAPL, BRK-B or ^GSPC")
    return symbol


Symbol = Annotated[str, AfterValidator(canonical_symbol)]
