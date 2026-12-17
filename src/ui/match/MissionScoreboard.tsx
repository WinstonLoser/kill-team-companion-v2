import { useState } from 'react'
import { SCORE_CATEGORIES } from '../../data/approvedOps2026'
import { useMatchStore } from '../../state/matchStore'

export function MissionScoreboard({ result = false }: { result?: boolean }) {
  const mission = useMatchStore(s => s.mission)
  const scores = useMatchStore(s => s.missionScores)
  const canScore = useMatchStore(s => (s.phase === 'play' || s.phase === 'ended') && !s.lastShot && !s.turn.activeOpId)
  const record = useMatchStore(s => s.recordMissionScore)
  const activeId = useMatchStore(s => s.phase === 'play' && !s.lastShot ? s.turn.activeOpId : null)
  if (!mission) return null
  return <details className="mission-scoreboard" open={result || undefined}>
    <summary>{mission.critOp} · {result ? '任务得分' : '按卡面手动记分'}</summary>
    <p>A 方 Tac Op：{mission.tacOps.a.name} · B 方 Tac Op：{mission.tacOps.b.name}</p>
    {activeId && !result && <ManualMissionAction key={activeId} uid={activeId} />}
    <table>
      <thead><tr><th scope="col">得分项目</th><th scope="col">A 方</th><th scope="col">B 方</th></tr></thead>
      <tbody>{SCORE_CATEGORIES.map(category => <tr key={category.id}>
        <th scope="row">{category.label}</th>
        {(['a', 'b'] as const).map(side => <td key={side}>
          <button type="button" disabled={!canScore || scores[side][category.id] === 0} aria-label={`${side.toUpperCase()} 方 ${category.label} 减 1 分`} onClick={() => record(side, category.id, -1)}>−</button>
          <strong>{scores[side][category.id]}</strong>
          <button type="button" disabled={!canScore} aria-label={`${side.toUpperCase()} 方 ${category.label} 加 1 分`} onClick={() => record(side, category.id, 1)}>+</button>
        </td>)}
      </tr>)}</tbody>
    </table>
    <p className="muted">{result ? '导出前可按卡面补登终局得分，结果会随总分更新。' : '请在结束激活后按双方确认的卡面分数登记。'}</p>
  </details>
}

function ManualMissionAction({ uid }: { uid: string }) {
  const remaining = useMatchStore(s => Math.max(0, s.effectiveAplOf(uid) - (s.turn.operatives[uid]?.apUsed ?? 0)))
  const record = useMatchStore(s => s.recordMissionAction)
  const [name, setName] = useState('')
  const [cost, setCost] = useState('1')
  const [error, setError] = useState('')
  return <form className="manual-mission-action" onSubmit={event => {
    event.preventDefault()
    if (cost !== '' && record(uid, name, Number(cost))) { setName(''); setError(''); return }
    setError('无法登记，请检查当前特工与剩余 AP。')
  }}>
    <label>卡面任务动作 <input value={name} onChange={event => setName(event.target.value)} maxLength={100} required /></label>
    <label>AP <input type="number" min={0} max={remaining} value={cost} onChange={event => setCost(event.target.value)} required /></label>
    <button type="submit" disabled={!name.trim() || cost === '' || Number(cost) > remaining}>登记动作</button>
    {error && <small role="status">{error}</small>}
  </form>
}
