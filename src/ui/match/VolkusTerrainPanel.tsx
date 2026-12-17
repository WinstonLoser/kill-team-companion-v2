import { VOLKUS_CITYFIGHT_REFERENCE, VOLKUS_TERRAIN_REFERENCE } from '../../data/volkusReference'
import type { MapPack, RulesMode } from '../../data/maps'

export function VolkusTerrainPanel({ map, rulesMode }: { map: MapPack | null; rulesMode: RulesMode }) {
  const legacy = map?.mapId.startsWith('volkus-')
  if (!legacy && map?.approvedOps2026?.killzone !== 'volkus') return null
  return <details className="volkus-rules-panel">
    <summary>沃库斯地形速查 <span>建筑、门、瓦砾与现场裁定</span></summary>
    <div className="volkus-rules-content">
      <p>{legacy && '旧版训练图的 A–N 对应下列地形模型。'}{rulesMode === 'full' ? '有楼层数据时，助手按地图模型预判立体视线、掩护和可攀爬的高台。' : 'Lite 按平面棋盘处理视线和移动。'}模型姿态、窗户和要塞内部的特殊互动可按实物裁定。</p>
      <div className="volkus-rules-grid">
        {VOLKUS_TERRAIN_REFERENCE.map((rule) => <article key={rule.pieces}>
          <strong>{rule.pieces} · {rule.name}</strong><small>{rule.terrainClass}</small>
          <p>{rule.summary}</p>
        </article>)}
      </div>
      {rulesMode === 'full' && <>
        <strong>巷战规则提醒</strong>
        <ul>{VOLKUS_CITYFIGHT_REFERENCE.map((rule) => <li key={rule}>{rule}</li>)}</ul>
        <p className="muted">地图标注的门支持隔门近战。立体射线使用地图中记录的高度，玩家也可以按实物裁定视线。</p>
      </>}
    </div>
  </details>
}
