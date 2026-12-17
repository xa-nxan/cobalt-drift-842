"""
FastAPI Router for Tick Database, Verified MT5 Downloader, Replay Engine & Paper Broker.
"""

from __future__ import annotations

import asyncio
import datetime
import json
import time
from typing import Any, Dict, List, Optional

import MetaTrader5 as mt5
import numpy as np
from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel

from app.mt5_worker import mt5_worker
from app.replay_engine import replay_manager
from app.tick_downloader import download_manager
from app.tick_store import (
    ALL_TIMEFRAMES,
    REPLAY_PRIORITY_SYMBOLS,
    TF_SECONDS,
    TICK_FLAG_BID,
    normalize_symbol_id,
    symbol_id_to_mt5,
    tick_store,
)

MT5_TF_ENUM: Dict[str, int] = {
    "M1": mt5.TIMEFRAME_M1,
    "M5": mt5.TIMEFRAME_M5,
    "M15": mt5.TIMEFRAME_M15,
    "M30": mt5.TIMEFRAME_M30,
    "H1": mt5.TIMEFRAME_H1,
    "H4": mt5.TIMEFRAME_H4,
    "1D": mt5.TIMEFRAME_D1,
}

replay_router = APIRouter()


# ─────────────────────────────────────────────────────────────────────────────
# REQUEST MODELS
# ─────────────────────────────────────────────────────────────────────────────

class TickDownloadRequest(BaseModel):
    symbols: Optional[List[str]] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    force: bool = False


class ReplayCutRequest(BaseModel):
    session_id: str = "default"
    symbol: str = "FX_Vol_20"
    cursor_msc: Optional[int] = None
    timeframe: str = "H1"
    htf_timeframe: Optional[str] = None
    limit: int = 3000
    min_start_sec: Optional[int] = None


class ReplayStepRequest(BaseModel):
    session_id: str = "default"
    step_ticks: Optional[int] = None
    step_bars: Optional[int] = None
    step_tf: Optional[str] = None


class ReplayOrderRequest(BaseModel):
    session_id: str = "default"
    symbol: str
    action: str
    order_type: str = "Market"
    volume: float = 0.01
    price: float = 0.0
    sl: float = 0.0
    tp: float = 0.0
    timeframe: str = "M15"
    comment: str = ""


class ReplayLotCalcRequest(BaseModel):
    session_id: str = "default"
    symbol: str
    action: str
    entry: float
    sl: float
    target_risk_usd: Optional[float] = None
    target_risk_pct: Optional[float] = None


class ReplayRiskCalcRequest(BaseModel):
    session_id: str = "default"
    symbol: str
    action: str
    volume: float
    entry: float
    sl: float = 0.0
    tp: float = 0.0


class ReplayModifyPosRequest(BaseModel):
    session_id: str = "default"
    ticket: int
    sl: float
    tp: float


class ReplayModifyOrderRequest(BaseModel):
    session_id: str = "default"
    ticket: int
    price: float
    sl: float
    tp: float


class ReplayPartialCloseRequest(BaseModel):
    session_id: str = "default"
    ticket: int
    pct: float = 50.0


class ReplayTicketRequest(BaseModel):
    session_id: str = "default"
    ticket: int


class ReplayLockProfitRequest(BaseModel):
    session_id: str = "default"
    ticket: int
    lock_type: str = "breakeven"


class ReplayResetRequest(BaseModel):
    session_id: str = "default"
    initial_balance: float = 1000.0


class ReplayCrosscheckRequest(BaseModel):
    session_id: str = "default"
    symbol: Optional[str] = None
    timeframe: Optional[str] = None
    cursor_msc: Optional[int] = None
    count: int = 30


# ─────────────────────────────────────────────────────────────────────────────
# TICK CATALOG & VERIFIED DOWNLOADER ROUTES
# ─────────────────────────────────────────────────────────────────────────────

