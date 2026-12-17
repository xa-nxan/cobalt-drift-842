export type ChartBgType = 'solid' | 'gradient';

export interface ChartAppearanceTheme {
  id: string;
  name: string;
  tagline: string;
  mode: 'dark' | 'light';
  syncAppShell: boolean;
  ui: {
    bgPrimary: string;
    bgSecondary: string;
    bgTertiary: string;
    bgCard: string;
    bgInput: string;
    bgHover: string;
    bgOverlay: string;
    border: string;
    borderSubtle: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    accent: string;
    accentHover: string;
    warn: string;
  };
  chart: {
    backgroundType: ChartBgType;
    backgroundColor: string;
    backgroundGradientBottom: string;
    textColor: string;
    gridVertVisible: boolean;
    gridHorzVisible: boolean;
    gridVertColor: string;
    gridHorzColor: string;
    gridOpacity: number; // 0..100
    crosshairColor: string;
    crosshairLabelBg: string;
    scaleBorderColor: string;
    watermarkVisible: boolean;
    watermarkColor: string;
  };
  candles: {
    upColor: string;
    downColor: string;
    wickVisible: boolean;
    wickUpColor: string;
    wickDownColor: string;
    borderVisible: boolean;
    borderUpColor: string;
    borderDownColor: string;
    hollowUp: boolean;
    volumeUpColor: string;
    volumeDownColor: string;
  };
}

export const THEME_STORAGE_KEY = 'weltrade_chart_theme_v1';

export function hexToRgba(color: string, alpha: number): string {
  const c = (color || '').trim();
  if (c.startsWith('#')) {
    let hex = c.slice(1);
    if (hex.length === 3) {
      hex = hex
        .split('')
        .map((ch) => ch + ch)
        .join('');
    }
    if (hex.length >= 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
      }
    }
  }
  return c || `rgba(120, 123, 134, ${alpha})`;
}

