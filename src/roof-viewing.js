// Keep the greenhouse footprint private from the outdoor show, including its
// rounded west end. The small boundary margin prevents doorway flicker.
export function isOutsideGreenhouse(position, dome) {
  if (!position || !['x', 'y', 'z'].every(axis => Number.isFinite(position[axis]))) return false;
  const margin = .12, west = dome.x - dome.len / 2, east = dome.x + dome.len / 2;
  if (position.y > dome.floorY + dome.r + margin || position.x > east + margin) return true;
  const westOffset = Math.max(0, west - position.x);
  return Math.hypot(westOffset, position.z - dome.z) > dome.r + margin;
}
