import { distanceToPolygon, type OperativePlacement, type TerrainFeature } from './geometry'

export function acrossAccessPoint(a: OperativePlacement['pos'], b: OperativePlacement['pos'], terrain: TerrainFeature): boolean {
  const xs = terrain.polygon.map(point => point.x), ys = terrain.polygon.map(point => point.y)
  const axis = Math.max(...xs) - Math.min(...xs) < Math.max(...ys) - Math.min(...ys) ? 'x' : 'y'
  const edges = axis === 'x' ? xs : ys
  const low = Math.min(...edges), high = Math.max(...edges)
  return (a[axis] <= low && b[axis] >= high) || (a[axis] >= high && b[axis] <= low)
}

/** Volkus maps represent a doorway as a narrow, axis-aligned rectangle. */
export function doorFightReach(attacker: OperativePlacement, target: OperativePlacement, terrain: TerrainFeature[]): boolean {
  if ((attacker.height ?? 0) !== 0 || (target.height ?? 0) !== 0) return false
  return terrain.some(door => {
    if (!door.isDoor || door.advisoryOnly || door.polygon.length < 3) return false
    // Allow a small gap for pointer placement on the scaled board.
    return acrossAccessPoint(attacker.pos, target.pos, door) && distanceToPolygon(attacker.pos, door.polygon) - attacker.baseRadius <= .05 &&
      distanceToPolygon(target.pos, door.polygon) - target.baseRadius <= 2 + 1e-9
  })
}
