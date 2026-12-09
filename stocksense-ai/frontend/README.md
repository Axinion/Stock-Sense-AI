# StockSense frontend

React19/Vite/Tailwind/Zustand. Use the [root README](../../README.md) and pinned root `.nvmrc`. `npm ci`, `npm run lint`, `npm test`, `npm run build`, `npm run test:e2e`. The default dev server is loopback with `/api` proxy to the local FastAPI service; synthetic demo setup is `make demo` from the repository root.

Tests cover component/stream contracts and the offline browser workflows. The evidence and prediction UI labels unavailable, provisional, simulated and experimental states. No frontend secrets or raw HTML rendering are required.
