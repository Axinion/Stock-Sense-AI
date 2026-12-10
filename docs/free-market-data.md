# Market movers and free news sources

The **Movers** sidebar opens `/movers`: up to five gainers and five losers ranked independently by percentage change versus the previous regular close. Select **Pre-market** or **Regular session**. Price/volume filters define the universe; this is not an exhaustive guarantee covering all US securities. Defaults: primary USD stocks on NASDAQ/NYSE/AMEX, price at least $1, session volume at least 10,000 shares. Lower filters to include smaller/less liquid names.

Live snapshots use TradingView's publicly reachable scanner, an **unofficial interface**, with unknown delay and no availability guarantee. No new key is needed. Public reachability is not a license to redistribute exchange data; review provider terms before hosting or commercial use. The provider timestamp is shown without claiming it is a verified last-trade timestamp. Snapshots are cached for 120 seconds and refresh is manual. Symbols without the requested session date, missing values, nonfinite numbers, duplicates, wrong-sign moves, and insufficient liquidity are excluded. Empty/unavailable/partial coverage is explicit; no synthetic fallback. Regular-session data before the open uses the previous exchange session. Pre-market on a non-trading date uses the latest exchange session, labeled with its date. Demo mode returns authored fixtures labeled simulated.

**News context** queries the existing configured provider only when requested, using company names for unfamiliar symbols rather than relying on short tickers. It shows at most five dated headlines from the past 72 hours (demo fixtures are exempt). Detected earnings, acquisitions, clinical updates and other topics cite headline IDs. These are keyword-derived *possible catalysts*, not LLM causal conclusions. No new Groq request is made. No matches/provider failure means the cause is unconfirmed. Headlines without original source links stay unlinked. The separate ticker/company-name search can investigate names outside the top five (e.g., `MOD`, Modexus). News is cached five minutes.

## Provider options checked December 9, 2026

| Source | Suitable use | Limits / requirements |
| --- | --- | --- |
| [FreeNewsAPI.io](https://www.freenewsapi.io/docs/) | Existing app integration; company headline search | Own free key; title-only list endpoint; headline metadata lacks original article URLs. Detail requests are separate and not fetched automatically. |
| [Finnhub company news](https://finnhub.io/docs/api/company-news) | Additional ticker-specific company-news option | Own account/key; verify current free account entitlements/rate limits. Not yet integrated. |
| [Alpha Vantage movers](https://www.alphavantage.co/documentation/#gainers-losers) | Official documented gainers/losers endpoint | Free defaults update at end of day; intraday/delayed entitlement is premium. Not a free live pre-market replacement. Not integrated. |
| [TradingView scanner](https://www.tradingview.com/support/solutions/43000474413-i-need-access-to-your-api-in-order-to-get-data-or-indicator-values/) | Current no-key snapshot adapter | TradingView does not offer a general supported public market-data API. Adapter is unofficial; access/delay/coverage can change. |

[TradingView extended-session calculation definitions](https://www.tradingview.com/support/solutions/43000775782-how-are-the-most-popular-filters-connected-with-pre-market-and-post-market-calculated/) describe the session metrics. [Alpaca movers](https://docs.alpaca.markets/us/reference/movers-1) reset at the open and show the previous day's movers until then, so that endpoint is not a pre-market ranking replacement.

## Local endpoints

- `GET /api/stocks/movers?session=premarket&min_price=1&min_volume=10000`
- `GET /api/stocks/movers?session=regular&min_price=1&min_volume=10000`
- `GET /api/stocks/movers/MOD/news?name=Modexus`

Existing `X-StockSense-Mode` request isolation applies. No new dependencies or credentials are introduced. The chart page's prices still use completed daily closes; mover snapshot prices have their own labeled basis.

## News opportunities

`/opportunities` is separate from price movers. It ranks up to five bullish and five bearish company catalysts from 24–72 hours of news. These are experimental research scores, not calibrated probabilities, causal findings, or demonstrated trading signals. Slots stay empty when evidence is insufficient. Listings, liquidity, borrow availability and company/ticker associations are not independently verified.

[AlphAI](https://alphai.io/developers) supplies ticker-specific sentiment, reasoning and original article links. Save `ALPHAI_API_KEY` in the private backend `.env`, then restart the backend. The existing Groq and FreeNewsAPI integrations remain available. Credentials never go to the browser. As reviewed December 9, 2026, the [free plan](https://alphai.io/pricing) allows 100 REST calls/day and 20/minute. This adapter reads at most two 20-item pages per scan, caches each source/window for 15 minutes, and persists an app-only budget of 90 calls per UTC day. Other clients using the same key can exhaust the provider quota sooner. Refresh reloads that cached snapshot; it does not bypass the budget.

Without an AlphAI key, Auto uses bounded, unofficial Yahoo public news searches with conservative single-ticker directional rules. This has narrower coverage and lower-quality interpretation. A configured provider failure is shown explicitly rather than silently substituted. Neither source scans the whole market. Demo mode shows ten clearly synthetic, fictitious symbols and never claims a real price reaction.

Scores add materiality (up to 25), directional evidence (25), freshness (25 with a 24-hour half-life), relevance (15) and distinct supporting stories (10), then reduce the result for conflicting evidence. Story IDs, duplicate titles and duplicate URLs count once per ticker. Near-balanced contradictory news is excluded. Provider confidence refers to its interpretation of news, not the probability of future returns. Generic meeting announcements and neutral stories do not qualify.

Each card exposes dated original evidence and the calculation. **Check price reaction** fetches completed 15-minute bars on demand, comparing the last bar completed before the earliest article found with the latest completed bar. Data delay is unknown; this is an observed historical reaction, not proof of causality, the first disclosure, or remaining upside/downside. No observed bars means unavailable, never zero movement.

- `GET /api/opportunities?hours=48&source=auto` (`auto`, `alphai`, `yahoo`)
- `GET /api/opportunities/AAPL/reaction?published_at=<timezone-aware ISO timestamp>`

Existing per-request demo/market isolation applies. The AlphAI key is optional and no new dependency is required.
