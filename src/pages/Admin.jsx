import { useCallback, useEffect, useMemo, useState } from 'react'
import { callFunction, callRpc, fetchAllInterviews, fetchInterview, supabase } from '../lib/supabase.js'
import {
  TOPICS, clock, hashCounts, istDate, istTime, matches, qualityFlags, recordedAt, surveyorStats, toCsv, topicsOf,
} from '../lib/quality.js'
import { loadQuestions } from '../lib/questions.js'
import Overview from '../components/Overview.jsx'
import QuestionEditor from '../components/QuestionEditor.jsx'
import Brand from '../components/Brand.jsx'
import InterviewCard from '../components/InterviewCard.jsx'
import AiPanel from '../components/AiPanel.jsx'

const NO_FILTERS = { district: '', mandal: '', village: '', surveyor: '', quality: '', topic: '', from: '', to: '' }
const SHOW = 50
const options = (rows, key) => [...new Set(rows.map((r) => r[key]))].filter(Boolean).sort()

export default function Admin({ userId, account }) {
  const [rows, setRows] = useState(null)
  const [people, setPeople] = useState([])
  const [filters, setFilters] = useState(NO_FILTERS)
  const [tab, setTab] = useState('overview')
  const [search, setSearch] = useState('')
  // null: this Supabase project does not have the questions and issues add-on
  const [questions, setQuestions] = useState(null)
  const [shown, setShown] = useState(SHOW)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')

  const load = useCallback(async () => {
    try {
      const [interviews, roles, list] = await Promise.all([
        fetchAllInterviews(),
        supabase.from('user_roles').select('user_id, full_name, role').order('full_name'),
        loadQuestions(),
      ])
      if (roles.error) throw roles.error
      setRows(interviews)
      setPeople(roles.data)
      setQuestions(list)
      setError('')
    } catch (e) {
      setError(`Could not load the data: ${e.message}`)
    }
  }, [])
  useEffect(() => { load() }, [load])

  const reload = async (id) => {
    try {
      const fresh = await fetchInterview(id)
      setRows((list) => list.map((i) => (i.id === id ? fresh : i)))
    } catch (e) {
      setError(`Could not refresh that interview: ${e.message}`)
    }
  }

  const all = rows ?? []
  const names = useMemo(() => new Map(people.map((p) => [p.user_id, p.full_name || 'Unnamed'])), [people])
  const hashes = useMemo(() => hashCounts(all), [rows])
  const filtered = useMemo(() => all.filter((i) => {
    const day = istDate(recordedAt(i))
    return (!filters.district || i.district === filters.district)
      && (!filters.mandal || i.mandal === filters.mandal)
      && (!filters.village || i.village === filters.village)
      && (!filters.surveyor || i.surveyor_id === filters.surveyor)
      && (!filters.from || day >= filters.from)
      && (!filters.to || day <= filters.to)
      && (!filters.topic || topicsOf(i).includes(filters.topic))
      && (!filters.quality || (filters.quality === 'duplicate' ? hashes.get(i.audio_hash) > 1
        : (filters.quality === 'review') === (qualityFlags(i).length > 0)))
      && (!search.trim() || matches(i, names.get(i.surveyor_id), search.trim()))
  }), [rows, filters, search, names, hashes])

  const change = (patch) => { setFilters((f) => ({ ...f, ...patch })); setShown(SHOW) }
  const inDistrict = all.filter((i) => !filters.district || i.district === filters.district)
  const inMandal = inDistrict.filter((i) => !filters.mandal || i.mandal === filters.mandal)
  const pending = all.filter((i) => !i.audio_hash)
  const extended = questions !== null
  const open = (patch) => { change(patch); setTab('interviews') }

  function downloadCsv() {
    const csv = toCsv([
      ['S.No', 'Interview ID', 'Assembly constituency', 'Mandal', 'Village', 'Surveyor', 'Recorded (IST)', 'Duration (sec)',
        'GPS accuracy (m)', 'Quality flags', 'Test interview', 'Transcript', 'Duplicate check', 'Issues'],
      ...filtered.map((i, n) => [
        n + 1, i.id, i.district, i.mandal, i.village, names.get(i.surveyor_id) ?? 'Unknown', istTime(recordedAt(i)),
        i.duration_seconds, i.gps_accuracy ?? 'Unavailable', qualityFlags(i).join('; ') || 'None',
        i.is_test_record ? 'Yes' : 'No', i.transcript_verified ? 'Verified' : 'Not verified',
        !i.audio_hash ? 'Pending' : hashes.get(i.audio_hash) > 1 ? 'Possible duplicate' : 'No duplicate',
        topicsOf(i).map((t) => TOPICS[t]).join('; '),
      ]),
    ])
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    link.download = `fieldpulse-${istDate(Date.now())}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  async function checkPending() {
    let failed = 0
    for (const [n, i] of pending.entries()) {
      setProgress(`Checking ${n + 1} of ${pending.length}…`)
      await callFunction('check-duplicate-audio', { interview_id: i.id }).catch(() => { failed++ })
    }
    setProgress(failed ? `${failed} recording(s) could not be checked.` : 'All recordings checked.')
    load()
  }

  async function setRole(person, role) {
    try {
      await callRpc('set_user_role', { p_user_id: person.user_id, p_role: role })
      await load()
    } catch (e) {
      setError(e.message)
    }
  }

  const select = (key, label, list, reset = {}) => (
    <label>{label}
      <select value={filters[key]} onChange={(e) => change({ [key]: e.target.value, ...reset })}>
        <option value="">All</option>
        {list.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </label>
  )
  const same = (list) => list.map((v) => [v, v])
  const surveyors = people.filter((p) => p.role === 'surveyor' || all.some((i) => i.surveyor_id === p.user_id))
  const awaiting = people.filter((p) => p.role === 'pending').length
  const count = (test) => filtered.filter(test).length
  const todo = [
    { label: 'with quality warnings', count: count((i) => qualityFlags(i).length > 0), onClick: () => open({ quality: 'review' }) },
    { label: 'sharing the same audio', count: count((i) => hashes.get(i.audio_hash) > 1), onClick: () => open({ quality: 'duplicate' }) },
    { label: 'waiting for account approval', count: awaiting, onClick: () => setTab('people') },
  ]

  const active = Object.values(filters).filter(Boolean).length
  const pages = [
    ['overview', 'Overview'], ['interviews', 'Interviews'], ['surveyors', 'Surveyors'], ['ai', 'Ask AI'],
    ...(extended ? [['questions', 'Questions']] : []), ['people', 'People'],
  ]
  const isList = tab === 'overview' || tab === 'interviews' || tab === 'surveyors'

  return (
    <div className="desk">
      <aside>
        <Brand />
        <nav>
          {pages.map(([id, text]) => (
            <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
              {text}{id === 'people' && awaiting > 0 && <b className="count" title="Waiting for approval">{awaiting}</b>}
            </button>
          ))}
        </nav>
        <div className="account">{account}</div>
      </aside>

      <main>
        <header className="row between">
          <h1>{pages.find(([id]) => id === tab)?.[1]}</h1>
          <div className="row">
            <button className="link" onClick={load}>Refresh</button>
            {isList && <button className="quiet" onClick={downloadCsv} disabled={!filtered.length}>Download CSV</button>}
          </div>
        </header>
        {error && <p className="note bad" role="alert">{error}</p>}

        {(isList || tab === 'ai') && (
          <div className="finder">
            <div className="row">
              {isList && <input type="search" className="grow" aria-label="Search" value={search} placeholder="Search village, surveyor or transcript"
                onChange={(e) => { setSearch(e.target.value); setShown(SHOW) }} />}
              <button className="quiet" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
                {isList ? 'Filters' : 'Choose places'}{active > 0 && ` (${active})`}
              </button>
              {(active > 0 || search) && <button className="link" onClick={() => { change(NO_FILTERS); setSearch('') }}>Clear</button>}
            </div>
            {filtersOpen && (
              <div className="filters">
                {select('district', 'Assembly constituency', same(options(all, 'district')), { mandal: '', village: '' })}
                {select('mandal', 'Mandal', same(options(inDistrict, 'mandal')), { village: '' })}
                {select('village', 'Village', same(options(inMandal, 'village')))}
                {isList && <>
                  {select('surveyor', 'Surveyor', surveyors.map((p) => [p.user_id, names.get(p.user_id)]))}
                  {select('quality', 'Quality', [['review', 'Has warnings'], ['clear', 'No warnings'], ['duplicate', 'Same audio']])}
                  {extended && select('topic', 'Issue', Object.entries(TOPICS))}
                  <label>From<input type="date" value={filters.from} onChange={(e) => change({ from: e.target.value })} /></label>
                  <label>To<input type="date" value={filters.to} onChange={(e) => change({ to: e.target.value })} /></label>
                </>}
              </div>
            )}
          </div>
        )}

        {!rows && !error && <p>Loading interviews…</p>}

        {rows && tab === 'overview' && <Overview interviews={filtered} extended={extended} todo={todo} onFilter={open} />}
        {rows && extended && tab === 'questions' && <QuestionEditor questions={questions} onSaved={load} />}

        {rows && tab === 'interviews' && <>
          {(pending.length > 0 || progress) && (
            <div className="row note">
              <span>{progress || `${pending.length} recording(s) not yet checked for duplicates.`}</span>
              {pending.length > 0 && !progress.startsWith('Checking') &&
                <button className="link" onClick={checkPending}>Check now</button>}
            </div>
          )}
          <div className="interviews">
            <div className="ivhead" aria-hidden="true"><span>Place</span><span>Surveyor</span><span>Recorded</span><span>Length</span><span>Status</span></div>
            {filtered.slice(0, shown).map((i) => (
              <InterviewCard key={i.id} interview={i} extended={extended} surveyor={names.get(i.surveyor_id) ?? 'Unknown'}
                copies={(hashes.get(i.audio_hash) ?? 1) - 1} onChange={() => reload(i.id)} />
            ))}
          </div>
          {!filtered.length && <p className="muted">No interviews match. Clear the filters to see all {all.length}.</p>}
          {filtered.length > shown &&
            <button className="quiet" onClick={() => setShown(shown + SHOW)}>Show more ({filtered.length - shown} left)</button>}
        </>}

        {rows && tab === 'surveyors' && (
          <div className="scroll">
            <table>
              <thead><tr>
                <th>Surveyor</th><th>Total</th><th>Today</th><th>Villages</th><th>Average length</th><th>Under 1 min</th>
                <th>Weak or no GPS</th><th>With warnings</th><th>Last upload (IST)</th>
              </tr></thead>
              <tbody>{surveyors.map((p) => {
                const s = surveyorStats(filtered.filter((i) => i.surveyor_id === p.user_id))
                return (
                  <tr key={p.user_id}>
                    <th scope="row">{names.get(p.user_id)}</th><td>{s.total}</td><td>{s.today}</td><td>{s.villages}</td>
                    <td>{clock(s.average)}</td><td>{s.short}</td><td>{s.gps.poor + s.gps.missing}</td>
                    <td>{s.review}{s.total > 0 && ` (${100 - s.clearRate}%)`}</td><td>{s.last ? istTime(s.last) : 'None yet'}</td>
                  </tr>
                )
              })}</tbody>
            </table>
            {!surveyors.length && <p className="muted">No surveyors yet. Approve them under People.</p>}
          </div>
        )}

        {rows && tab === 'ai' && (
          <AiPanel key={`${filters.district}/${filters.mandal}/${filters.village}`} filters={{
            district: filters.district, mandal: filters.mandal, village: filters.village,
          }} />
        )}

        {rows && tab === 'people' && <>
          <p className="muted">People appear here after they first log in. Surveyors can record. Admins can see everything.</p>
          <ul className="people">
            {people.map((p) => (
              <li className="row between" key={p.user_id}>
                <span>{names.get(p.user_id)}{p.user_id === userId && ' (you)'}{p.role === 'pending' && <span className="mark warn">Waiting</span>}</span>
                <select aria-label={`Role for ${names.get(p.user_id)}`} value={p.role} disabled={p.user_id === userId}
                  onChange={(e) => {
                    if (e.target.value !== 'admin' || confirm(`Give ${names.get(p.user_id)} access to every interview?`)) {
                      setRole(p, e.target.value)
                    }
                  }}>
                  <option value="pending">No access</option>
                  <option value="surveyor">Surveyor</option>
                  <option value="admin">Admin</option>
                </select>
              </li>
            ))}
          </ul>
        </>}
      </main>
    </div>
  )
}
