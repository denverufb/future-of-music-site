export const STUDENT_COST = 20;
export const CAMPAIGN_GOAL = 800;
export const TARGET_PLACES = 40;

export function calculateImpact(value: string) {
  if (!value.trim()) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000) return null;
  const places = Math.floor(amount / STUDENT_COST);
  return { amount, places, studentPercent: Math.min(99, Math.floor(amount / STUDENT_COST * 100)), goalPercent: Math.min(100, amount / CAMPAIGN_GOAL * 100) };
}
