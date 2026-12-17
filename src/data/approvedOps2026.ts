export const KILLZONES_2026 = [
  { id: 'volkus', label: '沃库斯 / Volkus' },
  { id: 'armageddon', label: 'Armageddon' },
  { id: 'tomb-world', label: 'Tomb World' },
] as const

export type Killzone2026 = typeof KILLZONES_2026[number]['id']

export const LAYOUTS_2026 = [1, 2, 3, 4, 5, 6] as const
export type Layout2026 = typeof LAYOUTS_2026[number]

export function localLayoutReference(killzone: Killzone2026, layout: Layout2026): string | null {
  if (killzone !== 'volkus') return null
  return `volkus/volkus-${layout}-${layout <= 4 ? 'footprints' : 'map'}.png`
}

export const CRIT_OPS_2026 = [
  'Secure', 'Loot', 'Transmission', 'Align Data-spirits', 'Sacred Ground',
  'Key Extraction', 'Signal Pulse', 'Unlock Archeotech', 'Sequence Code',
] as const

export const TAC_OP_TYPES = ['Recon', 'Security', 'Infiltration', 'Seek & Destroy'] as const
export type TacOpType = typeof TAC_OP_TYPES[number]

export interface Mission2026 {
  critOp: typeof CRIT_OPS_2026[number]
  tacOps: Record<'a' | 'b', { type: TacOpType; name: string }>
}

export const SCORE_CATEGORIES = [
  { id: 'crit', label: 'Crit Op' }, { id: 'tac', label: 'Tac Op' },
  { id: 'kill', label: 'Kill Op' }, { id: 'primary', label: 'Primary Op' },
] as const

export type ScoreCategory = typeof SCORE_CATEGORIES[number]['id']
export type MissionScore = Record<ScoreCategory, number>

export function emptyMissionScores(): Record<'a' | 'b', MissionScore> {
  return { a: { crit: 0, tac: 0, kill: 0, primary: 0 }, b: { crit: 0, tac: 0, kill: 0, primary: 0 } }
}
