import { TOPICS, clock, issueCounts, perDay, place } from '../lib/quality.js'

const shortDay = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })

function Bars({ rows }) {
  const max = Math.max(...rows.map((r) => r.value))
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.key}>
          <button className="barname" onClick={r.onClick}>{r.label}</button>
          <span className="track"><span style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <span className="barvalue"><b>{r.value}</b> <span className="muted small">{r.note}</span></span>
        </li>
      ))}
    </ul>
  )
}

export default function Overview({ interviews, extended, todo, onFilter }) {
  const seconds = interviews.reduce((sum, i) => sum + i.duration_seconds, 0)
  const days = perDay(interviews)
  const peak = Math.max(1, ...days.map((d) => d.count))
  const issues = issueCounts(interviews)
  const analysed = interviews.filter((i) => i.analysis).length
  const villages = Object.values(Object.groupBy(interviews, place))
    .sort((a, b) => b.length - a.length)

  const hours = seconds / 3600
  const length = hours >= 1 ? `${hours.toFixed(1)} hours` : `${Math.round(seconds / 60)} minutes`
  const surveyors = new Set(interviews.map((i) => i.surveyor_id)).size
  const n = (count, word) => `${count.toLocaleString('en-IN')} ${word}${count === 1 ? '' : 's'}`
  const open = todo.filter((x) => x.count > 0)

  return (
    <>
      <p className="headline">
        <b>{n(interviews.length, 'interview')}</b> in {n(villages.length, 'village')}, recorded
        by {n(surveyors, 'surveyor')}. Total length: {length}.
      </p>

      {open.length > 0 && (
        <section>
          <h2>To do</h2>
          <ul className="todo">
            {open.map((x) => <li key={x.label}><button onClick={x.onClick}><b className="num">{x.count}</b>{x.label}</button></li>)}
          </ul>
        </section>
      )}

      <div className="columns">
        <section>
          <h2>What people raised</h2>
          {!extended ? <p className="muted">Issue counts need the database add-on. See the README.</p>
            : issues.length ? <>
              <p className="muted small">
                From {analysed} of {interviews.length} interviews, those with a verified transcript read by AI. Practice interviews only.
              </p>
              <Bars rows={issues.map((x) => ({
                key: x.topic, label: TOPICS[x.topic] ?? x.topic, value: x.count,
                note: `in ${x.villages} village(s)${x.urgent ? `, ${x.urgent} urgent` : ''}`,
                onClick: () => onFilter({ topic: x.topic }),
              }))} />
            </> : <p className="muted">Nothing yet. Issues appear once a practice interview is transcribed and verified.</p>}
        </section>

        <section>
          <h2>Interviews by village</h2>
          {villages.length ? <Bars rows={villages.slice(0, 10).map((v) => ({
            key: place(v[0]), label: v[0].village, value: v.length, note: v[0].mandal,
            onClick: () => onFilter({ district: v[0].district, mandal: v[0].mandal, village: v[0].village }),
          }))} /> : <p className="muted">No interviews match these filters.</p>}
          {villages.length > 10 && <p className="muted small">And {villages.length - 10} more village(s).</p>}
        </section>
      </div>

      <section>
        <h2>Interviews per day, last 14 days</h2>
        <div className="days" role="img" aria-label={days.map((d) => `${shortDay(d.day)}: ${d.count}`).join(', ')}>
          {days.map((d, n) => (
            <div key={d.day} tabIndex={0} data-tip={`${shortDay(d.day)}: ${d.count}`}>
              <span className="daycount">{d.count > 0 && (d.count === peak || n === days.length - 1) ? d.count : ''}</span>
              <span className="daybar" style={{ height: `${(d.count / peak) * 110}px` }} />
              <span className="dayname">{n % 3 === 1 ? shortDay(d.day) : ''}</span>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
