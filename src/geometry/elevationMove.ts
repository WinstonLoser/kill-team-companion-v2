import type { MapPack } from '../data/maps'
import type { Point } from './geometry'
import { circleInsidePolygon, circleHitsBlockingTerrain, distanceToPolygon, insideIntervals, pointInPolygon } from './geometry'
import type { MoveAction, PlanarRoute } from './planarMove'

export interface ElevationStep extends Point {
  height: number
}

interface ElevationMoveInput {
  map: MapPack
  radius: number
  allowance: number
  action: MoveAction
}

interface SegmentCosts {
  horizontal: number
  climb: number
  drop: number
  accessible: Set<string>
}

const EPS = 1e-7
const roundDistance = (distance: number) => Math.ceil(distance - EPS)

/** The single-destination entry point uses the same checks as multi-segment moves. */
export function evaluateElevationMove(input: ElevationMoveInput & { from: Point; to: Point; fromHeight: number; toHeight: number }) {
  const { ok, cost, reason } = evaluateElevationRoute({
    ...input, route: [{ ...input.from, height: input.fromHeight }, { ...input.to, height: input.toHeight }],
  })
  return reason ? { ok, cost, reason } : { ok, cost }
}

/** Players plot straight increments. Ascents and drops are totaled before rounding. */
export function evaluateElevationRoute(input: ElevationMoveInput & {
  route: ElevationStep[]
  obstructionAt?: (step: ElevationStep) => string | undefined
}): PlanarRoute {
  const { map, radius, allowance, action, route, obstructionAt } = input
  const platforms = map.platforms ?? []
  const costs: SegmentCosts = { horizontal: 0, climb: 0, drop: 0, accessible: new Set() }
  const total = () => costs.horizontal + (costs.climb ? Math.max(2, roundDistance(costs.climb)) : 0) +
    Math.max(0, roundDistance(costs.drop - 2)) + costs.accessible.size
  const result = (reason?: string): PlanarRoute => ({ ok: !reason, path: route, cost: total(), ...(reason ? { reason } : {}) })

  const coversBase = (polygon: Point[], point: Point) => pointInPolygon(point, polygon) || distanceToPolygon(point, polygon) < radius - EPS
  const supports = (platform: typeof platforms[number], point: Point) => circleInsidePolygon(point, radius, platform.polygon) &&
    !platform.gaps?.some(gap => coversBase(gap, point))
  const platformAt = (point: ElevationStep) => point.height > 0 ? platforms.find(p => p.height === point.height && supports(p, point)) : undefined
  const inside = (point: Point) => point.x >= radius - EPS && point.y >= radius - EPS &&
    point.x <= map.bounds.w - radius + EPS && point.y <= map.bounds.h - radius + EPS
  const largeBase = radius * 50.8 > 50 + EPS

  if (route.length < 2) return result('请选择移动落点')
  if (!route.every(step => Number.isFinite(step.x) && Number.isFinite(step.y) && Number.isFinite(step.height) && step.height >= 0 && inside(step))) return result('底座必须完全位于战场内，并使用有效楼层')

  for (let index = 1; index < route.length; index++) {
    const from = route[index - 1]!, to = route[index]!
    const origin = platformAt(from), destination = platformAt(to)
    if (from.height > 0 && !origin) return result('起点的底座须完整位于高台')
    if (to.height > 0 && !destination) return result('落点的底座须完整位于高台，并避开楼板缺口')

    const length = Math.hypot(to.x - from.x, to.y - from.y)
    const ascent = to.height - from.height
    const jumping = Boolean(origin && destination && origin.id !== destination.id && from.height > 2 && Math.abs(ascent) <= 1)
    const climbing = ascent > 0 && !jumping
    const dropping = ascent < 0 && !jumping
    if (origin && destination && (climbing || jumping)) {
      const fromEdge = insideIntervals(from, to, origin.polygon)[0]?.[1] ?? 0
      const toEdge = insideIntervals(from, to, destination.polygon).at(-1)?.[0] ?? 1
      const gap = length * Math.max(0, toEdge - fromEdge)
      if (jumping && gap > 4 + EPS) return result('跨台距离不能超过 4″')
      if (climbing && gap > 1 + EPS) return result('连续攀爬的下一处地形须在水平 1″ 内')
    }

    if (climbing) {
      if (action === 'DASH') return result('冲刺不能攀爬；请使用转移、冲锋或后撤')
      if (origin && ascent > 3 + EPS) return result('连续攀爬的下一处地形须在垂直 3″ 内')
      const nearbyWall = map.terrain.some(t => destination && t.pieceId === destination.pieceId && t.climbable &&
        Math.max(0, distanceToPolygon(from, t.polygon) - radius) <= 1 + EPS)
      if (!nearbyWall) return result('攀爬起点须在对应墙体水平 1″ 范围内')
      costs.climb += ascent
    }
    if (dropping) {
      if (destination) return result('请先跳落到地面，或选择可跨越的高台')
      if (origin && circleInsidePolygon(to, radius, origin.polygon)) return result('请将跳落落点放在高台边缘之外')
      costs.drop += -ascent
    }
    costs.horizontal += roundDistance(length)

    const subdivisions = Math.max(1, Math.ceil(length / .08))
    let reachedDestination = false
    for (let sample = 1; sample <= subdivisions; sample++) {
      const fraction = sample / subdivisions
      const point = { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction }
      const onOrigin = Boolean(origin && pointInPolygon(point, origin.polygon))
      const onDestination = Boolean(destination && pointInPolygon(point, destination.polygon))
      reachedDestination ||= onDestination
      if ([origin, destination].some(platform => platform?.gaps?.some(gap => coversBase(gap, point)))) {
        return result('路线经过标为阻拦地形的楼板缺口')
      }
      if (!jumping && ascent === 0 && from.height > 0 && !platforms.some(p => p.height === from.height && supports(p, point))) {
        return result('高台上的平移不能穿过没有平台支撑的空隙')
      }
      const height = sample === subdivisions ? to.height : jumping && !onOrigin && !onDestination ? Math.max(from.height, to.height)
        : (climbing || jumping) && reachedDestination ? to.height : dropping && !onOrigin ? to.height : from.height
      if (largeBase && platforms.some(platform => platform.ceiling && height < platform.height && coversBase(platform.polygon, point))) {
        const transitioning = [climbing ? destination : undefined, dropping ? origin : undefined].some(platform => platform?.ceiling && coversBase(platform.polygon, point))
        if (!transitioning || sample === subdivisions) return result('此底座无法从顶盖下方通过')
      }
      const terrain = map.terrain.filter(feature => {
        if ((climbing || dropping) && feature.climbable && ((origin && feature.pieceId === origin.pieceId) || (destination && feature.pieceId === destination.pieceId))) return false
        return feature.bottom === undefined || feature.top === undefined || (feature.bottom <= height && feature.top > height)
      })
      if (circleHitsBlockingTerrain(point, radius, terrain)) return result('路线穿过阻拦地形，请调整路径点')
      for (const feature of map.terrain) {
        if (feature.accessible && !feature.advisoryOnly && (feature.top === undefined || height <= feature.top) && pointInPolygon(point, feature.polygon)) {
          costs.accessible.add(feature.id)
        }
      }
      const obstruction = obstructionAt?.({ ...point, height })
      if (obstruction) return result(obstruction)
    }
  }
  if (total() > allowance) return result('路径超过本次行动可用的移动距离')
  return result()
}
