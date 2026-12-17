import { useEffect, useState, useCallback } from 'react';
import { X, ShieldCheck, RefreshCw, CheckCircle2, AlertTriangle, Lock } from 'lucide-react';
import { API_BASE } from './api';

interface CrosscheckBarSide {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface CrosscheckRow {
  time: number;
  utc: string;
  replay: CrosscheckBarSide;
  mt5: CrosscheckBarSide;
  max_diff: number;
  vol_diff: number;
  match: boolean;
}

interface CrosscheckResult {
  status: string;
  symbol: string;
  timeframe: string;
  cursor_msc: number;
  cursor_utc: string;
  zero_lookahead_pass: boolean;
  tick: { bid: number; ask: number; time_msc: number } | null;
  mt5_completed_check: {
    status: string;
    requested_bars: number;
    compared_bars: number;
    ohlc_matched: number;
    vol_matched: number;
    parity_pct: number;
    max_price_diff: number;
    rows: CrosscheckRow[];
  };
  forming_bar_check: {
    match: boolean;
    max_diff: number;
    vol_diff: number;
    engine_bar: CrosscheckBarSide & { time: number } | null;
    raw_tick_bar: CrosscheckBarSide & { time: number } | null;
    raw_ticks_in_bar: number;
    bid_ticks_in_bar: number;
    future_ticks_excluded: number;
  };
  cross_tf_check: {
    timeframe: string;
    match: boolean;
    max_diff: number;
  };
}

interface ReplayCrosscheckModalProps {
  isOpen: boolean;
  symbol: string;
  timeframe: string;
  cursorMsc: number;
  onClose: () => void;
}

export default function ReplayCrosscheckModal({
  isOpen,
  symbol,
  timeframe,
  cursorMsc,
  onClose,
}: ReplayCrosscheckModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<CrosscheckResult | null>(null);

  const runCrosscheck = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/replay/crosscheck`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol,
          timeframe,
          cursor_msc: cursorMsc || undefined,
          count: 30,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${res.status}`);
      }
      const json: CrosscheckResult = await res.json();
      setData(json);
    } catch (e: any) {
      setError(e?.message || 'Failed to run MT5 crosscheck');
    } finally {
      setLoading(false);
    }
  }, [symbol, timeframe, cursorMsc]);

  useEffect(() => {
    if (!isOpen) return;
    runCrosscheck();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, runCrosscheck, onClose]);

  if (!isOpen) return null;

  const mt5 = data?.mt5_completed_check;
  const form = data?.forming_bar_check;
  const cross = data?.cross_tf_check;

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.6)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1120,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Replay Engine MT5 Crosscheck"
        style={{
          width: '860px',
          maxWidth: '95vw',
          maxHeight: '88vh',
          backgroundColor: 'var(--tv-bg-secondary)',
          border: '1px solid var(--tv-border)',
          borderRadius: '10px',
          boxShadow: 'var(--tv-shadow-lg)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          color: 'var(--tv-text-primary)',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 18px',
            backgroundColor: 'var(--tv-bg-primary)',
            borderBottom: '1px solid var(--tv-border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '6px',
                backgroundColor: 'var(--tv-up-bg)',
                color: 'var(--tv-up)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ShieldCheck size={17} />
            </div>
            <div>
              <div style={{ fontSize: '14px', fontWeight: 700 }}>
                Replay Engine Live MT5 &amp; Raw-Tick Crosscheck
              </div>
              <div className="tabular-nums" style={{ fontSize: '11px', color: 'var(--tv-text-secondary)', fontFamily: 'var(--tv-font-mono)' }}>
                {symbol.replace(/_/g, ' ')} · {timeframe} · {data?.cursor_utc || 'Auditing...'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={runCrosscheck}
              disabled={loading}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '5px 11px',
                borderRadius: '5px',
                border: '1px solid var(--tv-border)',
                backgroundColor: 'var(--tv-bg-tertiary)',
                color: 'var(--tv-text-primary)',
                fontSize: '11px',
                fontWeight: 600,
                cursor: loading ? 'wait' : 'pointer',
              }}
            >
              <RefreshCw size={12} />
              <span>{loading ? 'Auditing...' : 'Re-run Crosscheck'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close crosscheck modal"
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--tv-text-secondary)',
                cursor: 'pointer',
                padding: '4px',
                display: 'flex',
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {error && (
            <div style={{ padding: '10px 12px', borderRadius: '6px', backgroundColor: 'var(--tv-down-bg)', border: '1px solid var(--tv-down)', color: 'var(--tv-down)', fontSize: '12px' }}>
              {error}
            </div>
          )}

          {data && (
            <>
              {/* 4 Summary Audit Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
                <div style={{ padding: '10px 12px', borderRadius: '6px', backgroundColor: 'var(--tv-bg-primary)', border: `1px solid ${mt5 && mt5.parity_pct === 100 ? 'var(--tv-up)' : 'var(--tv-border)'}` }}>
                  <div style={{ fontSize: '10px', color: 'var(--tv-text-secondary)', fontWeight: 600 }}>LIVE MT5 PARITY ({mt5?.compared_bars ?? 0} BARS)</div>
                  <div className="tabular-nums" style={{ fontSize: '17px', fontWeight: 700, color: mt5 && mt5.parity_pct >= 99 ? 'var(--tv-up)' : 'var(--tv-warn)', marginTop: '3px', fontFamily: 'var(--tv-font-mono)' }}>
                    {mt5?.status === 'verified' ? `${mt5.ohlc_matched}/${mt5.compared_bars} (${mt5.parity_pct}%)` : mt5?.status || 'N/A'}
                  </div>
                  <div className="tabular-nums" style={{ fontSize: '10px', color: 'var(--tv-text-muted)', marginTop: '2px', fontFamily: 'var(--tv-font-mono)' }}>
                    Vol: {mt5?.vol_matched ?? 0}/{mt5?.compared_bars ?? 0} · Max Diff: {mt5?.max_price_diff ?? 0}
                  </div>
                </div>

                <div style={{ padding: '10px 12px', borderRadius: '6px', backgroundColor: 'var(--tv-bg-primary)', border: `1px solid ${form?.match ? 'var(--tv-up)' : 'var(--tv-down)'}` }}>
                  <div style={{ fontSize: '10px', color: 'var(--tv-text-secondary)', fontWeight: 600 }}>FORMING BAR VS RAW TICKS</div>
                  <div className="tabular-nums" style={{ fontSize: '17px', fontWeight: 700, color: form?.match ? 'var(--tv-up)' : 'var(--tv-down)', marginTop: '3px', fontFamily: 'var(--tv-font-mono)' }}>
                    {form?.match ? 'EXACT 0.0 DIFF' : `DIFF ${form?.max_diff}`}
                  </div>
                  <div className="tabular-nums" style={{ fontSize: '10px', color: 'var(--tv-text-muted)', marginTop: '2px', fontFamily: 'var(--tv-font-mono)' }}>
                    {form?.bid_ticks_in_bar ?? 0} bid ticks ({form?.raw_ticks_in_bar ?? 0} total)
                  </div>
                </div>

                <div style={{ padding: '10px 12px', borderRadius: '6px', backgroundColor: 'var(--tv-bg-primary)', border: `1px solid ${data.zero_lookahead_pass ? 'var(--tv-up)' : 'var(--tv-down)'}` }}>
                  <div style={{ fontSize: '10px', color: 'var(--tv-text-secondary)', fontWeight: 600 }}>ZERO-LOOKAHEAD GUARD</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '16px', fontWeight: 700, color: data.zero_lookahead_pass ? 'var(--tv-up)' : 'var(--tv-down)', marginTop: '3px' }}>
                    <Lock size={14} />
                    <span>{data.zero_lookahead_pass ? 'SEALED' : 'LEAK'}</span>
                  </div>
                  <div className="tabular-nums" style={{ fontSize: '10px', color: 'var(--tv-text-muted)', marginTop: '2px', fontFamily: 'var(--tv-font-mono)' }}>
                    {form?.future_ticks_excluded ?? 0} later bar ticks excluded
                  </div>
                </div>

                <div style={{ padding: '10px 12px', borderRadius: '6px', backgroundColor: 'var(--tv-bg-primary)', border: `1px solid ${cross?.match ? 'var(--tv-up)' : 'var(--tv-down)'}` }}>
                  <div style={{ fontSize: '10px', color: 'var(--tv-text-secondary)', fontWeight: 600 }}>CROSS-TF ({cross?.timeframe}) CHECK</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '16px', fontWeight: 700, color: cross?.match ? 'var(--tv-up)' : 'var(--tv-down)', marginTop: '3px' }}>
                    {cross?.match ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                    <span>{cross?.match ? '0.0 PARITY' : `DIFF ${cross?.max_diff}`}</span>
                  </div>
                  <div className="tabular-nums" style={{ fontSize: '10px', color: 'var(--tv-text-muted)', marginTop: '2px', fontFamily: 'var(--tv-font-mono)' }}>
                    Bid {data.tick ? data.tick.bid.toFixed(2) : '-'} · Ask {data.tick ? data.tick.ask.toFixed(2) : '-'}
                  </div>
                </div>
              </div>

              {/* Active Forming Bar Side-by-Side */}
              {form?.engine_bar && form?.raw_tick_bar && (
                <div style={{ padding: '10px 12px', borderRadius: '6px', backgroundColor: 'var(--tv-bg-primary)', border: '1px solid var(--tv-border)' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--tv-text-secondary)', marginBottom: '6px' }}>
                    ACTIVE FORMING CANDLE AUDIT (RAW PARQUET TICKS STRICTLY &le; CURSOR)
                  </div>
                  <div className="tabular-nums" style={{ display: 'grid', gridTemplateColumns: '130px 1fr', rowGap: '4px', fontSize: '11px', fontFamily: 'var(--tv-font-mono)' }}>
                    <span style={{ color: 'var(--tv-accent)', fontWeight: 700 }}>Replay Engine:</span>
                    <span>O {form.engine_bar.open.toFixed(2)} · H {form.engine_bar.high.toFixed(2)} · L {form.engine_bar.low.toFixed(2)} · C {form.engine_bar.close.toFixed(2)} · V {form.engine_bar.volume}</span>
                    <span style={{ color: 'var(--tv-up)', fontWeight: 700 }}>Raw Tick Audit:</span>
                    <span>O {form.raw_tick_bar.open.toFixed(2)} · H {form.raw_tick_bar.high.toFixed(2)} · L {form.raw_tick_bar.low.toFixed(2)} · C {form.raw_tick_bar.close.toFixed(2)} · V {form.raw_tick_bar.volume}</span>
                  </div>
                </div>
              )}

              {/* Bar-by-Bar Table vs Live MT5 */}
              <div style={{ border: '1px solid var(--tv-border)', borderRadius: '6px', overflow: 'hidden' }}>
                <table className="tabular-nums" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px', fontFamily: 'var(--tv-font-mono)' }}>
                  <thead>
                    <tr style={{ backgroundColor: 'var(--tv-bg-primary)', color: 'var(--tv-text-secondary)', borderBottom: '1px solid var(--tv-border)', textAlign: 'left' }}>
                      <th style={{ padding: '7px 10px' }}>Bar UTC</th>
                      <th style={{ padding: '7px 10px' }}>Replay OHLCV</th>
                      <th style={{ padding: '7px 10px' }}>MT5 Official OHLCV</th>
                      <th style={{ padding: '7px 10px', textAlign: 'right' }}>Max Diff</th>
                      <th style={{ padding: '7px 10px', textAlign: 'right' }}>Vol Diff</th>
                      <th style={{ padding: '7px 10px', textAlign: 'center' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!mt5 || mt5.rows.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ padding: '16px', textAlign: 'center', color: 'var(--tv-text-muted)', fontFamily: 'var(--tv-font-sans)' }}>
                          {mt5?.status === 'unavailable'
                            ? 'Live MT5 comparison paused while downloader is running or terminal is disconnected.'
                            : 'No overlapping MT5 bars returned for this cursor window.'}
                        </td>
                      </tr>
                    ) : (
                      [...mt5.rows].reverse().map((r) => (
                        <tr key={r.time} style={{ borderBottom: '1px solid var(--tv-border-subtle)' }}>
                          <td style={{ padding: '6px 10px', color: 'var(--tv-text-primary)' }}>{r.utc}</td>
                          <td style={{ padding: '6px 10px', color: 'var(--tv-text-secondary)' }}>
                            {r.replay.open.toFixed(2)} / {r.replay.high.toFixed(2)} / {r.replay.low.toFixed(2)} / {r.replay.close.toFixed(2)} · {r.replay.volume}
                          </td>
                          <td style={{ padding: '6px 10px', color: 'var(--tv-text-primary)' }}>
                            {r.mt5.open.toFixed(2)} / {r.mt5.high.toFixed(2)} / {r.mt5.low.toFixed(2)} / {r.mt5.close.toFixed(2)} · {r.mt5.volume}
                          </td>
                          <td style={{ padding: '6px 10px', textAlign: 'right', color: r.max_diff === 0 ? 'var(--tv-up)' : 'var(--tv-warn)' }}>
                            {r.max_diff.toFixed(4)}
                          </td>
                          <td style={{ padding: '6px 10px', textAlign: 'right', color: r.vol_diff === 0 ? 'var(--tv-up)' : 'var(--tv-warn)' }}>
                            {r.vol_diff}
                          </td>
                          <td style={{ padding: '6px 10px', textAlign: 'center', fontWeight: 700, color: r.match ? 'var(--tv-up)' : 'var(--tv-down)' }}>
                            {r.match ? 'EXACT' : 'DIFF'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
