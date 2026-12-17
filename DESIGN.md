# DESIGN.md — Weltrade Synthetics Trading Terminal & Tick Replay Engine

## 1. Direction
Precision multi-timeframe synthetic trading workstation: high-contrast, glare-controlled instrument chrome paired with crisp, un-smoothed Lightweight Charts v5 price action, tabular live numerals, and an instant Chart Theme & Appearance Studio covering OLED pitch-dark, classic dark, hollow price-action, monochrome, and high-legibility daylight palettes.

## 2. Typography
- **UI Sans (`--tv-font-sans`)**: `'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif` (weights `400`, `500`, `600`, `700`)
- **Data / Price Mono (`--tv-font-mono`)**: `'JetBrains Mono', 'Cascadia Mono', Consolas, monospace` with `font-variant-numeric: tabular-nums` on live quotes, OHLC legends, spreads, candle countdowns, P&L figures, and UTC replay cursors so digits never jitter horizontally on tick updates.

## 3. Core CSS & Theme Tokens
All application chrome, toolbars, modals, floating cards, and chart overlays read from semantic tokens updated live by `applyCssVariables(theme)` in `frontend/src/chartThemes.ts` (defaults defined in `frontend/src/theme.css`):

| Role | Token | Default (`obsidian-midnight`) | Purpose |
|---|---|---|---|
| Primary Canvas | `--tv-bg-primary` | `#0d111a` | Main header, tool rails, tabs strip, status bar |
| Elevated Panel | `--tv-bg-secondary` | `#141926` | Modals, popovers, active tabs, watchlists |
| Raised Control | `--tv-bg-tertiary` | `#1e2436` | Secondary badges, hover surfaces |
| Card / Terminal | `--tv-bg-card` | `#101420` | Bottom terminal drawer & order cards |
| Input Surface | `--tv-bg-input` | `#0b0e17` | Numeric inputs, selects, datetime pickers |
| Floating Scrim | `--tv-bg-overlay` | `rgba(13, 17, 26, 0.9)` | Floating legends, countdown pill, plan banner |
| Hairline Border | `--tv-border` | `#242b3d` | Panel dividers, card frames |
| Subtle Divider | `--tv-border-subtle` | `#1b2131` | Table row rules |
| Primary Text | `--tv-text-primary` | `#e2e8f0` | Labels, symbols, headings, values |
| Secondary Text | `--tv-text-secondary` | `#8b95a9` | Axis labels, timestamps, column headers |
| Muted Text | `--tv-text-muted` | `#64748b` | Placeholders, disabled/hint text |
| Bullish / Positive | `--tv-up` / `--tv-up-bg` | `#089981` | Rising candles, TP, profit, synced indicator |
| Bearish / Risk | `--tv-down` / `--tv-down-bg` | `#f23645` | Falling candles, SL, flatten/sell buttons |
| Primary Accent | `--tv-accent` / `--tv-accent-bg` | `#2962ff` | Active TF, BUY action, focus rings, Replay active state |
| Replay / Caution | `--tv-warn` / `--tv-warn-bg` | `#f59e0b` | Replay Cut Point & Replay mode highlights |

## 4. Lightweight Charts v5 Contract
- Uses v5 series creation (`chart.addSeries(CandlestickSeries, ...)` and `chart.addSeries(HistogramSeries, ...)`).
- Markers use v5 `createSeriesMarkers(series, markers)` (never deprecated v4 `series.setMarkers`).
- Watermark uses v5 `createTextWatermark(chart.panes()[0], options)`.
- Snapshots use native `chart.takeScreenshot()`.
- Theme updates apply dynamically in place via `chart.applyOptions(...)`, `series.applyOptions(...)`, and `volumeSeries.applyOptions(...)` without tearing down the chart or losing scroll range/drawings.

## 5. Control Geometry & Anti-Slop Rules
- Top navigation bar height: `46px`; toolbar pill controls `28px`, Trade CTA `30px`, status bar `28px`.
- Radii: `4px` (buttons/pills/inputs), `6px` (floating cards/popovers), `8px`–`10px` (modals).
- Icons strictly from `lucide-react` (no decorative Unicode emoji prefixes inside functional UI buttons or price line labels).
- Every interactive control carries a visible focus ring (`:focus-visible` with `--tv-accent`) and honors `prefers-reduced-motion`.