@replay_router.get("/api/ticks/catalog")
async def get_ticks_catalog():
    def _build():
        existing = {row["symbol_id"]: row for row in tick_store.get_catalog_summary()}
        symbols_out: List[Dict[str, Any]] = []

        ordered_ids = list(REPLAY_PRIORITY_SYMBOLS)
        for sid in existing:
            if sid not in ordered_ids:
                ordered_ids.append(sid)

        for sid in ordered_ids:
            row = existing.get(sid)
            if row:
                symbols_out.append({
                    **row,
                    "has_data": row["total_ticks"] > 0 and tick_store.has_data(sid),
                    "size_mb": round((row["total_bytes"] or 0) / (1024 * 1024), 2),
                    "is_priority": sid in REPLAY_PRIORITY_SYMBOLS,
                })
            else:
                symbols_out.append({
                    "symbol_id": sid,
                    "mt5_name": symbol_id_to_mt5(sid),
                    "digits": 2,
                    "point": 0.01,
                    "earliest_tick_msc": 0,
                    "latest_tick_msc": 0,
                    "total_ticks": 0,
                    "total_bytes": 0,
                    "size_mb": 0.0,
                    "months_count": 0,
                    "overall_accuracy_pct": 0.0,
                    "verified_bars_total": 0,
                    "mismatched_bars_total": 0,
                    "has_data": False,
                    "is_priority": sid in REPLAY_PRIORITY_SYMBOLS,
                })

        return {
            "status": "ok",
            "data_dir": tick_store.data_dir,
            "symbols": symbols_out,
            "download_status": download_manager.get_status(),
        }

    return await asyncio.to_thread(_build)


@replay_router.get("/api/ticks/chunks/{symbol}")
async def get_symbol_tick_chunks(symbol: str):
    sid = normalize_symbol_id(symbol)
    def _load():
        return {
            "status": "ok",
            "symbol_id": sid,
            "summary": tick_store.get_symbol_info(sid),
            "chunks": tick_store.get_symbol_chunks(sid),
        }
    return await asyncio.to_thread(_load)


@replay_router.post("/api/ticks/download")
async def start_tick_download(req: TickDownloadRequest):
    status = download_manager.start(
        symbols=req.symbols,
        start_date=req.start_date,
        end_date=req.end_date,
        force=req.force,
    )
    return {"status": "ok", "download_status": status}


@replay_router.post("/api/ticks/download/stop")
async def stop_tick_download():
    return {"status": "ok", "download_status": download_manager.stop()}


@replay_router.get("/api/ticks/download/status")
async def get_tick_download_status():
    return {"status": "ok", "download_status": download_manager.get_status()}


@replay_router.get("/api/ticks/preview_bars")
async def get_preview_bars(
    symbol: str = "FX_Vol_20",
    timeframe: str = "H1",
    limit: int = 5000,
    end_sec: Optional[int] = None,
):
    sid = normalize_symbol_id(symbol)
    tf = timeframe if timeframe in TF_SECONDS else "H1"
    bars = await asyncio.to_thread(tick_store.get_all_bars_preview, sid, tf, min(limit, 25000), end_sec)
    info = tick_store.get_symbol_info(sid)
    return {
        "status": "ok",
        "symbol": sid,
        "timeframe": tf,
        "bars": bars,
        "earliest_msc": int(info["earliest_tick_msc"]) if info else 0,
        "latest_msc": int(info["latest_tick_msc"]) if info else 0,
        "accuracy_pct": float(info["overall_accuracy_pct"]) if info else 0.0,
        "verified_bars_total": int(info["verified_bars_total"]) if info else 0,
        "total_ticks": int(info["total_ticks"]) if info else 0,
    }


# ─────────────────────────────────────────────────────────────────────────────
# REPLAY SESSION ROUTES
# ─────────────────────────────────────────────────────────────────────────────

@replay_router.post("/api/replay/cut")
async def replay_cut(req: ReplayCutRequest):
    sess = replay_manager.get_session(req.session_id)
    snap = await asyncio.to_thread(
        sess.cut,
        req.symbol,
        req.cursor_msc,
        req.timeframe,
        req.htf_timeframe,
        req.limit,
        req.min_start_sec,
    )
    return {"status": "ok", **snap}


