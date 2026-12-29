// Researcher matching: find people who share your research interests and start working together.
// Main column: requests waiting for you, then suggested researchers (search + filter).
// Side column: your interests, availability and profile strength, then your collaborators and sent requests.
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Buildings, ChatCircle, Check, Flask, MagnifyingGlass, PencilSimple,
  Plus, Sparkle, UserCirclePlus, UsersThree, X,
} from '@phosphor-icons/react'
import { api } from './api'
import { Avatar, PageHeader } from './components/ui'
import { Overlay } from './components/Overlay'
import { ROLE_LABEL } from './format'
import './ResearcherMatching.css'

const SUGGESTED_INTERESTS = [
  'IoT', 'VLSI', 'Embedded Systems', 'AI/ML', 'Web Development', 'Machine Learning',
  'Data Science', 'Computer Networks', 'Cybersecurity', 'Robotics',
]

const EMPTY_PROFILE = {
  bio: '',
  institution: '',
  research_domain: '',
  skills: [],
  projects: '',
  publications: '',
  availability: 'open',
}

const AVAILABILITY = [
  { value: 'open', label: 'Open', long: 'Open to collaborate', tag: 'tag-success' },
  { value: 'busy', label: 'Busy', long: 'Busy right now', tag: 'tag-pending' },
  { value: 'unavailable', label: 'Away', long: 'Not available', tag: '' },
]
const availabilityOf = (value) => AVAILABILITY.find((a) => a.value === value) ?? AVAILABILITY[0]

// Fields that make a profile useful to other researchers, used for the "profile strength" meter.
const PROFILE_FIELDS = [
  ['bio', 'a short bio'],
  ['institution', 'your institution'],
  ['research_domain', 'your research domain'],
  ['skills', 'skills'],
  ['projects', 'projects'],
  ['publications', 'publications'],
]
const filled = (value) => (Array.isArray(value) ? value.length > 0 : Boolean(String(value ?? '').trim()))

// Interests are stored in lower case; show them nicely (known names keep their usual spelling).
const ACRONYMS = { iot: 'IoT', ai: 'AI', ml: 'ML', vlsi: 'VLSI', nlp: 'NLP', ui: 'UI', ux: 'UX', ar: 'AR', vr: 'VR', gis: 'GIS' }
const KNOWN = Object.fromEntries(SUGGESTED_INTERESTS.map((item) => [item.toLowerCase(), item]))
const titleCase = (text) => KNOWN[String(text).toLowerCase()]
  ?? String(text).replace(/\p{L}[\p{L}\p{N}]*/gu, (word) => ACRONYMS[word.toLowerCase()] ?? word[0].toUpperCase() + word.slice(1))

