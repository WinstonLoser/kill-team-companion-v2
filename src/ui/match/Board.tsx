import { pointInPolygon, type Point, type TerrainFeature } from '../../geometry'
import { useId, useState } from 'react'
import type { ObjectiveMarker, MapPack } from '../../data/maps'
import type { MatchToken, Side } from '../../state/matchStore'
import { getAvatarUrl } from '../../utils/avatars'
import { useVisualFxStore } from '../../state/visualFxStore'
import { factionVisual } from '../visual/factionVisuals'
import { StatusBadge } from '../components/StatusBadge/StatusBadge'

export const SCALE = 20 // 像素/英寸

export interface LosLine { uid: string; target: Point; stroke: string; dash: string; opacity: number; fromHeight?: number; toHeight?: number }
export interface ObjControl { id: string; ctrl: Side | null; nA?: number; nB?: number }

function footprintStyle(polygon: Point[]) {
  const xs = polygon.map(p => p.x), ys = polygon.map(p => p.y)
  const minX = Math.min(...xs), minY = Math.min(...ys)
  const maxX = Math.max(...xs), maxY = Math.max(...ys)
  const width = maxX - minX, height = maxY - minY
  const rectangle = polygon.length === 4 && new Set(polygon.map(p => `${p.x},${p.y}`)).size === 4 && polygon.every(p =>
    (p.x === minX || p.x === maxX) && (p.y === minY || p.y === maxY))
  return {
    left: minX * SCALE, top: minY * SCALE, width: width * SCALE, height: height * SCALE,
    clipPath: rectangle ? undefined : `polygon(${polygon.map(p => `${(p.x - minX) * SCALE}px ${(p.y - minY) * SCALE}px`).join(',')})`,
  }
}

export function BoardLegend() {
  return <div className="board-legend" aria-label="战场图例">
    <span><i className="legend-zone" />己方部署区</span>
    <span><i className="legend-stronghold" />建筑占地</span>
    <span><i className="legend-wall" />墙体</span>
    <span><i className="legend-door" />可通行门</span>
    <span><i className="legend-cover" />瓦砾</span>
  </div>
}

