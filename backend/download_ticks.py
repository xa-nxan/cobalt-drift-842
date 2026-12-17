"""
Standalone CLI (and managed subprocess worker) for downloading and verifying Weltrade MT5 tick data
into data/ticks & data/bars.

Examples:
  py -3.14 download_ticks.py --preset core
  py -3.14 download_ticks.py --preset all
  py -3.14 download_ticks.py --symbols FX_Vol_20 FX_Vol_40 FX_Vol_60 SFX_Vol_20 SFX_Vol_40 SFX_Vol_60
  py -3.14 download_ticks.py --symbols FX_Vol_20 --start 2024-01-01
"""

import argparse
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import MetaTrader5 as mt5

from app.mt5_worker import _init_mt5
from app.tick_downloader import download_symbol_sync
from app.tick_store import REPLAY_PRIORITY_SYMBOLS, tick_store

CORE_6 = [
    "FX_Vol_20", "FX_Vol_40", "FX_Vol_60",
    "SFX_Vol_20", "SFX_Vol_40", "SFX_Vol_60",
]

EXTENDED_11 = [
    "BreakX_600", "BreakX_1200", "BreakX_1800",
    "TrendX_600", "TrendX_1200", "TrendX_1800",
    "FlipX_1", "FlipX_2", "FlipX_3", "FlipX_4", "FlipX_5",
]

JSON_PREFIX = "__JSON_EVENT__:"


def _direct_mt5_exec(cmd: str, *args, **kwargs):
    fn = getattr(mt5, cmd)
    return fn(*args, **kwargs) if kwargs else fn(*args)


def _emit_json(payload: dict) -> None:
    print(JSON_PREFIX + json.dumps(payload, separators=(",", ":")), flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Download & verify Weltrade MT5 tick history")
    parser.add_argument("--preset", choices=["core", "extended", "all"], default="core")
    parser.add_argument("--symbols", nargs="*", help="Explicit symbol IDs (e.g. FX_Vol_20 SFX_Vol_40)")
    parser.add_argument("--start", type=str, default=None, help="Earliest ISO date (e.g. 2024-01-01)")
    parser.add_argument("--end", type=str, default=None, help="Latest ISO date")
    parser.add_argument("--force", action="store_true", help="Re-download existing verified months")
    parser.add_argument("--json-events", action="store_true", help="Emit structured JSON progress lines")
    args = parser.parse_args()

    if args.symbols:
        targets = args.symbols
    elif args.preset == "core":
        targets = CORE_6
    elif args.preset == "extended":
        targets = EXTENDED_11
    else:
        targets = REPLAY_PRIORITY_SYMBOLS

    if not args.json_events:
        print("Initializing MT5 connection...", flush=True)
    if not _init_mt5():
        err = mt5.last_error()
        if args.json_events:
            _emit_json({"event": "fatal_error", "error": f"Could not connect to MT5: {err}"})
        else:
            print(f"ERROR: Could not connect to MT5: {err}", flush=True)
        raise SystemExit(1)

    t_all = time.time()
    if not args.json_events:
        print(f"Downloading & verifying {len(targets)} symbol(s) into {tick_store.data_dir}\n", flush=True)

    try:
        for i, sym in enumerate(targets, 1):
            if args.json_events:
                _emit_json({
                    "event": "symbol_start",
                    "symbol_id": sym,
                    "symbol_index": i,
                    "symbols_total": len(targets),
                })
            else:
                print(f"=== [{i}/{len(targets)}] {sym} ===", flush=True)

            def _prog(ev):
                if args.json_events:
                    _emit_json(ev)
                    return
                if ev["event"] == "month_done":
                    a = ev["audit"]
                    print(
                        f"  {ev['month_key']} ({ev['month_idx']}/{ev['months_total']}): "
                        f"{ev['tick_count']:>9,} ticks | {ev['file_size_mb']:>6.2f} MB | {ev['elapsed_sec']:>5.2f}s | "
                        f"MT5 OHLC={a['m1_ohlc_matched']}/{a['m1_compared']} ({a['accuracy_pct']:.2f}%) "
                        f"vol={a['m1_vol_matched']}/{a['m1_compared']} max_diff={a['max_price_diff']}",
                        flush=True,
                    )
                elif ev["event"] == "month_skipped":
                    print(f"  {ev['month_key']}: cached & verified (skipped)", flush=True)
                elif ev["event"] == "month_empty":
                    print(f"  {ev['month_key']}: no ticks on server", flush=True)

            res = download_symbol_sync(
                symbol_id=sym,
                store=tick_store,
                mt5_exec=_direct_mt5_exec,
                start_date=args.start,
                end_date=args.end,
                force=args.force,
                on_progress=_prog,
            )
            s = res.get("summary") or {}
            if args.json_events:
                _emit_json({
                    "event": "symbol_done",
                    "symbol_id": sym,
                    "status": res.get("status", "done"),
                    "error": res.get("error"),
                    "downloaded_months": res.get("downloaded_months", 0),
                    "skipped_months": res.get("skipped_months", 0),
                    "ticks_added": res.get("ticks_added", 0),
                })
            else:
                print(
                    f"  -> DONE {sym}: total={s.get('total_ticks', 0):,} ticks | "
                    f"{s.get('months_count', 0)} months | "
                    f"{(s.get('total_bytes', 0)/(1024*1024)):.1f} MB | "
                    f"overall MT5 accuracy={s.get('overall_accuracy_pct', 0):.3f}%\n",
                    flush=True,
                )
    finally:
        mt5.shutdown()

    if args.json_events:
        _emit_json({"event": "all_done", "elapsed_sec": round(time.time() - t_all, 1)})
    else:
        print(f"All downloads complete in {time.time() - t_all:.1f}s.", flush=True)


if __name__ == "__main__":
    main()
