"""
Rigorous automated verification suite for the Weltrade Parquet Tick Store,
Zero-Lookahead Multi-Timeframe Replay Engine, and Full-Parity Paper Broker.
"""

import os
import sys
import time
import datetime

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import numpy as np
from app.tick_store import TF_SECONDS, TICK_FLAG_BID, TickStore
from app.replay_engine import ReplaySession


def test_zero_lookahead_and_mtf_switch(symbol_id: str = "FX_Vol_20") -> None:
    store = TickStore()
    assert store.has_data(symbol_id), f"No tick data found for {symbol_id}"

    info = store.get_symbol_info(symbol_id)
    assert info is not None and info["total_ticks"] > 0
    lo_msc = int(info["earliest_tick_msc"])
    hi_msc = int(info["latest_tick_msc"])
    print(f"[TEST] {symbol_id}: {info['total_ticks']:,} ticks | {info['months_count']} months | MT5 accuracy={info['overall_accuracy_pct']}%")

    # Pick a historical cut timestamp (prefer 2024 if available, else midpoint!)
    target_2024 = int(datetime.datetime(2024, 7, 15, 14, 23, 17, 500000, tzinfo=datetime.timezone.utc).timestamp() * 1000)
    if lo_msc + 86400_000 * 3 < target_2024 < hi_msc - 86400_000:
        cut_msc = target_2024
    else:
        mid_sec = ((lo_msc + hi_msc) // 2) // 1000
        # Pick 23m17s into an hour so H1 and M5 are both mid-bar!
        cut_msc = ((mid_sec // 3600) * 3600 + 23 * 60 + 17) * 1000 + 500

    sess = ReplaySession("test_session", store)
    snap_h1 = sess.cut(symbol_id, cut_msc, timeframe="H1", htf_timeframe="H4")
    assert len(snap_h1["bars"]) > 10
    h1_last = snap_h1["bars"][-1]
    cut_sec = cut_msc // 1000
    expected_h1_open = (cut_sec // 3600) * 3600
    assert h1_last["time"] == expected_h1_open, f"Expected H1 bar {expected_h1_open}, got {h1_last['time']}"

    # 1. ZERO-LOOKAHEAD VERIFICATION: Compare forming H1 bar against raw ticks [h1_open, cut_msc]
    raw_h1 = store.get_ticks_range(symbol_id, expected_h1_open * 1000, cut_msc)
    bid_mask = (raw_h1["flags"] & TICK_FLAG_BID) != 0
    raw_bids = raw_h1["bid"][bid_mask]
    assert len(raw_bids) > 0
    assert abs(h1_last["open"] - float(raw_bids[0])) < 1e-9
    assert abs(h1_last["high"] - float(raw_bids.max())) < 1e-9
    assert abs(h1_last["low"] - float(raw_bids.min())) < 1e-9
    assert abs(h1_last["close"] - float(raw_bids[-1])) < 1e-9
    assert h1_last["volume"] == int(len(raw_bids))
    print(f"[PASS] Zero-lookahead forming H1 bar matches {len(raw_bids)} raw ticks with 0.0 error!")

    # 2. SEAMLESS MULTI-TIMEFRAME SWITCH WHILE PLAYING (H1 -> M5 -> M1 -> H1)
    sess.is_playing = True
    t0 = time.perf_counter()
    snap_m5 = sess.switch_timeframe("M5")
    switch_ms = (time.perf_counter() - t0) * 1000.0
    assert sess.is_playing is True, "Playback stopped on timeframe switch!"
    assert sess.cursor_msc == cut_msc, "Cursor jumped during timeframe switch!"
    assert snap_m5["cursor_msc"] == cut_msc
    m5_last = snap_m5["bars"][-1]
    expected_m5_open = (cut_sec // 300) * 300
    assert m5_last["time"] == expected_m5_open, f"M5 bar jumped to {m5_last['time']} instead of {expected_m5_open}!"
    assert abs(m5_last["close"] - h1_last["close"]) < 1e-9, "M5 close != H1 close at identical cursor_msc!"

    # Verify M5 forming bar strictly matches raw ticks [m5_open, cut_msc]
    raw_m5 = store.get_ticks_range(symbol_id, expected_m5_open * 1000, cut_msc)
    m5_bids = raw_m5["bid"][(raw_m5["flags"] & TICK_FLAG_BID) != 0]
    assert abs(m5_last["open"] - float(m5_bids[0])) < 1e-9
    assert abs(m5_last["high"] - float(m5_bids.max())) < 1e-9
    assert abs(m5_last["low"] - float(m5_bids.min())) < 1e-9
    assert abs(m5_last["close"] - float(m5_bids[-1])) < 1e-9
    assert m5_last["volume"] == int(len(m5_bids))
    print(f"[PASS] H1 -> M5 switch while playing in {switch_ms:.2f} ms! Exact anchor preserved ({datetime.datetime.fromtimestamp(cut_sec, tz=datetime.timezone.utc)} UTC), 0.0 diff!")

    # Also test M1, M15, M30, H4, 1D consistency
    for tf in ("M1", "M15", "M30", "H1", "H4", "1D"):
        t1 = time.perf_counter()
        sn = sess.switch_timeframe(tf)
        dt_ms = (time.perf_counter() - t1) * 1000.0
        assert sn["cursor_msc"] == cut_msc
        assert sess.is_playing is True
        assert abs(sn["bars"][-1]["close"] - h1_last["close"]) < 1e-9
        print(f"  [PASS] Switch -> {tf:3s}: {len(sn['bars']):4d} bars in {dt_ms:5.2f} ms | close={sn['bars'][-1]['close']:.2f}")

    # 3. PAPER BROKER FULL WORKFLOW (Market, Stop/Limit, On-Close, Modify, Partial, Bank&Ride, Flatten)
    sess.switch_timeframe("M5")
    bid, ask = sess.get_current_bid_ask()
    assert bid > 0 and ask >= bid

    # Calc lot by risk & calc risk
    lot_calc = sess.broker.calc_lot_by_risk(symbol_id, "Buy", ask, ask - 50.0, target_risk_usd=10.0)
    assert lot_calc["calculated_volume"] > 0

    # Place Market Buy (0.10 lots)
    r_mkt = sess.broker.place_order(
        symbol_id=symbol_id, action="Buy", order_type="Market",
        volume=0.10, price=ask, sl=ask - 200.0, tp=ask + 400.0,
        current_bid=bid, current_ask=ask, cursor_sec=cut_sec, timeframe="M5"
    )
    assert r_mkt["action"] == "FILLED"
    mkt_ticket = r_mkt["ticket"]
    assert len(sess.broker.positions) == 1

    # Place Pending Buy Stop and Armed On-M5-Close
    r_stop = sess.broker.place_order(
        symbol_id=symbol_id, action="Buy", order_type="Buy Stop",
        volume=0.05, price=ask + 500.0, sl=ask + 300.0, tp=ask + 900.0,
        current_bid=bid, current_ask=ask, cursor_sec=cut_sec, timeframe="M5"
    )
    assert r_stop["action"] == "PENDING"
    r_close = sess.broker.place_order(
        symbol_id=symbol_id, action="Sell", order_type="On Close",
        volume=0.05, price=bid - 500.0, sl=bid - 300.0, tp=bid - 900.0,
        current_bid=bid, current_ask=ask, cursor_sec=cut_sec, timeframe="M5"
    )
    assert r_close["action"] == "ARMED_CLOSE"
    assert len(sess.broker.pending_orders) == 2

    # Advance 10 ticks + 2 M5 bars forward
    u1 = sess.step_ticks(10)
    assert u1["ticks_processed"] == 10
    u2 = sess.step_bars(2, "M5")
    assert u2["cursor_msc"] > u1["cursor_msc"]

    # Partial close 50% if still open
    if any(p.ticket == mkt_ticket for p in sess.broker.positions):
        b2, a2 = sess.get_current_bid_ask()
        sess.broker.partial_close(mkt_ticket, 50.0, b2, a2, sess.cursor_msc // 1000)
        p_rem = next(p for p in sess.broker.positions if p.ticket == mkt_ticket)
        assert abs(p_rem.volume - 0.05) < 1e-6
        sess.broker.bank_and_reopen(mkt_ticket, b2, a2, sess.cursor_msc // 1000)

    # Rewind 3 M5 bars cleanly
    rw = sess.step_bars(-3, "M5")
    assert rw["type"] == "replay_snapshot"
    assert rw["cursor_msc"] < u2["cursor_msc"]

    # Flatten all & reset
    b3, a3 = sess.get_current_bid_ask()
    sess.broker.close_all({symbol_id: (b3, a3)}, sess.cursor_msc // 1000)
    assert len(sess.broker.positions) == 0 and len(sess.broker.pending_orders) == 0
    sess.broker.reset(5000.0)
    assert sess.broker.balance == 5000.0 and len(sess.broker.history) == 0
    print("[PASS] Full Paper Broker + Step + Rewind + Flatten + Reset verified!\n")


if __name__ == "__main__":
    sym = sys.argv[1] if len(sys.argv) > 1 else "FX_Vol_20"
    test_zero_lookahead_and_mtf_switch(sym)
    print("ALL REPLAY ENGINE TESTS PASSED 100%!")