export function Board({
  mapPack,
  terrain,
  tokens,
  lockedTokenUids,
  showPlatforms = false,
  showSearchlights = false,
  shotFocus = false,
  shotTargetUid = null,
  objectives,
  phase,
  selected,
  rangeRing,
  movementReach,
  movementPath,
  movementStops,
  controlRing,
  ownCover,
  losLines,
  objControl,
  placementPreview,
  onBoardPointerDown,
  onBoardClick,
  onPointerMove,
  onPointerUp,
  onPointerLeave,
  onTokenPointerDown,
  onTokenDoubleClick,
  onTokenClick,
  onTokenHover,
  onObjectiveHover,
}: {
  mapPack: MapPack | null
  terrain: TerrainFeature[]
  tokens: MatchToken[]
  lockedTokenUids?: Set<string>
  showPlatforms?: boolean
  showSearchlights?: boolean
  shotFocus?: boolean
  shotTargetUid?: string | null
  objectives: ObjectiveMarker[]
  phase: string
  selected: string | null
  rangeRing: { center: Point; r: number } | null
  movementReach?: Point[]
  movementPath?: { points: Point[]; valid: boolean } | null
  movementStops?: { x: number; y: number; height?: number }[]
  controlRing: { center: Point; r: number } | null
  ownCover: 'open' | 'cover' | 'exposed' | null
  losLines: LosLine[]
  objControl: ObjControl[]
  placementPreview?: { center: Point; radius: number; valid: boolean } | null
  onBoardPointerDown?: (p: Point) => void
  onBoardClick?: (p: Point) => void
  onPointerMove?: (p: Point) => void
  onPointerUp?: () => void
  onPointerLeave?: () => void
  onTokenPointerDown?: (t: MatchToken) => void
  onTokenDoubleClick?: (t: MatchToken) => void
  onTokenClick?: (t: MatchToken) => void
  onTokenHover?: (uid: string | null) => void
  onObjectiveHover?: (o: ObjectiveMarker | null) => void
}) {
  const bounds = mapPack?.bounds ?? { w: 30, h: 20 }
  const shotArrow = useId()
  const effects = useVisualFxStore(s => s.boardEffects)
  const [hoveredTerrain, setHoveredTerrain] = useState<string | null>(null)
  const focusedTerrain = terrain.find(feature => feature.id === hoveredTerrain)
  const W = bounds.w * SCALE
  const H = bounds.h * SCALE
  const ctrlColor = (c: Side | null) => (c === 'a' ? 'var(--side-a)' : c === 'b' ? 'var(--side-b)' : '#6b7280')

  function evtPoint(e: { clientX: number; clientY: number; currentTarget: HTMLDivElement }): Point {
    const r = e.currentTarget.getBoundingClientRect()
    // C1：viewport 缩放下 rect.width = W*SCALE*scale → 每英寸 = rect.width / W →
    // boardX = (clientX - r.left) / (rect.width / W) = (clientX - r.left) * W / rect.width
    // 等价于 (clientX - r.left) / (SCALE * viewportScale)，但无需传 viewportScale
    const W = (mapPack?.bounds.w ?? 30) * SCALE
    const H = (mapPack?.bounds.h ?? 20) * SCALE
    return { x: (e.clientX - r.left) * (W / (r.width || W)) / SCALE, y: (e.clientY - r.top) * (H / (r.height || H)) / SCALE }
  }

  return (
    <div
      className={`board ${phase === 'deploy' ? 'deploying' : ''} ${showPlatforms ? 'board-elevated' : ''}`}
      style={{ width: W, height: H }}
      onPointerMove={(e) => {
        const point = evtPoint(e)
        onPointerMove?.(point)
        let id: string | null = null
        for (let i = terrain.length - 1; i >= 0; i--) {
          const feature = terrain[i]!
          if (!feature.advisoryOnly && pointInPolygon(point, feature.polygon)) { id = feature.id; break }
        }
        setHoveredTerrain(previous => previous === id ? previous : id)
      }}
      onPointerUp={() => onPointerUp?.()}
      onPointerLeave={() => { setHoveredTerrain(null); onPointerLeave?.() }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onBoardPointerDown?.(evtPoint(e))
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget || (e.target instanceof Element && e.target.closest('.objective-wrap'))) onBoardClick?.(evtPoint(e))
      }}
    >
      {/* 网格背景 */}
      <div className="grid-bg" style={{ width: W, height: H }} />

      {mapPack?.scenery?.map(piece => <div key={piece.id} className={`scenery-footprint ${piece.kind}`} style={footprintStyle(piece.polygon)}>
        <span aria-label={piece.label} title={piece.label}>{piece.kind === 'ruin' ? piece.id : piece.label}</span>
      </div>)}

      {showPlatforms && mapPack?.platforms?.map(platform => <div key={platform.id} className="platform-surface" style={footprintStyle(platform.polygon)}>
        <span className="platform-height-label" aria-label={`${platform.label} · ${platform.height} 英寸`}>↑ {platform.height}″</span>
      </div>)}
      {showPlatforms && mapPack?.platforms?.some(platform => platform.gaps?.length) && <svg className="board-platform-gaps" width={W} height={H} aria-label="楼板缺口">
        {mapPack.platforms.flatMap(platform => platform.gaps?.map((gap, index) => <polygon key={`${platform.id}-${index}`} points={gap.map(p => `${p.x * SCALE},${p.y * SCALE}`).join(' ')}><title>{platform.label} · 楼板缺口</title></polygon>) ?? [])}
      </svg>}
      {showSearchlights && mapPack?.searchlights?.map(light => <span key={light.id} className="board-searchlight" style={{ left: light.pos.x * SCALE, top: light.pos.y * SCALE }} aria-label={`探照灯 ${light.id}`}>灯</span>)}

      <svg className="overlay" width={W} height={H}>
        {shotFocus && shotTargetUid && <defs><marker id={shotArrow} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="context-stroke" /></marker></defs>}
        {movementReach?.map((point, index) => <rect key={index} className="movement-reach-cell" x={(point.x - .25) * SCALE} y={(point.y - .25) * SCALE} width={.5 * SCALE} height={.5 * SCALE} />)}
        {movementPath && movementPath.points.length > 1 && <polyline
          className={`movement-path ${movementPath.valid ? 'valid' : 'invalid'}`}
          points={movementPath.points.map(point => `${point.x * SCALE},${point.y * SCALE}`).join(' ')}
        />}
        {/* 降落区 */}
        {phase === 'deploy' && mapPack && (
          <>
            <polygon
              points={mapPack.dropZones.a.map((p) => `${p.x * SCALE},${p.y * SCALE}`).join(' ')}
              fill="rgba(199,93,58,0.19)"
              stroke="var(--side-a)"
              strokeWidth="2"
              strokeDasharray="6 4"
              className="board-dropzone a"
            />
            <polygon
              points={mapPack.dropZones.b.map((p) => `${p.x * SCALE},${p.y * SCALE}`).join(' ')}
              fill="rgba(58,123,199,0.19)"
              stroke="var(--side-b)"
              strokeWidth="2"
              strokeDasharray="6 4"
              className="board-dropzone b"
            />
          </>
        )}

        {/* 射程环 */}
        {rangeRing && (
          <circle
            cx={rangeRing.center.x * SCALE}
            cy={rangeRing.center.y * SCALE}
            r={rangeRing.r * SCALE}
            className="rangedot"
          />
        )}
        {/* 1" 控制范围圈（1.14 AC2） */}
        {controlRing && (
          <circle cx={controlRing.center.x * SCALE} cy={controlRing.center.y * SCALE} r={controlRing.r * SCALE} fill="none" stroke="#9aa3b2" strokeWidth={1} strokeDasharray="2 3" opacity={0.6} />
        )}
        {/* 自身掩护染色（cover=绿/exposed=灰） */}
        {ownCover && rangeRing && (
          <circle cx={rangeRing.center.x * SCALE} cy={rangeRing.center.y * SCALE} r={14} fill="none" stroke={ownCover === 'cover' ? '#39d98a' : ownCover === 'exposed' ? '#6b7280' : 'transparent'} strokeWidth={2} opacity={0.8} />
        )}

        {/* LOS 射线 */}
        {losLines.map((l, i) => {
          const x1 = rangeRing ? rangeRing.center.x * SCALE : 0
          const y1 = rangeRing ? rangeRing.center.y * SCALE : 0
          const x2 = l.target.x * SCALE, y2 = l.target.y * SCALE
          const delta = (l.toHeight ?? 0) - (l.fromHeight ?? 0)
          const crossLevel = showPlatforms && shotFocus && Math.abs(delta) > 0.05
          const focused = !shotTargetUid || l.uid === shotTargetUid
          const arrow = shotFocus && l.uid === shotTargetUid && l.stroke !== '#ff5c5c'
          const length = Math.hypot(x2 - x1, y2 - y1)
          const markerOffset = arrow && length > 22 ? (tokens.find(t => t.uid === l.uid)?.baseRadius ?? .55) * SCALE + 4 : 0
          const end = markerOffset ? { x: x2 - (x2 - x1) * markerOffset / length, y: y2 - (y2 - y1) * markerOffset / length } : { x: x2, y: y2 }
          return <g key={l.uid ?? i} className={crossLevel ? 'elevation-shot-line' : undefined} opacity={focused ? l.opacity : 0.22}>
            {crossLevel && <line x1={x1} y1={y1} x2={end.x} y2={end.y} stroke="#17120b" strokeWidth={6} />}
            <line className="los-verdict-line" x1={x1} y1={y1} x2={end.x} y2={end.y} stroke={l.stroke} strokeWidth={crossLevel ? 2.6 : 2} strokeDasharray={l.dash} markerEnd={arrow ? `url(#${shotArrow})` : undefined} />
            {shotFocus && focused && (l.stroke === '#ff5c5c' || l.dash === '2 4') && <g className="los-verdict-marker" transform={`translate(${(x1 + x2) / 2},${(y1 + y2) / 2})`}>
              <circle r={12} fill="#1a2220" stroke={l.stroke} strokeWidth={2} />
              <text textAnchor="middle" dominantBaseline="middle" fill={l.stroke}>{l.stroke === '#ff5c5c' ? '×' : '◈'}</text>
              <text y={-18} textAnchor="middle" fill={l.stroke}>{l.stroke === '#ff5c5c' ? '视线阻断' : '遮蔽'}</text>
            </g>}
            {crossLevel && focused && <g transform={`translate(${(x1 + x2) / 2},${(y1 + y2) / 2 - 13})`} className="elevation-shot-marker">
              <rect x={-24} y={-10} width={48} height={20} rx={10} />
              <text textAnchor="middle" dominantBaseline="middle">{delta > 0 ? '↗' : '↘'} {Math.abs(delta)}″</text>
            </g>}
            {crossLevel && focused && <circle cx={x2} cy={y2} r={12} fill="none" stroke={l.stroke} strokeWidth={2} strokeDasharray="3 3" />}
          </g>
        })}
      </svg>

      {movementStops?.map((step, index) => <span key={index} className="movement-stop" style={{ left: step.x * SCALE, top: step.y * SCALE }}>
        {index + 1}{step.height !== undefined && ` · ${step.height}″`}
      </span>)}

      {/* 地形 */}
      {terrain.map((t) => {
        const cls = [
          'terrain', t.kind.toLowerCase(), t.terrainClass?.toLowerCase(),
          t.isDoor || t.hatch || t.breachPoint ? 'doorway' : '', t.hatch ? `hatch-${t.hatch}` : '', t.hatch || t.breachPoint ? 'access-state' : '',
          t.accessible ? 'accessible' : '', t.advisoryOnly ? 'advisory' : '',
        ].filter(Boolean).join(' ')
        return (
          <div
            key={t.id}
            className={cls}
            style={footprintStyle(t.polygon)}
            title={`${t.pieceId ? `${t.pieceId} · ` : ''}${t.breachPoint ? t.breachPoint === 'closed' ? '封闭突破口' : '开放突破口' : t.hatch ? t.hatch === 'open' ? '舱门 · 已开启' : '舱门 · 已关闭' : t.barred ? '栅窗 · 任一端水平 1″ 内可穿窗看见' : t.isDoor ? '可通行门' : t.accessible ? '可穿越地形' : t.advisoryOnly ? '附件位置（玩家裁定）' : t.terrainClass === 'HEAVY' ? '重型地形' : t.terrainClass === 'LIGHT' ? '轻型地形' : t.kind}${t.vantage ? ' · 上层制高点' : ''}`}
          >{t.breachPoint ? <span className="terrain-label">{t.breachPoint === 'closed' ? '封' : '破'}</span> : t.hatch ? <span className="terrain-label">{t.hatch === 'open' ? '开' : '闭'}</span> : t.kind !== 'BLOCKING' && !t.isDoor && <span className="terrain-label">{t.pieceId}</span>}</div>
        )
      })}

      {focusedTerrain && <svg className="board-terrain-focus" width={W} height={H} aria-hidden="true">
        <polygon points={focusedTerrain.polygon.map(p => `${p.x * SCALE},${p.y * SCALE}`).join(' ')} />
        <text x={focusedTerrain.polygon.reduce((n,p) => n + p.x, 0) / focusedTerrain.polygon.length * SCALE} y={Math.min(...focusedTerrain.polygon.map(p => p.y)) * SCALE - 7} textAnchor="middle">{focusedTerrain.hatch ? focusedTerrain.hatch === 'open' ? '舱门已开 · 可通行' : '舱门已关 · 阻拦' : focusedTerrain.barred ? '栅窗 · 视线端点 ≤ 1″' : focusedTerrain.isDoor ? '可通行门 · 移动 +1″' : focusedTerrain.terrainClass === 'HEAVY' ? '重型地形' : focusedTerrain.terrainClass === 'LIGHT' ? '轻型地形' : '地形'}</text>
      </svg>}

      <svg className="board-fx-overlay" width={W} height={H} aria-hidden="true">
        {effects.map(fx => {
          const visual = factionVisual(fx.factionId)
          const points = fx.path?.length ? fx.path : fx.from ? [fx.from, fx.to] : [fx.to]
          const visualPoints = fx.kind === 'SHOT' && fx.miss ? [...points.slice(0, -1), { x: fx.to.x + .55, y: fx.to.y - .45 }] : points
          const path = visualPoints.map((p, index) => `${index ? 'L' : 'M'} ${p.x * SCALE} ${p.y * SCALE}`).join(' ')
          const x = fx.to.x * SCALE, y = fx.to.y * SCALE
          return <g key={fx.id} data-faction={fx.factionId} className={`board-fx board-fx-${fx.kind.toLowerCase()}`} style={{ '--fx-color': visual.accent, '--fx-duration': `${fx.durationMs}ms` } as React.CSSProperties}>
            {fx.kind === 'MOVE' && <>
              <path className="board-fx-route" d={path} stroke={visual.accent} />
              <circle className="board-fx-traveller" r={8} fill={visual.accent}><animateMotion dur={`${fx.durationMs}ms`} path={path} fill="freeze" /></circle>
              <circle className="board-fx-arrival" cx={x} cy={y} r={12} stroke={visual.accent} />
            </>}
            {fx.kind === 'SHOT' && fx.from && <>
              <path className="board-fx-shot" d={path} stroke={visual.accent} />
              {!fx.miss && <circle className="board-fx-impact" cx={x} cy={y} r={8} stroke={visual.accent} />}
            </>}
            {fx.kind === 'MELEE' && <path className="board-fx-slash" d={`M ${x - 15} ${y + 12} Q ${x + 2} ${y - 18} ${x + 18} ${y - 12}`} stroke={visual.accent} />}
            {['DEPLOY', 'RULE', 'DAMAGE', 'DOOR'].includes(fx.kind) && <circle className="board-fx-pulse" cx={x} cy={y} r={14} stroke={visual.accent} />}
            {fx.kind === 'RULE' && visual.iconUrl && <image className="board-fx-emblem" href={visual.iconUrl} x={x - 15} y={y - 15} width={30} height={30} />}
            {fx.label && <text className="board-fx-label" x={x} y={y - 18} textAnchor="middle" fill={visual.accent}>{fx.label}</text>}
          </g>
        })}
      </svg>

      {placementPreview && <div className={`placement-preview ${placementPreview.valid ? 'valid' : 'invalid'}`} style={{
        left: placementPreview.center.x * SCALE,
        top: placementPreview.center.y * SCALE,
        width: placementPreview.radius * 2 * SCALE,
        height: placementPreview.radius * 2 * SCALE,
        marginLeft: -placementPreview.radius * SCALE,
        marginTop: -placementPreview.radius * SCALE,
      }} aria-hidden="true">{placementPreview.valid ? '✓' : '×'}</div>}

      {/* 目标点（1.16 控制染色） */}
      {phase !== 'map-select' &&
        objectives.map((o, i) => {
          const info = objControl.find((c) => c.id === o.id)
          const ctrl = info?.ctrl ?? null
          const ctrlText = ctrl === 'a' ? 'A' : ctrl === 'b' ? 'B' : '中立'
          return (
            <div
              key={o.id}
              className="objective-wrap"
              style={{ left: o.pos.x * SCALE, top: o.pos.y * SCALE }}
              onMouseEnter={() => onObjectiveHover?.(o)}
              onMouseLeave={() => onObjectiveHover?.(null)}
              title={`${mapPack?.approvedOps2026 ? o.id : `OBJ${i + 1}`}${showPlatforms ? ` · ${(o.height ?? 0) > 0 ? '上层' : '地面'} ${o.height ?? 0}″` : ''} · ${mapPack?.approvedOps2026 ? '站位参考' : `控制方 ${ctrlText}`}（范围内 A×${info?.nA ?? 0} / B×${info?.nB ?? 0}）`}
            >
              <svg width={o.controlRange * 2 * SCALE} height={o.controlRange * 2 * SCALE}
                style={{ position: 'absolute', left: -o.controlRange * SCALE, top: -o.controlRange * SCALE }}
                className="overlay">
                <circle cx={o.controlRange * SCALE} cy={o.controlRange * SCALE} r={o.controlRange * SCALE}
                  fill="none" stroke={ctrlColor(ctrl)} strokeWidth={1.5} strokeDasharray="3 3" opacity={0.6} />
              </svg>
              <div className="objective-diamond" style={{ borderColor: ctrlColor(ctrl) }}>
                <span>{i + 1}</span>
              </div>
            </div>
          )
        })}

      {/* 特工 token */}
      {tokens
        .filter((t) => t.placed && (phase === 'deploy' || t.alive))
        .map((t) => {
          const r = t.baseRadius * SCALE
          const isSel = selected === t.uid
          return (
            <button
              key={t.uid}
              className={`token ${t.side} ${isSel ? 'sel' : ''} ${showPlatforms ? (t.height ?? 0) > 0 ? 'on-upper' : 'on-ground' : ''} ${shotFocus && t.uid === shotTargetUid ? 'shot-target' : ''} ${t.alive ? '' : 'dead'} ${lockedTokenUids?.has(t.uid) ? 'deploy-locked' : ''} ${effects.some(fx => fx.kind === 'MOVE' && fx.uid === t.uid) ? 'fx-arriving' : ''}`}
              data-faction={t.factionId}
              data-mark={t.selections?.find(selection => selection.startsWith('mark_'))}
              style={{
                left: t.pos.x * SCALE,
                top: t.pos.y * SCALE,
                width: r * 2,
                height: r * 2,
                marginLeft: -r,
                marginTop: -r,
                borderRadius: '50%',
              }}
              onPointerDown={(e) => { e.stopPropagation(); onTokenPointerDown?.(t) }}
              onDoubleClick={(e) => { e.stopPropagation(); onTokenDoubleClick?.(t) }}
              onClick={(e) => { e.stopPropagation(); onTokenClick?.(t) }}
              onMouseEnter={() => onTokenHover?.(t.uid)}
              onMouseLeave={() => onTokenHover?.(null)}
              title={`${t.name}${showPlatforms ? ` · 高度 ${t.height ?? 0}″` : ''} · 耐伤 ${t.wounds}${lockedTokenUids?.has(t.uid) ? ' · 已确认部署，回退后可重新放置' : ''}${!t.alive ? '（残废）' : ''}`}
            >
              {/* 朝向三角 */}
              <svg className="facing" width={r * 2} height={r * 2} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
                <polygon
                  points={`${r},${r * 0.2} ${r * 0.6},${r * 0.9} ${r * 1.4},${r * 0.9}`}
                  fill="rgba(255,255,255,0.85)"
                  transform={`rotate(${t.facing} ${r} ${r})`}
                />
              </svg>
              {getAvatarUrl(t.factionId, t.opId) ? (
                <img 
                  src={getAvatarUrl(t.factionId, t.opId)} 
                  alt={t.name} 
                  style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%', pointerEvents: 'none' }}
                  onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextElementSibling!.setAttribute('style', ''); }}
                />
              ) : null}
              <span className="token-label" style={{ display: getAvatarUrl(t.factionId, t.opId) ? 'none' : '' }}>
                {t.side.toUpperCase()}
              </span>
              {t.order && <span className={`token-order ${t.order === 'CONCEAL' ? 'conceal' : 'engage'}`} title={t.order === 'CONCEAL' ? '隐匿命令' : '交战命令'}>{t.order === 'CONCEAL' ? '隐' : '交'}</span>}
              {t.markers.length > 0 && <span className="token-statuses">{t.markers.slice(0, 3).map(marker => <StatusBadge key={marker} marker={marker} compact />)}{t.markers.length > 3 && <span className="token-status-more">+{t.markers.length - 3}</span>}</span>}
              {showPlatforms && <span className="token-height" aria-label={`${(t.height ?? 0) > 0 ? '上层' : '地面'}，高度 ${t.height ?? 0} 英寸`}>{(t.height ?? 0) > 0 ? `上层 ${t.height}″` : '地面 0″'}</span>}
            </button>
          )
        })}
    </div>
  )
}
