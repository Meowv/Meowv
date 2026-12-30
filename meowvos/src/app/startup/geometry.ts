export function getRevealGeometry(viewport: DOMRectReadOnly, logo: DOMRectReadOnly) {
  const originX = logo.left + logo.width / 2;
  const originY = logo.top + logo.height / 2;
  const x = originX - viewport.left;
  const y = originY - viewport.top;
  const radius = Math.max(
    Math.hypot(x, y),
    Math.hypot(viewport.width - x, y),
    Math.hypot(x, viewport.height - y),
    Math.hypot(viewport.width - x, viewport.height - y),
  );
  const feather = Math.min(96, Math.max(40, Math.min(viewport.width, viewport.height) * 0.08));
  return { x, y, originX, originY, radius, feather, viewport };
}
