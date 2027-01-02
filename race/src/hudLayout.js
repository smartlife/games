export function speedometerLayout(width, height) {
  const radius = Math.min(width, height) * 0.17;
  const margin = Math.max(10, width * 0.02);
  // Reserve room below the dial for both pipes and their fully open caps.
  return { radius, cx: width - margin - radius * 1.15, cy: height - margin - radius * 1.75 };
}
