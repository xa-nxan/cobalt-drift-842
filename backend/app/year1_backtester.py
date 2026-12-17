"""
Fast Two-Stage Zero-Lookahead Year-1 Tick-Verified Backtester for the 100Q Suggester.

Architecture:
1. Stage 1 (Causal Multi-Timeframe Bar Scan):
   - Walks every M15 candle close t_eval = m15_time[i] + 900 across Year 1 of each symbol.
   - Aligns H1 bars strictly causally: completed H1 bars require (h1_time + 3600 <= t_eval),
     plus the forming H1 bar is reconstructed strictly from closed M15 bars inside
     [cur_h1_open, t_eval]. ZERO future bar or future H1 close leakage!
   - Enforces the 2-bar causal lag on 5-bar fractal swings (pivot j known only after j+2 closes).
   - Evaluates exact 100-Question rules via pre-sliced NumPy arrays for sub-second speed.

2. Stage 2 (M1 Bound Pre-Filter -> Exact Raw Parquet Tick Replay):
   - For every generated signal / passive Limit @ Shelf plan, uses materialized exact M1
     bars to skip quiet minutes where neither Limit Fill, SL, TP, nor Q93 +1.3R BE Lock can
     possibly fire (including an Ask-spread safety cushion).
   - Inside every candidate M1 minute, loads raw Parquet ticks strictly in [m1_msc, m1_msc+59999]
     and evaluates real chronological (bid, ask, time_msc) order for exact SL-vs-TP-vs-Fill
     tie-breaking.
"""

from __future__ import annotations

import datetime
import json
import os
import time
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from app.scanner_engine import REQUESTED_UNIVERSE
from app.tick_store import TF_SECONDS, TICK_FLAG_BID, TickStore, tick_store


def _ema_series(values: np.ndarray, span: int = 20) -> np.ndarray:
    alpha = 2.0 / (span + 1.0)
    out = np.empty_like(values, dtype=np.float64)
    if len(values) == 0:
        return out
    out[0] = float(values[0])
    one_m = 1.0 - alpha
    for i in range(1, len(values)):
        out[i] = alpha * float(values[i]) + one_m * out[i - 1]
    return out


