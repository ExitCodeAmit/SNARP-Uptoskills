// Citation graph: each paper is a numbered circle and each arrow points from the citing paper
// to the paper it cites. The drawing is sized to the papers it shows, so it fits phones too.
// Click a circle (or a row in the list below it) to see that paper's connections.
import { useMemo, useState } from 'react'
import { ArrowRight, Graph } from '@phosphor-icons/react'

const RADIUS = 20
const PAD = 34

function kindOf(node) {
  if (node.incoming && node.outgoing) return 'both'
  return node.outgoing ? 'citing' : 'cited'
}

const KIND_LABEL = { citing: 'Cites others', cited: 'Is cited', both: 'Cites and is cited' }

export default function CitationGraph({ edges = [] }) {
  const [selectedId, setSelectedId] = useState('')

  const graph = useMemo(() => {
    const papers = new Map()
    const links = []
    const paper = (id, title) => {
      if (!papers.has(id)) papers.set(id, { id, title: title || 'Untitled paper', incoming: 0, outgoing: 0, x: 0, y: 0 })
      return papers.get(id)
    }
    for (const edge of Array.isArray(edges) ? edges : []) {
      const from = String(edge.citing_paper_id ?? '')
      const to = String(edge.cited_paper_id ?? '')
      if (!from || !to || from === to) continue
      paper(from, edge.citing_title).outgoing += 1
      paper(to, edge.cited_title).incoming += 1
      links.push({ id: String(edge.id ?? `${from}-${to}`), from, to })
    }

    // Most connected papers go in the middle, the rest in rings around them.
    const nodes = [...papers.values()].sort((a, b) => (b.incoming + b.outgoing) - (a.incoming + a.outgoing))
    // With one paper, or more than six, the first paper sits in the centre (its x and y stay 0).
    let cursor = nodes.length === 1 || nodes.length > 6 ? 1 : 0
    for (let ring = 0; cursor < nodes.length; ring += 1) {
      const capacity = 6 + ring * 6
      const ringNodes = nodes.slice(cursor, cursor + capacity)
      const radius = 95 + ring * 80
      ringNodes.forEach((node, i) => {
        const angle = (2 * Math.PI * i) / ringNodes.length - Math.PI / 2
        node.x = radius * Math.cos(angle)
        node.y = radius * Math.sin(angle)
      })
      cursor += ringNodes.length
    }
    nodes.forEach((node, i) => { node.number = i + 1 })

    const xs = nodes.map((n) => n.x)
    const ys = nodes.map((n) => n.y)
    const minX = Math.min(0, ...xs) - RADIUS - PAD
    const minY = Math.min(0, ...ys) - RADIUS - PAD
    const width = Math.max(0, ...xs) + RADIUS + PAD - minX
    const height = Math.max(0, ...ys) + RADIUS + PAD - minY

    return {
      nodes,
      links: links.map((l) => ({ ...l, source: papers.get(l.from), target: papers.get(l.to) })),
      viewBox: `${minX} ${minY} ${width} ${height}`,
    }
  }, [edges])

  const selected = graph.nodes.find((n) => n.id === selectedId)
  const related = selected ? graph.links.filter((l) => l.from === selectedId || l.to === selectedId) : []
  const isRelated = (id) => related.some((l) => l.from === id || l.to === id)
  const toggle = (id) => setSelectedId((current) => (current === id ? '' : id))

  return (
    <article className="panel cn-panel cn-graph">
      <header className="cn-panel-head">
        <span className="cn-panel-icon"><Graph size={18} weight="bold" /></span>
        <div className="cn-panel-title">
          <h2>Network map</h2>
          <p>Arrows point from a paper to the paper it cites. Click a paper to see its links.</p>
        </div>
        {graph.nodes.length > 0 && (
          <span className="cn-graph-count">{graph.nodes.length} papers · {graph.links.length} links</span>
        )}
      </header>

      {graph.nodes.length === 0 ? (
        <div className="cn-graph-empty">
          <Graph size={30} />
          <strong>No citation links yet</strong>
          <p>When published papers cite each other, the connections will show here.</p>
        </div>
      ) : (
        <>
          <div className="cn-graph-canvas">
            <svg viewBox={graph.viewBox} role="img" aria-label={`Citation map of ${graph.nodes.length} papers`}>
              <defs>
                <marker id="cn-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0,0 L10,5 L0,10 Z" className="cn-arrow-head" />
                </marker>
              </defs>
              {graph.links.map((link) => {
                const dx = link.target.x - link.source.x
                const dy = link.target.y - link.source.y
                const length = Math.hypot(dx, dy)
                if (!length) return null
                const ux = dx / length
                const uy = dy / length
                const active = selected && (link.from === selectedId || link.to === selectedId)
                return (
                  <line
                    key={link.id}
                    className={`cn-edge ${active ? 'active' : ''} ${selected && !active ? 'faded' : ''}`}
                    x1={link.source.x + ux * (RADIUS + 2)}
                    y1={link.source.y + uy * (RADIUS + 2)}
                    x2={link.target.x - ux * (RADIUS + 4)}
                    y2={link.target.y - uy * (RADIUS + 4)}
                    markerEnd="url(#cn-arrow)"
                  />
                )
              })}
              {graph.nodes.map((node) => {
                const faded = selected && node.id !== selectedId && !isRelated(node.id)
                return (
                  <g
                    key={node.id}
                    className={`cn-node ${kindOf(node)} ${node.id === selectedId ? 'selected' : ''} ${faded ? 'faded' : ''}`}
                    role="button"
                    tabIndex={0}
                    aria-pressed={node.id === selectedId}
                    aria-label={`${node.number}. ${node.title}. Cited ${node.incoming} times, cites ${node.outgoing} papers.`}
                    onClick={() => toggle(node.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle(node.id) }
                    }}
                  >
                    <title>{node.title}</title>
                    <circle cx={node.x} cy={node.y} r={RADIUS} />
                    <text x={node.x} y={node.y} dy="0.35em" textAnchor="middle">{node.number}</text>
                  </g>
                )
              })}
            </svg>
          </div>

          <div className="cn-legend" aria-hidden="true">
            <span><i className="citing" /> Cites others</span>
            <span><i className="cited" /> Is cited</span>
            <span><i className="both" /> Both</span>
          </div>

          {selected ? (
            <div className="cn-inspector">
              <div className="cn-inspector-head">
                <span className={`cn-key-dot ${kindOf(selected)}`}>{selected.number}</span>
                <div>
                  <strong>{selected.title}</strong>
                  <small>Cited by {selected.incoming} · Cites {selected.outgoing} · {KIND_LABEL[kindOf(selected)]}</small>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectedId('')}>Show all</button>
              </div>
              <ul>
                {related.map((link) => (
                  <li key={link.id}>
                    {link.from === selectedId ? (
                      <><span className="cn-dir">Cites</span> <ArrowRight size={13} aria-hidden="true" /> <span>{link.target.title}</span></>
                    ) : (
                      <><span className="cn-dir">Cited by</span> <span>{link.source.title}</span></>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <ol className="cn-key">
              {graph.nodes.map((node) => (
                <li key={node.id}>
                  <button type="button" onClick={() => toggle(node.id)}>
                    <span className={`cn-key-dot ${kindOf(node)}`}>{node.number}</span>
                    <span className="cn-key-title">{node.title}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </article>
  )
}
