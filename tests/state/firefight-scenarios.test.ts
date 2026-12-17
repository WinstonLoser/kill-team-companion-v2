import { beforeEach, describe, expect, it } from 'vitest'
import { getMatchOperativeData, matchHeightMode, useMatchStore, type MatchToken } from '../../src/state/matchStore'
import { createInitialTurnState, turnReducer } from '../../src/state/turnStateMachine'
import type { TerrainFeature } from '../../src/geometry'
import { VOLKUS_MAPS } from '../../src/data/packs/maps/volkus'

const state = () => useMatchStore.getState()
const rect = (id: string, kind: TerrainFeature['kind'], x1: number, y1: number, x2: number, y2: number): TerrainFeature => ({
  id, kind, polygon: [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }],
})
function token(uid: string, side: 'a' | 'b', x: number, y: number, order: MatchToken['order'] = 'ENGAGE'): MatchToken {
  return { uid, side, factionId: 'plague_marines', opId: 'champion', name: uid,
    pos: { x, y }, facing: 0, baseRadius: .5, wounds: 15, maxWounds: 15,
    markers: [], alive: true, placed: true, order, weapons: ['bolt_pistol', 'plague_sword'],
    chosenWeapons: { RANGED: 'bolt_pistol', MELEE: 'plague_sword' },
  }
}
function battle(tokens: MatchToken[], terrain: TerrainFeature[] = []) {
  state().reset()
  const turn = turnReducer(turnReducer(createInitialTurnState(), { type: 'START_BATTLE' }), { type: 'ACTIVATE', opId: 'a1', player: 'a' })
  useMatchStore.setState({ phase: 'play', maplessMode: false, mapPack: {
    mapId: 'scenario', name: '场景棋盘', version: '1', bounds: { w: 30, h: 22 }, terrain,
    platforms: [{ id: 'test-platform', label: '测试高台', pieceId: 'test', height: 3, polygon: rect('test', 'COVER', 1, 4, 3, 6).polygon }],
    objectives: [], dropZones: { a: [], b: [] },
  }, turn: { ...turn, phase: 'ENGAGEMENT' }, tokens })
}
beforeEach(() => state().reset())