export const PRESET_THEMES: ChartAppearanceTheme[] = [
  {
    id: 'obsidian-midnight',
    name: 'Obsidian Midnight',
    tagline: 'Deep navy-slate canvas with high-clarity emerald & coral candles',
    mode: 'dark',
    syncAppShell: true,
    ui: {
      bgPrimary: '#0d111a',
      bgSecondary: '#141926',
      bgTertiary: '#1e2436',
      bgCard: '#101420',
      bgInput: '#0b0e17',
      bgHover: 'rgba(148, 163, 184, 0.12)',
      bgOverlay: 'rgba(13, 17, 26, 0.92)',
      border: '#242b3d',
      borderSubtle: '#1b2131',
      textPrimary: '#e2e8f0',
      textSecondary: '#8b95a9',
      textMuted: '#64748b',
      accent: '#2962ff',
      accentHover: '#1e53e5',
      warn: '#f59e0b',
    },
    chart: {
      backgroundType: 'solid',
      backgroundColor: '#0d111a',
      backgroundGradientBottom: '#080b12',
      textColor: '#8b95a9',
      gridVertVisible: true,
      gridHorzVisible: true,
      gridVertColor: '#242b3d',
      gridHorzColor: '#242b3d',
      gridOpacity: 35,
      crosshairColor: '#64748b',
      crosshairLabelBg: '#1e2436',
      scaleBorderColor: '#242b3d',
      watermarkVisible: true,
      watermarkColor: 'rgba(148, 163, 184, 0.08)',
    },
    candles: {
      upColor: '#089981',
      downColor: '#f23645',
      wickVisible: true,
      wickUpColor: '#089981',
      wickDownColor: '#f23645',
      borderVisible: true,
      borderUpColor: '#089981',
      borderDownColor: '#f23645',
      hollowUp: false,
      volumeUpColor: '#089981',
      volumeDownColor: '#f23645',
    },
  },
  {
    id: 'oled-pitch',
    name: 'OLED Pitch Black',
    tagline: 'Pure OLED low-glare black gradient with crisp mint & crimson',
    mode: 'dark',
    syncAppShell: true,
    ui: {
      bgPrimary: '#05070b',
      bgSecondary: '#0c1018',
      bgTertiary: '#151b26',
      bgCard: '#080b11',
      bgInput: '#040609',
      bgHover: 'rgba(255, 255, 255, 0.08)',
      bgOverlay: 'rgba(5, 7, 11, 0.94)',
      border: '#1d2432',
      borderSubtle: '#131823',
      textPrimary: '#f1f5f9',
      textSecondary: '#94a3b8',
      textMuted: '#64748b',
      accent: '#3b82f6',
      accentHover: '#2563eb',
      warn: '#fbbf24',
    },
    chart: {
      backgroundType: 'gradient',
      backgroundColor: '#070a10',
      backgroundGradientBottom: '#020305',
      textColor: '#94a3b8',
      gridVertVisible: true,
      gridHorzVisible: true,
      gridVertColor: '#1e293b',
      gridHorzColor: '#1e293b',
      gridOpacity: 28,
      crosshairColor: '#94a3b8',
      crosshairLabelBg: '#151b26',
      scaleBorderColor: '#1d2432',
      watermarkVisible: true,
      watermarkColor: 'rgba(226, 232, 240, 0.06)',
    },
    candles: {
      upColor: '#00c896',
      downColor: '#ff4757',
      wickVisible: true,
      wickUpColor: '#00c896',
      wickDownColor: '#ff4757',
      borderVisible: true,
      borderUpColor: '#00c896',
      borderDownColor: '#ff4757',
      hollowUp: false,
      volumeUpColor: '#00c896',
      volumeDownColor: '#ff4757',
    },
  },
  {
    id: 'tv-classic',
    name: 'TradingView Classic',
    tagline: 'Original TradingView dark workspace (#131722) & standard teal/red',
    mode: 'dark',
    syncAppShell: true,
    ui: {
      bgPrimary: '#131722',
      bgSecondary: '#1e222d',
      bgTertiary: '#2a2e39',
      bgCard: '#181b27',
      bgInput: '#131722',
      bgHover: 'rgba(42, 46, 57, 0.6)',
      bgOverlay: 'rgba(19, 23, 34, 0.94)',
      border: '#2a2e39',
      borderSubtle: '#1f232f',
      textPrimary: '#d1d4dc',
      textSecondary: '#787b86',
      textMuted: '#5d606b',
      accent: '#2962ff',
      accentHover: '#1e53e5',
      warn: '#ffb300',
    },
    chart: {
      backgroundType: 'solid',
      backgroundColor: '#131722',
      backgroundGradientBottom: '#131722',
      textColor: '#787b86',
      gridVertVisible: true,
      gridHorzVisible: true,
      gridVertColor: '#2a2e39',
      gridHorzColor: '#2a2e39',
      gridOpacity: 40,
      crosshairColor: '#787b86',
      crosshairLabelBg: '#1e222d',
      scaleBorderColor: '#2a2e39',
      watermarkVisible: false,
      watermarkColor: 'rgba(209, 212, 220, 0.06)',
    },
    candles: {
      upColor: '#089981',
      downColor: '#f23645',
      wickVisible: true,
      wickUpColor: '#089981',
      wickDownColor: '#f23645',
      borderVisible: true,
      borderUpColor: '#089981',
      borderDownColor: '#f23645',
      hollowUp: false,
      volumeUpColor: '#089981',
      volumeDownColor: '#f23645',
    },
  },
  {
    id: 'hollow-pro',
    name: 'Hollow Outline Pro',
    tagline: 'Transparent bullish candle bodies & solid bearish fills for wick reading',
    mode: 'dark',
    syncAppShell: true,
    ui: {
      bgPrimary: '#0b0f17',
      bgSecondary: '#121824',
      bgTertiary: '#1b2333',
      bgCard: '#0e131d',
      bgInput: '#090d14',
      bgHover: 'rgba(148, 163, 184, 0.12)',
      bgOverlay: 'rgba(11, 15, 23, 0.94)',
      border: '#222b3d',
      borderSubtle: '#171e2b',
      textPrimary: '#e2e8f0',
      textSecondary: '#8896ab',
      textMuted: '#5e6b80',
      accent: '#06b6d4',
      accentHover: '#0891b2',
      warn: '#f59e0b',
    },
    chart: {
      backgroundType: 'solid',
      backgroundColor: '#0b0f17',
      backgroundGradientBottom: '#070a0f',
      textColor: '#8896ab',
      gridVertVisible: false,
      gridHorzVisible: true,
      gridVertColor: '#222b3d',
      gridHorzColor: '#222b3d',
      gridOpacity: 32,
      crosshairColor: '#94a3b8',
      crosshairLabelBg: '#1b2333',
      scaleBorderColor: '#222b3d',
      watermarkVisible: true,
      watermarkColor: 'rgba(148, 163, 184, 0.08)',
    },
    candles: {
      upColor: '#10b981',
      downColor: '#f43f5e',
      wickVisible: true,
      wickUpColor: '#10b981',
      wickDownColor: '#f43f5e',
      borderVisible: true,
      borderUpColor: '#10b981',
      borderDownColor: '#f43f5e',
      hollowUp: true,
      volumeUpColor: '#10b981',
      volumeDownColor: '#f43f5e',
    },
  },
  {
    id: 'amber-terminal',
    name: 'Amber Desk',
    tagline: 'Institutional warm charcoal terminal with amber focus & balanced sage/red',
    mode: 'dark',
    syncAppShell: true,
    ui: {
      bgPrimary: '#111114',
      bgSecondary: '#18181d',
      bgTertiary: '#24242b',
      bgCard: '#141418',
      bgInput: '#0d0d10',
      bgHover: 'rgba(245, 158, 11, 0.12)',
      bgOverlay: 'rgba(17, 17, 20, 0.94)',
      border: '#2c2c35',
      borderSubtle: '#1f1f26',
      textPrimary: '#ececf1',
      textSecondary: '#9898a6',
      textMuted: '#686876',
      accent: '#f59e0b',
      accentHover: '#d97706',
      warn: '#fbbf24',
    },
    chart: {
      backgroundType: 'solid',
      backgroundColor: '#111114',
      backgroundGradientBottom: '#0b0b0d',
      textColor: '#9898a6',
      gridVertVisible: true,
      gridHorzVisible: true,
      gridVertColor: '#2c2c35',
      gridHorzColor: '#2c2c35',
      gridOpacity: 38,
      crosshairColor: '#f59e0b',
      crosshairLabelBg: '#24242b',
      scaleBorderColor: '#2c2c35',
      watermarkVisible: true,
      watermarkColor: 'rgba(245, 158, 11, 0.07)',
    },
    candles: {
      upColor: '#22c55e',
      downColor: '#ef4444',
      wickVisible: true,
      wickUpColor: '#22c55e',
      wickDownColor: '#ef4444',
      borderVisible: true,
      borderUpColor: '#22c55e',
      borderDownColor: '#ef4444',
      hollowUp: false,
      volumeUpColor: '#22c55e',
      volumeDownColor: '#ef4444',
    },
  },
  {
    id: 'nordic-paper',
    name: 'Nordic Paper Light',
    tagline: 'Daylight studio canvas (#f8fafc) with 4.5:1+ contrast & crisp teal/rose',
    mode: 'light',
    syncAppShell: true,
    ui: {
      bgPrimary: '#ffffff',
      bgSecondary: '#f8fafc',
      bgTertiary: '#eef2f6',
      bgCard: '#ffffff',
      bgInput: '#f1f5f9',
      bgHover: 'rgba(15, 23, 42, 0.06)',
      bgOverlay: 'rgba(255, 255, 255, 0.95)',
      border: '#dbe2ea',
      borderSubtle: '#e9eef4',
      textPrimary: '#0f172a',
      textSecondary: '#475569',
      textMuted: '#64748b',
      accent: '#2563eb',
      accentHover: '#1d4ed8',
      warn: '#d97706',
    },
    chart: {
      backgroundType: 'solid',
      backgroundColor: '#f8fafc',
      backgroundGradientBottom: '#f1f5f9',
      textColor: '#475569',
      gridVertVisible: true,
      gridHorzVisible: true,
      gridVertColor: '#cbd5e1',
      gridHorzColor: '#cbd5e1',
      gridOpacity: 45,
      crosshairColor: '#64748b',
      crosshairLabelBg: '#1e293b',
      scaleBorderColor: '#cbd5e1',
      watermarkVisible: true,
      watermarkColor: 'rgba(15, 23, 42, 0.06)',
    },
    candles: {
      upColor: '#0d9488',
      downColor: '#e11d48',
      wickVisible: true,
      wickUpColor: '#0f766e',
      wickDownColor: '#be123c',
      borderVisible: true,
      borderUpColor: '#0f766e',
      borderDownColor: '#be123c',
      hollowUp: false,
      volumeUpColor: '#0d9488',
      volumeDownColor: '#e11d48',
    },
  },
  {
    id: 'ice-monochrome',
    name: 'Ice Monochrome',
    tagline: 'Neutral silver-white & slate candles to read pure structure without bias',
    mode: 'dark',
    syncAppShell: true,
    ui: {
      bgPrimary: '#0f1115',
      bgSecondary: '#161920',
      bgTertiary: '#21252f',
      bgCard: '#12151b',
      bgInput: '#0b0d10',
      bgHover: 'rgba(226, 232, 240, 0.09)',
      bgOverlay: 'rgba(15, 17, 21, 0.94)',
      border: '#262b36',
      borderSubtle: '#1b1f28',
      textPrimary: '#e2e8f0',
      textSecondary: '#8c96a8',
      textMuted: '#5f687a',
      accent: '#38bdf8',
      accentHover: '#0284c7',
      warn: '#eab308',
    },
    chart: {
      backgroundType: 'solid',
      backgroundColor: '#0f1115',
      backgroundGradientBottom: '#0a0c0f',
      textColor: '#8c96a8',
      gridVertVisible: false,
      gridHorzVisible: true,
      gridVertColor: '#262b36',
      gridHorzColor: '#262b36',
      gridOpacity: 35,
      crosshairColor: '#94a3b8',
      crosshairLabelBg: '#21252f',
      scaleBorderColor: '#262b36',
      watermarkVisible: true,
      watermarkColor: 'rgba(226, 232, 240, 0.06)',
    },
    candles: {
      upColor: '#e2e8f0',
      downColor: '#475569',
      wickVisible: true,
      wickUpColor: '#f8fafc',
      wickDownColor: '#64748b',
      borderVisible: true,
      borderUpColor: '#f8fafc',
      borderDownColor: '#64748b',
      hollowUp: false,
      volumeUpColor: '#94a3b8',
      volumeDownColor: '#475569',
    },
  },
];

