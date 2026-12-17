import { useState, useEffect, useCallback, useRef, Fragment } from 'react';
import {
  X, Download, Square, RefreshCw, CheckCircle2, AlertTriangle,
  Database, Play, ChevronDown, ChevronRight, ShieldCheck
} from 'lucide-react';

export interface CatalogSymbol {
  symbol_id: string;
  mt5_name: string;
  earliest_tick_msc: number;
  latest_tick_msc: number;
  total_ticks: number;
  size_mb: number;
  months_count: number;
  overall_accuracy_pct: number;
  verified_bars_total: number;
  mismatched_bars_total: number;
  has_data: boolean;
  is_priority: boolean;
}

interface DownloadStatus {
  running: boolean;
  symbols: string[];
  current_symbol: string | null;
  current_month: string | null;
  symbol_index: number;
  symbols_total: number;
  month_index: number;
  months_total: number;
  ticks_downloaded: number;
  last_error: string | null;
  logs: string[];
}

interface TickDataModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartReplay: (symbolId: string) => void;
  onCatalogUpdated?: (symbols: CatalogSymbol[]) => void;
}

const CORE_6 = ['FX_Vol_20', 'FX_Vol_40', 'FX_Vol_60', 'SFX_Vol_20', 'SFX_Vol_40', 'SFX_Vol_60'];
const BREAK_TREND_6 = ['BreakX_600', 'BreakX_1200', 'BreakX_1800', 'TrendX_600', 'TrendX_1200', 'TrendX_1800'];
const FLIP_5 = ['FlipX_1', 'FlipX_2', 'FlipX_3', 'FlipX_4', 'FlipX_5'];

function fmtDate(msc: number): string {
  if (!msc) return '-';
  return new Date(msc).toISOString().slice(0, 10);
}

