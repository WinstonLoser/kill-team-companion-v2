// MapPack（架构 §4.7）：预设地图模板，静态数据随版本发布（不违 D-20）。
// 自定义手画板会话内有效，刷新即丢。

import type { Point, Polygon, TerrainFeature } from '../geometry'
import { pointInPolygon } from '../geometry/geometry'
import { KILLZONES_2026, LAYOUTS_2026, type Killzone2026, type Layout2026 } from './approvedOps2026'

export interface ObjectiveMarker {
  id: string
  pos: Point
  controlRange: number
  height?: number
}

export interface DropZones {
  a: Polygon
  b: Polygon
}

export interface MapPack {
  mapId: string
  name: string
  version: string
  bounds: { w: number; h: number }
  terrain: TerrainFeature[]
  objectives: ObjectiveMarker[]
  dropZones: DropZones
  /** 双方约定后可采用的非标准宽部署区；默认始终使用 dropZones。 */
  expandedDropZones?: DropZones
  /** 仅用于展示建筑占地；碰撞与视线由 terrain 中的墙体决定。 */
  scenery?: { id: string; label: string; kind: 'stronghold' | 'ruin'; polygon: Polygon }[]
  /** 可站立的高台表面；高度为距战场地面的实际英寸数。 */
  platforms?: { id: string; label: string; pieceId: string; height: number; targetingHeight?: number; ceiling?: boolean; polygon: Polygon; gaps?: Polygon[] }[]
  searchlights?: { id: string; pos: Point; height: number; insideRampart: Polygon; lowSections?: [Polygon, Polygon] }[]
  approvedOps2026?: { killzone: Killzone2026; layout: Layout2026; source: string }
}

export type DeploymentMode = 'rules' | 'expanded'
export type RulesMode = 'lite' | 'full'
export type HeightMode = 'uniform' | 'elevation'

export function heightModeFor(rules: RulesMode, map: MapPack | null): HeightMode {
  return rules === 'full' && map?.platforms?.some(platform => Number.isFinite(platform.height) && platform.height > 0) ? 'elevation' : 'uniform'
}

export const rulesModeLabel = (mode: RulesMode) => mode === 'full' ? '完整版规则' : 'Lite 规则'

/** 只有显式提供宽部署区的地图才允许启用约定方案。 */
export function mapWithDeploymentMode(map: MapPack, mode: DeploymentMode): MapPack {
  return mode === 'expanded' && map.expandedDropZones
    ? { ...map, dropZones: map.expandedDropZones }
    : map
}

/** 将地图模板的两个降落区按先手玩家的选择分配给 A/B 队。 */
export function assignedDropZones(map: MapPack, initiative: 'a' | 'b', choice: 'a' | 'b'): DropZones {
  return choice === initiative ? map.dropZones : { a: map.dropZones.b, b: map.dropZones.a }
}

/** 结构校验：必填字段缺失 → 抛错，绝不静默降级（NFR-5）。 */
export function loadMapPack(raw: unknown): MapPack {
  const m = raw as MapPack
  if (!m || typeof m !== 'object') throw new Error('MapPack: not an object')
  const req = ['mapId', 'name', 'version', 'bounds', 'terrain', 'objectives', 'dropZones'] as const
  const rec = m as unknown as Record<string, unknown>
  for (const k of req) {
    if (rec[k] === undefined) throw new Error(`MapPack: missing '${k}'`)
  }
  if (!Array.isArray(m.terrain) || !Array.isArray(m.objectives)) throw new Error('MapPack: terrain/objectives must be arrays')
  if (!Array.isArray(m.dropZones.a) || !Array.isArray(m.dropZones.b)) throw new Error('MapPack: dropZones.a/b must be polygons')
  if (m.expandedDropZones && (!Array.isArray(m.expandedDropZones.a) || !Array.isArray(m.expandedDropZones.b) || m.expandedDropZones.a.length < 3 || m.expandedDropZones.b.length < 3)) throw new Error('MapPack: expandedDropZones.a/b must be polygons')
  // P9：bounds 正值 + 降落区多边形 ≥3 顶点（NFR-5 不静默降级）
  if (!(m.bounds.w > 0) || !(m.bounds.h > 0)) throw new Error('MapPack: bounds.w/h must be positive')
  if (m.dropZones.a.length < 3 || m.dropZones.b.length < 3) throw new Error('MapPack: dropZones must have ≥3 vertices')
  for (const t of m.terrain) {
    if (!Array.isArray(t.polygon) || t.polygon.length < 3) throw new Error(`MapPack: terrain '${t.id}' polygon must have ≥3 vertices`)
  }
  for (const p of m.platforms ?? []) {
    if (!(p.height > 0) || (p.targetingHeight !== undefined && !(p.targetingHeight > 0)) || !Array.isArray(p.polygon) || p.polygon.length < 3) throw new Error(`MapPack: invalid platform '${p.id}'`)
  }
  return m
}

