"""Bounded synchronized TTL/LRU. Callers serialize/coalesce fills with lock."""

import threading
import time
from collections import OrderedDict
from typing import Any, Callable


class TTLCache:
    def __init__(
        self,
        size: int = 128,
        ttl: float = 60,
        clock: Callable[[], float] = time.monotonic,
    ):
        self.size, self.ttl, self.clock = size, ttl, clock
        self.lock = threading.RLock()
        self.items: OrderedDict[str, tuple[float, Any]] = OrderedDict()
        self.hits = self.misses = 0

    def get(self, key: str) -> Any:
        with self.lock:
            entry = self.items.get(key)
            if entry and entry[0] > self.clock():
                self.items.move_to_end(key)
                self.hits += 1
                return entry[1]
            self.items.pop(key, None)
            self.misses += 1
            return None

    def set(self, key: str, value: Any) -> None:
        with self.lock:
            self.items[key] = (self.clock() + self.ttl, value)
            self.items.move_to_end(key)
            while len(self.items) > self.size:
                self.items.popitem(last=False)

    def clear(self) -> None:
        with self.lock:
            self.items.clear()
