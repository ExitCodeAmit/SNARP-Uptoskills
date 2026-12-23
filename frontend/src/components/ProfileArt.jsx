const hash = (text) => {
  let value = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    value ^= text.charCodeAt(i)
    value = Math.imul(value, 16777619)
  }
  return value >>> 0
}

const random = (seed) => {
  let state = seed || 1
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function ResearchMap({ seed, hubs: hubCount = 3 }) {
  const next = random(hash(String(seed)))
  const count = 15 + Math.floor(next() * 7)
  const nodes = []
  while (nodes.length < count) {
    const x = 600 - Math.pow(next(), 1.35) * 520
    const y = 24 + next() * 212
    if (x > 470 && y < 56) continue
    nodes.push({ index: nodes.length, x, y, r: 1.4 + next() * 2.2 })
  }
  const hubs = [...nodes].sort((a, b) => b.x - a.x).filter((_, index) => index % 4 === 1).slice(0, Math.min(5, Math.max(2, hubCount)))
  hubs.forEach((node) => { node.hub = true; node.r = 4 })
  const edges = []
  const seen = new Set()
  nodes.forEach((node) => {
    nodes.filter((other) => other !== node)
      .map((other) => ({ other, d: Math.hypot(other.x - node.x, other.y - node.y) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 2)
      .forEach(({ other }) => {
        const key = [node.index, other.index].sort((a, b) => a - b).join('-')
        if (!seen.has(key)) { seen.add(key); edges.push([node, other]) }
      })
  })
  return (
    <svg className="pv-map" viewBox="0 0 600 260" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      <g className="pv-map-edges">
        {edges.map(([a, b], index) => <line key={index} x1={a.x} y1={a.y} x2={b.x} y2={b.y} pathLength="1" style={{ animationDelay: `${0.2 + index * 0.025}s` }} />)}
      </g>
      {nodes.map((node) => node.hub
        ? <g key={node.index} className="pv-map-hub" style={{ animationDelay: `${node.index * 0.3}s` }}><circle cx={node.x} cy={node.y} r="11" className="pv-map-halo" /><circle cx={node.x} cy={node.y} r={node.r} /></g>
        : <circle key={node.index} className="pv-map-node" cx={node.x} cy={node.y} r={node.r} />)}
    </svg>
  )
}

const WEEKS = 17
const DAY = 86400000
const level = (count) => (count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : count <= 4 ? 3 : 4)

export function ActivityGrid({ activity = {} }) {
  const today = new Date()
  const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  const start = end - ((WEEKS - 1) * 7 + new Date(end).getUTCDay()) * DAY
  const days = []
  for (let time = start; time <= end; time += DAY) {
    const key = new Date(time).toISOString().slice(0, 10)
    days.push({ key, time, count: activity[key] ?? 0 })
  }
  const total = days.reduce((sum, day) => sum + day.count, 0)
  const active = days.filter((day) => day.count > 0).length
  let streak = 0
  for (let i = days.length - 1; i >= 0 && days[i].count > 0; i -= 1) streak += 1
  const label = (day) => `${day.count} ${day.count === 1 ? 'update' : 'updates'} on ${new Date(day.time).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })}`
  return (
    <div className="pv-heat">
      <div className="pv-heat-grid" role="img" aria-label={`${total} posts and papers in the last ${WEEKS} weeks`}>
        {days.map((day) => <i key={day.key} className={`pv-heat-l${level(day.count)}`} title={label(day)} />)}
      </div>
      <div className="pv-heat-foot">
        <span><strong>{total}</strong> in {WEEKS} weeks</span>
        <span>{streak > 1 ? <><strong>{streak}</strong> day streak</> : <><strong>{active}</strong> active {active === 1 ? 'day' : 'days'}</>}</span>
        <span className="pv-heat-scale" aria-hidden="true">{[0, 1, 2, 3, 4].map((n) => <i key={n} className={`pv-heat-l${n}`} />)}</span>
      </div>
    </div>
  )
}
