export function fallbackGroundImage(groundId: number): string {
  const variant = (Math.abs(groundId) % 8) + 1;
  return `/grounds/ground-${variant}.svg`;
}
