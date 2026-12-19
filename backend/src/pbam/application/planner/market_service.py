"""Market price fetching service — server-side proxy eliminates CORS issues."""
from __future__ import annotations

import asyncio
import functools
from datetime import datetime, timezone
from decimal import Decimal
from uuid import uuid4

# import httpx  # not needed for yfinance

from pbam.domain.planner.entities import MarketPrice
from pbam.domain.planner.repositories import IMarketPriceRepository


# Legacy provider configurations — kept for reference, yfinance is now the default
# _PROVIDERS = {
#     "itick": {
#         "build_url": lambda sym, key: (
#             f"https://api.itick.org/stock/tick?region=TH&code={sym}&token={key}"
#         ),
#         "parse": lambda json: (
#             {"price": Decimal(str(json["data"]["ld"] or json["data"]["c"]))}
#             if json.get("data") and (json["data"].get("ld") or json["data"].get("c"))
#             else None
#         ),
#     },
#     "twelvedata": {
#         "build_url": lambda sym, key: (
#             f"https://api.twelvedata.com/quote?symbol={sym}&exchange=SET&apikey={key}"
#         ),
#         "parse": lambda json: (
#             {"price": Decimal(str(json["close"]))}
#             if json.get("close")
#             else None
#         ),
#     },
#     "alphavantage": {
#         "build_url": lambda sym, key: (
#             f"https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol={sym}.BK&apikey={key}"
#         ),
#         "parse": lambda json: (
#             {"price": Decimal(str(json["Global Quote"]["05. price"]))}
#             if json.get("Global Quote", {}).get("05. price")
#             else None
#         ),
#     },
#     "fcsapi": {
#         "build_url": lambda sym, key: (
#             f"https://api-v4.fcsapi.com/stock/latest?symbol=SET:{sym}&access_key={key}"
#         ),
#         "parse": lambda json: (
#             {"price": Decimal(str(json["response"][0]["c"]))}
#             if json.get("response") and len(json["response"]) > 0
#             else None
#         ),
#     },
#     "marketstack": {
#         "build_url": lambda sym, key: (
#             f"http://api.marketstack.com/v1/eod/latest?access_key={key}&symbols={sym}.XBKK"
#         ),
#         "parse": lambda json: (
#             {"price": Decimal(str(json["data"][0]["close"]))}
#             if json.get("data") and len(json["data"]) > 0
#             else None
#         ),
#     },
# }


def _yfinance_fetch_batch(symbols: list[str], exchange: str) -> dict[str, dict]:
    """Fetch multiple prices via yfinance in one call (sync — runs in thread)."""
    import yfinance as yf

    ticker_symbols = [
        f"{s}.BK" if exchange.upper() == "SET" else s
        for s in symbols
    ]

    try:
        tickers = yf.Tickers(" ".join(ticker_symbols))
        results: dict[str, dict] = {}
        for orig_sym, tk_sym in zip(symbols, ticker_symbols):
            try:
                info = tickers.tickers[tk_sym].info or {}
                price_val = info.get("regularMarketPrice") or info.get("currentPrice")
                if not price_val:
                    continue
                entry: dict = {"price": Decimal(str(price_val))}
                div = info.get("dividendRate") or info.get("trailingAnnualDividendRate")
                if div and float(div) > 0:
                    entry["dividend"] = Decimal(str(div))
                results[orig_sym] = entry
            except Exception:
                continue
        return results
    except Exception:
        return {}


def _yfinance_lookup(symbol: str, exchange: str) -> dict | None:
    """Look up a symbol via yfinance — returns name, price, dividend, sector (sync)."""
    import yfinance as yf

    ticker_symbol = f"{symbol}.BK" if exchange.upper() == "SET" else symbol

    try:
        ticker = yf.Ticker(ticker_symbol)
        info = ticker.info or {}

        price_val = info.get("regularMarketPrice") or info.get("currentPrice")
        if not price_val:
            return None

        result: dict = {
            "symbol": symbol.upper(),
            "name": info.get("shortName") or info.get("longName") or symbol,
            "exchange": exchange,
            "price": Decimal(str(price_val)),
            "currency": info.get("currency"),
            "sector": info.get("sector"),
        }

        div = info.get("dividendRate") or info.get("trailingAnnualDividendRate")
        if div and float(div) > 0:
            result["dividend_per_share"] = Decimal(str(div))

        return result
    except Exception:
        return None


async def lookup_symbol(symbol: str, exchange: str = "SET") -> dict | None:
    """Look up a stock symbol via yfinance. Returns name, price, dividend, sector."""
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(
        None, functools.partial(_yfinance_lookup, symbol, exchange)
    )


async def fetch_market_price(
    *,
    symbol: str,
    exchange: str = "SET",
    provider: str = "yfinance",
    api_key: str = "",
    price_repo: IMarketPriceRepository,
) -> MarketPrice | None:
    """Fetch a single stock price via yfinance and cache it."""
    loop = asyncio.get_running_loop()
    batch = await loop.run_in_executor(
        None, functools.partial(_yfinance_fetch_batch, [symbol], exchange)
    )
    parsed = batch.get(symbol)
    if not parsed:
        return None

    mp = MarketPrice(
        id=uuid4(),
        symbol=symbol,
        exchange=exchange,
        price=parsed["price"],
        dividend_per_share=parsed.get("dividend"),
        fetched_at=datetime.now(timezone.utc),
        provider="yfinance",
    )
    await price_repo.save(mp)
    return mp


async def fetch_market_prices_batch(
    *,
    symbols: list[str],
    exchange: str = "SET",
    provider: str = "yfinance",
    api_key: str = "",
    price_repo: IMarketPriceRepository,
) -> list[MarketPrice]:
    """Fetch multiple stock prices via yfinance in one call."""
    if not symbols:
        return []

    loop = asyncio.get_running_loop()
    batch_results = await loop.run_in_executor(
        None, functools.partial(_yfinance_fetch_batch, symbols, exchange)
    )

    results = []
    for sym, parsed in batch_results.items():
        mp = MarketPrice(
            id=uuid4(),
            symbol=sym,
            exchange=exchange,
            price=parsed["price"],
            dividend_per_share=parsed.get("dividend"),
            fetched_at=datetime.now(timezone.utc),
            provider="yfinance",
        )
        await price_repo.save(mp)
        results.append(mp)
    return results