export default function TickDataModal({
  isOpen,
  onClose,
  onStartReplay,
  onCatalogUpdated
}: TickDataModalProps) {
  const [symbols, setSymbols] = useState<CatalogSymbol[]>([]);
  const [downloadStatus, setDownloadStatus] = useState<DownloadStatus | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set(CORE_6));
  const [startDate, setStartDate] = useState<string>('');
  const [expandedSym, setExpandedSym] = useState<string | null>(null);
  const [chunksMap, setChunksMap] = useState<Record<string, any[]>>({});
  const [loading, setLoading] = useState(false);

  const onCatalogUpdatedRef = useRef(onCatalogUpdated);
  onCatalogUpdatedRef.current = onCatalogUpdated;

  const fetchCatalog = useCallback(async () => {
    try {
      const res = await fetch('http://127.0.0.1:8002/api/ticks/catalog');
      if (!res.ok) return;
      const data = await res.json();
      setSymbols(data.symbols || []);
      setDownloadStatus(data.download_status || null);
      onCatalogUpdatedRef.current?.(data.symbols || []);
    } catch (e) {
      console.error('Failed to fetch tick catalog', e);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    fetchCatalog();
    const timer = setInterval(fetchCatalog, 2000);
    return () => clearInterval(timer);
  }, [isOpen, fetchCatalog]);

  const loadChunks = async (sid: string) => {
    if (expandedSym === sid) {
      setExpandedSym(null);
      return;
    }
    setExpandedSym(sid);
    try {
      const res = await fetch(`http://127.0.0.1:8002/api/ticks/chunks/${sid}`);
      if (res.ok) {
        const d = await res.json();
        setChunksMap(prev => ({ ...prev, [sid]: d.chunks || [] }));
      }
    } catch (e) {}
  };

  const toggleSelect = (sid: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(sid)) next.delete(sid);
      else next.add(sid);
      return next;
    });
  };

  const handleStartDownload = async (force = false) => {
    if (selected.size === 0) return;
    setLoading(true);
    try {
      const res = await fetch('http://127.0.0.1:8002/api/ticks/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbols: Array.from(selected),
          start_date: startDate || null,
          force
        })
      });
      if (res.ok) {
        const d = await res.json();
        setDownloadStatus(d.download_status);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleStopDownload = async () => {
    await fetch('http://127.0.0.1:8002/api/ticks/download/stop', { method: 'POST' });
    fetchCatalog();
  };

  if (!isOpen) return null;

  const isRunning = Boolean(downloadStatus?.running);
  const totalTicksAll = symbols.reduce((a, s) => a + (s.total_ticks || 0), 0);
  const totalMbAll = symbols.reduce((a, s) => a + (s.size_mb || 0), 0);
  const readyCount = symbols.filter(s => s.has_data).length;

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.75)',
        backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center',
        justifyContent: 'center', zIndex: 150, padding: '20px'
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '960px', maxWidth: '96vw', maxHeight: '88vh',
          backgroundColor: '#181b27', border: '1px solid #2a2e39',
          borderRadius: '10px', boxShadow: '0 20px 60px rgba(0,0,0,0.85)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
          color: '#d1d4dc', fontSize: '12px'
        }}
      >
        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '14px 18px', backgroundColor: '#131722', borderBottom: '1px solid #2a2e39'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Database size={18} color="#2962ff" />
            <div>
              <div style={{ fontSize: '14px', fontWeight: 700, color: '#fff' }}>
                Verified MT5 Tick Database & Replay Data Manager
              </div>
              <div style={{ fontSize: '11px', color: '#787b86' }}>
                Lossless 8-column MT5 ticks (ZSTD Parquet) · 1-by-1 OHLC, Tick Volume & Spread Parity Audit
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ display: 'flex', gap: '10px', fontSize: '11px', color: '#9ca3af' }}>
              <span>Ready: <b style={{ color: '#089981' }}>{readyCount}/{symbols.length}</b></span>
              <span>Ticks: <b style={{ color: '#fff' }}>{(totalTicksAll / 1_000_000).toFixed(2)}M</b></span>
              <span>Storage: <b style={{ color: '#fff' }}>{totalMbAll.toFixed(1)} MB</b></span>
            </div>
            <button
              onClick={fetchCatalog}
              style={{ background: '#1e222d', border: '1px solid #2a2e39', color: '#d1d4dc', borderRadius: 4, padding: '5px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
              title="Refresh catalog"
            >
              <RefreshCw size={13} />
            </button>
            <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#787b86', cursor: 'pointer' }}>
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Preset Selection & Download Controls */}
        <div style={{
          padding: '10px 18px', backgroundColor: '#151924', borderBottom: '1px solid #2a2e39',
          display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '11px', color: '#787b86', fontWeight: 600 }}>SELECT:</span>
            <button
              onClick={() => setSelected(new Set(CORE_6))}
              style={{ background: '#1e222d', border: '1px solid #2a2e39', color: '#d1d4dc', borderRadius: 4, padding: '4px 8px', fontSize: 11, cursor: 'pointer' }}
            >
              Core 6 (FX/SFX 20-60)
            </button>
            <button
              onClick={() => setSelected(new Set(BREAK_TREND_6))}
              style={{ background: '#1e222d', border: '1px solid #2a2e39', color: '#d1d4dc', borderRadius: 4, padding: '4px 8px', fontSize: 11, cursor: 'pointer' }}
            >
              BreakX & TrendX (6)
            </button>
            <button
              onClick={() => setSelected(new Set(FLIP_5))}
              style={{ background: '#1e222d', border: '1px solid #2a2e39', color: '#d1d4dc', borderRadius: 4, padding: '4px 8px', fontSize: 11, cursor: 'pointer' }}
            >
              FlipX 1-5
            </button>
            <button
              onClick={() => setSelected(new Set([...CORE_6, ...BREAK_TREND_6, ...FLIP_5]))}
              style={{ background: 'rgba(41,98,255,0.15)', border: '1px solid rgba(41,98,255,0.4)', color: '#82b1ff', borderRadius: 4, padding: '4px 8px', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
            >
              All 17 Replay Symbols
            </button>
            <button
              onClick={() => setSelected(new Set())}
              style={{ background: 'transparent', border: '1px solid #2a2e39', color: '#787b86', borderRadius: 4, padding: '4px 8px', fontSize: 11, cursor: 'pointer' }}
            >
              Clear
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <select
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              style={{
                background: '#131722', border: '1px solid #2a2e39', color: '#fff',
                borderRadius: 4, padding: '5px 8px', fontSize: 11
              }}
              title="Download start date"
            >
              <option value="">Full Available History (2023/2024–Now)</option>
              <option value="2024-01-01">From Jan 2024 – Now</option>
              <option value="2025-01-01">From Jan 2025 – Now</option>
              <option value="2026-01-01">From Jan 2026 – Now</option>
              <option value="2026-10-01">Last 3 Months (Quick)</option>
            </select>

            {isRunning ? (
              <button
                onClick={handleStopDownload}
                style={{
                  background: 'rgba(242,54,69,0.2)', border: '1px solid #f23645',
                  color: '#f23645', borderRadius: 4, padding: '5px 12px',
                  fontSize: 11, fontWeight: 700, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 5
                }}
              >
                <Square size={12} /> Stop Download
              </button>
            ) : (
              <button
                onClick={() => handleStartDownload(false)}
                disabled={loading || selected.size === 0}
                style={{
                  background: '#2962ff', border: 'none', color: '#fff',
                  borderRadius: 4, padding: '6px 12px', fontSize: 11, fontWeight: 700,
                  cursor: selected.size === 0 ? 'not-allowed' : 'pointer',
                  opacity: selected.size === 0 ? 0.5 : 1,
                  display: 'flex', alignItems: 'center', gap: 5
                }}
              >
                <Download size={13} /> Download & Verify ({selected.size})
              </button>
            )}
          </div>
        </div>

        {/* Live Progress Banner */}
        {downloadStatus && (downloadStatus.running || downloadStatus.logs.length > 0) && (
          <div style={{
            padding: '10px 18px', backgroundColor: '#111520', borderBottom: '1px solid #2a2e39',
            display: 'flex', flexDirection: 'column', gap: '6px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{
                  width: 8, height: 8, borderRadius: '50%',
                  backgroundColor: downloadStatus.running ? '#089981' : '#787b86',
                  boxShadow: downloadStatus.running ? '0 0 8px #089981' : 'none'
                }} />
                <strong style={{ color: '#fff' }}>
                  {downloadStatus.running
                    ? `Downloading ${downloadStatus.current_symbol?.replace(/_/g, ' ')} (${downloadStatus.current_month || '...'}) — Symbol ${downloadStatus.symbol_index}/${downloadStatus.symbols_total} · Month ${downloadStatus.month_index}/${downloadStatus.months_total}`
                    : 'Last download job completed'}
                </strong>
              </div>
              <span style={{ color: '#089981', fontFamily: 'monospace' }}>
                +{(downloadStatus.ticks_downloaded || 0).toLocaleString()} ticks fetched
              </span>
            </div>
            {downloadStatus.logs.length > 0 && (
              <div style={{
                maxHeight: '78px', overflowY: 'auto', backgroundColor: '#0b0e16',
                border: '1px solid #1f2433', borderRadius: 4, padding: '6px 8px',
                fontFamily: 'monospace', fontSize: '10px', color: '#9ca3af', lineHeight: 1.45
              }}>
                {downloadStatus.logs.slice(-10).map((l, i) => <div key={i}>{l}</div>)}
              </div>
            )}
          </div>
        )}

        {/* Symbols Table */}
        <div style={{ flex: 1, overflowY: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead style={{ position: 'sticky', top: 0, backgroundColor: '#131722', zIndex: 2 }}>
              <tr style={{ color: '#787b86', fontSize: '11px', borderBottom: '1px solid #2a2e39' }}>
                <th style={{ padding: '8px 12px', width: 32 }}></th>
                <th style={{ padding: '8px 10px' }}>Symbol</th>
                <th style={{ padding: '8px 10px' }}>Tick Coverage (UTC)</th>
                <th style={{ padding: '8px 10px', textAlign: 'right' }}>Real Ticks</th>
                <th style={{ padding: '8px 10px', textAlign: 'right' }}>Months</th>
                <th style={{ padding: '8px 10px', textAlign: 'right' }}>Disk Size</th>
                <th style={{ padding: '8px 10px' }}>MT5 Candle Parity Audit</th>
                <th style={{ padding: '8px 12px', textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {symbols.map(s => {
                const isSel = selected.has(s.symbol_id);
                const isExp = expandedSym === s.symbol_id;
                const chunks = chunksMap[s.symbol_id] || [];
                const accOk = s.has_data && s.overall_accuracy_pct >= 99.9;
                return (
                  <Fragment key={s.symbol_id}>
                    <tr
                      style={{
                        borderBottom: '1px solid #1f2433',
                        backgroundColor: isExp ? 'rgba(41,98,255,0.06)' : 'transparent'
                      }}
                    >
                      <td style={{ padding: '8px 12px' }}>
                        <input
                          type="checkbox"
                          checked={isSel}
                          onChange={() => toggleSelect(s.symbol_id)}
                          style={{ cursor: 'pointer', accentColor: '#2962ff' }}
                        />
                      </td>
                      <td style={{ padding: '8px 10px', fontWeight: 700, color: '#fff' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {s.has_data && (
                            <button
                              onClick={() => loadChunks(s.symbol_id)}
                              style={{ background: 'transparent', border: 'none', color: '#787b86', cursor: 'pointer', padding: 0, display: 'flex' }}
                              title="Inspect monthly MT5 verification audit"
                            >
                              {isExp ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            </button>
                          )}
                          <span>{s.mt5_name}</span>
                        </div>
                      </td>
                      <td style={{ padding: '8px 10px', fontFamily: 'monospace', fontSize: 11, color: s.has_data ? '#d1d4dc' : '#5d606b' }}>
                        {s.has_data ? `${fmtDate(s.earliest_tick_msc)} → ${fmtDate(s.latest_tick_msc)}` : 'Not downloaded'}
                      </td>
                      <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'monospace' }}>
                        {s.total_ticks > 0 ? s.total_ticks.toLocaleString() : '-'}
                      </td>
                      <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'monospace' }}>
                        {s.months_count || '-'}
                      </td>
                      <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'monospace' }}>
                        {s.size_mb > 0 ? `${s.size_mb.toFixed(1)} MB` : '-'}
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        {s.has_data ? (
                          <span
                            onClick={() => loadChunks(s.symbol_id)}
                            style={{
                              display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer',
                              padding: '2px 8px', borderRadius: 4, fontSize: 11, fontWeight: 700,
                              backgroundColor: accOk ? 'rgba(8,153,129,0.16)' : 'rgba(255,152,0,0.16)',
                              color: accOk ? '#089981' : '#ff9800',
                              border: `1px solid ${accOk ? 'rgba(8,153,129,0.4)' : 'rgba(255,152,0,0.4)'}`
                            }}
                            title="Click to inspect monthly M1 OHLC, volume & spread verification breakdown"
                          >
                            {accOk ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                            <span>{s.overall_accuracy_pct.toFixed(2)}% ({s.verified_bars_total.toLocaleString()} M1)</span>
                          </span>
                        ) : (
                          <span style={{ color: '#5d606b', fontSize: 11 }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                        {s.has_data ? (
                          <button
                            onClick={() => {
                              onStartReplay(s.symbol_id);
                              onClose();
                            }}
                            style={{
                              background: 'rgba(8,153,129,0.18)', border: '1px solid #089981',
                              color: '#089981', borderRadius: 4, padding: '4px 10px',
                              fontSize: 11, fontWeight: 700, cursor: 'pointer',
                              display: 'inline-flex', alignItems: 'center', gap: 4
                            }}
                          >
                            <Play size={11} /> Replay
                          </button>
                        ) : (
                          <button
                            disabled={isRunning}
                            onClick={() => {
                              setSelected(new Set([s.symbol_id]));
                              fetch('http://127.0.0.1:8002/api/ticks/download', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ symbols: [s.symbol_id], start_date: startDate || null })
                              }).then(() => fetchCatalog());
                            }}
                            style={{
                              background: '#1e222d', border: '1px solid #2a2e39',
                              color: '#d1d4dc', borderRadius: 4, padding: '4px 9px',
                              fontSize: 11, cursor: isRunning ? 'not-allowed' : 'pointer',
                              display: 'inline-flex', alignItems: 'center', gap: 4
                            }}
                          >
                            <Download size={11} /> Get
                          </button>
                        )}
                      </td>
                    </tr>

                    {isExp && (
                      <tr>
                        <td colSpan={8} style={{ padding: '8px 24px 12px 44px', backgroundColor: '#111520' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, color: '#089981', fontWeight: 700, fontSize: 11 }}>
                            <ShieldCheck size={13} />
                            <span>Monthly MT5 Tick-to-Candle Verification Audit — {s.mt5_name}</span>
                          </div>
                          {chunks.length === 0 ? (
                            <div style={{ color: '#787b86', fontSize: 11 }}>Loading chunks...</div>
                          ) : (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(215px, 1fr))', gap: 6 }}>
                              {chunks.map((c: any) => (
                                <div key={c.month_key} style={{
                                  backgroundColor: '#181b27', border: '1px solid #2a2e39',
                                  borderRadius: 5, padding: '6px 8px', fontSize: 10, fontFamily: 'monospace'
                                }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                                    <b style={{ color: '#fff', fontSize: 11 }}>{c.month_key}</b>
                                    <span style={{ color: c.accuracy_pct >= 99.9 ? '#089981' : '#ff9800', fontWeight: 700 }}>
                                      {Number(c.accuracy_pct).toFixed(2)}%
                                    </span>
                                  </div>
                                  <div style={{ color: '#9ca3af' }}>
                                    Ticks: {Number(c.tick_count).toLocaleString()} ({(c.file_size_bytes / 1048576).toFixed(1)} MB)
                                  </div>
                                  <div style={{ color: '#9ca3af' }}>
                                    OHLC: {c.m1_ohlc_matched}/{c.m1_compared} · Vol: {c.m1_vol_matched}/{c.m1_compared}
                                  </div>
                                  <div style={{ color: '#787b86' }}>
                                    Max diff: {c.max_price_diff} · Spread ok: {c.m1_spread_matched}/{c.m1_compared}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
