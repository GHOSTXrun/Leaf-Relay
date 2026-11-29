export const SCALE = 100;

export function altitude(gust, now) {
  if (!gust) return 0;
  const progress = Math.max(0, Math.min(1, (now - gust.at) / (gust.deadline - gust.at)));
  const lift = Math.min(45, 92 - gust.height);
  return (1 - progress) * (gust.height + 4 * lift * progress);
}
export function span(height) { return Math.round(17000 + height * 170); }
export function flightTime(ms) {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
}
export function serial(id) { return String(id).padStart(4, '0'); }
