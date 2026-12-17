import type { FactionPack } from '../../rules'
import { factionVisual } from '../visual/factionVisuals'

const FACTION_DESCRIPTIONS: Record<string, string> = {
  angels_of_death: '精锐战士 · 战团战术',
  legionaries: '混沌印记 · 近战突击',
  plague_marines: '坚韧防线 · 瘟疫毒素',
  chaos_cult: '群体行动 · 战场变异',
  warpcoven: '灵能法术 · 诅咒之礼',
}

export interface FactionOption {
  id: string
  name: string
  available: boolean
  epic?: string // 未就绪时标注来源 Epic
  pack?: FactionPack // available=true 时提供已加载的数据包
}

export function FactionSelect({
  factions,
  selectedId,
  sideLabel,
  onSelect,
}: {
  factions: FactionOption[]
  selectedId: string | null
  sideLabel: string
  onSelect: (f: FactionOption) => void
}) {
  return (
    <section className="faction-grid" aria-label={`${sideLabel}阵营选择`}>
      <div className="faction-grid-heading"><h3>选择阵营</h3><span>{sideLabel}</span></div>
      <div className="cards">
        {factions.map(faction => {
          const selected = selectedId === faction.id
          const { iconUrl } = factionVisual(faction.id)
          return <button
            key={faction.id}
            type="button"
            className={`faction-card ${selected ? 'sel' : ''}`}
            data-faction={faction.id}
            aria-pressed={selected}
            disabled={!faction.available}
            onClick={() => onSelect(faction)}
            title={faction.available ? faction.name : `${faction.name}（${faction.epic ?? '待定'}）`}
          >
            <span className="faction-emblem-plate" aria-hidden="true">{iconUrl && <img className="faction-emblem" src={iconUrl} alt="" />}</span>
            <strong>{faction.name}</strong>
            <span className="faction-description">{FACTION_DESCRIPTIONS[faction.id]}</span>
            {selected && <span className="faction-selected">✓ 已选</span>}
            {!faction.available && <span className="faction-selected">{faction.epic ?? '待定'}</span>}
          </button>
        })}
      </div>
    </section>
  )
}
