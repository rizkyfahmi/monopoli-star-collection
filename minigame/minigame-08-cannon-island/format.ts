export const formatSeconds = (ms: number): string => `${(ms / 1000).toFixed(2)} dtk`;

export const formatPercent = (value: number): string => `${Math.round(value * 100)}%`;

export const formatClock = (seconds: number): string => {
  const total = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

