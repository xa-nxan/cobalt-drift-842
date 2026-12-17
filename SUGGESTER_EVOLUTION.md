# 100-Question Sniper Suggester — Zero-Lookahead ML Evolution

All iterations evaluated across **11 Weltrade synthetics** (`FX Vol 20/40/60`, `SFX Vol 20/40/60`, `FlipX 1–5`) using strict causal `M15` + `H1` alignment (`cursor_msc`), two-stage `M1` envelope filtering, and **raw Parquet bid/ask tick tie-breaking** (zero future leakage).

| Iteration | Rule Set | Year 1 (In-Sample) | Year 2+ (Untouched Out-of-Sample) |
| :--- | :--- | :--- | :--- |
| **Pass 1 (`Baseline`)** | Old 100Q (`H1 Close vs EMA20`, Market Confirmed + Limit @ Shelf, `Q93 BE @ +1.3R`) | `7,043` trades \| `43.50%` Prot WR \| `PF 1.07` \| `+284.5 R` \| `MaxDD -81.4 R` | `11,964` trades \| `43.89%` Prot WR \| `PF 1.05` \| `+334.0 R` \| `MaxDD -80.8 R` |
| **Pass 2 (`V2`)** | `+3-bar H1 EMA20 Slope > 0.15 ATR`, `Q93 BE @ +1.0R -> +0.1R` | `6,938` trades \| `50.25%` Prot WR \| `PF 1.10` \| `+351.4 R` \| `MaxDD -62.0 R` | `11,964` trades \| `49.97%` Prot WR \| `PF 1.07` \| `+445.2 R` \| `MaxDD -72.8 R` |
| **Pass 3 (`V3 / Active`)** | **`Dual-Horizon H1 EMA20 Slope (3-bar > 0.35 ATR & 6-bar > 0.25 ATR)` + Precision Limit @ Shelf (routes confirmed zone rejections to passive Limit @ Shelf, zero Market chasing) + `BE @ +1.0R`** | **`5,701` trades \| `50.96%` Prot WR \| `PF 1.18` \| `+511.7 R` \| `MaxDD -45.1 R`** | **`9,777` trades \| `50.99%` Prot WR \| `PF 1.15` \| `+695.1 R` \| `MaxDD -55.4 R`** |

### Reproducing Pass 1 vs Pass 2 vs Pass 3 Locally
Requires local tick/bar Parquet history in `data/` (populated via `backend/download_ticks.py`):

```powershell
python backend/research/compare_suggesters_oos.py
```