export const DEFAULT_THEME: ChartAppearanceTheme = PRESET_THEMES[0];

export function cloneTheme(t: ChartAppearanceTheme): ChartAppearanceTheme {
  return JSON.parse(JSON.stringify(t));
}

export function loadSavedTheme(): ChartAppearanceTheme {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return cloneTheme(DEFAULT_THEME);
    const parsed = JSON.parse(raw);
    const base = PRESET_THEMES.find((p) => p.id === parsed?.id) || DEFAULT_THEME;
    return {
      ...cloneTheme(base),
      ...parsed,
      ui: { ...base.ui, ...(parsed?.ui || {}) },
      chart: { ...base.chart, ...(parsed?.chart || {}) },
      candles: { ...base.candles, ...(parsed?.candles || {}) },
    };
  } catch {
    return cloneTheme(DEFAULT_THEME);
  }
}

export function saveTheme(theme: ChartAppearanceTheme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
  } catch {
    // Ignore storage quota errors
  }
}

export function applyCssVariables(theme: ChartAppearanceTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const baseDark = PRESET_THEMES[0];
  const shellUi = theme.syncAppShell ? theme.ui : baseDark.ui;
  const shellMode = theme.syncAppShell ? theme.mode : 'dark';

  root.style.colorScheme = shellMode;
  root.dataset.themeMode = shellMode;

  root.style.setProperty('--tv-bg-primary', shellUi.bgPrimary);
  root.style.setProperty('--tv-bg-secondary', shellUi.bgSecondary);
  root.style.setProperty('--tv-bg-tertiary', shellUi.bgTertiary);
  root.style.setProperty('--tv-bg-card', shellUi.bgCard);
  root.style.setProperty('--tv-bg-input', shellUi.bgInput);
  root.style.setProperty('--tv-bg-hover', shellUi.bgHover);
  root.style.setProperty('--tv-bg-overlay', shellUi.bgOverlay);
  root.style.setProperty('--tv-border', shellUi.border);
  root.style.setProperty('--tv-border-subtle', shellUi.borderSubtle);
  root.style.setProperty('--tv-text-primary', shellUi.textPrimary);
  root.style.setProperty('--tv-text-secondary', shellUi.textSecondary);
  root.style.setProperty('--tv-text-muted', shellUi.textMuted);
  root.style.setProperty('--tv-accent', shellUi.accent);
  root.style.setProperty('--tv-accent-hover', shellUi.accentHover);
  root.style.setProperty('--tv-accent-bg', hexToRgba(shellUi.accent, 0.16));
  root.style.setProperty('--tv-warn', shellUi.warn);
  root.style.setProperty('--tv-warn-bg', hexToRgba(shellUi.warn, 0.16));

  root.style.setProperty('--tv-up', theme.candles.upColor);
  root.style.setProperty('--tv-up-hover', theme.candles.wickUpColor);
  root.style.setProperty('--tv-up-bg', hexToRgba(theme.candles.upColor, 0.15));
  root.style.setProperty('--tv-bull', theme.candles.upColor);

  root.style.setProperty('--tv-down', theme.candles.downColor);
  root.style.setProperty('--tv-down-hover', theme.candles.wickDownColor);
  root.style.setProperty('--tv-down-bg', hexToRgba(theme.candles.downColor, 0.15));
  root.style.setProperty('--tv-bear', theme.candles.downColor);

  root.style.setProperty(
    '--tv-shadow-sm',
    shellMode === 'light' ? '0 2px 8px rgba(15, 23, 42, 0.08)' : '0 2px 8px rgba(0, 0, 0, 0.35)'
  );
  root.style.setProperty(
    '--tv-shadow-md',
    shellMode === 'light' ? '0 8px 24px rgba(15, 23, 42, 0.12)' : '0 8px 24px rgba(0, 0, 0, 0.48)'
  );
  root.style.setProperty(
    '--tv-shadow-lg',
    shellMode === 'light' ? '0 16px 48px rgba(15, 23, 42, 0.18)' : '0 16px 48px rgba(0, 0, 0, 0.65)'
  );
}