/** Validate local files before using their coordinates in the board and geometry. */
export function importMapPack(raw: unknown): MapPack {
  const map = loadMapPack(raw)
  const fail = (where: string): never => { throw new Error(`地图配置无效：${where}`) }
  const label = (value: unknown) => typeof value === 'string' && value.trim().length > 0 && value.length <= 200
  const positive = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0
  if (![map.mapId, map.name, map.version].every(label)) fail('mapId / name / version')
  if (!positive(map.bounds.w) || !positive(map.bounds.h)) fail('bounds')
  const point = (value: Point | null | undefined) => value && Number.isFinite(value.x) && Number.isFinite(value.y) &&
    value.x >= 0 && value.x <= map.bounds.w && value.y >= 0 && value.y <= map.bounds.h
  const polygon = (value: Polygon, where: string) => {
    if (!Array.isArray(value) || value.length < 3 || !value.every(point)) fail(where)
    const area = value.reduce((sum, current, index) => {
      const next = value[(index + 1) % value.length]!
      return sum + current.x * next.y - current.y * next.x
    }, 0)
    if (Math.abs(area) < 1e-8) fail(`${where} 没有有效面积`)
  }
  polygon(map.dropZones.a, 'dropZones.a')
  polygon(map.dropZones.b, 'dropZones.b')
  if (map.expandedDropZones) {
    polygon(map.expandedDropZones.a, 'expandedDropZones.a')
    polygon(map.expandedDropZones.b, 'expandedDropZones.b')
  }
  const ids = (items: { id: string }[], where: string) => {
    if (!Array.isArray(items) || items.some(item => !item || !label(item.id)) || new Set(items.map(item => item.id)).size !== items.length) fail(`${where} 需要唯一 ID`)
  }
  ids(map.terrain, 'terrain')
  ids(map.objectives, 'objectives')
  for (const terrain of map.terrain) {
    if (!['BLOCKING', 'COVER', 'OBSCURING'].includes(terrain.kind)) fail(`地形 ${terrain.id} 类型`)
    if (terrain.hatch !== undefined && (terrain.hatch !== 'closed' || map.approvedOps2026?.killzone !== 'tomb-world' || terrain.kind !== 'BLOCKING' || terrain.accessible || terrain.advisoryOnly)) fail(`舱门 ${terrain.id} 须为 Tomb World 的关闭阻拦地形`)
    if (terrain.breachPoint !== undefined) {
      const open = terrain.breachPoint === true || terrain.breachPoint === 'open'
      if (map.approvedOps2026?.killzone !== 'tomb-world' || terrain.hatch !== undefined || terrain.advisoryOnly ||
        (open ? !terrain.accessible || terrain.kind === 'BLOCKING' : terrain.breachPoint !== 'closed' || terrain.kind !== 'BLOCKING' || terrain.accessible)) {
        fail(`突破口 ${terrain.id} 须标记为 Tomb World 的关闭阻拦地形或已打开的可通行地形`)
      }
    }
    if (terrain.barred !== undefined && (typeof terrain.barred !== 'boolean' || (terrain.barred && map.approvedOps2026?.killzone !== 'armageddon'))) fail(`栅窗 ${terrain.id} 仅用于 Armageddon 地形`)
    if ((terrain.bottom !== undefined || terrain.top !== undefined) && (!Number.isFinite(terrain.bottom) || !Number.isFinite(terrain.top) || terrain.bottom! < 0 || terrain.bottom! >= terrain.top!)) fail(`地形 ${terrain.id} 高度`)
    polygon(terrain.polygon, `地形 ${terrain.id}`)
  }
  for (const objective of map.objectives) {
    if (!point(objective.pos) || !positive(objective.controlRange) || (objective.height !== undefined && (!Number.isFinite(objective.height) || objective.height < 0))) fail(`目标点 ${objective.id}`)
  }
  if (map.searchlights !== undefined) {
    if (map.approvedOps2026?.killzone !== 'armageddon') fail('探照灯只用于 Armageddon 地图')
    ids(map.searchlights, 'searchlights')
    for (const light of map.searchlights) {
      if (!point(light.pos) || !Number.isFinite(light.height) || light.height < 0) fail(`探照灯 ${light.id} 的位置或高度`)
      polygon(light.insideRampart, `探照灯 ${light.id} 的栏板内侧`)
      if (light.lowSections !== undefined) {
        if (!Array.isArray(light.lowSections) || light.lowSections.length !== 2) fail(`探照灯 ${light.id} 须提供两段低栏板`)
        light.lowSections.forEach(section => polygon(section, `探照灯 ${light.id} 的低栏板`))
      }
    }
  }
  if (map.platforms !== undefined) {
    ids(map.platforms, 'platforms')
    for (const platform of map.platforms) {
      if (!positive(platform.height) || !label(platform.label) || !label(platform.pieceId) || (platform.targetingHeight !== undefined && !positive(platform.targetingHeight)) ||
        (platform.ceiling !== undefined && typeof platform.ceiling !== 'boolean')) fail(`高台 ${platform.id} 属性`)
      polygon(platform.polygon, `高台 ${platform.id}`)
      if (platform.gaps !== undefined) {
        if (!Array.isArray(platform.gaps)) fail(`高台 ${platform.id} 缺口格式`)
        for (const gap of platform.gaps) polygon(gap, `高台 ${platform.id} 缺口`)
      }
    }
  }
  for (const objective of map.objectives) {
    if (objective.height && !map.platforms?.some(platform => platform.height === objective.height &&
      pointInPolygon(objective.pos, platform.polygon) && !platform.gaps?.some(gap => pointInPolygon(objective.pos, gap)))) {
      fail(`目标点 ${objective.id} 未落在对应的楼板上`)
    }
  }
  if (map.scenery !== undefined) {
    ids(map.scenery, 'scenery')
    for (const piece of map.scenery) {
      if (!label(piece.label) || !['stronghold', 'ruin'].includes(piece.kind)) fail(`建筑 ${piece.id} 属性`)
      polygon(piece.polygon, `建筑 ${piece.id}`)
    }
  }
  if (map.approvedOps2026) {
    const { killzone, layout, source } = map.approvedOps2026
    if (!KILLZONES_2026.some(zone => zone.id === killzone) || !LAYOUTS_2026.includes(layout) || !label(source)) fail('Approved Ops 2026 布局来源')
    if (!map.objectives.length || !map.terrain.length) fail('赛事布局须包含目标点和地形')
  }
  return map
}
