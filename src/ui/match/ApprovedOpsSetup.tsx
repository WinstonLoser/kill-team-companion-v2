import { useEffect, useState } from 'react'
import { CRIT_OPS_2026, KILLZONES_2026, LAYOUTS_2026, TAC_OP_TYPES, localLayoutReference, type Killzone2026, type Mission2026, type TacOpType } from '../../data/approvedOps2026'
import type { MapPack } from '../../data/maps'

export function ApprovedLayoutPicker({ maps, selected, onSelect }: { maps: MapPack[]; selected: string | null; onSelect: (map: MapPack) => void }) {
  const [zone, setZone] = useState<Killzone2026>('volkus')
  const [referenceLayout, setReferenceLayout] = useState<typeof LAYOUTS_2026[number] | null>(null)
  const selectedZone = maps.find(map => map.mapId === selected)?.approvedOps2026?.killzone
  useEffect(() => {
    if (selectedZone) {
      setZone(selectedZone)
      setReferenceLayout(null)
    }
  }, [selected, selectedZone])
  return <section className="approved-layouts" aria-label="Approved Ops 2026 地图">
    <h3>Approved Ops 2026 · 战区布局</h3>
    <div className="approved-zone-tabs" role="group" aria-label="战区">
      {KILLZONES_2026.map(item => <button type="button" key={item.id} aria-pressed={zone === item.id} onClick={() => { setZone(item.id); setReferenceLayout(null) }}>{item.label}</button>)}
    </div>
    <div className="approved-layout-grid">
      {LAYOUTS_2026.map(layout => {
        const map = maps.find(candidate => candidate.approvedOps2026?.killzone === zone && candidate.approvedOps2026.layout === layout)
        const reference = localLayoutReference(zone, layout)
        return <article key={layout} className={map && selected === map.mapId ? 'selected' : ''}>
          <strong>布局 {layout}</strong>
          {map ? <><button type="button" onClick={() => onSelect(map)}>预览 {map.name}</button><small>玩家导入 · 待核验 · {map.approvedOps2026?.source}</small></> :
            <small>{reference ? '有摆放参考 · 待导入配置' : '待补正式摆放资料'}</small>}
          <button type="button" aria-expanded={referenceLayout === layout} onClick={() => setReferenceLayout(referenceLayout === layout ? null : layout)}>本地摆放参考</button>
        </article>
      })}
    </div>
    {referenceLayout && <LocalLayoutReference key={`${zone}-${referenceLayout}`} layout={referenceLayout} path={localLayoutReference(zone, referenceLayout)} />}
  </section>
}

function LocalLayoutReference({ layout, path }: { layout: number; path: string | null }) {
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!file) { setUrl(''); return }
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return <div className="approved-local-reference">
    <label>选择布局 {layout} 的本地参考图 <input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => setFile(event.target.files?.[0] ?? null)} /></label>
    {path && <code>docs/rules/approved-ops-2026/{path}</code>}
    {url && <img src={url} alt={`布局 ${layout} 的本地摆放参考`} />}
  </div>
}

export function ApprovedMissionPicker({ mission, onChange }: { mission: Mission2026 | null; onChange: (mission: Mission2026 | null) => void }) {
  return <fieldset className="approved-mission-picker">
    <legend>任务</legend>
    <label>本局任务
      <select value={mission?.critOp ?? ''} onChange={event => {
        const critOp = CRIT_OPS_2026.find(name => name === event.target.value)
        onChange(critOp ? { critOp, tacOps: mission?.tacOps ?? { a: { type: 'Recon', name: '' }, b: { type: 'Recon', name: '' } } } : null)
      }}>
        <option value="">不使用赛事任务</option>
        {CRIT_OPS_2026.map(name => <option key={name}>{name}</option>)}
      </select>
    </label>
    {mission && <>
      <p>双方共用这个 Crit Op。Tac Op 按手头卡面登记。对局中可在任务面板登记动作、消耗 AP 和记分。</p>
      <div className="approved-tac-grid">
        {(['a', 'b'] as const).map(side => {
          const tac = mission.tacOps[side]
          const change = (next: typeof tac) => onChange({ ...mission, tacOps: { ...mission.tacOps, [side]: next } })
          return <div key={side} className="approved-tac-side">
            <label>{side.toUpperCase()} 方战术类型
              <select value={tac.type} onChange={event => change({ ...tac, type: event.target.value as TacOpType })}>
                {TAC_OP_TYPES.map(type => <option key={type}>{type}</option>)}
              </select>
            </label>
            <label>{side.toUpperCase()} 方 Tac Op
              <input value={tac.name} maxLength={100} onChange={event => change({ ...tac, name: event.target.value })} placeholder="填写卡面名称" />
            </label>
          </div>
        })}
      </div>
    </>}
  </fieldset>
}