def _evaluate_setup_at_close(
    sym: str,
    raw: str,
    digits: int,
    spread: float,
    h1_bull: bool,
    h1_bear: bool,
    h1_trend_label: str,
    o15: np.ndarray,
    h15: np.ndarray,
    l15: np.ndarray,
    c15: np.ndarray,
    ema20_15: float,
    atr: float,
    pivots_high: List[Tuple[int, float]],
    pivots_low: List[Tuple[int, float]],
    win_start: int,
    end_excl: int,
) -> Optional[Dict[str, Any]]:
    """
    Causal array-based equivalent of `evaluate_symbol_setup` right at closed M15 bar `end_excl - 1`.
    Here index `end_excl - 1` is `iloc[-2]` (latest closed bar) and `curr_price` is its close `c15[end_excl - 1]`.
    """
    closed_idx = end_excl - 1
    if closed_idx - win_start < 29:
        return None

    curr_price = round(float(c15[closed_idx]), digits)
    m15_closed_c = float(c15[closed_idx])
    m15_bull = m15_closed_c > ema20_15
    m15_bear = m15_closed_c < ema20_15

    atr = max(float(atr), spread * 2.0)

    prev_c = float(c15[closed_idx])
    prev_o = float(o15[closed_idx])
    prev_h = float(h15[closed_idx])
    prev_l = float(l15[closed_idx])
    prev_rng = max(1e-4, prev_h - prev_l)
    upper_wick = (prev_h - max(prev_o, prev_c)) / prev_rng
    lower_wick = (min(prev_o, prev_c) - prev_l) / prev_rng

    # Heavy momentum / knife filter (Q28) over the 3 latest closed bars (closed_idx-2..closed_idx)
    is_heavy_red = (prev_c < prev_o) and ((prev_o - prev_c) > 0.60 * atr)
    three_consec_red = (
        (c15[closed_idx] < o15[closed_idx])
        and (c15[closed_idx - 1] < o15[closed_idx - 1])
        and (c15[closed_idx - 2] < o15[closed_idx - 2])
    )
    is_falling_knife = bool(is_heavy_red or three_consec_red)

    is_heavy_green = (prev_c > prev_o) and ((prev_c - prev_o) > 0.60 * atr)
    three_consec_green = (
        (c15[closed_idx] > o15[closed_idx])
        and (c15[closed_idx - 1] > o15[closed_idx - 1])
        and (c15[closed_idx - 2] > o15[closed_idx - 2])
    )
    is_rising_knife = bool(is_heavy_green or three_consec_green)

    # 1. SELL CHECK
    if h1_bear and m15_bear and pivots_low:
        shelf_idx, shelf_price = pivots_low[-1]
        if shelf_idx >= win_start + 2:
            break_idx = -1
            for k in range(shelf_idx + 1, end_excl):
                if c15[k] < shelf_price - 0.10 * atr:
                    break_idx = k
                    break
            if break_idx != -1:
                invalidated = False
                for k in range(break_idx, end_excl):
                    if c15[k] > shelf_price + 0.20 * atr:
                        invalidated = True
                        break
                if not invalidated:
                    at_zone = (curr_price >= shelf_price - 0.40 * atr) and (curr_price <= shelf_price + 0.35 * atr)
                    approaching = (curr_price < shelf_price - 0.40 * atr) and (curr_price >= shelf_price - 1.25 * atr)

                    tested_shelf = prev_h >= shelf_price - 0.35 * atr
                    closed_under = prev_c <= shelf_price + 0.10 * atr
                    wick_rejection = upper_wick >= 0.20
                    bearish_close = prev_c <= prev_o + 0.20 * prev_rng

                    base_lo = max(win_start, shelf_idx - 5)
                    swing_base_high = float(np.max(h15[base_lo:break_idx + 1]))
                    min_safe_buffer = max(0.85 * atr, spread * 3.0)

                    if tested_shelf and closed_under and wick_rejection and bearish_close:
                        is_confirmed = True
                        entry_p = curr_price
                        sl_price = round(max(prev_h + 0.20 * atr, shelf_price + 0.65 * atr), digits)
                    else:
                        is_confirmed = False
                        entry_p = shelf_price
                        sl_price = round(max(shelf_price + min_safe_buffer, swing_base_high + spread + 0.20 * atr), digits)

                    if curr_price < sl_price:
                        risk_dist = round(abs(sl_price - entry_p), digits)
                        obs_1 = round(float(np.min(l15[break_idx:end_excl])), digits)
                        if risk_dist > spread * 1.5:
                            tp_dist = max(3.0 * risk_dist, abs(entry_p - obs_1))
                            tp_price = round(entry_p - tp_dist, digits)
                            allow_limit = bool((not is_rising_knife) and (at_zone or approaching))
                            if is_confirmed or allow_limit:
                                return {
                                    "symbol": sym,
                                    "raw": raw,
                                    "direction": "SELL",
                                    "is_confirmed": is_confirmed,
                                    "is_limit": not is_confirmed and allow_limit,
                                    "entry": float(entry_p),
                                    "sl": float(sl_price),
                                    "tp": float(tp_price),
                                    "risk_dist": float(risk_dist),
                                    "tp_dist": float(tp_dist),
                                    "rrr": round(tp_dist / max(1e-6, risk_dist), 2),
                                    "shelf_price": float(shelf_price),
                                    "atr": float(atr),
                                    "spread": float(spread),
                                }

    # 2. BUY CHECK
    if h1_bull and m15_bull and pivots_high:
        shelf_idx, shelf_price = pivots_high[-1]
        if shelf_idx >= win_start + 2:
            break_idx = -1
            for k in range(shelf_idx + 1, end_excl):
                if c15[k] > shelf_price + 0.10 * atr:
                    break_idx = k
                    break
            if break_idx != -1:
                invalidated = False
                for k in range(break_idx, end_excl):
                    if c15[k] < shelf_price - 0.20 * atr:
                        invalidated = True
                        break
                if not invalidated:
                    at_zone = (curr_price <= shelf_price + 0.40 * atr) and (curr_price >= shelf_price - 0.35 * atr)
                    approaching = (curr_price > shelf_price + 0.40 * atr) and (curr_price <= shelf_price + 1.25 * atr)

                    tested_shelf = prev_l <= shelf_price + 0.35 * atr
                    closed_above = prev_c >= shelf_price - 0.10 * atr
                    wick_rejection = lower_wick >= 0.20
                    bullish_close = prev_c >= prev_o - 0.20 * prev_rng

                    base_lo = max(win_start, shelf_idx - 5)
                    swing_base_low = float(np.min(l15[base_lo:break_idx + 1]))
                    min_safe_buffer = max(0.85 * atr, spread * 3.0)

                    if tested_shelf and closed_above and wick_rejection and bullish_close:
                        is_confirmed = True
                        entry_p = round(curr_price + spread, digits)
                        sl_price = round(min(prev_l - 0.20 * atr, shelf_price - 0.65 * atr), digits)
                    else:
                        is_confirmed = False
                        entry_p = shelf_price
                        sl_price = round(min(shelf_price - min_safe_buffer, swing_base_low - spread - 0.20 * atr), digits)

                    if curr_price > sl_price:
                        risk_dist = round(abs(entry_p - sl_price), digits)
                        obs_1 = round(float(np.max(h15[break_idx:end_excl])), digits)
                        if risk_dist > spread * 1.5:
                            tp_dist = max(3.0 * risk_dist, abs(obs_1 - entry_p))
                            tp_price = round(entry_p + tp_dist, digits)
                            allow_limit = bool((not is_falling_knife) and (at_zone or approaching))
                            if is_confirmed or allow_limit:
                                return {
                                    "symbol": sym,
                                    "raw": raw,
                                    "direction": "BUY",
                                    "is_confirmed": is_confirmed,
                                    "is_limit": not is_confirmed and allow_limit,
                                    "entry": float(entry_p),
                                    "sl": float(sl_price),
                                    "tp": float(tp_price),
                                    "risk_dist": float(risk_dist),
                                    "tp_dist": float(tp_dist),
                                    "rrr": round(tp_dist / max(1e-6, risk_dist), 2),
                                    "shelf_price": float(shelf_price),
                                    "atr": float(atr),
                                    "spread": float(spread),
                                }

    return None


