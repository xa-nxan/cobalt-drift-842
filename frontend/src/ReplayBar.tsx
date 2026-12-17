import { useState, useEffect } from 'react';
import {
  Play, Pause, Scissors, SkipForward, SkipBack, FastForward,
  Database, RotateCcw, X, ShieldCheck, Calendar
} from 'lucide-react';

interface ReplayBarProps {
  symbol: string;
  timeframe: string;
  cursorMsc: number;
  earliestMsc: number;
  latestMsc: number;
  isPlaying: boolean;
  playbackMode: 'ticks' | 'bars';
  speed: number;
  cutArmed: boolean;
  bid: number;
  ask: number;
  accuracyPct: number;
  verifiedBarsTotal: number;
  replayBalance: number;
  replayEquity: number;
  replayProfit: number;
  hasData: boolean;
  onToggleCut: () => void;
  onTogglePlay: () => void;
  onStepTick: (count?: number) => void;
  onStepBar: (delta: number) => void;
  onChangeMode: (mode: 'ticks' | 'bars') => void;
  onChangeSpeed: (speed: number) => void;
  onSeekMsc: (targetMsc: number) => void;
  onResetAccount: (balance: number) => void;
  onOpenDataManager: () => void;
  onOpenCrosscheck: () => void;
  onExitReplay: () => void;
}

const TICK_SPEEDS = [1, 2, 5, 10, 25, 50, 100, 300, 1000];
const BAR_SPEEDS = [0.5, 1, 2, 5, 10];

