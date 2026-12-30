export function secondsLeft(assignedAt: string, now: number): number {
  const start = Date.parse(assignedAt);
  if (!Number.isFinite(start)) return 0;
  return Math.min(60, Math.max(0, Math.ceil((start + 60000 - now) / 1000)));
}
