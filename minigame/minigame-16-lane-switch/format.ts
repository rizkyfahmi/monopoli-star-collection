export const formatSeconds = (ms: number): string => `${(ms / 1000).toFixed(2)} dtk`;

export const formatPercent = (value: number): string => `${Math.round(value * 100)}%`;

/** 83500 -> "1:23.5" */
export const formatDuration = (ms: number): string => {
  const total = Math.max(0, ms) / 1000;
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
};

/** 83.2 detik tersisa -> "1:24" */
export const formatClock = (seconds: number): string => {
  const total = Math.ceil(Math.max(0, seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};