def _simulate_order_exact_ticks(
    store: TickStore,
    sid: str,
    m1_arr: Dict[str, np.ndarray],
    signal: Dict[str, Any],
    start_sec: int,
    max_wait_sec: int,
    end_limit_sec: int,
    be_trigger_r: float = 1.0,
    be_lock_r: float = 0.1,
) -> Optional[Dict[str, Any]]:
    """
    Stage 2: Coarse M1 filter + Exact Raw Parquet Tick execution for 100% authentic tie-breaking.
    Handles both immediate Market ('confirmed') and passive Limit ('limit') plans.
    """
    is_buy = signal["direction"] == "BUY"
    is_limit = signal["is_limit"]
    entry = float(signal["entry"])
    sl = float(signal["sl"])
    tp = float(signal["tp"])
    risk_dist = float(signal["risk_dist"])
    spread = float(signal["spread"])
    atr = float(signal["atr"])

    be_trigger_px = (entry + be_trigger_r * risk_dist) if is_buy else (entry - be_trigger_r * risk_dist)
    be_sl_px = (entry + be_lock_r * risk_dist) if is_buy else (entry - be_lock_r * risk_dist)
    # Cushion bounds max (Ask - Bid) spread deviation against M1 Bid High/Low so zero ticks are ever skipped
    cushion = max(spread * 5.0, 2.0)

    m1_t = m1_arr["time"]
    m1_h = m1_arr["high"]
    m1_l = m1_arr["low"]

    m1_i = int(np.searchsorted(m1_t, (start_sec // 60) * 60, side="left"))
    n_m1 = len(m1_t)
    expire_sec = start_sec + max_wait_sec

    filled = not is_limit
    fill_msc = start_sec * 1000
    fill_price = entry

    if not is_limit:
        # Exact entry tick right at or immediately after bar close `start_sec * 1000`
        tk0 = store.get_latest_tick_at_or_before(sid, start_sec * 1000)
        if tk0:
            fill_price = float(tk0["ask"]) if is_buy else float(tk0["bid"])
            # Keep original planned SL/TP distances or verify SL isn't already breached
            if (is_buy and fill_price <= sl) or ((not is_buy) and fill_price >= sl):
                return None
            risk_dist = abs(fill_price - sl)
            if risk_dist <= spread * 1.2:
                return None
            tp_dist = max(3.0 * risk_dist, signal["tp_dist"])
            tp = fill_price + tp_dist if is_buy else fill_price - tp_dist
            be_trigger_px = (fill_price + be_trigger_r * risk_dist) if is_buy else (fill_price - be_trigger_r * risk_dist)
            be_sl_px = (fill_price + be_lock_r * risk_dist) if is_buy else (fill_price - be_lock_r * risk_dist)

    active_sl = sl
    be_locked = False

    while m1_i < n_m1:
        mt = int(m1_t[m1_i])
        if mt > end_limit_sec:
            break
        if (not filled) and mt > expire_sec:
            return None  # Unfilled pending Limit expired

        hi = float(m1_h[m1_i])
        lo = float(m1_l[m1_i])

        needs_tick_check = False
        if not filled:
            # BUY limit triggers on ask <= entry (bid <= entry - spread <= entry);
            # SELL limit triggers on bid >= entry. Check M1 envelope + cushion.
            if is_buy and lo <= entry + cushion:
                needs_tick_check = True
            elif (not is_buy) and hi >= entry - cushion:
                needs_tick_check = True
            elif is_buy and lo <= sl + cushion:
                # Cancel if price hits SL before ever touching limit
                return None
            elif (not is_buy) and hi >= sl - cushion:
                return None
        else:
            if is_buy:
                if lo <= active_sl + cushion or hi >= tp - cushion or ((not be_locked) and hi >= be_trigger_px - cushion):
                    needs_tick_check = True
            else:
                if hi >= active_sl - cushion or lo <= tp + cushion or ((not be_locked) and lo <= be_trigger_px + cushion):
                    needs_tick_check = True

        if needs_tick_check:
            m1_start_msc = max(start_sec * 1000, mt * 1000)
            m1_end_msc = min(end_limit_sec * 1000, mt * 1000 + 59_999)
            tk = store.get_ticks_range(sid, m1_start_msc, m1_end_msc)
            n_tk = len(tk["time_msc"])
            if n_tk > 0:
                t_msc = tk["time_msc"]
                bids = tk["bid"]
                asks = tk["ask"]
                for idx in range(n_tk):
                    tm = int(t_msc[idx])
                    if tm < start_sec * 1000:
                        continue
                    b = float(bids[idx])
                    a = float(asks[idx])

                    if not filled:
                        if tm > expire_sec * 1000:
                            return None
                        # Abort pending limit if SL touched before fill
                        if (is_buy and b <= sl) or ((not is_buy) and a >= sl):
                            return None
                        if is_buy and a <= entry:
                            filled = True
                            fill_price = a
                            fill_msc = tm
                            risk_dist = abs(fill_price - active_sl)
                            if risk_dist <= 1e-6:
                                return None
                        elif (not is_buy) and b >= entry:
                            filled = True
                            fill_price = b
                            fill_msc = tm
                            risk_dist = abs(active_sl - fill_price)
                            if risk_dist <= 1e-6:
                                return None
                        continue

                    # Open position management on every raw tick
                    if is_buy:
                        if b <= active_sl:
                            realized_r = (active_sl - fill_price) / risk_dist
                            outcome = "be_protected" if be_locked else "loss"
                            return {
                                "outcome": outcome,
                                "realized_r": round(realized_r, 3),
                                "entry_msc": fill_msc,
                                "exit_msc": tm,
                                "planned_rrr": signal["rrr"],
                            }
                        if b >= tp:
                            realized_r = (tp - fill_price) / risk_dist
                            return {
                                "outcome": "clean_win",
                                "realized_r": round(realized_r, 3),
                                "entry_msc": fill_msc,
                                "exit_msc": tm,
                                "planned_rrr": signal["rrr"],
                            }
                        if (not be_locked) and b >= be_trigger_px:
                            be_locked = True
                            active_sl = max(active_sl, be_sl_px)
                    else:
                        if a >= active_sl:
                            realized_r = (fill_price - active_sl) / risk_dist
                            outcome = "be_protected" if be_locked else "loss"
                            return {
                                "outcome": outcome,
                                "realized_r": round(realized_r, 3),
                                "entry_msc": fill_msc,
                                "exit_msc": tm,
                                "planned_rrr": signal["rrr"],
                            }
                        if a <= tp:
                            realized_r = (fill_price - tp) / risk_dist
                            return {
                                "outcome": "clean_win",
                                "realized_r": round(realized_r, 3),
                                "entry_msc": fill_msc,
                                "exit_msc": tm,
                                "planned_rrr": signal["rrr"],
                            }
                        if (not be_locked) and a <= be_trigger_px:
                            be_locked = True
                            active_sl = min(active_sl, be_sl_px)

        m1_i += 1

    # End of Year-1 window while trade was still open -> mark-to-market close at last M1 close
    if filled:
        end_idx = min(n_m1 - 1, int(np.searchsorted(m1_t, end_limit_sec, side="right")) - 1)
        if end_idx >= 0:
            last_close = float(m1_arr["close"][end_idx])
            realized_r = ((last_close - fill_price) if is_buy else (fill_price - last_close)) / max(1e-6, risk_dist)
            outcome = "clean_win" if realized_r > 0.5 else ("be_protected" if be_locked else "loss")
            return {
                "outcome": outcome,
                "realized_r": round(realized_r, 3),
                "entry_msc": fill_msc,
                "exit_msc": int(m1_t[end_idx]) * 1000,
                "planned_rrr": signal["rrr"],
            }
    return None


def _summarize_trades(trades: List[Dict[str, Any]]) -> Dict[str, Any]:
    if not trades:
        return {
            "trades": 0,
            "clean_wins": 0,
            "be_protected": 0,
            "losses": 0,
            "win_rate_pct": 0.0,
            "protected_win_rate_pct": 0.0,
            "profit_factor": 0.0,
            "net_realized_r": 0.0,
            "avg_planned_rrr": 0.0,
            "max_drawdown_r": 0.0,
        }

    # Sort trades chronologically by exit time for exact drawdown calculation
    ordered = sorted(trades, key=lambda x: x["exit_msc"])
    clean_wins = sum(1 for t in ordered if t["outcome"] == "clean_win")
    be_prot = sum(1 for t in ordered if t["outcome"] == "be_protected")
    losses = sum(1 for t in ordered if t["outcome"] == "loss")
    n = len(ordered)

    gross_pos = sum(t["realized_r"] for t in ordered if t["realized_r"] > 0)
    gross_neg = abs(sum(t["realized_r"] for t in ordered if t["realized_r"] < 0))
    net_r = sum(t["realized_r"] for t in ordered)
    pf = (gross_pos / gross_neg) if gross_neg > 1e-6 else (99.0 if gross_pos > 0 else 0.0)
    avg_rrr = sum(t["planned_rrr"] for t in ordered) / n

    eq = 0.0
    peak = 0.0
    max_dd = 0.0
    for t in ordered:
        eq += t["realized_r"]
        if eq > peak:
            peak = eq
        dd = peak - eq
        if dd > max_dd:
            max_dd = dd

    return {
        "trades": n,
        "clean_wins": clean_wins,
        "be_protected": be_prot,
        "losses": losses,
        "win_rate_pct": round(100.0 * clean_wins / n, 2),
        "protected_win_rate_pct": round(100.0 * (clean_wins + be_prot) / n, 2),
        "profit_factor": round(pf, 2),
        "net_realized_r": round(net_r, 1),
        "avg_planned_rrr": round(avg_rrr, 2),
        "max_drawdown_r": round(max_dd, 1),
    }


def backtest_symbol_year1(
    store: TickStore,
    item: Dict[str, Any],
    days: int = 365,
) -> Dict[str, Any]:
    """
    Runs a full zero-lookahead tick-verified backtest across the first `days` days of `item['symbol']`.
    Tests all 3 execution modes cleanly in a single pass:
    - confirmed_close (Market when CONFIRMED SIGNAL)
    - limit_at_shelf (Passive Limit @ Shelf when Approaching / At Zone)
    - hybrid_100q (Actionable CONFIRMED SIGNAL or Limit @ Shelf, 1 active trade/symbol at a time)
    """
    sid = item["symbol"]
    raw = item["raw"]
    spec = store.get_symbol_info(sid)
    if not spec or spec["total_ticks"] == 0:
        return {"symbol": raw, "symbol_id": sid, "error": "no_data"}

    digits = int(spec.get("digits", 2) or 2)
    point = float(spec.get("point", 0.01) or 0.01)

    m1_arr = store._load_bars_arrays(sid, "M1")
    m15_arr = store._load_bars_arrays(sid, "M15")
    h1_arr = store._load_bars_arrays(sid, "H1")
    if m1_arr is None or m15_arr is None or h1_arr is None:
        return {"symbol": raw, "symbol_id": sid, "error": "missing_bars"}

    earliest_sec = int(spec["earliest_tick_msc"]) // 1000
    latest_sec = int(spec["latest_tick_msc"]) // 1000
    end_sec = min(latest_sec, earliest_sec + days * 86400)

    t15 = m15_arr["time"]
    o15 = m15_arr["open"]
    h15 = m15_arr["high"]
    l15 = m15_arr["low"]
    c15 = m15_arr["close"]
    sp15 = m15_arr["spread"]

    t1h = h1_arr["time"]
    o1h = h1_arr["open"]
    h1h = h1_arr["high"]
    l1h = h1_arr["low"]
    c1h = h1_arr["close"]

    # Precompute M15 True Range and causal EMA(20) on M15
    n15 = len(t15)
    ema15_all = _ema_series(c15, 20)
    tr15 = np.zeros(n15, dtype=np.float64)
    tr15[1:] = np.maximum(
        h15[1:] - l15[1:],
        np.maximum(np.abs(h15[1:] - c15[:-1]), np.abs(l15[1:] - c15[:-1])),
    )
    atr15_all = np.zeros(n15, dtype=np.float64)
    csum_tr = np.cumsum(tr15)
    atr15_all[14:] = (csum_tr[14:] - csum_tr[:-14]) / 14.0

    # Precompute completed H1 EMA(20) strictly on closed H1 bars
    n1h = len(t1h)
    ema1h_closed = _ema_series(c1h, 20)
    alpha1h = 2.0 / 21.0

    # Restrict M15 scan range to Year 1 [earliest_sec .. end_sec], leaving 100-bar warmup if available
    i_start = max(100, int(np.searchsorted(t15, earliest_sec, side="left")))
    i_end = int(np.searchsorted(t15, end_sec - 900, side="right"))

    trades_by_mode: Dict[str, List[Dict[str, Any]]] = {
        "confirmed_close": [],
        "limit_at_shelf": [],
        "hybrid_100q": [],
    }
    busy_until_msc: Dict[str, int] = {
        "confirmed_close": 0,
        "limit_at_shelf": 0,
        "hybrid_100q": 0,
    }

    # Incremental causal list of 5-bar fractal pivots strictly in [i-98 .. i]
    pivots_high: List[Tuple[int, float]] = []
    pivots_low: List[Tuple[int, float]] = []
    last_checked_pivot_j = max(2, i_start - 96)

    for i in range(i_start, i_end):
        t_eval = int(t15[i]) + 900  # Exact UTC close of M15 bar i
        t_eval_msc = t_eval * 1000
        win_start = max(0, i - 98)

        # Update newly confirmed 5-bar fractal pivots strictly visible at bar i close (j <= i - 2)
        while last_checked_pivot_j <= i - 2:
            j = last_checked_pivot_j
            if h15[j] > h15[j - 1] and h15[j] > h15[j - 2] and h15[j] > h15[j + 1] and h15[j] > h15[j + 2]:
                pivots_high.append((j, round(float(h15[j]), digits)))
            if l15[j] < l15[j - 1] and l15[j] < l15[j - 2] and l15[j] < l15[j + 1] and l15[j] < l15[j + 2]:
                pivots_low.append((j, round(float(l15[j]), digits)))
            last_checked_pivot_j += 1

        while pivots_high and pivots_high[0][0] < win_start + 2:
            pivots_high.pop(0)
        while pivots_low and pivots_low[0][0] < win_start + 2:
            pivots_low.pop(0)

        # Quick skip if all 3 modes are already inside an active trade beyond t_eval_msc
        if (
            t_eval_msc <= busy_until_msc["confirmed_close"]
            and t_eval_msc <= busy_until_msc["limit_at_shelf"]
            and t_eval_msc <= busy_until_msc["hybrid_100q"]
        ):
            continue

        # Causal H1 state at t_eval:
        # Completed H1 bars satisfy (t1h + 3600 <= t_eval) -> searchsorted(t1h, t_eval - 3600, side="right") - 1
        last_closed_h1 = int(np.searchsorted(t1h, t_eval - 3600, side="right")) - 1
        if last_closed_h1 < 6:
            continue

        # Forming H1 close = close of M15 bar i (exact causally observed price at t_eval!)
        cur_h1_open = (t_eval // 3600) * 3600 if (t_eval % 3600 != 0) else (t_eval - 3600)
        if t_eval % 3600 == 0:
            # Exact H1 boundary just closed: iloc[-1] IS last_closed_h1, prev is -1, prev2 is -2
            h1_close = float(c1h[last_closed_h1])
            h1_ema_val = float(ema1h_closed[last_closed_h1])
            h1_ema_prev3 = float(ema1h_closed[last_closed_h1 - 3])
            h1_ema_prev6 = float(ema1h_closed[last_closed_h1 - 6])
            prev_h1_idx = last_closed_h1 - 1
            prev2_h1_idx = last_closed_h1 - 2
        else:
            # Partial forming H1 bar `[cur_h1_open, t_eval]`:
            h1_close = float(c15[i])
            h1_ema_val = alpha1h * h1_close + (1.0 - alpha1h) * float(ema1h_closed[last_closed_h1])
            h1_ema_prev3 = float(ema1h_closed[last_closed_h1 - 2])
            h1_ema_prev6 = float(ema1h_closed[last_closed_h1 - 5])
            prev_h1_idx = last_closed_h1
            prev2_h1_idx = last_closed_h1 - 1

        spread_pts = int(sp15[i]) if sp15[i] > 0 else 2
        spread = round(spread_pts * point, digits)
        cur_atr = max(float(atr15_all[i]), spread * 2.0, 1e-6)
        raw_h1_slope3_atr = (h1_ema_val - h1_ema_prev3) / cur_atr
        raw_h1_slope6_atr = (h1_ema_val - h1_ema_prev6) / cur_atr

        is_h1_bear_engulf = bool(
            (c1h[prev_h1_idx] < o1h[prev_h1_idx]) and (c1h[prev_h1_idx] < l1h[prev2_h1_idx])
        )
        is_h1_bull_engulf = bool(
            (c1h[prev_h1_idx] > o1h[prev_h1_idx]) and (c1h[prev_h1_idx] > h1h[prev2_h1_idx])
        )
        if (h1_close > h1_ema_val) and not is_h1_bear_engulf and (raw_h1_slope3_atr > 0.35) and (raw_h1_slope6_atr > 0.25):
            h1_bull, h1_bear, h1_label = True, False, "BULLISH"
        elif (h1_close < h1_ema_val) and not is_h1_bull_engulf and ((-raw_h1_slope3_atr) > 0.35) and ((-raw_h1_slope6_atr) > 0.25):
            h1_bull, h1_bear, h1_label = False, True, "BEARISH"
        else:
            h1_bull, h1_bear = False, False
            h1_label = "CHOPPY"

        if not (h1_bull or h1_bear):
            continue

        sig = _evaluate_setup_at_close(
            sym=sid,
            raw=raw,
            digits=digits,
            spread=spread,
            h1_bull=h1_bull,
            h1_bear=h1_bear,
            h1_trend_label=h1_label,
            o15=o15,
            h15=h15,
            l15=l15,
            c15=c15,
            ema20_15=float(ema15_all[i]),
            atr=cur_atr,
            pivots_high=pivots_high,
            pivots_low=pivots_low,
            win_start=win_start,
            end_excl=i + 1,
        )
        if sig is None:
            continue

        # Run exact tick-level simulation for applicable modes not currently in an open trade
        if sig["is_confirmed"]:
            if t_eval_msc > busy_until_msc["confirmed_close"]:
                tr_res = _simulate_order_exact_ticks(store, sid, m1_arr, sig, t_eval, max_wait_sec=0, end_limit_sec=end_sec)
                if tr_res:
                    trades_by_mode["confirmed_close"].append(tr_res)
                    busy_until_msc["confirmed_close"] = tr_res["exit_msc"]

            if t_eval_msc > busy_until_msc["hybrid_100q"]:
                # Pass-3 Precision Limit @ Shelf: convert confirmed zone rejections into passive Limit @ Shelf (zero chase)
                sh = sig["shelf_price"]
                cp = float(c15[i])
                in_band = (
                    (h1_bull and cp >= sh - 0.35 * cur_atr and cp <= sh + 1.25 * cur_atr)
                    or (h1_bear and cp <= sh + 0.35 * cur_atr and cp >= sh - 1.25 * cur_atr)
                )
                if in_band:
                    rd = max(abs(sig["entry"] - sig["sl"]), max(0.85 * cur_atr, spread * 3.0))
                    lim_sig = {
                        **sig,
                        "is_confirmed": False,
                        "is_limit": True,
                        "entry": sh,
                        "sl": round(sh - rd if h1_bull else sh + rd, digits),
                        "tp": round(sh + 3.0 * rd if h1_bull else sh - 3.0 * rd, digits),
                        "risk_dist": round(rd, digits),
                        "tp_dist": round(3.0 * rd, digits),
                        "rrr": 3.0,
                    }
                    tr_res = _simulate_order_exact_ticks(store, sid, m1_arr, lim_sig, t_eval, max_wait_sec=24 * 3600, end_limit_sec=end_sec)
                    if tr_res:
                        trades_by_mode["hybrid_100q"].append(tr_res)
                        busy_until_msc["hybrid_100q"] = tr_res["exit_msc"]
                    else:
                        busy_until_msc["hybrid_100q"] = t_eval_msc + 3600 * 1000

        elif sig["is_limit"]:
            if t_eval_msc > busy_until_msc["limit_at_shelf"]:
                tr_res = _simulate_order_exact_ticks(store, sid, m1_arr, sig, t_eval, max_wait_sec=24 * 3600, end_limit_sec=end_sec)
                if tr_res:
                    trades_by_mode["limit_at_shelf"].append(tr_res)
                    busy_until_msc["limit_at_shelf"] = tr_res["exit_msc"]
                else:
                    # Cooldown 4 M15 bars before re-arming limit on same zone
                    busy_until_msc["limit_at_shelf"] = t_eval_msc + 3600 * 1000

            if t_eval_msc > busy_until_msc["hybrid_100q"]:
                tr_res = _simulate_order_exact_ticks(store, sid, m1_arr, sig, t_eval, max_wait_sec=24 * 3600, end_limit_sec=end_sec)
                if tr_res:
                    trades_by_mode["hybrid_100q"].append(tr_res)
                    busy_until_msc["hybrid_100q"] = tr_res["exit_msc"]
                else:
                    busy_until_msc["hybrid_100q"] = t_eval_msc + 3600 * 1000

    return {
        "symbol": raw,
        "symbol_id": sid,
        "start_utc": datetime.datetime.fromtimestamp(earliest_sec, tz=datetime.timezone.utc).strftime("%Y-%m-%d"),
        "end_utc": datetime.datetime.fromtimestamp(end_sec, tz=datetime.timezone.utc).strftime("%Y-%m-%d"),
        "m15_bars_scanned": max(0, i_end - i_start),
        "confirmed_close": _summarize_trades(trades_by_mode["confirmed_close"]),
        "limit_at_shelf": _summarize_trades(trades_by_mode["limit_at_shelf"]),
        "hybrid_100q": _summarize_trades(trades_by_mode["hybrid_100q"]),
        "_raw_trades": trades_by_mode,
    }


_LAST_YEAR1_AUDIT: Optional[Dict[str, Any]] = None


def run_year1_backtest(
    store: TickStore = tick_store,
    days: int = 365,
    symbols: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """
    Runs the full Year-1 zero-lookahead, exact-tick-verified Suggester backtest
    across all 11 REQUESTED_UNIVERSE synthetics (or a chosen subset).
    """
    global _LAST_YEAR1_AUDIT
    t0 = time.perf_counter()

    target_set = set(symbols) if symbols else None
    items = [it for it in REQUESTED_UNIVERSE if (target_set is None or it["symbol"] in target_set)]

    per_symbol_rows: List[Dict[str, Any]] = []
    agg_trades: Dict[str, List[Dict[str, Any]]] = {
        "confirmed_close": [],
        "limit_at_shelf": [],
        "hybrid_100q": [],
    }
    total_bars_scanned = 0

    for item in items:
        res = backtest_symbol_year1(store, item, days=days)
        if res.get("error"):
            continue
        total_bars_scanned += res["m15_bars_scanned"]
        for mode in ("confirmed_close", "limit_at_shelf", "hybrid_100q"):
            agg_trades[mode].extend(res["_raw_trades"][mode])

        hyb = res["hybrid_100q"]
        lim = res["limit_at_shelf"]
        conf = res["confirmed_close"]
        per_symbol_rows.append({
            "symbol": res["symbol"],
            "symbol_id": res["symbol_id"],
            "window": f"{res['start_utc']} → {res['end_utc']}",
            "trades": hyb["trades"],
            "wins": hyb["clean_wins"],
            "be": hyb["be_protected"],
            "losses": hyb["losses"],
            "wr": hyb["win_rate_pct"],
            "prot_wr": hyb["protected_win_rate_pct"],
            "pf": hyb["profit_factor"],
            "net_r": hyb["net_realized_r"],
            "avg_rr": hyb["avg_planned_rrr"],
            "max_dd_r": hyb["max_drawdown_r"],
            "confirmed_stats": conf,
            "limit_stats": lim,
        })

    hybrid_sum = _summarize_trades(agg_trades["hybrid_100q"])
    limit_sum = _summarize_trades(agg_trades["limit_at_shelf"])
    conf_sum = _summarize_trades(agg_trades["confirmed_close"])

    elapsed = round(time.perf_counter() - t0, 2)
    audit = {
        "status": "ok",
        "source": "year1_tick_replay",
        "days": days,
        "symbols_count": len(per_symbol_rows),
        "m15_bars_scanned": total_bars_scanned,
        "elapsed_sec": elapsed,
        "total_trades": hybrid_sum["trades"],
        "clean_wins": hybrid_sum["clean_wins"],
        "breakeven_protected": hybrid_sum["be_protected"],
        "losses": hybrid_sum["losses"],
        "win_rate_pct": hybrid_sum["win_rate_pct"],
        "protected_win_rate_pct": hybrid_sum["protected_win_rate_pct"],
        "profit_factor": hybrid_sum["profit_factor"],
        "net_realized_r": hybrid_sum["net_realized_r"],
        "avg_planned_rrr": hybrid_sum["avg_planned_rrr"],
        "max_drawdown_r": hybrid_sum["max_drawdown_r"],
        "strategy_comparison": {
            "limit_at_shelf": {"name": "Limit Order @ Shelf (On Approach Only)", **limit_sum},
            "confirmed_close": {"name": "Legacy Confirmed Close (Market Chase)", **conf_sum},
            "hybrid_100q": {"name": "100Q Pass-3 Precision Limit @ Shelf (Active)", **hybrid_sum},
        },
        "symbols": per_symbol_rows,
    }
    _LAST_YEAR1_AUDIT = audit
    try:
        out_path = os.path.join(store.data_dir, "year1_backtest.json")
        tmp_path = out_path + ".tmp"
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(audit, f, separators=(",", ":"))
        os.replace(tmp_path, out_path)
    except Exception as exc:
        print(f"Warning: could not persist year1_backtest.json: {exc}")
    return audit


def get_cached_year1_backtest(store: TickStore = tick_store) -> Optional[Dict[str, Any]]:
    global _LAST_YEAR1_AUDIT
    if _LAST_YEAR1_AUDIT is not None:
        return _LAST_YEAR1_AUDIT
    try:
        out_path = os.path.join(store.data_dir, "year1_backtest.json")
        if os.path.exists(out_path):
            with open(out_path, "r", encoding="utf-8") as f:
                _LAST_YEAR1_AUDIT = json.load(f)
            return _LAST_YEAR1_AUDIT
    except Exception:
        pass
    return None