@replay_router.get("/api/replay/bars")
async def get_replay_bars(
    symbol: str = "FX_Vol_20",
    timeframe: str = "M5",
    cursor_msc: int = 0,
    limit: int = 3000,
    min_start_sec: Optional[int] = None,
    session_id: str = "default",
):
    sid = normalize_symbol_id(symbol)
    tf = timeframe if timeframe in TF_SECONDS else "M15"
    if cursor_msc <= 0:
        sess = replay_manager.get_session(session_id)
        cursor_msc = sess.cursor_msc
    res = await asyncio.to_thread(
        tick_store.get_bars_up_to,
        sid,
        tf,
        cursor_msc,
        min(limit, 25000),
        min_start_sec,
    )
    return {"status": "ok", **res}


@replay_router.post("/api/replay/step")
async def replay_step(req: ReplayStepRequest):
    sess = replay_manager.get_session(req.session_id)
    if req.step_ticks is not None:
        res = await asyncio.to_thread(sess.step_ticks, req.step_ticks)
    else:
        res = await asyncio.to_thread(sess.step_bars, req.step_bars or 1, req.step_tf)
    return {"status": "ok", **res}


@replay_router.get("/api/replay/state")
async def get_replay_state(session_id: str = "default"):
    sess = replay_manager.get_session(session_id)
    bid, ask = sess.get_current_bid_ask()
    info = tick_store.get_symbol_info(sess.symbol)
    return {
        "status": "ok",
        "session_id": sess.session_id,
        "symbol": sess.symbol,
        "timeframe": sess.timeframe,
        "htf_timeframe": sess.htf_timeframe,
        "cursor_msc": sess.cursor_msc,
        "is_playing": sess.is_playing,
        "playback_mode": sess.playback_mode,
        "speed": sess.speed,
        "bid": bid,
        "ask": ask,
        "earliest_msc": int(info["earliest_tick_msc"]) if info else 0,
        "latest_msc": int(info["latest_tick_msc"]) if info else 0,
        "accuracy_pct": float(info["overall_accuracy_pct"]) if info else 0.0,
        "broker": sess.broker.get_state_snapshot(),
    }


