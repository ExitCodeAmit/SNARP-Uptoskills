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