export default function ResearcherMatching() {
  const navigate = useNavigate()
  const [currentUserId, setCurrentUserId] = useState(null)
  const [interests, setInterests] = useState([])
  const [interestInput, setInterestInput] = useState('')
  const [matches, setMatches] = useState([])
  const [requests, setRequests] = useState([])
  const [profile, setProfile] = useState(EMPTY_PROFILE)
  const [savedProfile, setSavedProfile] = useState(EMPTY_PROFILE)
  const [skillsInput, setSkillsInput] = useState('')

  const [query, setQuery] = useState('')
  const [openOnly, setOpenOnly] = useState(false)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState('')

  // AI Smart Fill states
  const [smartFilling, setSmartFilling] = useState(false)
  const [smartFillError, setSmartFillError] = useState('')

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const [selectedProfile, setSelectedProfile] = useState(null)
  const [profileLoading, setProfileLoading] = useState(false)

  async function loadData() {
    try {
      setError('')
      const [userData, interestsData, matchesData, requestsData, profileData] = await Promise.all([
        api('/auth/me'),
        api('/researchers/interests'),
        api('/researchers/matches'),
        api('/collaborations'),
        api('/researchers/profile'),
      ])
      setCurrentUserId(userData.id)
      setInterests(Array.isArray(interestsData) ? interestsData : interestsData.interests || [])
      setMatches(Array.isArray(matchesData) ? matchesData : matchesData.matches || [])
      setRequests(Array.isArray(requestsData) ? requestsData : requestsData.requests || [])
      const saved = profileData.profile || profileData || EMPTY_PROFILE
      const next = { ...EMPTY_PROFILE, ...saved, skills: Array.isArray(saved.skills) ? saved.skills : [] }
      setProfile(next)
      setSavedProfile(next)
      setSkillsInput(next.skills.join(', '))
    } catch (err) {
      setError(err.message || 'Failed to load researcher data')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => loadData(), 0)
    return () => clearTimeout(timer)
  }, [])

  const me = Number(currentUserId)
  const incoming = requests.filter((r) => Number(r.receiver_id) === me && r.status === 'pending')
  const sent = requests.filter((r) => Number(r.sender_id) === me && r.status === 'pending')
  const collaborators = requests
    .filter((r) => r.status === 'accepted')
    .map((r) => (Number(r.sender_id) === me
      ? { requestId: r.id, id: r.receiver_id, name: r.receiver_name, avatar: r.receiver_avatar_url }
      : { requestId: r.id, id: r.sender_id, name: r.sender_name, avatar: r.sender_avatar_url }))

  // How this user relates to someone: none, sent, received, connected.
  const relationTo = (id) => {
    const other = Number(id)
    const between = requests.filter((r) => (Number(r.sender_id) === me && Number(r.receiver_id) === other) || (Number(r.sender_id) === other && Number(r.receiver_id) === me))
    if (between.some((r) => r.status === 'accepted')) return { state: 'connected' }
    const received = between.find((r) => Number(r.sender_id) === other && r.status === 'pending')
    if (received) return { state: 'received', request: received }
    const mine = between.find((r) => Number(r.sender_id) === me && r.status === 'pending')
    if (mine) return { state: 'sent', request: mine }
    if (between.some((r) => Number(r.sender_id) === me && r.status === 'rejected')) return { state: 'declined' }
    return { state: 'none' }
  }

  const visibleMatches = useMemo(() => {
    const q = query.trim().toLowerCase()
    return matches.filter((r) => {
      if (openOnly && (r.availability || 'open') !== 'open') return false
      if (!q) return true
      return [r.name, r.institution, r.research_domain, ...(r.shared_interests || []), ...(r.skills || [])]
        .some((value) => String(value ?? '').toLowerCase().includes(q))
    })
  }, [matches, query, openOnly])

  const missing = PROFILE_FIELDS.filter(([key]) => !filled(savedProfile[key]))
  const strength = Math.round(((PROFILE_FIELDS.length - missing.length) / PROFILE_FIELDS.length) * 100)
  const suggestions = SUGGESTED_INTERESTS.filter((item) => !interests.some((i) => i.toLowerCase() === item.toLowerCase()))

  const run = async (key, work, success) => {
    setBusy(key)
    setError('')
    setMessage('')
    try {
      await work()
      if (success) setMessage(success)
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.')
    } finally {
      setBusy('')
    }
  }

  const saveInterests = (list, success) => run('interests', async () => {
    const data = await api('/researchers/interests', { method: 'PUT', body: { interests: list } })
    setInterests(data.interests || list)
    setInterestInput('')
    setMatches(await api('/researchers/matches'))
  }, success)

  const addInterest = (value) => {
    const item = String(value ?? interestInput).trim()
    if (!item || interests.some((i) => i.toLowerCase() === item.toLowerCase())) return setInterestInput('')
    saveInterests([...interests, item], `Added “${item}”. Your suggestions are updated.`)
  }

  const removeInterest = (item) => saveInterests(interests.filter((i) => i !== item))

  const saveProfileData = async (next) => {
    const saved = await api('/researchers/profile', { method: 'PUT', body: next })
    const clean = { ...EMPTY_PROFILE, ...(saved.profile || saved), skills: next.skills }
    setProfile(clean)
    setSavedProfile(clean)
    setSkillsInput(next.skills.join(', '))
  }

  const setAvailability = (availability) => {
    if (availability === savedProfile.availability) return
    run('availability', () => saveProfileData({ ...savedProfile, availability }), `Status set to “${availabilityOf(availability).long}”.`)
  }

  const saveProfile = (event) => {
    event.preventDefault()
    const skills = skillsInput.split(',').map((s) => s.trim()).filter(Boolean)
    run('profile', async () => {
      await saveProfileData({ ...profile, skills })
      setEditing(false)
    }, 'Profile saved.')
  }

  const openEditor = () => {
    setProfile(savedProfile)
    setSkillsInput(savedProfile.skills.join(', '))
    setSmartFillError('')
    setEditing(true)
  }

  // AI Smart Fill: analyse the user's papers and fill the form (they review before saving).
  async function handleSmartFill() {
    try {
      setSmartFilling(true)
      setSmartFillError('')
      const data = await api('/researchers/profile/smart-fill', { method: 'POST', body: {} })
      const s = data.suggestions
      if (!s || typeof s !== 'object') throw new Error('Invalid suggestions received from AI')
      const skills = Array.isArray(s.skills)
        ? s.skills
        : typeof s.skills === 'string' ? s.skills.split(',').map((x) => x.trim()).filter(Boolean) : []
      setProfile((p) => ({
        ...p,
        bio: s.bio || p.bio,
        institution: s.institution || p.institution,
        research_domain: s.research_domain || p.research_domain,
        projects: s.projects || p.projects,
        publications: s.publications || p.publications,
      }))
      if (skills.length) setSkillsInput(skills.join(', '))
      setSmartFillError('')
      setMessage(`Filled in from ${data.paperCount} of your papers. Check it, then save.`)
    } catch (err) {
      setSmartFillError(err.message || 'Unable to generate AI suggestions')
    } finally {
      setSmartFilling(false)
    }
  }

  async function viewProfile(researcherId) {
    try {
      setProfileLoading(true)
      setSelectedProfile(null)
      const data = await api(`/researchers/${researcherId}/profile`)
      setSelectedProfile(data.profile || data)
    } catch (err) {
      setError(err.message || 'Could not load researcher profile')
    } finally {
      setProfileLoading(false)
    }
  }

  const sendRequest = (person) => run(`send-${person.id}`, async () => {
    await api('/collaborations', { method: 'POST', body: { receiverId: person.id } })
    setRequests(await api('/collaborations'))
  }, `Request sent to ${person.name}.`)

  const withdraw = (request, name) => run(`withdraw-${request.id}`, async () => {
    await api(`/collaborations/${request.id}`, { method: 'DELETE' })
    setRequests(await api('/collaborations'))
  }, `Request to ${name} withdrawn.`)

  const respond = (request, status) => run(`respond-${request.id}`, async () => {
    await api(`/collaborations/${request.id}`, { method: 'PATCH', body: { status } })
    setRequests(await api('/collaborations'))
  }, status === 'accepted' ? `You're now collaborating with ${request.sender_name}.` : 'Request declined.')

  // Reuses Messages: open (or start) a conversation with this person.
  const messagePerson = (id) => run(`message-${id}`, async () => {
    const convo = await api('/messages/conversations', { method: 'POST', body: { userId: Number(id) } })
    navigate(`/messages?conversation=${convo.id}`)
  })

  // The buttons for one person, depending on where things stand with them.
  const actionsFor = (person) => {
    const rel = relationTo(person.id)
    const size = 'btn-sm'
    if (rel.state === 'connected') {
      return (
        <button type="button" className={`btn btn-primary ${size}`} onClick={() => messagePerson(person.id)} disabled={busy === `message-${person.id}`}>
          <ChatCircle size={16} /> Message
        </button>
      )
    }
    if (rel.state === 'received') {
      return (
        <>
          <button type="button" className={`btn btn-primary ${size}`} onClick={() => respond(rel.request, 'accepted')} disabled={busy === `respond-${rel.request.id}`}><Check size={16} weight="bold" /> Accept</button>
          <button type="button" className={`btn btn-secondary ${size}`} onClick={() => respond(rel.request, 'rejected')} disabled={busy === `respond-${rel.request.id}`}>Decline</button>
        </>
      )
    }
    if (rel.state === 'sent') {
      return (
        <button type="button" className={`btn btn-secondary ${size}`} onClick={() => withdraw(rel.request, person.name)} disabled={busy === `withdraw-${rel.request.id}`} title="Withdraw your request">
          <X size={16} /> Withdraw request
        </button>
      )
    }
    if (rel.state === 'declined') return <span className="tag">Request declined</span>
    return (
      <button type="button" className={`btn btn-primary ${size}`} onClick={() => sendRequest(person)} disabled={busy === `send-${person.id}`}>
        <UserCirclePlus size={16} /> {busy === `send-${person.id}` ? 'Sending…' : 'Collaborate'}
      </button>
    )
  }

  if (loading) {
    return (
      <div className="page page-wide rm">
        <PageHeader title="Researcher matching" />
        <div className="panel empty" role="status"><p>Loading researcher matching…</p></div>
      </div>
    )
  }

  return (
    <div className="page page-wide rm">
      <PageHeader title="Researcher matching" sub="Find researchers who share your interests and start working together.">
        <button type="button" className="btn btn-secondary btn-sm" onClick={openEditor}><PencilSimple size={16} /> Edit profile</button>
      </PageHeader>

      {error && <p className="alert" role="alert">{error}</p>}
      {message && <p className="notice rm-notice" role="status">{message}</p>}

      <div className="rm-layout">
        <div className="rm-main">
          {incoming.length > 0 && (
            <section className="panel rm-card" aria-labelledby="rm-incoming">
              <header className="rm-card-head">
                <h2 id="rm-incoming">Waiting for your reply</h2>
                <span className="rm-count">{incoming.length}</span>
              </header>
              <ul className="rm-people">
                {incoming.map((r) => (
                  <li key={r.id} className="rm-person">
                    <Avatar name={r.sender_name} src={r.sender_avatar_url} size="md" />
                    <div className="rm-person-text">
                      <Link to={`/users/${r.sender_id}`} className="rm-name">{r.sender_name}</Link>
                      <small>Wants to collaborate · {new Date(r.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</small>
                    </div>
                    <div className="rm-person-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => viewProfile(r.sender_id)}>Profile</button>
                      {actionsFor({ id: r.sender_id, name: r.sender_name })}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="panel rm-card" aria-labelledby="rm-suggested">
            <header className="rm-card-head">
              <h2 id="rm-suggested">Suggested for you</h2>
              <span className="rm-count">{visibleMatches.length}</span>
            </header>

            {matches.length > 0 && (
              <div className="rm-toolbar">
                <label className="rm-search">
                  <MagnifyingGlass size={16} aria-hidden="true" />
                  <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, institution, interest or skill" aria-label="Search suggested researchers" />
                </label>
                <div className="segmented" role="group" aria-label="Show">
                  <button type="button" className={!openOnly ? 'active' : ''} aria-pressed={!openOnly} onClick={() => setOpenOnly(false)}>Everyone</button>
                  <button type="button" className={openOnly ? 'active' : ''} aria-pressed={openOnly} onClick={() => setOpenOnly(true)}>Open to collaborate</button>
                </div>
              </div>
            )}

            {matches.length === 0 ? (
              <div className="empty rm-empty">
                <UsersThree size={32} />
                <h3>{interests.length ? 'No matches yet' : 'Add your research interests'}</h3>
                <p>{interests.length ? 'Nobody shares your interests yet. Try adding a few more topics in “Your matching profile”.' : 'We suggest researchers who share at least one of your interests. Add a few topics in “Your matching profile” to get started.'}</p>
              </div>
            ) : visibleMatches.length === 0 ? (
              <div className="empty rm-empty"><p>No researchers match your search.</p></div>
            ) : (
              <ul className="rm-matches">
                {visibleMatches.map((person) => {
                  const shared = person.shared_interests || []
                  const percent = interests.length ? Math.min(100, Math.round((shared.length / interests.length) * 100)) : 0
                  const avail = availabilityOf(person.availability)
                  return (
                    <li key={person.id} className="rm-match">
                      <div className="rm-match-top">
                        <Avatar name={person.name} src={person.avatar_url} size="lg" />
                        <div className="rm-match-who">
                          <Link to={`/users/${person.id}`} className="rm-name">{person.name}</Link>
                          <span className="rm-meta">{ROLE_LABEL[person.role] || 'Researcher'}</span>
                          {person.institution && <span className="rm-meta"><Buildings size={14} aria-hidden="true" /><span>{person.institution}</span></span>}
                          {person.research_domain && <span className="rm-meta"><Flask size={14} aria-hidden="true" /><span>{person.research_domain}</span></span>}
                        </div>
                        <span className={`tag ${avail.tag}`}>{avail.long}</span>
                      </div>

                      <div className="rm-fit" title={`${shared.length} of your ${interests.length} interests`}>
                        <span className="rm-fit-label"><strong>{percent}% match</strong> · shares {shared.length} of your {interests.length} interests</span>
                        <span className="rm-fit-bar"><span style={{ width: `${percent}%` }} /></span>
                      </div>

                      <div className="rm-tags">
                        {shared.map((item) => <span key={item} className="rm-tag shared">{titleCase(item)}</span>)}
                        {(person.skills || []).slice(0, 4).map((skill) => <span key={`s-${skill}`} className="rm-tag">{skill}</span>)}
                      </div>

                      <div className="rm-match-actions">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => viewProfile(person.id)}>View profile</button>
                        {actionsFor(person)}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>

        <aside className="rm-side">
          <section className="panel rm-card" aria-labelledby="rm-you">
            <header className="rm-card-head">
              <h2 id="rm-you">Your matching profile</h2>
            </header>

            <div className="rm-block">
              <span className="rm-label">Status</span>
              <div className="segmented rm-status" role="group" aria-label="Your availability">
                {AVAILABILITY.map((a) => (
                  <button key={a.value} type="button" className={savedProfile.availability === a.value ? 'active' : ''} aria-pressed={savedProfile.availability === a.value} onClick={() => setAvailability(a.value)} disabled={busy === 'availability'}>
                    {a.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rm-block">
              <span className="rm-label">Research interests <small>({interests.length}/30)</small></span>
              {interests.length > 0 ? (
                <div className="rm-tags">
                  {interests.map((item) => (
                    <span key={item} className="rm-tag shared rm-tag-removable">
                      {titleCase(item)}
                      <button type="button" onClick={() => removeInterest(item)} aria-label={`Remove ${item}`} disabled={busy === 'interests'}><X size={12} weight="bold" /></button>
                    </span>
                  ))}
                </div>
              ) : <p className="muted-sm">No interests yet. Add some to get suggestions.</p>}
              <form className="rm-add" onSubmit={(e) => { e.preventDefault(); addInterest() }}>
                <input value={interestInput} onChange={(e) => setInterestInput(e.target.value)} placeholder="Add an interest, e.g. Robotics" aria-label="New research interest" maxLength={80} />
                <button type="submit" className="btn btn-secondary btn-sm" disabled={!interestInput.trim() || busy === 'interests'}><Plus size={16} /> Add</button>
              </form>
              {suggestions.length > 0 && (
                <div className="rm-suggest">
                  <span className="muted-sm">Popular:</span>
                  {suggestions.slice(0, 6).map((item) => (
                    <button key={item} type="button" className="chip" onClick={() => addInterest(item)} disabled={busy === 'interests'}>+ {item}</button>
                  ))}
                </div>
              )}
            </div>

            <div className="rm-block">
              <span className="rm-label">Profile strength <small>{strength}%</small></span>
              <span className="rm-fit-bar"><span style={{ width: `${strength}%` }} /></span>
              {missing.length > 0 ? (
                <p className="muted-sm">Add {missing.slice(0, 2).map(([, label]) => label).join(' and ')}{missing.length > 2 ? ' and more' : ''} so others know what you work on.</p>
              ) : <p className="muted-sm">Your profile is complete.</p>}
              <button type="button" className="btn btn-secondary btn-sm btn-block" onClick={openEditor}><PencilSimple size={16} /> {missing.length ? 'Complete profile' : 'Edit profile'}</button>
            </div>
          </section>

          <section className="panel rm-card" aria-labelledby="rm-network">
            <header className="rm-card-head">
              <h2 id="rm-network">Your collaborators</h2>
              <span className="rm-count">{collaborators.length}</span>
            </header>
            {collaborators.length ? (
              <ul className="rm-people">
                {collaborators.map((c) => (
                  <li key={c.requestId} className="rm-person">
                    <Avatar name={c.name} src={c.avatar} size="md" />
                    <div className="rm-person-text"><Link to={`/users/${c.id}`} className="rm-name">{c.name}</Link></div>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => messagePerson(c.id)} aria-label={`Message ${c.name}`} disabled={busy === `message-${c.id}`}><ChatCircle size={16} /> Message</button>
                  </li>
                ))}
              </ul>
            ) : <p className="muted-sm">When someone accepts your request, or you accept theirs, they show up here.</p>}

            {sent.length > 0 && (
              <>
                <h3 className="rm-subhead">Sent requests <small>{sent.length}</small></h3>
                <ul className="rm-people">
                  {sent.map((r) => (
                    <li key={r.id} className="rm-person">
                      <Avatar name={r.receiver_name} src={r.receiver_avatar_url} size="md" />
                      <div className="rm-person-text">
                        <Link to={`/users/${r.receiver_id}`} className="rm-name">{r.receiver_name}</Link>
                        <small>Waiting for a reply</small>
                      </div>
                      <button type="button" className="icon-btn" onClick={() => withdraw(r, r.receiver_name)} aria-label={`Withdraw request to ${r.receiver_name}`} title="Withdraw request" disabled={busy === `withdraw-${r.id}`}><X size={18} /></button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </aside>
      </div>

      {editing && (
        <Overlay className="rm-editor" labelledBy="rm-editor-title" onClose={() => setEditing(false)}>
          <form onSubmit={saveProfile} className="rm-editor-form">
            <header className="rm-editor-head">
              <h2 id="rm-editor-title">Your researcher profile</h2>
              <button type="button" className="icon-btn" onClick={() => setEditing(false)} aria-label="Close"><X size={18} /></button>
            </header>
            <div className="rm-editor-body">
              <div className="rm-smart">
                <Sparkle size={20} weight="fill" aria-hidden="true" />
                <p><strong>Fill it in from your papers</strong><span>AI reads your published papers and suggests the details. You can edit them before saving.</span></p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleSmartFill} disabled={smartFilling}>{smartFilling ? 'Reading your papers…' : 'Use AI'}</button>
              </div>
              {smartFillError && <p className="alert" role="alert">{smartFillError}</p>}
              <div className="rm-form-grid">
                <div className="field">
                  <label htmlFor="rm-institution">Institution</label>
                  <input id="rm-institution" value={profile.institution} onChange={(e) => setProfile({ ...profile, institution: e.target.value })} placeholder="College or organisation" maxLength={200} />
                </div>
                <div className="field">
                  <label htmlFor="rm-domain">Research domain</label>
                  <input id="rm-domain" value={profile.research_domain} onChange={(e) => setProfile({ ...profile, research_domain: e.target.value })} placeholder="e.g. Embedded Systems" maxLength={150} />
                </div>
              </div>
              <div className="field">
                <label htmlFor="rm-bio">Bio</label>
                <textarea id="rm-bio" rows={3} value={profile.bio} onChange={(e) => setProfile({ ...profile, bio: e.target.value })} placeholder="What do you research, and what kind of collaborators are you looking for?" maxLength={1000} />
              </div>
              <div className="field">
                <label htmlFor="rm-skills">Skills <small className="muted-sm">separate with commas</small></label>
                <input id="rm-skills" value={skillsInput} onChange={(e) => setSkillsInput(e.target.value)} placeholder="Python, C, IoT, Machine Learning" />
              </div>
              <div className="field">
                <label htmlFor="rm-projects">Projects</label>
                <textarea id="rm-projects" rows={3} value={profile.projects} onChange={(e) => setProfile({ ...profile, projects: e.target.value })} placeholder="Projects you're working on or have done" maxLength={3000} />
              </div>
              <div className="field">
                <label htmlFor="rm-publications">Publications</label>
                <textarea id="rm-publications" rows={3} value={profile.publications} onChange={(e) => setProfile({ ...profile, publications: e.target.value })} placeholder="Papers, articles or theses" maxLength={3000} />
              </div>
              <div className="field">
                <label htmlFor="rm-availability">Status</label>
                <select id="rm-availability" value={profile.availability} onChange={(e) => setProfile({ ...profile, availability: e.target.value })}>
                  {AVAILABILITY.map((a) => <option key={a.value} value={a.value}>{a.long}</option>)}
                </select>
              </div>
            </div>
            <footer className="rm-editor-foot">
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={busy === 'profile' || smartFilling}>{busy === 'profile' ? 'Saving…' : 'Save profile'}</button>
            </footer>
          </form>
        </Overlay>
      )}

      {(profileLoading || selectedProfile) && (
        <Overlay className="rm-viewer" labelledBy="rm-viewer-title" onClose={() => { setSelectedProfile(null); setProfileLoading(false) }}>
          {profileLoading || !selectedProfile ? (
            <p className="rm-viewer-loading" role="status">Loading profile…</p>
          ) : (
            <>
              <header className="rm-viewer-head">
                <Avatar name={selectedProfile.name} src={selectedProfile.avatar_url} size="lg" />
                <div className="rm-viewer-who">
                  <h2 id="rm-viewer-title">{selectedProfile.name}</h2>
                  <span className="rm-meta">{ROLE_LABEL[selectedProfile.role] || 'Researcher'}{selectedProfile.institution ? ` · ${selectedProfile.institution}` : ''}</span>
                  <span className={`tag ${availabilityOf(selectedProfile.availability).tag}`}>{availabilityOf(selectedProfile.availability).long}</span>
                </div>
                <button type="button" className="icon-btn" onClick={() => setSelectedProfile(null)} aria-label="Close"><X size={18} /></button>
              </header>
              <div className="rm-viewer-body">
                {[
                  ['About', selectedProfile.bio],
                  ['Research domain', selectedProfile.research_domain],
                  ['Projects', selectedProfile.projects],
                  ['Publications', selectedProfile.publications],
                ].map(([label, value]) => (
                  <section key={label}>
                    <h3>{label}</h3>
                    <p className={value ? '' : 'muted-sm'}>{value || 'Not added yet.'}</p>
                  </section>
                ))}
                <section>
                  <h3>Skills</h3>
                  {(selectedProfile.skills || []).length
                    ? <div className="rm-tags">{selectedProfile.skills.map((s) => <span key={s} className="rm-tag">{s}</span>)}</div>
                    : <p className="muted-sm">Not added yet.</p>}
                </section>
              </div>
              <footer className="rm-editor-foot">
                <Link to={`/users/${selectedProfile.user_id ?? selectedProfile.id}`} className="btn btn-ghost">Open full profile</Link>
                {Number(selectedProfile.user_id ?? selectedProfile.id) !== me && actionsFor({ id: selectedProfile.user_id ?? selectedProfile.id, name: selectedProfile.name })}
              </footer>
            </>
          )}
        </Overlay>
      )}

    </div>
  )
}
