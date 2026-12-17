"""
Reproducible Side-by-Side Comparison of 100Q Suggester Passes (Pass 1, Pass 2, Pass 3)
on Exact Local Parquet Ticks (In-Sample Year 1 vs Untouched Out-of-Sample Year 2+).
"""

from pathlib import Path
import sys
import time
from typing import Any, Dict, List, Optional, Tuple
import numpy as np

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.scanner_engine import REQUESTED_UNIVERSE
from app.tick_store import tick_store
from app.year1_backtester import (
    _ema_series,
    _evaluate_setup_at_close,
    _simulate_order_exact_ticks,
    _summarize_trades,
)


def run_suggester_pass(
    split: str,  # "year1" or "oos_y2"
    min_slope3_atr: Optional[float],
    min_slope6_atr: Optional[float],
    be_trigger_r: float,
    confirmed_to_limit: bool,
) -> Dict[str, Any]:
    all_trades: List[Dict[str, Any]] = []
    per_sym: List[Dict[str, Any]] = []

    for item in REQUESTED_UNIVERSE:
        sid = item["symbol"]
        raw = item["raw"]
        spec = tick_store.get_symbol_info(sid)
        if not spec or spec["total_ticks"] == 0:
            continue

        digits = int(spec.get("digits", 2) or 2)
        point = float(spec.get("point", 0.01) or 0.01)
        m1_arr = tick_store._load_bars_arrays(sid, "M1")
        m15_arr = tick_store._load_bars_arrays(sid, "M15")
        h1_arr = tick_store._load_bars_arrays(sid, "H1")
        if m1_arr is None or m15_arr is None or h1_arr is None:
            continue

        earliest_sec = int(spec["earliest_tick_msc"]) // 1000
        latest_sec = int(spec["latest_tick_msc"]) // 1000
        split_sec = earliest_sec + 365 * 86400

        if split == "year1":
            win_lo_sec, win_hi_sec = earliest_sec, min(latest_sec, split_sec)
        else:
            win_lo_sec, win_hi_sec = split_sec, latest_sec
            if win_hi_sec - win_lo_sec < 30 * 86400:
                continue

        t15, o15, h15, l15, c15, sp15 = (
            m15_arr["time"], m15_arr["open"], m15_arr["high"], m15_arr["low"], m15_arr["close"], m15_arr["spread"]
        )
        t1h, o1h, h1h, l1h, c1h = (
            h1_arr["time"], h1_arr["open"], h1_arr["high"], h1_arr["low"], h1_arr["close"]
        )

        n15 = len(t15)
        ema15_all = _ema_series(c15, 20)
        tr15 = np.zeros(n15, dtype=np.float64)
        tr15[1:] = np.maximum(
            h15[1:] - l15[1:],
            np.maximum(np.abs(h15[1:] - c15[:-1]), np.abs(l15[1:] - c15[:-1])),
        )
        atr15_all = np.zeros(n15, dtype=np.float64)
        cs = np.cumsum(tr15)
        atr15_all[14:] = (cs[14:] - cs[:-14]) / 14.0

        ema1h_closed = _ema_series(c1h, 20)
        alpha1h = 2.0 / 21.0

        i_start = max(100, int(np.searchsorted(t15, win_lo_sec, side="left")))
        i_end = int(np.searchsorted(t15, win_hi_sec - 900, side="right"))

        pivots_high: List[Tuple[int, float]] = []
        pivots_low: List[Tuple[int, float]] = []
        last_j = max(2, i_start - 96)
        busy_msc = 0
        sym_trades: List[Dict[str, Any]] = []

        for i in range(i_start, i_end):
            t_eval = int(t15[i]) + 900
            t_eval_msc = t_eval * 1000
            win_start = max(0, i - 98)

            while last_j <= i - 2:
                j = last_j
                if h15[j] > h15[j - 1] and h15[j] > h15[j - 2] and h15[j] > h15[j + 1] and h15[j] > h15[j + 2]:
                    pivots_high.append((j, round(float(h15[j]), digits)))
                if l15[j] < l15[j - 1] and l15[j] < l15[j - 2] and l15[j] < l15[j + 1] and l15[j] < l15[j + 2]:
                    pivots_low.append((j, round(float(l15[j]), digits)))
                last_j += 1
            while pivots_high and pivots_high[0][0] < win_start + 2:
                pivots_high.pop(0)
            while pivots_low and pivots_low[0][0] < win_start + 2:
                pivots_low.pop(0)

            if t_eval_msc <= busy_msc:
                continue

            last_closed_h1 = int(np.searchsorted(t1h, t_eval - 3600, side="right")) - 1
            if last_closed_h1 < 6:
                continue

            if t_eval % 3600 == 0:
                h1_close = float(c1h[last_closed_h1])
                h1_ema_val = float(ema1h_closed[last_closed_h1])
                h1_ema_prev3 = float(ema1h_closed[last_closed_h1 - 3])
                h1_ema_prev6 = float(ema1h_closed[last_closed_h1 - 6])
                p1, p2 = last_closed_h1 - 1, last_closed_h1 - 2
            else:
                h1_close = float(c15[i])
                h1_ema_val = alpha1h * h1_close + (1.0 - alpha1h) * float(ema1h_closed[last_closed_h1])
                h1_ema_prev3 = float(ema1h_closed[last_closed_h1 - 2])
                h1_ema_prev6 = float(ema1h_closed[last_closed_h1 - 5])
                p1, p2 = last_closed_h1, last_closed_h1 - 1

            spread_pts = int(sp15[i]) if sp15[i] > 0 else 2
            spread = round(spread_pts * point, digits)
            atr = max(float(atr15_all[i]), spread * 2.0, 1e-6)

            s3 = (h1_ema_val - h1_ema_prev3) / atr
            s6 = (h1_ema_val - h1_ema_prev6) / atr

            is_bear_eng = bool((c1h[p1] < o1h[p1]) and (c1h[p1] < l1h[p2]))
            is_bull_eng = bool((c1h[p1] > o1h[p1]) and (c1h[p1] > h1h[p2]))

            h1_bull = (
                (h1_close > h1_ema_val)
                and (not is_bear_eng)
                and (min_slope3_atr is None or s3 > min_slope3_atr)
                and (min_slope6_atr is None or s6 > min_slope6_atr)
            )
            h1_bear = (
                (h1_close < h1_ema_val)
                and (not is_bull_eng)
                and (min_slope3_atr is None or (-s3) > min_slope3_atr)
                and (min_slope6_atr is None or (-s6) > min_slope6_atr)
            )
            if not (h1_bull or h1_bear):
                continue

            sig = _evaluate_setup_at_close(
                sid, raw, digits, spread, h1_bull, h1_bear, "TREND",
                o15, h15, l15, c15, float(ema15_all[i]), atr, pivots_high, pivots_low, win_start, i + 1
            )
            if sig is None:
                continue

            if confirmed_to_limit and sig["is_confirmed"]:
                sh = sig["shelf_price"]
                cp = float(c15[i])
                in_band = (
                    (h1_bull and cp >= sh - 0.35 * atr and cp <= sh + 1.25 * atr)
                    or (h1_bear and cp <= sh + 0.35 * atr and cp >= sh - 1.25 * atr)
                )
                if not in_band:
                    continue
                rd = max(abs(sig["entry"] - sig["sl"]), max(0.85 * atr, spread * 3.0))
                sig = {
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

            wait = 0 if sig["is_confirmed"] else 24 * 3600
            tr = _simulate_order_exact_ticks(
                tick_store, sid, m1_arr, sig, t_eval,
                max_wait_sec=wait, end_limit_sec=win_hi_sec,
                be_trigger_r=be_trigger_r, be_lock_r=0.1
            )
            if tr:
                sym_trades.append(tr)
                all_trades.append(tr)
                busy_msc = tr["exit_msc"]
            elif sig["is_limit"]:
                busy_msc = t_eval_msc + 3600 * 1000

        per_sym.append({"symbol": raw, **_summarize_trades(sym_trades)})

    return {"summary": _summarize_trades(all_trades), "symbols": per_sym}


if __name__ == "__main__":
    passes = [
        ("Pass 1 (Baseline 100Q, BE@1.3R)", None, None, 1.3, False),
        ("Pass 2 (V2: Slope3>0.15, BE@1.0R)", 0.15, None, 1.0, False),
        ("Pass 3 (DualSlope + Limit@Shelf, BE@1.0R)", 0.35, 0.25, 1.0, True),
    ]
    for split, label in [("year1", "IN-SAMPLE (YEAR 1)"), ("oos_y2", "OUT-OF-SAMPLE (YEAR 2+ UNTOUCHED)")]:
        print(f"\n=== {label} ===")
        for name, s3, s6, be_r, conv in passes:
            t0 = time.perf_counter()
            out = run_suggester_pass(split, s3, s6, be_r, conv)
            s = out["summary"]
            print(
                f"  {name:<44} | N={s['trades']:5d} | WR={s['win_rate_pct']:5.2f}% Prot={s['protected_win_rate_pct']:5.2f}% "
                f"| PF={s['profit_factor']:4.2f} | Net={s['net_realized_r']:+8.1f}R | MaxDD=-{s['max_drawdown_r']:5.1f}R ({time.perf_counter()-t0:.1f}s)"
            )
