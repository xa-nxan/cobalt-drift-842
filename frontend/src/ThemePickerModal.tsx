import { useState, useEffect } from 'react';
import {
  X, Palette, RotateCcw, Sun, Moon, Check, Sparkles, Sliders, Layers
} from 'lucide-react';
import {
  type ChartAppearanceTheme,
  PRESET_THEMES,
  cloneTheme,
  hexToRgba,
} from './chartThemes';

interface ThemePickerModalProps {
  isOpen: boolean;
  theme: ChartAppearanceTheme;
  showVolume: boolean;
  showMarketStructure: boolean;
  onChangeTheme: (next: ChartAppearanceTheme) => void;
  onToggleVolume: () => void;
  onToggleMarketStructure: () => void;
  onClose: () => void;
}

type StudioTab = 'presets' | 'candles' | 'canvas';

function MiniCandlePreview({ theme }: { theme: ChartAppearanceTheme }) {
  const { chart, candles } = theme;
  const bgStyle =
    chart.backgroundType === 'gradient'
      ? `linear-gradient(180deg, ${chart.backgroundColor} 0%, ${chart.backgroundGradientBottom} 100%)`
      : chart.backgroundColor;

  const gridLineColor = hexToRgba(chart.gridHorzColor, chart.gridOpacity / 100);
  const upFill = candles.hollowUp ? 'transparent' : candles.upColor;
  const bars = [
    { x: 12, y: 26, h: 12, wickTop: 22, wickBot: 42, up: false },
    { x: 24, y: 22, h: 10, wickTop: 18, wickBot: 35, up: true },
    { x: 36, y: 16, h: 13, wickTop: 12, wickBot: 31, up: true },
    { x: 48, y: 19, h: 9, wickTop: 15, wickBot: 32, up: false },
    { x: 60, y: 11, h: 14, wickTop: 7, wickBot: 27, up: true },
    { x: 72, y: 14, h: 11, wickTop: 9, wickBot: 28, up: false },
    { x: 84, y: 8, h: 14, wickTop: 4, wickBot: 24, up: true },
  ];

  return (
    <div
      style={{
        height: '52px',
        borderRadius: '5px',
        background: bgStyle,
        border: `1px solid ${chart.scaleBorderColor}`,
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      <svg width="100%" height="52" viewBox="0 0 100 52" preserveAspectRatio="none">
        {chart.gridHorzVisible && (
          <>
            <line x1="0" y1="13" x2="100" y2="13" stroke={gridLineColor} strokeWidth="0.6" />
            <line x1="0" y1="26" x2="100" y2="26" stroke={gridLineColor} strokeWidth="0.6" />
            <line x1="0" y1="39" x2="100" y2="39" stroke={gridLineColor} strokeWidth="0.6" />
          </>
        )}
        {chart.gridVertVisible && (
          <>
            <line x1="25" y1="0" x2="25" y2="52" stroke={gridLineColor} strokeWidth="0.6" />
            <line x1="50" y1="0" x2="50" y2="52" stroke={gridLineColor} strokeWidth="0.6" />
            <line x1="75" y1="0" x2="75" y2="52" stroke={gridLineColor} strokeWidth="0.6" />
          </>
        )}
        {bars.map((b, i) => {
          const fill = b.up ? upFill : candles.downColor;
          const border = b.up ? candles.borderUpColor : candles.borderDownColor;
          const wick = b.up ? candles.wickUpColor : candles.wickDownColor;
          return (
            <g key={i}>
              {candles.wickVisible && (
                <line
                  x1={b.x + 3}
                  y1={b.wickTop}
                  x2={b.x + 3}
                  y2={b.wickBot}
                  stroke={wick}
                  strokeWidth="1.2"
                />
              )}
              <rect
                x={b.x}
                y={b.y}
                width="6"
                height={b.h}
                rx="0.5"
                fill={fill}
                stroke={candles.borderVisible ? border : fill}
                strokeWidth={candles.borderVisible ? '1' : '0'}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function ColorRow({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  disabled?: boolean;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '10px',
        padding: '7px 10px',
        borderRadius: '6px',
        backgroundColor: 'var(--tv-bg-primary)',
        border: '1px solid var(--tv-border-subtle)',
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <span style={{ fontSize: '12px', color: 'var(--tv-text-primary)', fontWeight: 500 }}>
        {label}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <input
          type="text"
          value={value}
          disabled={disabled}
          onChange={(e) => {
            const v = e.target.value;
            if (/^#[0-9a-fA-F]{0,6}$/.test(v) || v.startsWith('rgb')) {
              onChange(v);
            }
          }}
          style={{
            width: '84px',
            backgroundColor: 'var(--tv-bg-input)',
            border: '1px solid var(--tv-border)',
            borderRadius: '4px',
            color: 'var(--tv-text-primary)',
            padding: '3px 6px',
            fontSize: '11px',
            fontFamily: 'var(--tv-font-mono)',
            textAlign: 'center',
          }}
        />
        <input
          type="color"
          disabled={disabled}
          value={value.startsWith('#') && value.length === 7 ? value : '#089981'}
          onChange={(e) => onChange(e.target.value)}
          style={{
            width: '28px',
            height: '24px',
            padding: 0,
            border: '1px solid var(--tv-border)',
            borderRadius: '4px',
            backgroundColor: 'transparent',
            cursor: disabled ? 'not-allowed' : 'pointer',
          }}
          aria-label={label}
        />
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onToggle,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        padding: '8px 10px',
        borderRadius: '6px',
        backgroundColor: 'var(--tv-bg-primary)',
        border: '1px solid var(--tv-border-subtle)',
        cursor: 'pointer',
        textAlign: 'left',
      }}
    >
      <div>
        <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--tv-text-primary)' }}>
          {label}
        </div>
        {hint && (
          <div style={{ fontSize: '11px', color: 'var(--tv-text-muted)', marginTop: '2px' }}>
            {hint}
          </div>
        )}
      </div>
      <div
        style={{
          width: '34px',
          height: '18px',
          borderRadius: '999px',
          backgroundColor: checked ? 'var(--tv-accent)' : 'var(--tv-border)',
          position: 'relative',
          flexShrink: 0,
          transition: 'background-color 0.15s ease',
        }}
      >
        <div
          style={{
            width: '14px',
            height: '14px',
            borderRadius: '50%',
            backgroundColor: '#fff',
            position: 'absolute',
            top: '2px',
            left: checked ? '18px' : '2px',
            transition: 'left 0.15s ease',
            boxShadow: '0 1px 2px rgba(0,0,0,0.35)',
          }}
        />
      </div>
    </button>
  );
}

export default function ThemePickerModal({
  isOpen,
  theme,
  showVolume,
  showMarketStructure,
  onChangeTheme,
  onToggleVolume,
  onToggleMarketStructure,
  onClose,
}: ThemePickerModalProps) {
  const [tab, setTab] = useState<StudioTab>('presets');

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const updateCandles = (patch: Partial<ChartAppearanceTheme['candles']>) => {
    onChangeTheme({
      ...theme,
      candles: { ...theme.candles, ...patch },
    });
  };

  const updateChart = (patch: Partial<ChartAppearanceTheme['chart']>) => {
    onChangeTheme({
      ...theme,
      chart: { ...theme.chart, ...patch },
    });
  };

  const handleSelectPreset = (preset: ChartAppearanceTheme) => {
    const next = cloneTheme(preset);
    next.syncAppShell = theme.syncAppShell;
    onChangeTheme(next);
  };

  const handleResetPreset = () => {
    const base = PRESET_THEMES.find((p) => p.id === theme.id) || PRESET_THEMES[0];
    onChangeTheme(cloneTheme(base));
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.55)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1100,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Chart Theme and Appearance Settings"
        style={{
          width: '680px',
          maxWidth: '94vw',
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
                backgroundColor: 'var(--tv-accent-bg)',
                color: 'var(--tv-accent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Palette size={17} />
            </div>
            <div>
              <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--tv-text-primary)' }}>
                Chart Theme &amp; Appearance Studio
              </div>
              <div style={{ fontSize: '11px', color: 'var(--tv-text-secondary)' }}>
                Active: <strong style={{ color: 'var(--tv-text-primary)' }}>{theme.name}</strong> · Changes preview live on your charts
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={handleResetPreset}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '5px 10px',
                borderRadius: '5px',
                border: '1px solid var(--tv-border)',
                backgroundColor: 'var(--tv-bg-tertiary)',
                color: 'var(--tv-text-primary)',
                fontSize: '11px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
              title="Reset customizations back to preset defaults"
            >
              <RotateCcw size={12} />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close theme settings"
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--tv-text-secondary)',
                cursor: 'pointer',
                padding: '4px',
                borderRadius: '4px',
                display: 'flex',
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 18px',
            borderBottom: '1px solid var(--tv-border)',
            backgroundColor: 'var(--tv-bg-card)',
          }}
        >
          {[
            { id: 'presets' as StudioTab, label: 'Themes (7)', icon: Sparkles },
            { id: 'candles' as StudioTab, label: 'Candles & Wicks', icon: Sliders },
            { id: 'canvas' as StudioTab, label: 'Canvas, Grid & Overlays', icon: Layers },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: active ? '1px solid var(--tv-accent)' : '1px solid transparent',
                  backgroundColor: active ? 'var(--tv-accent-bg)' : 'transparent',
                  color: active ? 'var(--tv-accent)' : 'var(--tv-text-secondary)',
                  fontSize: '12px',
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                }}
              >
                <Icon size={13} />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '11px',
                color: 'var(--tv-text-secondary)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={theme.syncAppShell}
                onChange={(e) => onChangeTheme({ ...theme, syncAppShell: e.target.checked })}
                style={{ accentColor: 'var(--tv-accent)', cursor: 'pointer' }}
              />
              <span>Sync Terminal Chrome</span>
            </label>
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 18px' }}>
          {tab === 'presets' && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(192px, 1fr))',
                gap: '12px',
              }}
            >
              {PRESET_THEMES.map((preset) => {
                const isSelected = theme.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      padding: '10px',
                      borderRadius: '8px',
                      backgroundColor: isSelected ? 'var(--tv-accent-bg)' : 'var(--tv-bg-primary)',
                      border: isSelected
                        ? '1px solid var(--tv-accent)'
                        : '1px solid var(--tv-border)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: 'border-color 0.15s ease, background-color 0.15s ease',
                    }}
                  >
                    <MiniCandlePreview theme={preset} />
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '6px',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '12px',
                          fontWeight: 700,
                          color: 'var(--tv-text-primary)',
                        }}
                      >
                        {preset.name}
                      </span>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '3px',
                          fontSize: '10px',
                          color: isSelected ? 'var(--tv-accent)' : 'var(--tv-text-muted)',
                          fontWeight: 600,
                        }}
                      >
                        {preset.mode === 'light' ? <Sun size={11} /> : <Moon size={11} />}
                        {isSelected && <Check size={12} />}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: '11px',
                        lineHeight: 1.35,
                        color: 'var(--tv-text-secondary)',
                      }}
                    >
                      {preset.tagline}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'candles' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <MiniCandlePreview theme={theme} />

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <ColorRow
                  label="Bullish Body (Up)"
                  value={theme.candles.upColor}
                  disabled={theme.candles.hollowUp}
                  onChange={(v) =>
                    updateCandles({
                      upColor: v,
                      volumeUpColor: v,
                    })
                  }
                />
                <ColorRow
                  label="Bearish Body (Down)"
                  value={theme.candles.downColor}
                  onChange={(v) =>
                    updateCandles({
                      downColor: v,
                      volumeDownColor: v,
                    })
                  }
                />
                <ColorRow
                  label="Bullish Wick"
                  value={theme.candles.wickUpColor}
                  disabled={!theme.candles.wickVisible}
                  onChange={(v) => updateCandles({ wickUpColor: v })}
                />
                <ColorRow
                  label="Bearish Wick"
                  value={theme.candles.wickDownColor}
                  disabled={!theme.candles.wickVisible}
                  onChange={(v) => updateCandles({ wickDownColor: v })}
                />
                <ColorRow
                  label="Bullish Border"
                  value={theme.candles.borderUpColor}
                  disabled={!theme.candles.borderVisible}
                  onChange={(v) => updateCandles({ borderUpColor: v })}
                />
                <ColorRow
                  label="Bearish Border"
                  value={theme.candles.borderDownColor}
                  disabled={!theme.candles.borderVisible}
                  onChange={(v) => updateCandles({ borderDownColor: v })}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <ToggleRow
                  label="Candle Wicks"
                  checked={theme.candles.wickVisible}
                  onToggle={() => updateCandles({ wickVisible: !theme.candles.wickVisible })}
                />
                <ToggleRow
                  label="Candle Borders"
                  checked={theme.candles.borderVisible}
                  onToggle={() => updateCandles({ borderVisible: !theme.candles.borderVisible })}
                />
                <ToggleRow
                  label="Hollow Bullish"
                  checked={theme.candles.hollowUp}
                  onToggle={() =>
                    updateCandles({
                      hollowUp: !theme.candles.hollowUp,
                      borderVisible: !theme.candles.hollowUp ? true : theme.candles.borderVisible,
                    })
                  }
                />
              </div>

              <button
                type="button"
                onClick={() =>
                  updateCandles({
                    wickUpColor: theme.candles.upColor,
                    borderUpColor: theme.candles.upColor,
                    wickDownColor: theme.candles.downColor,
                    borderDownColor: theme.candles.downColor,
                  })
                }
                style={{
                  alignSelf: 'flex-start',
                  padding: '6px 12px',
                  borderRadius: '5px',
                  border: '1px solid var(--tv-border)',
                  backgroundColor: 'var(--tv-bg-tertiary)',
                  color: 'var(--tv-text-primary)',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Sync Wicks &amp; Borders to Candle Body Colors
              </button>
            </div>
          )}

          {tab === 'canvas' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--tv-text-secondary)' }}>
                  Background Fill:
                </span>
                {(['solid', 'gradient'] as const).map((bgType) => {
                  const active = theme.chart.backgroundType === bgType;
                  return (
                    <button
                      key={bgType}
                      type="button"
                      onClick={() => updateChart({ backgroundType: bgType })}
                      style={{
                        padding: '5px 12px',
                        borderRadius: '5px',
                        border: active ? '1px solid var(--tv-accent)' : '1px solid var(--tv-border)',
                        backgroundColor: active ? 'var(--tv-accent-bg)' : 'var(--tv-bg-primary)',
                        color: active ? 'var(--tv-accent)' : 'var(--tv-text-primary)',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        textTransform: 'capitalize',
                      }}
                    >
                      {bgType === 'gradient' ? 'Vertical Gradient' : 'Solid Color'}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <ColorRow
                  label={theme.chart.backgroundType === 'gradient' ? 'Background Top' : 'Chart Background'}
                  value={theme.chart.backgroundColor}
                  onChange={(v) => updateChart({ backgroundColor: v })}
                />
                <ColorRow
                  label="Background Bottom"
                  value={theme.chart.backgroundGradientBottom}
                  disabled={theme.chart.backgroundType !== 'gradient'}
                  onChange={(v) => updateChart({ backgroundGradientBottom: v })}
                />
                <ColorRow
                  label="Axis & Scale Text"
                  value={theme.chart.textColor}
                  onChange={(v) => updateChart({ textColor: v })}
                />
                <ColorRow
                  label="Scale Border Line"
                  value={theme.chart.scaleBorderColor}
                  onChange={(v) => updateChart({ scaleBorderColor: v })}
                />
                <ColorRow
                  label="Vertical Grid Color"
                  value={theme.chart.gridVertColor}
                  disabled={!theme.chart.gridVertVisible}
                  onChange={(v) => updateChart({ gridVertColor: v })}
                />
                <ColorRow
                  label="Horizontal Grid Color"
                  value={theme.chart.gridHorzColor}
                  disabled={!theme.chart.gridHorzVisible}
                  onChange={(v) => updateChart({ gridHorzColor: v })}
                />
                <ColorRow
                  label="Crosshair Line"
                  value={theme.chart.crosshairColor}
                  onChange={(v) => updateChart({ crosshairColor: v })}
                />
                <ColorRow
                  label="Crosshair Label BG"
                  value={theme.chart.crosshairLabelBg}
                  onChange={(v) => updateChart({ crosshairLabelBg: v })}
                />
              </div>

              {/* Grid Opacity Slider */}
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--tv-bg-primary)',
                  border: '1px solid var(--tv-border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                }}
              >
                <span style={{ fontSize: '12px', fontWeight: 500, minWidth: '115px' }}>
                  Grid Opacity ({theme.chart.gridOpacity}%)
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={theme.chart.gridOpacity}
                  onChange={(e) => updateChart({ gridOpacity: Number(e.target.value) })}
                  style={{ flex: 1, accentColor: 'var(--tv-accent)', cursor: 'pointer' }}
                />
              </div>

              {/* Grid & Overlay Toggles */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <ToggleRow
                  label="Vertical Grid Lines"
                  checked={theme.chart.gridVertVisible}
                  onToggle={() => updateChart({ gridVertVisible: !theme.chart.gridVertVisible })}
                />
                <ToggleRow
                  label="Horizontal Grid Lines"
                  checked={theme.chart.gridHorzVisible}
                  onToggle={() => updateChart({ gridHorzVisible: !theme.chart.gridHorzVisible })}
                />
                <ToggleRow
                  label="Symbol Watermark"
                  hint="Subtle center pane label"
                  checked={theme.chart.watermarkVisible}
                  onToggle={() => updateChart({ watermarkVisible: !theme.chart.watermarkVisible })}
                />
                <ToggleRow
                  label="Volume Histogram"
                  hint="Bottom overlay volume bars"
                  checked={showVolume}
                  onToggle={onToggleVolume}
                />
                <ToggleRow
                  label="Market Structure (HH/HL & BOS)"
                  hint="5-bar swing markers & breakout levels"
                  checked={showMarketStructure}
                  onToggle={onToggleMarketStructure}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 18px',
            backgroundColor: 'var(--tv-bg-primary)',
            borderTop: '1px solid var(--tv-border)',
            fontSize: '11px',
            color: 'var(--tv-text-secondary)',
          }}
        >
          <span>Saved automatically in browser storage</span>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '7px 18px',
              borderRadius: '5px',
              border: 'none',
              backgroundColor: 'var(--tv-accent)',
              color: 'var(--tv-text-on-accent)',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