function formatUtcTimestamp(msc: number): string {
  if (!msc) return 'No data loaded';
  const d = new Date(msc);
  const iso = d.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC`;
}

function toDatetimeLocalValue(msc: number): string {
  if (!msc) return '';
  return new Date(msc).toISOString().slice(0, 16);
}

export default function ReplayBar({
  symbol,
  timeframe,
  cursorMsc,
  earliestMsc,
  latestMsc,
  isPlaying,
  playbackMode,
  speed,
  cutArmed,
  bid,
  ask,
  accuracyPct,
  verifiedBarsTotal,
  replayBalance,
  replayEquity,
  replayProfit,
  hasData,
  onToggleCut,
  onTogglePlay,
  onStepTick,
  onStepBar,
  onChangeMode,
  onChangeSpeed,
  onSeekMsc,
  onResetAccount,
  onOpenDataManager,
  onOpenCrosscheck,
  onExitReplay
}: ReplayBarProps) {
  const [dateInput, setDateInput] = useState(toDatetimeLocalValue(cursorMsc));
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const [showJumpMenu, setShowJumpMenu] = useState(false);

  useEffect(() => {
    if (scrubValue === null && cursorMsc > 0) {
      setDateInput(toDatetimeLocalValue(cursorMsc));
    }
  }, [cursorMsc, scrubValue]);

  const span = Math.max(1, latestMsc - earliestMsc);
  const activeMsc = scrubValue !== null ? scrubValue : cursorMsc;
  const pct = earliestMsc > 0 ? Math.max(0, Math.min(1000, Math.round(((activeMsc - earliestMsc) / span) * 1000))) : 0;

  const handleDateJump = () => {
    if (!dateInput) return;
    const parsed = Date.parse(dateInput + ':00Z');
    if (!Number.isNaN(parsed)) {
      onSeekMsc(parsed);
      setShowJumpMenu(false);
    }
  };

  const speeds = playbackMode === 'ticks' ? TICK_SPEEDS : BAR_SPEEDS;
  const spread = bid > 0 && ask > 0 ? (ask - bid).toFixed(2) : '-';

  return (
    <div style={{
      backgroundColor: 'var(--tv-bg-secondary)',
      borderBottom: '1px solid var(--tv-accent)',
      padding: '5px 12px',
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      flexWrap: 'wrap',
      zIndex: 18,
      fontSize: '11px',
      boxShadow: 'var(--tv-shadow-md)'
    }}>
      {/* REPLAY MODE BADGE */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 6,
        backgroundColor: 'var(--tv-warn-bg)',
        border: '1px solid var(--tv-warn)',
        color: 'var(--tv-warn)',
        borderRadius: 4, padding: '3px 8px', fontWeight: 700, letterSpacing: '0.3px'
      }}>
        <span style={{
          width: 7, height: 7, borderRadius: '50%',
          backgroundColor: isPlaying ? 'var(--tv-up)' : 'var(--tv-warn)',
          boxShadow: isPlaying ? '0 0 8px var(--tv-up)' : 'none'
        }} />
        <span>REPLAY ENGINE</span>
      </div>

      {/* SCISSOR CUT TOOL */}
      <button
        onClick={onToggleCut}
        disabled={!hasData}
        style={{
          display: 'flex', alignItems: 'center', gap: 5,
          backgroundColor: cutArmed ? 'var(--tv-warn)' : 'var(--tv-warn-bg)',
          color: cutArmed ? '#000' : 'var(--tv-warn)',
          border: '1px solid var(--tv-warn)',
          borderRadius: 4, padding: '4px 9px', fontWeight: 700,
          cursor: hasData ? 'pointer' : 'not-allowed', opacity: hasData ? 1 : 0.45
        }}
        title="Click any bar on the chart to cut replay at that exact moment"
      >
        <Scissors size={13} />
        <span>{cutArmed ? 'Click Chart to Cut...' : 'Cut Point'}</span>
      </button>

      {/* DATE / TIME JUMP POPOVER */}
      <div style={{ position: 'relative' }}>
        <button
          onClick={() => setShowJumpMenu(v => !v)}
          disabled={!hasData}
          className="tabular-nums"
          style={{
            display: 'flex', alignItems: 'center', gap: 5,
            backgroundColor: 'var(--tv-bg-primary)', color: 'var(--tv-text-primary)',
            border: '1px solid var(--tv-border)', borderRadius: 4,
            padding: '4px 8px', cursor: hasData ? 'pointer' : 'not-allowed',
            fontFamily: 'var(--tv-font-mono)', fontWeight: 600
          }}
          title="Jump to exact UTC date & time"
        >
          <Calendar size={12} color="var(--tv-accent)" />
          <span>{formatUtcTimestamp(activeMsc)}</span>
        </button>

        {showJumpMenu && hasData && (
          <div style={{
            position: 'absolute', top: '110%', left: 0, zIndex: 120,
            backgroundColor: 'var(--tv-bg-secondary)', border: '1px solid var(--tv-border)',
            borderRadius: 6, padding: 10, width: 270,
            boxShadow: 'var(--tv-shadow-lg)',
            display: 'flex', flexDirection: 'column', gap: 8
          }}>
            <div style={{ fontSize: 10, color: 'var(--tv-text-secondary)', fontWeight: 700 }}>
              JUMP TO UTC DATE/TIME ({fmtRange(earliestMsc, latestMsc)})
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="datetime-local"
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
                style={{
                  flex: 1, background: 'var(--tv-bg-input)', border: '1px solid var(--tv-border)',
                  color: 'var(--tv-text-primary)', borderRadius: 4, padding: '4px 6px', fontSize: 11
                }}
              />
              <button
                onClick={handleDateJump}
                style={{
                  background: 'var(--tv-accent)', color: 'var(--tv-text-on-accent)', border: 'none',
                  borderRadius: 4, padding: '4px 10px', fontWeight: 700, cursor: 'pointer'
                }}
              >
                Go
              </button>
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {[
                { label: 'Start', msc: earliestMsc + 3600_000 * 48 },
                { label: '-7D', msc: Math.max(earliestMsc, cursorMsc - 7 * 86400_000) },
                { label: '-1D', msc: Math.max(earliestMsc, cursorMsc - 86400_000) },
                { label: '+1D', msc: Math.min(latestMsc, cursorMsc + 86400_000) },
                { label: '+7D', msc: Math.min(latestMsc, cursorMsc + 7 * 86400_000) },
              ].map(btn => (
                <button
                  key={btn.label}
                  onClick={() => { onSeekMsc(btn.msc); setShowJumpMenu(false); }}
                  style={{
                    background: 'var(--tv-bg-tertiary)', border: '1px solid var(--tv-border)', color: 'var(--tv-text-primary)',
                    borderRadius: 3, padding: '3px 7px', fontSize: 10, cursor: 'pointer'
                  }}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* PLAYBACK TRANSPORT CONTROLS */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 3,
        backgroundColor: 'var(--tv-bg-primary)', border: '1px solid var(--tv-border)',
        borderRadius: 5, padding: '2px 4px'
      }}>
        <button
          onClick={() => onStepBar(-1)}
          disabled={!hasData}
          style={transportBtn}
          title={`Rewind -1 ${timeframe} bar`}
        >
          <SkipBack size={14} />
        </button>

        <button
          onClick={onTogglePlay}
          disabled={!hasData}
          style={{
            ...transportBtn,
            backgroundColor: isPlaying ? 'var(--tv-down)' : 'var(--tv-up)',
            color: '#fff',
            padding: '4px 10px'
          }}
          title={isPlaying ? 'Pause Replay (Space)' : 'Play Replay (Space)'}
        >
          {isPlaying ? <Pause size={14} /> : <Play size={14} />}
        </button>

        <button
          onClick={() => onStepTick(1)}
          disabled={!hasData}
          style={transportBtn}
          title="Step forward +1 real tick"
        >
          <span style={{ fontSize: 10, fontWeight: 800 }}>+1T</span>
        </button>

        <button
          onClick={() => onStepBar(1)}
          disabled={!hasData}
          style={transportBtn}
          title={`Step forward +1 ${timeframe} bar (ArrowRight)`}
        >
          <SkipForward size={14} />
        </button>

        <button
          onClick={() => onStepBar(5)}
          disabled={!hasData}
          style={transportBtn}
          title={`Fast-forward +5 ${timeframe} bars`}
        >
          <FastForward size={14} />
        </button>
      </div>

      {/* PLAYBACK MODE (TICKS vs BARS) & SPEED SELECTOR */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        <div style={{ display: 'flex', background: 'var(--tv-bg-primary)', border: '1px solid var(--tv-border)', borderRadius: 4, padding: 1 }}>
          <button
            onClick={() => onChangeMode('ticks')}
            style={{
              background: playbackMode === 'ticks' ? 'var(--tv-accent)' : 'transparent',
              color: playbackMode === 'ticks' ? 'var(--tv-text-on-accent)' : 'var(--tv-text-secondary)',
              border: 'none', borderRadius: 3, padding: '3px 7px', fontSize: 10, fontWeight: 700, cursor: 'pointer'
            }}
            title="Real tick-by-tick continuous candle formation"
          >
            TICKS
          </button>
          <button
            onClick={() => onChangeMode('bars')}
            style={{
              background: playbackMode === 'bars' ? 'var(--tv-accent)' : 'transparent',
              color: playbackMode === 'bars' ? 'var(--tv-text-on-accent)' : 'var(--tv-text-secondary)',
              border: 'none', borderRadius: 3, padding: '3px 7px', fontSize: 10, fontWeight: 700, cursor: 'pointer'
            }}
            title="Step bars smoothly (still checks every intra-bar tick for SL/TP/fills)"
          >
            BARS
          </button>
        </div>

        <select
          value={speeds.includes(speed) ? speed : speeds[Math.min(3, speeds.length - 1)]}
          onChange={(e) => onChangeSpeed(parseFloat(e.target.value))}
          style={{
            background: 'var(--tv-bg-primary)', border: '1px solid var(--tv-border)', color: 'var(--tv-text-primary)',
            borderRadius: 4, padding: '4px 6px', fontSize: 11, fontWeight: 700, cursor: 'pointer'
          }}
          title="Replay playback speed"
        >
          {speeds.map(sp => (
            <option key={sp} value={sp}>
              {playbackMode === 'ticks' ? `${sp}x Speed` : `${sp} bar/s`}
            </option>
          ))}
        </select>
      </div>

      {/* FAST TIMELINE SCRUBBER */}
      {hasData && earliestMsc > 0 && latestMsc > earliestMsc && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 140, maxWidth: 280 }}>
          <span className="tabular-nums" style={{ fontSize: 10, color: 'var(--tv-text-secondary)', fontFamily: 'var(--tv-font-mono)' }}>
            {new Date(earliestMsc).toISOString().slice(0, 7)}
          </span>
          <input
            type="range"
            min={0}
            max={1000}
            value={pct}
            onChange={(e) => {
              const v = parseInt(e.target.value, 10);
              setScrubValue(earliestMsc + Math.round((v / 1000) * span));
            }}
            onMouseUp={() => {
              if (scrubValue !== null) {
                onSeekMsc(scrubValue);
                setScrubValue(null);
              }
            }}
            onTouchEnd={() => {
              if (scrubValue !== null) {
                onSeekMsc(scrubValue);
                setScrubValue(null);
              }
            }}
            style={{ flex: 1, accentColor: 'var(--tv-accent)', cursor: 'pointer' }}
            title="Slide fast across entire tick history"
          />
          <span className="tabular-nums" style={{ fontSize: 10, color: 'var(--tv-text-secondary)', fontFamily: 'var(--tv-font-mono)' }}>
            {new Date(latestMsc).toISOString().slice(0, 7)}
          </span>
        </div>
      )}

      {/* RIGHT: TICK BID/ASK, ACCURACY BADGE, PAPER ACCOUNT, DATA MANAGER, EXIT */}
      <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
        {hasData && (
          <>
            <div className="tabular-nums" style={{
              fontFamily: 'var(--tv-font-mono)', fontSize: 10, color: 'var(--tv-text-secondary)',
              background: 'var(--tv-bg-primary)', border: '1px solid var(--tv-border)', borderRadius: 4, padding: '3px 7px'
            }}>
              B:<b style={{ color: 'var(--tv-text-primary)' }}>{bid ? bid.toFixed(2) : '-'}</b> · A:<b style={{ color: 'var(--tv-down)' }}>{ask ? ask.toFixed(2) : '-'}</b> · Sp:{spread}
            </div>

            <button
              onClick={onOpenCrosscheck}
              style={{
                display: 'flex', alignItems: 'center', gap: 4,
                background: 'var(--tv-up-bg)', border: '1px solid var(--tv-up)',
                color: 'var(--tv-up)', borderRadius: 4, padding: '3px 7px', fontWeight: 700,
                fontSize: 10, cursor: 'pointer'
              }}
              title={`${symbol.replace(/_/g, ' ')}: ${accuracyPct.toFixed(2)}% stored MT5 parity (${verifiedBarsTotal.toLocaleString()} M1 bars). Click to run live MT5 & raw-tick crosscheck at current cursor!`}
            >
              <ShieldCheck size={12} />
              <span>{accuracyPct ? `${accuracyPct.toFixed(2)}% Verify` : 'Verify MT5'}</span>
            </button>
          </>
        )}

        {/* Simulated Account Readout + Reset */}
        <div className="tabular-nums" style={{
          display: 'flex', alignItems: 'center', gap: 6,
          background: 'var(--tv-bg-primary)', border: '1px solid var(--tv-border)', borderRadius: 4, padding: '3px 8px'
        }}>
          <span style={{ color: 'var(--tv-text-secondary)', fontSize: 10 }}>SIM:</span>
          <b style={{ color: 'var(--tv-text-primary)', fontFamily: 'var(--tv-font-mono)' }}>${replayEquity.toFixed(2)}</b>
          <span style={{ color: replayProfit >= 0 ? 'var(--tv-up)' : 'var(--tv-down)', fontWeight: 700, fontFamily: 'var(--tv-font-mono)', fontSize: 10 }}>
            ({replayProfit >= 0 ? '+' : ''}${replayProfit.toFixed(2)})
          </span>
          <button
            onClick={() => {
              const val = window.prompt('Reset Replay Simulator balance (USD):', String(replayBalance || 1000));
              if (val) {
                const num = parseFloat(val);
                if (num > 0) onResetAccount(num);
              }
            }}
            style={{ background: 'transparent', border: 'none', color: 'var(--tv-text-secondary)', cursor: 'pointer', padding: 1, display: 'flex' }}
            title="Reset Replay Simulator Balance & Trades"
          >
            <RotateCcw size={11} />
          </button>
        </div>

        <button
          onClick={onOpenDataManager}
          style={{
            display: 'flex', alignItems: 'center', gap: 4,
            background: 'var(--tv-bg-tertiary)', border: '1px solid var(--tv-border)', color: 'var(--tv-text-primary)',
            borderRadius: 4, padding: '4px 8px', fontWeight: 600, cursor: 'pointer'
          }}
          title="Open Tick Data Downloader & Verification Audit"
        >
          <Database size={12} color="var(--tv-accent)" />
          <span>Data</span>
        </button>

        <button
          onClick={onExitReplay}
          style={{
            display: 'flex', alignItems: 'center', gap: 4,
            background: 'var(--tv-down-bg)', border: '1px solid var(--tv-down)',
            color: 'var(--tv-down)', borderRadius: 4, padding: '4px 8px', fontWeight: 700, cursor: 'pointer'
          }}
          title="Return to Live MT5 Mode"
        >
          <X size={12} />
          <span>Exit Replay</span>
        </button>
      </div>
    </div>
  );
}

const transportBtn: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  color: 'var(--tv-text-primary)',
  borderRadius: 4,
  padding: '4px 6px',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center'
};

function fmtRange(lo: number, hi: number): string {
  if (!lo || !hi) return '';
  return `${new Date(lo).toISOString().slice(0, 10)} .. ${new Date(hi).toISOString().slice(0, 10)}`;
}
