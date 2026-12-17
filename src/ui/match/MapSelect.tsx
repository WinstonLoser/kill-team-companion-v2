import { useId, useRef, useState, type ChangeEvent } from 'react'
import { heightModeFor, importMapPack, mapWithDeploymentMode, type DeploymentMode, type MapPack, type RulesMode } from '../../data/maps'
import type { Mission2026 } from '../../data/approvedOps2026'
import { ApprovedLayoutPicker, ApprovedMissionPicker } from './ApprovedOpsSetup'

function Thumb({ map }: { map: MapPack }) {
  const width = 300
  const height = map.bounds.h / map.bounds.w * width
  const scale = width / map.bounds.w
  const points = (polygon: { x: number; y: number }[]) => polygon.map((p) => `${p.x * scale},${p.y * scale}`).join(' ')
  const volkus = map.mapId.startsWith('volkus-')
  const thumbId = useId()

  return (
    <svg className="map-thumb" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${map.name} 战场预览`}>
      <defs>
        <linearGradient id={`${thumbId}-ground`} x2="1" y2="1"><stop stopColor="#28342f" /><stop offset="1" stopColor="#171d1a" /></linearGradient>
        <pattern id={`${thumbId}-grid`} width={scale} height={scale} patternUnits="userSpaceOnUse"><path d={`M ${scale} 0 L 0 0 0 ${scale}`} fill="none" stroke="#a9b8aa" strokeOpacity=".13" strokeWidth=".7" /></pattern>
      </defs>
      <rect width={width} height={height} fill={`url(#${thumbId}-ground)`} />
      <rect width={width} height={height} fill={`url(#${thumbId}-grid)`} />
      <polygon points={points(map.dropZones.a)} fill="#d77845" fillOpacity=".19" stroke="#f8ad6d" strokeOpacity=".7" strokeDasharray="3 3" />
      <polygon points={points(map.dropZones.b)} fill="#5b9db8" fillOpacity=".19" stroke="#8dd0eb" strokeOpacity=".7" strokeDasharray="3 3" />
      {map.scenery?.map((piece) => <polygon key={piece.id} points={points(piece.polygon)} fill={piece.kind === 'stronghold' ? '#56645d' : '#485952'} stroke={piece.kind === 'stronghold' ? '#c6bc98' : '#9cae9a'} strokeWidth="2" opacity=".88" />)}
      {map.terrain.map((feature) => <polygon key={feature.id} points={points(feature.polygon)} fill={feature.accessible ? '#f2b56f' : feature.advisoryOnly ? '#798e7e' : feature.kind === 'BLOCKING' ? '#cab391' : feature.terrainClass === 'HEAVY' ? '#9c866c' : '#809783'} opacity={feature.accessible ? 1 : .86} />)}
      {map.scenery?.map((piece) => {
        const x = piece.polygon.reduce((sum, point) => sum + point.x, 0) / piece.polygon.length * scale
        const y = piece.polygon.reduce((sum, point) => sum + point.y, 0) / piece.polygon.length * scale
        return <text key={piece.id} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className="map-thumb-label">{piece.id}</text>
      })}
      {map.objectives.map((objective) => <circle key={objective.id} cx={objective.pos.x * scale} cy={objective.pos.y * scale} r="3" fill="#f9d583" stroke="#fff1cb" />)}
      {volkus && <><text x="9" y="16" className="map-thumb-corner">VOLKUS</text><text x={width - 9} y={height - 9} textAnchor="end" className="map-thumb-corner">{map.bounds.w} × {map.bounds.h}″</text></>}
    </svg>
  )
}

export function MapSelect({ maps, onLoad, onBlank }: {
  maps: MapPack[]
  onLoad: (map: MapPack, rules: RulesMode, deploymentMode: DeploymentMode, mission: Mission2026 | null) => void
  onBlank: () => void
}) {
  const [rules, setRules] = useState<RulesMode>('lite')
  const [deploymentMode, setDeploymentMode] = useState<DeploymentMode>('rules')
  const [selected, setSelected] = useState<MapPack | null>(null)
  const [importedMaps, setImportedMaps] = useState<MapPack[]>([])
  const [importError, setImportError] = useState('')
  const [importing, setImporting] = useState(false)
  const [mission, setMission] = useState<Mission2026 | null>(null)
  const preview = useRef<HTMLElement>(null)

  function selectMap(map: MapPack) {
    setSelected(map)
    requestAnimationFrame(() => preview.current?.scrollIntoView({ block: 'nearest' }))
  }

  async function readMap(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setImporting(true)
    setImportError('')
    try {
      if (file.size > 1024 * 1024) throw new Error('地图 JSON 不得超过 1 MB。')
      const map = importMapPack(JSON.parse((await file.text()).replace(/^\uFEFF/, '')))
      const id = map.approvedOps2026 ? `${map.approvedOps2026.killzone}-${map.approvedOps2026.layout}` : map.mapId
      const localMap = { ...map, mapId: `local-${id}` }
      setImportedMaps(previous => [...previous.filter(item => item.mapId !== localMap.mapId), localMap])
      selectMap(localMap)
    } catch (error) {
      setImportError(error instanceof SyntaxError ? '无法读取此文件，请选择有效的地图 JSON。' : error instanceof Error ? error.message : '无法导入地图。')
    } finally { setImporting(false) }
  }

  const selectedDeployment = selected?.expandedDropZones ? deploymentMode : 'rules'
  const canDeploy = selected && (!mission || (selected.objectives.length > 0 && Object.values(mission.tacOps).every(tac => tac.name.trim())))

  return <div className="map-select">
    <div className="map-select-heading">
      <div><h2>选择战场</h2><p>选择规则模式、布局与任务，再确认部署。</p></div>
    </div>

    <fieldset className="height-mode-choice">
      <legend>对局规则</legend>
      <label className={rules === 'lite' ? 'selected' : ''}>
        <input type="radio" name="rules-mode" checked={rules === 'lite'} onChange={() => setRules('lite')} />
        <span><strong>Lite 规则</strong><small>按平面计算距离、视线和地形，适合入门局。</small></span>
      </label>
      <label className={rules === 'full' ? 'selected' : ''}>
        <input type="radio" name="rules-mode" checked={rules === 'full'} onChange={() => setRules('full')} />
        <span><strong>完整版规则</strong><small>有楼层数据的地图会启用立体判定，未核对的地形细则由玩家裁定。</small></span>
      </label>
    </fieldset>

    {selected?.expandedDropZones && <fieldset className="height-mode-choice deployment-mode-choice">
      <legend>部署范围</legend>
      <label className={deploymentMode === 'rules' ? 'selected' : ''}>
        <input type="radio" name="deployment-mode" checked={deploymentMode === 'rules'} onChange={() => setDeploymentMode('rules')} />
        <span><strong>地图标准部署区</strong><small>底座必须完整位于地图标出的部署区。</small></span>
      </label>
      <label className={deploymentMode === 'expanded' ? 'selected' : ''}>
        <input type="radio" name="deployment-mode" checked={deploymentMode === 'expanded'} onChange={() => setDeploymentMode('expanded')} />
        <span><strong>扩大部署区 · 双方约定</strong><small>使用地图提供的扩大部署范围。</small></span>
      </label>
    </fieldset>}

    <ApprovedLayoutPicker maps={importedMaps} selected={selected?.mapId ?? null} onSelect={selectMap} />
    <div className="approved-map-import">
      <label>导入本地地图 JSON <input type="file" accept=".json,application/json" disabled={importing} onChange={readMap} /></label>
      {importError && <p role="alert">{importError}</p>}
    </div>

    <div className="map-select-section-heading"><strong>预设与本地战场</strong><span>点击卡片预览</span></div>
    <div className="map-grid">
      {[...maps, ...importedMaps.filter(map => !map.approvedOps2026)].map(map => <button key={map.mapId} type="button" aria-pressed={selected?.mapId === map.mapId} className="map-card" onClick={() => selectMap(map)}>
        <span className="map-card-art"><Thumb map={mapWithDeploymentMode(map, deploymentMode)} /></span>
        <span className="map-card-name"><strong>{map.name}</strong><small>{map.mapId.startsWith('volkus-ambull-') ? 'Ambull 旧版 · 地形训练' : `${map.terrain.length} 处地形 · ${map.objectives.length} 个目标`}</small></span>
      </button>)}
      <button type="button" className="map-card blank" onClick={onBlank} title="空白板，自定义画地形">
        <span className="blank-thumb"><span>＋</span><strong>绘制自己的战场</strong></span>
        <span className="map-card-name"><strong>空白板</strong><small>自定义地形与部署区 · 默认统一高度</small></span>
        <span className="map-card-action">开始绘制 <span aria-hidden="true">↗</span></span>
      </button>
    </div>
    <section ref={preview} className="approved-setup-preview" aria-label="部署前确认">
      <div>
        <h3>{selected ? selected.name : '选择地图以预览'}</h3>
        {selected && <>
          <Thumb map={mapWithDeploymentMode(selected, selectedDeployment)} />
          <p>{selected.bounds.w}″ × {selected.bounds.h}″ · {heightModeFor(rules, selected) === 'elevation' ? '立体棋盘' : '平面棋盘'} · {selected.objectives.length} 个目标</p>
          {selected.approvedOps2026 && <small>玩家导入 · {selected.approvedOps2026.source}</small>}
        </>}
      </div>
      <ApprovedMissionPicker mission={mission} onChange={setMission} />
      {selected && mission && !selected.objectives.length && <p role="status">此地图没有目标点。可更换地图，或关闭赛事任务进行训练。</p>}
      <button type="button" className="primary" disabled={!canDeploy} onClick={() => {
        if (canDeploy && selected) onLoad(selected, rules, selectedDeployment, mission)
      }}>确认并进入部署</button>
    </section>
  </div>
}