def _reconstruct_raw_forming(sid: str, tf: str, cursor_msc: int) -> Dict[str, Any]:
    """Independently builds a forming bar strictly from raw Parquet ticks (no bar cache)."""
    tf_sec = TF_SECONDS.get(tf, 900)
    cursor_sec = cursor_msc // 1000
    bar_open_sec = (cursor_sec // tf_sec) * tf_sec
    bar_end_msc = min(cursor_msc, (bar_open_sec + tf_sec) * 1000 - 1)
    future_end_msc = (bar_open_sec + tf_sec) * 1000 - 1

    tk = tick_store.get_ticks_range(sid, bar_open_sec * 1000, bar_end_msc)
    future_tk = tick_store.get_ticks_range(sid, bar_end_msc + 1, future_end_msc)
    future_excluded = int(len(future_tk["time_msc"]))

    if len(tk["time_msc"]) == 0:
        return {
            "bar": None,
            "raw_ticks_in_bar": 0,
            "bid_ticks_in_bar": 0,
            "future_ticks_excluded": future_excluded,
            "max_raw_tick_msc": 0,
        }

    bid_mask = (tk["flags"] & TICK_FLAG_BID) != 0
    bids = tk["bid"][bid_mask] if np.any(bid_mask) else tk["bid"]
    if len(bids) == 0:
        return {
            "bar": None,
            "raw_ticks_in_bar": int(len(tk["time_msc"])),
            "bid_ticks_in_bar": 0,
            "future_ticks_excluded": future_excluded,
            "max_raw_tick_msc": int(tk["time_msc"][-1]),
        }

    return {
        "bar": {
            "time": int(bar_open_sec),
            "open": float(bids[0]),
            "high": float(bids.max()),
            "low": float(bids.min()),
            "close": float(bids[-1]),
            "volume": int(len(bids)),
        },
        "raw_ticks_in_bar": int(len(tk["time_msc"])),
        "bid_ticks_in_bar": int(len(bids)),
        "future_ticks_excluded": future_excluded,
        "max_raw_tick_msc": int(tk["time_msc"][-1]),
    }


@replay_router.post("/api/replay/crosscheck")
async def crosscheck_replay(req: ReplayCrosscheckRequest):
    """
    Live 3-way crosscheck of the Replay Engine at the exact active (symbol, timeframe, cursor_msc):
    1. Completed replay bars vs official Weltrade MT5 copy_rates_range() bars (1-by-1 OHLCV & timestamp parity).
    2. Active forming bar vs independent raw-tick-only reconstruction from Parquet (proves zero-lookahead & exact bid aggregation).
    3. Cross-timeframe forming bar parity check (active timeframe vs H1).
    """
    sess = replay_manager.get_session(req.session_id)
    sid = normalize_symbol_id(req.symbol or sess.symbol)
    tf = (req.timeframe or sess.timeframe) if (req.timeframe or sess.timeframe) in TF_SECONDS else "M15"
    cmsc = int(req.cursor_msc if req.cursor_msc and req.cursor_msc > 0 else sess.cursor_msc)
    count = max(5, min(int(req.count), 100))

    if cmsc <= 0:
        info = tick_store.get_symbol_info(sid)
        if not info or not info["latest_tick_msc"]:
            raise HTTPException(status_code=400, detail=f"No tick data found for {sid}.")
        cmsc = int(info["latest_tick_msc"])

    tf_sec = TF_SECONDS[tf]
    cursor_sec = cmsc // 1000
    bar_open_sec = (cursor_sec // tf_sec) * tf_sec

    replay_data = await asyncio.to_thread(tick_store.get_bars_up_to, sid, tf, cmsc, count + 2)
    bars = replay_data["bars"]
    completed_bars = [b for b in bars if b["time"] < bar_open_sec][-count:]
    engine_forming = next((b for b in reversed(bars) if b["time"] == bar_open_sec), None)

    raw_check = await asyncio.to_thread(_reconstruct_raw_forming, sid, tf, cmsc)
    raw_forming = raw_check["bar"]

    forming_diff = 0.0
    forming_vol_diff = 0
    forming_match = True
    if engine_forming and raw_forming:
        forming_diff = max(
            abs(engine_forming["open"] - raw_forming["open"]),
            abs(engine_forming["high"] - raw_forming["high"]),
            abs(engine_forming["low"] - raw_forming["low"]),
            abs(engine_forming["close"] - raw_forming["close"]),
        )
        forming_vol_diff = int(abs(engine_forming["volume"] - raw_forming["volume"]))
        forming_match = forming_diff <= 1e-6 and forming_vol_diff == 0
    elif bool(engine_forming) != bool(raw_forming):
        forming_match = False

    # Cross-TF forming check on H1 (or M5 if currently on H1)
    cross_tf = "H1" if tf != "H1" else "M5"
    engine_cross = await asyncio.to_thread(tick_store.build_forming_bar, sid, cross_tf, cmsc)
    raw_cross = await asyncio.to_thread(_reconstruct_raw_forming, sid, cross_tf, cmsc)
    cross_diff = 0.0
    cross_match = True
    if engine_cross and raw_cross["bar"]:
        rc = raw_cross["bar"]
        cross_diff = max(
            abs(engine_cross["open"] - rc["open"]),
            abs(engine_cross["high"] - rc["high"]),
            abs(engine_cross["low"] - rc["low"]),
            abs(engine_cross["close"] - rc["close"]),
        )
        cross_match = cross_diff <= 1e-6 and int(engine_cross["volume"]) == int(rc["volume"])

    # Live MT5 official bar check for completed bars
    mt5_rows: List[Dict[str, Any]] = []
    mt5_compared = 0
    mt5_ohlc_matched = 0
    mt5_vol_matched = 0
    mt5_max_diff = 0.0
    mt5_status = "unavailable"

    if completed_bars and mt5_worker.connected and not mt5_worker.yield_to_downloader:
        mt5_name = symbol_id_to_mt5(sid)
        mt5_tf = MT5_TF_ENUM[tf]
        from_dt = datetime.datetime.fromtimestamp(completed_bars[0]["time"], tz=datetime.timezone.utc)
        to_dt = datetime.datetime.fromtimestamp(completed_bars[-1]["time"] + tf_sec, tz=datetime.timezone.utc)
        try:
            await mt5_worker.execute_async("symbol_select", mt5_name, True)
            rates = await mt5_worker.execute_async("copy_rates_range", mt5_name, mt5_tf, from_dt, to_dt)
            if rates is not None and len(rates) > 0:
                mt5_map = {int(r["time"]): r for r in rates}
                mt5_status = "verified"
                for rb in completed_bars:
                    mr = mt5_map.get(int(rb["time"]))
                    if mr is None:
                        continue
                    mt5_compared += 1
                    diff = max(
                        abs(rb["open"] - float(mr["open"])),
                        abs(rb["high"] - float(mr["high"])),
                        abs(rb["low"] - float(mr["low"])),
                        abs(rb["close"] - float(mr["close"])),
                    )
                    vdiff = int(abs(int(rb["volume"]) - int(mr["tick_volume"])))
                    is_ohlc_ok = diff <= 1e-5
                    if is_ohlc_ok:
                        mt5_ohlc_matched += 1
                    if vdiff == 0:
                        mt5_vol_matched += 1
                    mt5_max_diff = max(mt5_max_diff, diff)
                    mt5_rows.append({
                        "time": int(rb["time"]),
                        "utc": datetime.datetime.fromtimestamp(rb["time"], tz=datetime.timezone.utc).strftime("%Y-%m-%d %H:%M"),
                        "replay": {
                            "open": rb["open"], "high": rb["high"], "low": rb["low"], "close": rb["close"], "volume": rb["volume"]
                        },
                        "mt5": {
                            "open": float(mr["open"]), "high": float(mr["high"]), "low": float(mr["low"]),
                            "close": float(mr["close"]), "volume": int(mr["tick_volume"])
                        },
                        "max_diff": round(diff, 8),
                        "vol_diff": vdiff,
                        "match": is_ohlc_ok and vdiff == 0,
                    })
        except Exception as exc:
            mt5_status = f"error: {exc}"

    parity_pct = round(100.0 * mt5_ohlc_matched / mt5_compared, 4) if mt5_compared > 0 else 0.0
    zero_lookahead_pass = (
        all(b["time"] <= bar_open_sec for b in bars)
        and (raw_check["max_raw_tick_msc"] == 0 or raw_check["max_raw_tick_msc"] <= cmsc)
        and (replay_data["tick"] is None or int(replay_data["tick"]["time_msc"]) <= cmsc)
    )

    return {
        "status": "ok",
        "symbol": sid,
        "timeframe": tf,
        "cursor_msc": cmsc,
        "cursor_utc": datetime.datetime.fromtimestamp(cmsc / 1000.0, tz=datetime.timezone.utc).strftime("%Y-%m-%d %H:%M:%S.%f")[:-3] + " UTC",
        "zero_lookahead_pass": zero_lookahead_pass,
        "tick": replay_data["tick"],
        "mt5_completed_check": {
            "status": mt5_status,
            "requested_bars": len(completed_bars),
            "compared_bars": mt5_compared,
            "ohlc_matched": mt5_ohlc_matched,
            "vol_matched": mt5_vol_matched,
            "parity_pct": parity_pct,
            "max_price_diff": round(mt5_max_diff, 8),
            "rows": mt5_rows[-20:],
        },
        "forming_bar_check": {
            "match": forming_match,
            "max_diff": round(forming_diff, 8),
            "vol_diff": forming_vol_diff,
            "engine_bar": engine_forming,
            "raw_tick_bar": raw_forming,
            "raw_ticks_in_bar": raw_check["raw_ticks_in_bar"],
            "bid_ticks_in_bar": raw_check["bid_ticks_in_bar"],
            "future_ticks_excluded": raw_check["future_ticks_excluded"],
        },
        "cross_tf_check": {
            "timeframe": cross_tf,
            "match": cross_match,
            "max_diff": round(cross_diff, 8),
            "engine_bar": engine_cross,
            "raw_tick_bar": raw_cross["bar"],
        },
    }


# ─────────────────────────────────────────────────────────────────────────────
# PAPER BROKER ROUTES (100% LIVE TRADING TOOL PARITY)
# ─────────────────────────────────────────────────────────────────────────────

@replay_router.get("/api/replay/broker/state")
async def replay_broker_state(session_id: str = "default"):
    sess = replay_manager.get_session(session_id)
    return {"status": "ok", **sess.broker.get_state_snapshot()}


@replay_router.post("/api/replay/broker/reset")
async def replay_broker_reset(req: ReplayResetRequest):
    sess = replay_manager.get_session(req.session_id)
    return {"status": "ok", **sess.broker.reset(req.initial_balance)}


@replay_router.post("/api/replay/broker/calc_lot_by_risk")
async def replay_calc_lot(req: ReplayLotCalcRequest):
    sess = replay_manager.get_session(req.session_id)
    return sess.broker.calc_lot_by_risk(
        req.symbol, req.action, req.entry, req.sl, req.target_risk_usd, req.target_risk_pct
    )


@replay_router.post("/api/replay/broker/calc_risk")
async def replay_calc_risk(req: ReplayRiskCalcRequest):
    sess = replay_manager.get_session(req.session_id)
    return sess.broker.calc_risk(req.symbol, req.action, req.volume, req.entry, req.sl, req.tp)


@replay_router.post("/api/replay/broker/order")
async def replay_place_order(req: ReplayOrderRequest):
    sess = replay_manager.get_session(req.session_id)
    bid, ask = sess.get_current_bid_ask()
    if bid <= 0:
        raise HTTPException(status_code=400, detail="No replay tick loaded yet. Cut a chart position first.")
    try:
        res = sess.broker.place_order(
            symbol_id=req.symbol,
            action=req.action,
            order_type=req.order_type,
            volume=req.volume,
            price=req.price,
            sl=req.sl,
            tp=req.tp,
            current_bid=bid,
            current_ask=ask,
            cursor_sec=sess.cursor_msc // 1000,
            timeframe=req.timeframe,
            comment=req.comment,
        )
        return {**res, "broker": sess.broker.get_state_snapshot()}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@replay_router.post("/api/replay/broker/order/cancel/{ticket}")
async def replay_cancel_order(ticket: int, session_id: str = "default"):
    sess = replay_manager.get_session(session_id)
    try:
        res = sess.broker.cancel_order(ticket)
        return {**res, "broker": sess.broker.get_state_snapshot()}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@replay_router.post("/api/replay/broker/order/modify")
async def replay_modify_order(req: ReplayModifyOrderRequest):
    sess = replay_manager.get_session(req.session_id)
    try:
        res = sess.broker.modify_pending_order(req.ticket, req.price, req.sl, req.tp)
        return {**res, "broker": sess.broker.get_state_snapshot()}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@replay_router.post("/api/replay/broker/position/modify")
async def replay_modify_position(req: ReplayModifyPosRequest):
    sess = replay_manager.get_session(req.session_id)
    try:
        res = sess.broker.modify_position(req.ticket, req.sl, req.tp)
        return {**res, "broker": sess.broker.get_state_snapshot()}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@replay_router.post("/api/replay/broker/position/close/{ticket}")
async def replay_close_position(ticket: int, session_id: str = "default"):
    sess = replay_manager.get_session(session_id)
    bid, ask = sess.get_current_bid_ask()
    try:
        res = sess.broker.close_position(ticket, bid, ask, sess.cursor_msc // 1000)
        return {**res, "broker": sess.broker.get_state_snapshot()}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@replay_router.post("/api/replay/broker/position/partial_close")
async def replay_partial_close(req: ReplayPartialCloseRequest):
    sess = replay_manager.get_session(req.session_id)
    bid, ask = sess.get_current_bid_ask()
    try:
        res = sess.broker.partial_close(req.ticket, req.pct, bid, ask, sess.cursor_msc // 1000)
        return {**res, "broker": sess.broker.get_state_snapshot()}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@replay_router.post("/api/replay/broker/position/bank_and_reopen")
async def replay_bank_and_reopen(req: ReplayTicketRequest):
    sess = replay_manager.get_session(req.session_id)
    bid, ask = sess.get_current_bid_ask()
    try:
        res = sess.broker.bank_and_reopen(req.ticket, bid, ask, sess.cursor_msc // 1000)
        return {**res, "broker": sess.broker.get_state_snapshot()}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@replay_router.post("/api/replay/broker/position/lock_profit")
async def replay_lock_profit(req: ReplayLockProfitRequest):
    sess = replay_manager.get_session(req.session_id)
    bid, ask = sess.get_current_bid_ask()
    try:
        res = sess.broker.lock_profit(req.ticket, req.lock_type, bid, ask)
        return {**res, "broker": sess.broker.get_state_snapshot()}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@replay_router.post("/api/replay/broker/positions/close_all")
async def replay_close_all(session_id: str = "default"):
    sess = replay_manager.get_session(session_id)
    bid, ask = sess.get_current_bid_ask()
    prices = {sess.symbol: (bid, ask)}
    res = sess.broker.close_all(prices, sess.cursor_msc // 1000)
    return {**res, "broker": sess.broker.get_state_snapshot()}


@replay_router.post("/api/replay/broker/guardian/toggle")
async def replay_guardian_toggle(session_id: str = "default"):
    sess = replay_manager.get_session(session_id)
    sess.broker.guardian_enabled = not sess.broker.guardian_enabled
    return {"status": "ok", "enabled": sess.broker.guardian_enabled}


# ─────────────────────────────────────────────────────────────────────────────
# DEDICATED HIGH-SPEED REPLAY WEBSOCKET (/ws/replay)
# ─────────────────────────────────────────────────────────────────────────────

@replay_router.websocket("/ws/replay")
async def replay_websocket(websocket: WebSocket):
    await websocket.accept()
    session_id = "default"
    sess = replay_manager.get_session(session_id)
    ws_lock = asyncio.Lock()
    stop_evt = asyncio.Event()

    async def _send_safe(payload: Dict[str, Any]) -> None:
        async with ws_lock:
            await websocket.send_json(payload)

    async def _playback_loop():
        last_wall = time.perf_counter()
        bar_accum = 0.0
        while not stop_evt.is_set():
            if not sess.is_playing:
                last_wall = time.perf_counter()
                bar_accum = 0.0
                await asyncio.sleep(0.05)
                continue

            now_wall = time.perf_counter()
            dt_real = min(0.25, max(0.01, now_wall - last_wall))
            last_wall = now_wall

            try:
                if sess.playback_mode == "bars":
                    # Speed = bars per second on current active timeframe!
                    bars_per_sec = max(0.25, float(sess.speed))
                    bar_accum += dt_real * bars_per_sec
                    steps = int(bar_accum)
                    if steps >= 1:
                        bar_accum -= steps
                        steps = min(steps, 10)
                        update = await asyncio.to_thread(sess.step_bars, steps, sess.timeframe)
                        await _send_safe(update)
                else:
                    # Tick-accurate real-time multiplier: speed = 1x .. 3600x
                    delta_ms = max(50, int(dt_real * 1000.0 * max(0.25, float(sess.speed))))
                    # Cap single frame jump to avoid starving loop on extreme speeds
                    delta_ms = min(delta_ms, 3_600_000)
                    update = await asyncio.to_thread(sess.advance_by_ms, delta_ms)
                    await _send_safe(update)
            except WebSocketDisconnect:
                stop_evt.set()
                break
            except Exception as e:
                print(f"[ReplayWS Loop Error] {e}")
                sess.is_playing = False
                await asyncio.sleep(0.2)

            await asyncio.sleep(0.055)

    loop_task = asyncio.create_task(_playback_loop())

    try:
        while True:
            raw = await websocket.receive_text()
            msg = json.loads(raw)
            action = msg.get("action", "")

            if "session_id" in msg and msg["session_id"]:
                session_id = str(msg["session_id"])
                sess = replay_manager.get_session(session_id)

            if action == "cut" or action == "attach":
                sym = msg.get("symbol", sess.symbol)
                tf = msg.get("timeframe", sess.timeframe)
                htf = msg.get("htf_timeframe", sess.htf_timeframe)
                cmsc = msg.get("cursor_msc")
                min_s = msg.get("min_start_sec")
                limit = int(msg.get("limit", 3000))
                if action == "cut" and msg.get("pause_on_cut", False):
                    sess.is_playing = False
                snap = await asyncio.to_thread(sess.cut, sym, cmsc, tf, htf, limit, min_s)
                await _send_safe({"type": "replay_snapshot", "anchor": "cut", **snap})

            elif action == "switch_timeframe":
                # CRITICAL: Keep is_playing and cursor_msc 100% untouched!
                tf = msg.get("timeframe", sess.timeframe)
                htf = msg.get("htf_timeframe", sess.htf_timeframe)
                min_s = msg.get("min_start_sec")
                limit = int(msg.get("limit", 3000))
                snap = await asyncio.to_thread(sess.switch_timeframe, tf, htf, limit, min_s)
                await _send_safe({"type": "replay_snapshot", "anchor": "tf_switch", **snap})

            elif action == "set_htf":
                htf = msg.get("htf_timeframe") or None
                snap = await asyncio.to_thread(sess.switch_timeframe, sess.timeframe, htf)
                await _send_safe({"type": "replay_snapshot", "anchor": "htf_update", **snap})

            elif action == "play":
                if "speed" in msg:
                    sess.speed = float(msg["speed"])
                if "playback_mode" in msg:
                    sess.playback_mode = str(msg["playback_mode"])
                sess.is_playing = True
                await _send_safe({
                    "type": "replay_control",
                    "is_playing": True,
                    "speed": sess.speed,
                    "playback_mode": sess.playback_mode,
                    "cursor_msc": sess.cursor_msc,
                })

            elif action == "pause":
                sess.is_playing = False
                await _send_safe({
                    "type": "replay_control",
                    "is_playing": False,
                    "speed": sess.speed,
                    "playback_mode": sess.playback_mode,
                    "cursor_msc": sess.cursor_msc,
                })

            elif action == "set_speed":
                if "speed" in msg:
                    sess.speed = float(msg["speed"])
                if "playback_mode" in msg:
                    sess.playback_mode = str(msg["playback_mode"])
                await _send_safe({
                    "type": "replay_control",
                    "is_playing": sess.is_playing,
                    "speed": sess.speed,
                    "playback_mode": sess.playback_mode,
                    "cursor_msc": sess.cursor_msc,
                })

            elif action == "step_ticks":
                cnt = int(msg.get("count", 1))
                update = await asyncio.to_thread(sess.step_ticks, cnt)
                await _send_safe(update)

            elif action == "step_bars":
                delta = int(msg.get("delta", 1))
                step_tf = msg.get("step_tf") or sess.timeframe
                update = await asyncio.to_thread(sess.step_bars, delta, step_tf)
                await _send_safe(update)

            elif action == "refresh_broker":
                await _send_safe({
                    "type": "replay_broker",
                    "broker": sess.broker.get_state_snapshot(),
                })

    except WebSocketDisconnect:
        pass
    except Exception as e:
        print(f"[ReplayWS Error] {e}")
    finally:
        stop_evt.set()
        sess.is_playing = False
        loop_task.cancel()