describe('交替行动：基础场景', () => {
  it('手动登记任务动作使用当前特工的 AP，并可撤销', () => {
    battle([token('a1', 'a', 4, 5), token('b1', 'b', 12, 5)])
    const record = (uid: string, cost: number) => state().recordMissionAction(uid, '玩家按卡面执行的动作', cost)
    expect(record('a1', 1)).toBe(false)
    useMatchStore.setState({ mission: { critOp: 'Secure', tacOps: { a: { type: 'Recon', name: 'A 卡' }, b: { type: 'Security', name: 'B 卡' } } } })
    expect(record('b1', 1)).toBe(false)
    expect(record('a1', 20)).toBe(false)
    expect(record('a1', 1)).toBe(true)
    expect(state().turn.operatives.a1?.apUsed).toBe(1)
    expect(state().missionScores.a.crit).toBe(0)
    state().undoAction()
    expect(state().turn.operatives.a1?.apUsed).toBe(0)
  })

  it('只能给当前激活特工切换命令，已行动后命令锁定', () => {
    battle([token('a1', 'a', 2, 2), token('a2', 'a', 3, 3), token('b1', 'b', 9, 2)])
    state().selectOrder('a2', 'CONCEALED')
    expect(state().tokens.find(t => t.uid === 'a2')?.order).toBe('ENGAGE')
    state().selectOrder('a1', 'CONCEALED')
    expect(state().tokens.find(t => t.uid === 'a1')?.order).toBe('CONCEAL')
    expect(state().checkAction('a1', 'SHOOT').ok).toBe(false)
    state().selectOrder('a1', 'ENGAGED')
    expect(state().doAction('a1', 'MOVE').ok).toBe(true)
    state().selectOrder('a1', 'CONCEALED')
    expect(state().tokens.find(t => t.uid === 'a1')?.order).toBe('ENGAGE')
  })

  it('墙体隔开控制范围时不能普通近战，墙外仍可行动', () => {
    battle([token('a1', 'a', 4.5, 5), token('b1', 'b', 5.8, 5)], [rect('wall', 'BLOCKING', 5, 4, 5.3, 6)])
    expect(state().checkAction('a1', 'FIGHT').ok).toBe(false)
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'MELEE' }).ok).toBe(false)
    expect(state().checkAction('a1', 'MOVE').ok).toBe(true)
  })

  it('隐匿目标有掩护时，预检和实际结算都拒绝射击', () => {
    battle([token('a1', 'a', 2, 5), token('b1', 'b', 8, 5, 'CONCEAL')], [rect('cover', 'COVER', 7, 4, 7.3, 6)])
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(false)
    expect(state().resolveAttack({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT', atkNats: [6, 6, 6, 6], defNats: [1, 1, 1] }).ok).toBe(false)
    expect(state().lastShot).toBeNull()
  })

  it('目标身后的地形不算进攻方向的掩护', () => {
    battle([token('a1', 'a', 2, 5), token('b1', 'b', 8, 5, 'CONCEAL')], [rect('behind', 'COVER', 8.4, 4, 8.7, 6)])
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(true)
  })

  it('不能以己方、残废或未部署单位为攻击目标', () => {
    const a1 = token('a1', 'a', 2, 2)
    const a2 = token('a2', 'a', 6, 2)
    const b1 = { ...token('b1', 'b', 7, 2), alive: false }
    const b2 = { ...token('b2', 'b', 8, 2), placed: false }
    battle([a1, a2, b1, b2])
    for (const targetUid of ['a1', 'a2', 'b1', 'b2']) {
      expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid, kind: 'SHOOT' }).ok).toBe(false)
    }
  })

  it('伤害在确认前只预览，确认后扣血；取消则恢复本次行动', () => {
    battle([token('a1', 'a', 2, 5), token('b1', 'b', 8, 5)])
    expect(state().doAction('a1', 'SHOOT').ok).toBe(true)
    expect(state().resolveAttack({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT', atkNats: [6, 6, 6, 6], defNats: [1, 1, 1] }).ok).toBe(true)
    expect(state().tokens.find(t => t.uid === 'b1')?.wounds).toBe(15)
    const damage = state().lastShot!.woundsDealt
    expect(damage).toBeGreaterThan(0)
    state().undoPending()
    expect(state().turn.operatives.a1?.actionsThisActivation).not.toContain('SHOOT')
    expect(state().tokens.find(t => t.uid === 'b1')?.wounds).toBe(15)
    state().doAction('a1', 'SHOOT')
    state().resolveAttack({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT', atkNats: [6, 6, 6, 6], defNats: [1, 1, 1] })
    state().confirmCasualties()
    expect(state().tokens.find(t => t.uid === 'b1')?.wounds).toBe(Math.max(0, 15 - damage))
  })
})

describe('交替行动：指挥重掷', () => {
  it('扣实际掷骰方的 CP，允许重掷另一枚骰，但同一枚只扣一次', () => {
    battle([token('a1', 'a', 2, 5), token('b1', 'b', 8, 5)])
    useMatchStore.setState(s => ({ turn: { ...s.turn, cp: { a: 2, b: 1 } } }))
    const reroll = { attackerUid: 'a1', targetUid: 'b1', pool: 'attacker' as const, dieIndex: 0, from: 2 as const, to: 5 as const }
    expect(state().spendCommandReroll(reroll)).toBe(false)
    expect(state().doAction('a1', 'SHOOT').ok).toBe(true)
    expect(state().spendCommandReroll(reroll)).toBe(true)
    expect(state().spendCommandReroll({ ...reroll, to: 6 })).toBe(false)
    expect(state().spendCommandReroll({ ...reroll, dieIndex: 1 })).toBe(true)
    expect(state().spendCommandReroll({ ...reroll, pool: 'defender' })).toBe(true)
    expect(state().spendCommandReroll({ ...reroll, pool: 'defender', dieIndex: 1 })).toBe(false)
    expect(state().turn.cp).toEqual({ a: 0, b: 0 })
    expect(state().log[0]?.text).toContain('B 方 · b1 指挥重掷（−1 CP，2 → 5）')
    state().undoAction()
    expect(state().turn.cp).toEqual({ a: 2, b: 1 })
    expect(state().turn.operatives.a1?.apUsed).toBe(0)
    expect(state().log[0]?.text).toContain('A 方 +2 CP，B 方 +1 CP')
  })

  it('下一次攻击可以重掷相同骰位，已确认攻击的 CP 仍然扣除', () => {
    battle([token('a1', 'a', 2, 5), token('b1', 'b', 8, 5)])
    useMatchStore.setState(s => ({ turn: { ...s.turn, cp: { a: 2, b: 2 } } }))
    const reroll = { attackerUid: 'a1', targetUid: 'b1', pool: 'defender' as const, dieIndex: 0, from: 2 as const, to: 5 as const }
    expect(state().doAction('a1', 'SHOOT').ok).toBe(true)
    expect(state().spendCommandReroll(reroll)).toBe(true)
    expect(state().resolveAttack({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT', atkNats: [1, 1, 1, 1], defNats: [5, 1, 1] }).ok).toBe(true)
    expect(state().spendCommandReroll({ ...reroll, dieIndex: 1 })).toBe(false)
    state().confirmCasualties()
    state().endActivation('a1')
    expect(state().turn.cp.b).toBe(1)
    state().activate('b1', 'b')
    expect(state().doAction('b1', 'SHOOT').ok).toBe(true)
    expect(state().spendCommandReroll({ ...reroll, attackerUid: 'b1', targetUid: 'a1', pool: 'attacker' })).toBe(true)
    expect(state().turn.cp.b).toBe(0)
  })
})

describe('交替行动：过热', () => {
  function plasmaShot(weapon = 'plasma_pistol_sup', wounds = 15, diceSource: 'manual' | 'electronic' = 'manual') {
    battle([
      { ...token('a1', 'a', 2, 5), wounds, weapons: [weapon], chosenWeapons: { RANGED: weapon } },
      token('b1', 'b', 8, 5),
    ])
    state().setDiceSource(diceSource)
    expect(state().doAction('a1', 'SHOOT').ok).toBe(true)
    expect(state().resolveAttack({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT', atkNats: [1, 1, 1, 1], defNats: [1, 1, 1] }).ok).toBe(true)
  }

  it('整轮射偏也要单独投过热骰，录入后不能重复掷骰或重复扣血', () => {
    plasmaShot()
    expect(state().lastShot).toMatchObject({ woundsDealt: 0, overheat: { hit: 3, roll: null } })
    state().confirmCasualties()
    expect(state().lastShot).not.toBeNull()
    expect(state().recordOverheatRoll(2.5)).toBe(false)
    expect(state().recordOverheatRoll(2)).toBe(true)
    expect(state().recordOverheatRoll(6)).toBe(false)
    expect(state().tokens[0]?.wounds).toBe(15)
    state().confirmCasualties({ attackerWoundsDealt: 0 })
    state().confirmCasualties()
    expect(state().tokens[0]?.wounds).toBe(11)
    expect(state().log[0]?.text).toContain('过热 D6=2')
  })

  it('使用受创后的武器命中属性，撤销会同时返还 AP 并取消自伤', () => {
    plasmaShot('plasma_pistol_sup', 7)
    expect(state().lastShot?.overheat?.hit).toBe(4)
    expect(state().recordOverheatRoll(3)).toBe(true)
    state().undoPending()
    expect(state().lastShot).toBeNull()
    expect(state().tokens[0]?.wounds).toBe(7)
    expect(state().turn.operatives.a1?.apUsed).toBe(0)
  })

  it('骰点等于命中值时无自伤，标准模式无需掷过热骰', () => {
    plasmaShot()
    expect(state().recordOverheatRoll(3)).toBe(true)
    state().confirmCasualties()
    expect(state().tokens[0]?.wounds).toBe(15)
    plasmaShot('plasma_pistol_std')
    expect(state().lastShot?.overheat).toBeUndefined()
    state().confirmCasualties()
    expect(state().lastShot).toBeNull()
  })

  it('电子骰会直接产生过热点数，确认前不会扣血', () => {
    plasmaShot('plasma_pistol_sup', 15, 'electronic')
    const roll = state().lastShot!.overheat!.roll!
    expect([1, 2, 3, 4, 5, 6]).toContain(roll)
    expect(state().recordOverheatRoll(6)).toBe(false)
    expect(state().tokens[0]?.wounds).toBe(15)
    state().confirmCasualties()
    expect(state().tokens[0]?.wounds).toBe(15 - (roll < 3 ? roll * 2 : 0))
  })
})

describe('交替行动：多目标射击', () => {
  const setup = (weapon: 'aux_grenade_frag' | 'auto_bolt_rifle') => {
    const shooter = { ...token('a1', 'a', 2, 5), factionId: 'angels_of_death', opId: 'intercessor_gunner', weapons: [weapon], chosenWeapons: { RANGED: weapon } }
    battle([shooter, token('a2', 'a', 8, 7.3), token('b1', 'b', 8, 5), token('b2', 'b', 9.5, 5, 'CONCEAL'), token('b3', 'b', 11.2, 5), token('b4', 'b', 8, 3.3)], [rect('wall', 'BLOCKING', 5, 3.9, 10, 4.1)])
    return shooter
  }

  it('爆炸可波及隐匿和友方特工，排除墙后的目标；整个动作只扣一次 AP', () => {
    setup('aux_grenade_frag')
    expect(state().spreadTargets('a1', 'b1')).toMatchObject({ kind: 'Blast', uids: ['a2', 'b2'] })
    const blastTerrain = state().shootingTerrain('a1', 'b1')
    const fire = (targetUid: string, index: number) => state().resolveAttack({
      attackerUid: 'a1', targetUid, kind: 'SHOOT', atkNats: [6, 6, 6, 6], defNats: [1, 1, 1],
      sequence: { continuation: index > 0, last: index === 2, blastTerrain },
    })
    expect(state().doAction('a1', 'SHOOT').ok).toBe(true)
    expect(fire('b1', 0).ok).toBe(true)
    state().confirmCasualties()
    expect(state().tokens.find(t => t.uid === 'b1')?.wounds).toBeLessThan(15)
    expect(fire('a2', 1).ok).toBe(true)
    state().confirmCasualties()
    expect(state().tokens.find(t => t.uid === 'a2')?.wounds).toBeLessThan(15)
    expect(fire('b2', 2).ok).toBe(true)
    expect(state().turn.operatives.a1?.apUsed).toBe(1)
    state().undoPending()
    expect(state().turn.operatives.a1?.apUsed).toBe(0)
    expect(state().tokens.every(t => t.wounds === 15)).toBe(true)
    expect(state().snapshots).toHaveLength(0)
  })

  it('洪流只列合法敌方目标，多次射击只在最后一位目标后检查一次过热', () => {
    const shooter = setup('auto_bolt_rifle')
    state().setOverride('a1>b4>LOS', false)
    state().setTokenOverrides(shooter.uid, undefined, { auto_bolt_rifle: { weaponRules: ['Torrent 1"', 'Hot'] } })
    expect(state().spreadTargets('a1', 'b1')).toMatchObject({ kind: 'Torrent', uids: ['b2'] })
    state().setDiceSource('manual')
    expect(state().doAction('a1', 'SHOOT').ok).toBe(true)
    const fire = (targetUid: string, last: boolean) => state().resolveAttack({
      attackerUid: 'a1', targetUid, kind: 'SHOOT', atkNats: [1, 1, 1, 1], defNats: [1, 1, 1], sequence: { continuation: last, last },
    })
    expect(fire('b1', false).ok).toBe(true)
    expect(state().lastShot?.overheat).toBeUndefined()
    state().confirmCasualties()
    expect(fire('b2', true).ok).toBe(true)
    expect(state().recordOverheatRoll(2)).toBe(true)
    state().confirmCasualties()
    expect(state().tokens[0]?.wounds).toBe(11)
    expect(state().turn.operatives.a1?.apUsed).toBe(1)
  })

  it('爆炸次要目标使用主目标确定的掩护，掩护骰可以减少伤害', () => {
    setup('aux_grenade_frag')
    state().setOverride('a1>b1>COVER', true)
    state().setOverride('a1>b1>COVER_TYPE', 'LIGHT')
    const blastTerrain = state().shootingTerrain('a1', 'b1')
    expect(blastTerrain.coverType).toBe('LIGHT')
    expect(state().shootingTerrain('a1', 'b2').coverType).toBe('NONE')
    const fire = (coverType: typeof blastTerrain.coverType) => state().resolveAttack({
      attackerUid: 'a1', targetUid: 'b2', kind: 'SHOOT', atkNats: [4, 4, 4, 4], defNats: [1, 1, 1],
      sequence: { continuation: true, last: true, blastTerrain: { ...blastTerrain, coverType } },
    })
    expect(fire(blastTerrain.coverType).ok).toBe(true)
    const inCover = state().lastShot!.woundsDealt
    state().undoPending()
    expect(fire('NONE').ok).toBe(true)
    expect(state().lastShot!.woundsDealt).toBeGreaterThan(inCover)
  })
})

describe('交替行动：战略与个性化场景', () => {
  it('战略计谋扣 CP、限本转折点一次；未编码的效果不凭空改变伤害', () => {
    battle([token('a1', 'a', 2, 5), token('b1', 'b', 8, 5)])
    useMatchStore.setState(s => ({ phase: 'strategy', initiative: 'a', strategyTurn: 'a', turn: { ...s.turn, cp: { a: 3, b: 3 } } }))
    expect(state().usePloy('a', 'cloud_of_flies').ok).toBe(true)
    expect(state().turn.cp.a).toBe(2)
    expect(state().usePloy('a', 'cloud_of_flies').ok).toBe(false)
    expect(state().activeStratagems.a).toEqual([])
    expect(state().strategyTurn).toBe('b')
  })

  it('个性化机动战术只降低该特工后撤 AP；负伤修正只作用于该实例', () => {
    const a1 = { ...token('a1', 'a', 2, 5), factionId: 'angels_of_death', opId: 'intercessor_sergeant', selections: ['chapterTactic_mobile'], weapons: ['bolt_rifle', 'fists'] }
    const a2 = { ...a1, uid: 'a2', selections: [], pos: { x: 3, y: 5 } }
    battle([a1, a2, token('b1', 'b', 8, 5)])
    expect(state().actionCostOf('a1', 'FALL_BACK')).toBe(1)
    expect(state().actionCostOf('a2', 'FALL_BACK')).toBe(2)
    const before = getMatchOperativeData('a1')!
    state().applyDamage('a1', 9)
    const after = getMatchOperativeData('a1')!
    expect(after.operative.stats.move).toBe(before.operative.stats.move - 2)
    expect(getMatchOperativeData('a2')!.operative.stats.move).toBe(before.operative.stats.move)
  })
})

describe('交替行动：高低差场景', () => {
  it('只有启用高低差才按墙体高度越墙射击；预检、地图提示和结算一致', () => {
    const lowWall = { ...rect('low-wall', 'BLOCKING', 5, 4, 5.3, 6), bottom: 0, top: 2 }
    battle([{ ...token('a1', 'a', 2, 5), height: 3 }, token('b1', 'b', 8, 5)], [lowWall])
    expect(matchHeightMode(state())).toBe('uniform')
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(false)
    expect(state().attackViz('a1').targets.find(t => t.uid === 'b1')?.losFinal).toBe(false)
    expect(state().resolveAttack({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT', atkNats: [6, 6, 6, 6], defNats: [1, 1, 1] }).ok).toBe(false)
    useMatchStore.setState({ rulesMode: 'full' })
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(true)
    expect(state().attackViz('a1').targets.find(t => t.uid === 'b1')?.losFinal).toBe(true)
    expect(state().resolveAttack({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT', atkNats: [6, 6, 6, 6], defNats: [1, 1, 1] }).ok).toBe(true)
  })

  it('关闭高低差时，即使棋子残留高台高度也使用平面掩护', () => {
    const lowCover = { ...rect('low-cover', 'COVER', 7, 4, 7.3, 6), bottom: 0, top: 0.75 }
    battle([{ ...token('a1', 'a', 2, 5), height: 3 }, { ...token('b1', 'b', 8, 5, 'CONCEAL'), height: 3 }], [lowCover])
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(false)
    useMatchStore.setState({ rulesMode: 'full' })
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(true)
  })

  it('高点可射击低两英寸的轻掩护隐匿目标，但重掩护仍保护隐匿', () => {
    battle([token('a1', 'a', 2, 5), token('b1', 'b', 8, 5, 'CONCEAL')], [rect('light', 'COVER', 7, 4, 7.3, 6)])
    useMatchStore.setState({ rulesMode: 'full' })
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(false)
    useMatchStore.setState(s => ({ tokens: s.tokens.map(t => t.uid === 'a1' ? { ...t, height: 3 } : t) }))
    state().setOverride('a1>b1>COVER_TYPE', 'LIGHT')
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(true)
    state().setOverride('a1>b1>COVER_TYPE', 'HEAVY')
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(false)
  })

  it('高点射击交战目标有精准奖励；统一高度不触发', () => {
    battle([token('a1', 'a', 2, 5), token('b1', 'b', 8, 5)])
    state().resolveAttack({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT', atkNats: [1, 1, 1, 1], defNats: [1, 1, 1] })
    expect(state().lastShot?.woundsDealt).toBe(0)
    state().undoPending()
    useMatchStore.setState({ rulesMode: 'full' })
    useMatchStore.setState(s => ({ tokens: s.tokens.map(t => t.uid === 'a1' ? { ...t, height: 3 } : t) }))
    state().resolveAttack({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT', atkNats: [1, 1, 1], defNats: [1, 1, 1] })
    expect(state().lastShot?.woundsDealt).toBeGreaterThan(0)
  })

  it('高点射击轻掩护隐匿目标时，自动结算保留两个普通豁免', () => {
    const terrain = [rect('light', 'COVER', 7, 4, 7.3, 6)]
    battle([token('a1', 'a', 2, 5), token('b1', 'b', 8, 5)], terrain)
    state().resolveAttack({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT', atkNats: [4, 4, 1, 1], defNats: [1, 1] })
    const normalCoverDamage = state().lastShot!.woundsDealt
    state().undoPending()
    useMatchStore.setState({ rulesMode: 'full', tokens: [{ ...token('a1', 'a', 2, 5), height: 3 }, token('b1', 'b', 8, 5, 'CONCEAL')] })
    state().resolveAttack({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT', atkNats: [4, 4, 1, 1], defNats: [1] })
    expect(state().lastShot!.woundsDealt).toBeLessThan(normalCoverDamage)
  })
})

describe('交替行动：沃库斯门场景', () => {
  const door = { ...rect('door', 'COVER', 5, 4, 5.3, 6), isDoor: true, accessible: true, terrainClass: 'HEAVY' as const }
  function useVolkusDoorRules() {
    useMatchStore.setState(s => ({ rulesMode: 'full', mapPack: { ...s.mapPack!, mapId: 'volkus-test' } }))
  }

  it('门阻挡普通射击；隔门 1 英寸控制范围仍可正常近战', () => {
    battle([token('a1', 'a', 4.5, 5), token('b1', 'b', 5.8, 5)], [door])
    useVolkusDoorRules()
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(false)
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'MELEE' }).ok).toBe(true)
    expect(state().checkAction('a1', 'FIGHT').ok).toBe(true)
    expect(state().doorFightTargets('a1')).toEqual([])
  })

  it('超过普通控制范围时不得用普通近战冒充隔门近战', () => {
    battle([token('a1', 'a', 4.5, 5), token('b1', 'b', 6.8, 5)], [door])
    useVolkusDoorRules()
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'MELEE' }).ok).toBe(false)
    expect(state().checkAction('a1', 'FIGHT').ok).toBe(false)
  })

  it('隔门近战共用近战 AP 和伤害结算，取消返还 AP', () => {
    const map = VOLKUS_MAPS[0]!
    battle([token('a1', 'a', 18.5, 5.5), token('b1', 'b', 21.3, 5.5)], map.terrain)
    useMatchStore.setState({ mapPack: map, rulesMode: 'full' })
    expect(state().doorFightTargets('a1')).toEqual(['b1'])
    expect(state().doAction('a1', 'FIGHT', 'b1').ok).toBe(true)
    expect(state().turn.operatives.a1?.apUsed).toBe(1)
    expect(state().resolveAttack({ attackerUid: 'a1', targetUid: 'b1', kind: 'DOOR_FIGHT', atkNats: [6, 6, 6, 6, 6], defNats: [1, 1, 1, 1, 1] }).ok).toBe(true)
    expect(state().lastShot?.woundsDealt).toBeGreaterThan(0)
    state().undoPending()
    expect(state().turn.operatives.a1?.apUsed).toBe(0)
    expect(state().tokens[1]?.wounds).toBe(15)
  })

  it('排除同侧、超距、未接触和高台目标，关闭高低差时按地面处理', () => {
    battle([token('a1', 'a', 4.5, 5), token('b1', 'b', 2, 5), token('b2', 'b', 8, 5), { ...token('b3', 'b', 7, 5), height: 3 }], [door])
    useVolkusDoorRules()
    expect(state().doorFightTargets('a1')).toEqual([])
    useMatchStore.setState({ rulesMode: 'lite' })
    expect(state().doorFightTargets('a1')).toEqual([])
    useMatchStore.setState(s => ({ rulesMode: 'full', mapPack: { ...s.mapPack!, platforms: [] } }))
    expect(state().doorFightTargets('a1')).toEqual(['b3'])
    state().moveToken('a1', { x: 4.2, y: 5 })
    expect(state().doorFightTargets('a1')).toEqual([])
  })
})

describe('Tomb World：舱门', () => {
  it('转移途中开门继续前进，共扣两项费用，失败或撤销不会留下半次移动', () => {
    const hatch = { ...rect('hatch', 'BLOCKING', 5, 4, 5.3, 6), hatch: 'closed' as const, terrainClass: 'HEAVY' as const }
    battle([token('a1', 'a', 3, 5), token('b1', 'b', 12, 5)], [hatch])
    useMatchStore.setState(s => ({ rulesMode: 'full', mapPack: { ...s.mapPack!, platforms: [], approvedOps2026: { killzone: 'tomb-world', layout: 1, source: '测试' } } }))
    const via = {x: 4.4, y: 5}
    const destination = {x: 6.35, y: 5}
    expect(state().moveThroughHatch('a1', 'MOVE', via, 'hatch', { x: 11, y: 5 }).ok).toBe(false)
    expect(state().turn.operatives.a1?.apUsed).toBe(0)
    expect(state().mapPack?.terrain[0]?.hatch).toBe('closed')
    expect(state().moveThroughHatch('a1', 'MOVE', via, 'hatch', destination)).toMatchObject({ ok: true, cost: 5 })
    expect(state().turn.operatives.a1?.actionsThisActivation).toEqual(['MOVE', 'OPERATE_HATCH'])
    expect(state().tokens[0]?.pos).toEqual(destination)
    expect(state().mapPack?.terrain[0]?.hatch).toBe('open')
    state().undoAction()
    expect(state().tokens[0]?.pos).toEqual({ x: 3, y: 5 })
    expect(state().turn.operatives.a1?.apUsed).toBe(0)
    expect(state().mapPack?.terrain[0]?.hatch).toBe('closed')
  })

  it('突破墙体分别结算对侧特工、暂减 APL，并可完整撤销', () => {
    const breach = { ...rect('breach', 'BLOCKING', 5, 4, 5.3, 6), breachPoint: 'closed' as const, terrainClass: 'HEAVY' as const }
    const grenadier = { ...token('a1', 'a', 4.5, 5), factionId: 'angels_of_death', opId: 'assault_intercessor_grenadier' }
    battle([grenadier, token('a2', 'a', 6.2, 4), token('b1', 'b', 6.3, 5)], [breach])
    useMatchStore.setState(s => ({ rulesMode: 'full', diceSource: 'manual', mapPack: { ...s.mapPack!, platforms: [], approvedOps2026: { killzone: 'tomb-world', layout: 1, source: '测试' } } }))
    expect(state().breachVictims('a1', 'breach').map(t => t.uid)).toEqual(['a2', 'b1'])
    expect(state().breach('a1', 'breach')).toBe(false)
    expect(state().breach('a1', 'breach', [4, 6])).toBe(true)
    expect(state().turn.operatives.a1?.apUsed).toBe(1)
    expect(state().checkAction('a1', 'SHOOT').reason).toContain('突破墙体')
    expect(state().mapPack?.terrain[0]).toMatchObject({ breachPoint: 'open', accessible: true, exposed: true })
    expect(state().tokens.slice(1).map(t => [t.wounds, t.breachedApl])).toEqual([[13, true], [12, true]])
    expect(state().breachTargets('a1')).toHaveLength(0)
    state().undoAction()
    expect(state().turn.operatives.a1?.discountedBreach).toBeUndefined()
    expect(state().tokens.slice(1).map(t => [t.wounds, t.breachedApl])).toEqual([[15, undefined], [15, undefined]])
    expect(state().mapPack?.terrain[0]?.breachPoint).toBe('closed')
    expect(state().breach('a1', 'breach', [3, 5])).toBe(true)
    state().endActivation('a1')
    state().activate('b1', 'b')
    const reduced = state().effectiveAplOf('b1')
    state().endActivation('b1')
    expect(state().effectiveAplOf('b1')).toBe(reduced + 1)
  })

  it('完整模式开门花费 AP，开门后视线和舱门近战立即生效，撤销恢复门状态', () => {
    const hatch = { ...rect('hatch', 'BLOCKING', 5, 4, 5.3, 6), hatch: 'closed' as const, terrainClass: 'HEAVY' as const }
    battle([token('a1', 'a', 4.5, 5), token('b1', 'b', 6.8, 5)], [hatch])
    useMatchStore.setState(s => ({ mapPack: { ...s.mapPack!, platforms: [], approvedOps2026: { killzone: 'tomb-world', layout: 1, source: '测试' } } }))
    expect(state().hatchTargets('a1')).toHaveLength(0)
    useMatchStore.setState({ rulesMode: 'full' })
    expect(state().doorFightTargets('a1')).toEqual([])
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(false)
    expect(state().operateHatch('a1', 'hatch')).toBe(true)
    expect(state().turn.operatives.a1?.apUsed).toBe(1)
    expect(state().mapPack?.terrain[0]).toMatchObject({ hatch: 'open', accessible: true, exposed: true })
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(true)
    expect(state().doorFightTargets('a1')).toEqual(['b1'])
    state().undoAction()
    expect(state().mapPack?.terrain[0]?.hatch).toBe('closed')
    expect(state().turn.operatives.a1?.apUsed).toBe(0)
  })
})

describe('沃库斯地图：可见、掩护与遮蔽', () => {
  const volkus = VOLKUS_MAPS[0]!
  const onMap = (tokens: MatchToken[]) => {
    battle(tokens, volkus.terrain)
    useMatchStore.setState({ mapPack: volkus })
  }

  it('D 废墟墙和门挡住射击视线，空旷通道可射击', () => {
    onMap([token('a1', 'a', 5, 7.5), token('b1', 'b', 8, 7.5)])
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(false)
    expect(state().attackViz('a1').targets[0]?.losFinal).toBe(false)
    useMatchStore.setState(s => ({ tokens: s.tokens.map(t => t.uid === 'a1' ? { ...t, pos: { x: 5, y: 5 } } : t.uid === 'b1' ? { ...t, pos: { x: 8, y: 5 } } : t) }))
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(false)
    useMatchStore.setState(s => ({ tokens: s.tokens.map(t => t.uid === 'a1' ? { ...t, pos: { x: 8, y: 8 } } : t.uid === 'b1' ? { ...t, pos: { x: 11, y: 8 } } : t) }))
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(true)
    expect(state().attackViz('a1').targets[0]?.shootable).toBe(true)
  })

  it('废墟墙角部分遮挡底座时仍可见，但目标获得重型掩护', () => {
    onMap([token('a1', 'a', 5, 9.5), token('b1', 'b', 8, 8.8, 'CONCEAL')])
    const target = state().attackViz('a1').targets[0]
    expect(target?.losFinal).toBe(true)
    expect(target?.cover).toBe(true)
    expect(target?.shootable).toBe(false)
  })

  it('I 轻型碎石给掩护：交战目标可射击，隐匿目标不可射击', () => {
    onMap([token('a1', 'a', 5, 11), token('b1', 'b', 12.5, 11)])
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(true)
    expect(state().attackViz('a1').targets[0]).toMatchObject({ cover: true, shootable: true })
    state().resolveAttack({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT', atkNats: [4, 4, 1, 1], defNats: [1, 1] })
    const coverDamage = state().lastShot?.woundsDealt ?? 0
    state().undoPending()
    useMatchStore.setState({ mapPack: { ...volkus, terrain: volkus.terrain.filter(t => t.id !== 'I-light') } })
    state().resolveAttack({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT', atkNats: [4, 4, 1, 1], defNats: [1, 1, 1] })
    expect(coverDamage).toBeLessThan(state().lastShot?.woundsDealt ?? 0)
    state().undoPending()
    useMatchStore.setState({ mapPack: volkus })
    useMatchStore.setState(s => ({ tokens: s.tokens.map(t => t.uid === 'b1' ? { ...t, order: 'CONCEAL' } : t) }))
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(false)
    expect(state().attackViz('a1').targets[0]).toMatchObject({ cover: true, shootable: false })
  })

  it('掩护与近距离例外按底座边缘量距，而非圆心', () => {
    onMap([token('a1', 'a', 5, 11), token('b1', 'b', 13.3, 11, 'CONCEAL')])
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(false)
    useMatchStore.setState(s => ({ tokens: s.tokens.map(t => t.uid === 'a1' ? { ...t, pos: { x: 9.5, y: 11 } } : t.uid === 'b1' ? { ...t, pos: { x: 12.5, y: 11 } } : t) }))
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(true)
  })

  it('G 重型碎石遮蔽目标：仍可射击，但丢弃一枚成功且关键命中降为普通', () => {
    onMap([token('a1', 'a', 11, 13.5), token('b1', 'b', 19, 13.5)])
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(true)
    expect(state().attackViz('a1').targets.find(t => t.uid === 'b1')).toMatchObject({ obscured: true, shootable: true })
    state().resolveAttack({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT', atkNats: [6, 6, 6, 6], defNats: [1, 1, 1] })
    const obscuredDamage = state().lastShot?.woundsDealt ?? 0
    state().undoPending()
    useMatchStore.setState({ mapPack: { ...volkus, terrain: volkus.terrain.filter(t => t.id !== 'G-heavy') } })
    state().resolveAttack({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT', atkNats: [6, 6, 6, 6], defNats: [1, 1, 1] })
    expect(obscuredDamage).toBeGreaterThan(0)
    expect(obscuredDamage).toBeLessThan(state().lastShot?.woundsDealt ?? 0)
  })

  it('H 重型碎石保护隐匿目标，高点也不能直接将其作为目标', () => {
    onMap([token('a1', 'a', 15, 11.5), token('b1', 'b', 22.5, 11.5, 'CONCEAL')])
    useMatchStore.setState({ rulesMode: 'full' })
    useMatchStore.setState(s => ({ tokens: s.tokens.map(t => t.uid === 'a1' ? { ...t, height: 3 } : t) }))
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(false)
    expect(state().attackViz('a1').targets.find(t => t.uid === 'b1')?.shootable).toBe(false)
  })

  it('目标与己方另一特工处于控制范围时，禁止从远处射击该目标', () => {
    onMap([token('a1', 'a', 5, 11), token('a2', 'a', 14.2, 11), token('b1', 'b', 12.5, 11)])
    expect(state().checkAttackLegality({ attackerUid: 'a1', targetUid: 'b1', kind: 'SHOOT' }).ok).toBe(false)
    expect(state().attackViz('a1').targets.find(t => t.uid === 'b1')?.shootable).toBe(false)
  })
})
