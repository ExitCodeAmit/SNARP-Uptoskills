import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractReferences, validatePaperStructure } from './pdf-validation.js'
import { analysePdf } from './pdf-analysis.js'

const L = (text, page = 1, size = 10) => ({ page, top: 0.2, size, text })

function makePdf(pages) {
  const esc = (s) => s.replace(/[\\()]/g, (c) => `\\${c}`)
  const objects = []
  const add = (body) => { objects.push(body); return objects.length }
  const catalogId = add('')
  const pagesId = add('')
  const fontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  const pageIds = []
  for (const lines of pages) {
    const stream = lines.map(({ text, size = 10, y, x = 72 }) => `BT /F1 ${size} Tf ${x} ${y} Td (${esc(text)}) Tj ET`).join('\n')
    const contentId = add(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`)
    pageIds.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`))
  }
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`
  let out = '%PDF-1.4\n'
  const offsets = []
  objects.forEach((body, i) => { offsets.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${body}\nendobj\n` })
  const xref = Buffer.byteLength(out)
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

const byKey = (sections) => Object.fromEntries(sections.map((s) => [s.key, s]))

test('detects all nine sections as Passed in a complete research paper', () => {
  const lines = [
    L('Graph Neural Networks for Academic Discovery', 1, 18),
    L('Abstract', 1, 11),
    L('We present a graph neural network architecture that improves academic paper discovery across large citation graphs with strong empirical accuracy.', 1, 10),
    L('Keywords: graph neural networks, citation graphs, discovery', 1, 10),
    L('1. Introduction', 1, 12),
    L('Academic literature grows exponentially every year, making accurate discovery vital for researchers across disciplines.', 1, 10),
    L('2. Literature Review', 2, 12),
    L('Prior work explored keyword matching and collaborative filtering for scholarly recommendation and citation analysis.', 2, 10),
    L('3. Methodology', 2, 12),
    L('We construct a heterogeneous citation graph and train a two-layer message passing encoder with contrastive loss.', 2, 10),
    L('4. Results and Discussion', 3, 12),
    L('Our model achieves 0.91 MRR, outperforming baselines by 12 percent while maintaining low inference latency.', 3, 10),
    L('5. Conclusion', 3, 12),
    L('In conclusion, graph representation learning significantly improves academic search quality and scales efficiently.', 3, 10),
    L('References', 4, 12),
    L('[1] Kipf, T. and Welling, M. Semi-supervised classification with graph convolutional networks. ICLR 2017.', 4, 9),
    L('[2] Vaswani, A. et al. Attention is all you need. NeurIPS 2017.', 4, 9),
  ]
  const sections = validatePaperStructure({
    lines,
    title: 'Graph Neural Networks for Academic Discovery',
    abstract: 'We present a graph neural network architecture that improves academic paper discovery across large citation graphs with strong empirical accuracy.',
    keywords: ['graph neural networks', 'citation graphs', 'discovery'],
    sources: { title: 'layout', abstract: 'text', authors: 'text', tags: 'text' },
  })
  assert.equal(sections.length, 9)
  for (const s of sections) {
    assert.equal(s.status, 'Passed', `${s.name} should be Passed, got ${s.status}: ${s.reason}`)
  }
})

test('handles heading variations: Roman numerals, Methods, Conclusions, Results & Discussion, Bibliography', () => {
  const lines = [
    L('Deep Learning in Climate Modeling', 1, 18),
    L('Abstract', 1, 11),
    L('We evaluate deep neural networks for seasonal rainfall forecasting across regional climate stations with high spatial resolution.', 1, 10),
    L('Index Terms: climate modeling, deep learning, rainfall', 1, 10),
    L('I. INTRODUCTION', 1, 12),
    L('Seasonal climate forecasting remains challenging due to complex nonlinear ocean-atmosphere interactions.', 1, 10),
    L('II. Related Work', 2, 12),
    L('Traditional numerical weather prediction relies on coupled physical equations solved on dense supercomputer grids.', 2, 10),
    L('III. Methods', 2, 12),
    L('We train a spatio-temporal transformer using forty years of reanalysis observations and station measurements.', 2, 10),
    L('IV. Results & Discussion', 3, 12),
    L('The transformer reduces root mean squared error by fourteen percent compared to operational ensemble forecasts.', 3, 10),
    L('V. Conclusions', 3, 12),
    L('Our results confirm that hybrid physical-neural forecasting offers actionable seasonal rainfall guidance.', 3, 10),
    L('Bibliography', 4, 12),
    L('1. Smith, A. Regional rainfall modeling using transformers. Journal of Climate, 2023.', 4, 9),
    L('2. Patel, R. Neural weather forecasting benchmarks. Nature Geoscience, 2024.', 4, 9),
  ]
  const map = byKey(validatePaperStructure({
    lines,
    title: 'Deep Learning in Climate Modeling',
    abstract: 'We evaluate deep neural networks for seasonal rainfall forecasting across regional climate stations with high spatial resolution.',
    keywords: ['climate modeling', 'deep learning', 'rainfall'],
    sources: { title: 'layout', abstract: 'text', authors: 'text', tags: 'text' },
  }))
  assert.equal(map.introduction.status, 'Passed')
  assert.equal(map.literature_review.status, 'Passed')
  assert.equal(map.methodology.status, 'Passed')
  assert.equal(map.results_and_discussion.status, 'Passed')
  assert.equal(map.conclusion.status, 'Passed')
  assert.equal(map.references.status, 'Passed')
})

test('handles separate Results and Discussion headings accurately', () => {
  const withBoth = byKey(validatePaperStructure({
    lines: [
      L('A complete enough document with plenty of readable words to avoid insufficient text warnings in this test case.', 1),
      L('More readable body content describing datasets, experiments, observations, metrics, and implications in detail.', 1),
      L('Results', 2, 12),
      L('Our approach achieved 95 percent accuracy across five independent benchmark splits.', 2, 10),
      L('Discussion', 2, 12),
      L('These improvements stem from better regularization and stronger representation alignment.', 2, 10),
    ],
  }))
  assert.equal(withBoth.results_and_discussion.status, 'Passed')

  const onlyResults = byKey(validatePaperStructure({
    lines: [
      L('A complete enough document with plenty of readable words to avoid insufficient text warnings in this test case.', 1),
      L('More readable body content describing datasets, experiments, observations, metrics, and implications in detail.', 1),
      L('Results', 2, 12),
      L('Our approach achieved 95 percent accuracy across five independent benchmark splits.', 2, 10),
    ],
  }))
  assert.equal(onlyResults.results_and_discussion.status, 'Warning')
  assert.match(onlyResults.results_and_discussion.reason, /Discussion/)
})

test('avoids false positives when section names appear inside body prose', () => {
  const lines = [
    L('An informal essay explaining software design principles with plenty of words so text length is sufficient.', 1, 10),
    L('Introduction is an important part of clear writing whenever you explain a complex technical topic.', 1, 10),
    L('In our methodology we usually sketch diagrams, and the conclusion of the talk was well received.', 1, 10),
    L('See the references mentioned earlier in this sentence for more background information on this subject.', 1, 10),
    L('Our results show that teams who write clear notes ship software faster and with fewer regressions.', 1, 10),
  ]
  const map = byKey(validatePaperStructure({
    lines,
    title: '',
    abstract: '',
    keywords: [],
    sources: { title: null, abstract: null, authors: null, tags: 'generated' },
  }))
  assert.equal(map.introduction.status, 'Missing')
  assert.equal(map.literature_review.status, 'Missing')
  assert.equal(map.methodology.status, 'Missing')
  assert.equal(map.results_and_discussion.status, 'Missing')
  assert.equal(map.conclusion.status, 'Missing')
  assert.equal(map.references.status, 'Missing')
  // Generated tags must NOT falsely pass Keywords
  assert.equal(map.keywords.status, 'Missing')
})

test('extracts bracketed, numbered, and author-year references and stops at Appendix', () => {
  const bracketed = extractReferences([
    L('References', 1, 12),
    L('[1] LeCun, Y., Bengio, Y., Hinton, G. Deep learning. Nature 521, 2015.', 1, 9),
    L('[2] Goodfellow, I. et al. Generative adversarial nets. NeurIPS 2014.', 1, 9),
    L('[3] He, K. et al. Deep residual learning for image recognition. CVPR 2016.', 1, 9),
    L('Appendix', 2, 12),
    L('[4] This appendix note must not be counted as a reference entry.', 2, 9),
  ])
  assert.equal(bracketed.found, true)
  assert.equal(bracketed.count, 3)
  assert.equal(bracketed.count_method, 'bracketed_numeric')
  assert.equal(bracketed.entries.length, 3)
  assert.doesNotMatch(bracketed.raw_text, /appendix note/i)

  const authorYear = extractReferences([
    L('Works Cited', 5, 12),
    L('Brown, T. (2020). Language models are few-shot learners. NeurIPS.', 5, 9),
    L('Devlin, J. (2019). BERT: Pre-training of deep bidirectional transformers. NAACL.', 5, 9),
  ])
  assert.equal(authorYear.found, true)
  assert.equal(authorYear.count, 2)
  assert.equal(authorYear.count_method, 'author_year')
})

test('uses the last References heading to avoid Table of Contents false matches', () => {
  const refs = extractReferences([
    L('Table of Contents', 1, 12),
    L('References', 1, 10),
    L('Appendix A', 1, 10),
    L('1. Introduction', 2, 12),
    L('Real body text goes here.', 2, 10),
    L('References', 6, 12),
    L('[1] Real Entry One. Journal of Testing, 2024.', 6, 9),
    L('[2] Real Entry Two. Journal of Verification, 2025.', 6, 9),
  ])
  assert.equal(refs.found, true)
  assert.equal(refs.page, 6)
  assert.equal(refs.count, 2)
})

test('does not invent references when text is unparseable or missing', () => {
  const unparseable = extractReferences([
    L('References', 4, 12),
    L('Some unformatted citation blob without numbers or standard author-year delimiters appearing anywhere.', 4, 9),
  ])
  assert.equal(unparseable.found, true)
  assert.equal(unparseable.count, 0)
  assert.equal(unparseable.count_method, 'unparsed')
  assert.deepEqual(unparseable.entries, [])
  assert.ok(unparseable.raw_text.length > 0)

  const missing = extractReferences([L('1. Introduction', 1, 12), L('No references here.', 1, 10)])
  assert.equal(missing.found, false)
  assert.equal(missing.count, 0)
  assert.deepEqual(missing.entries, [])
})

test('returns Warning (not Missing or Passed) when text is insufficient or scan is truncated', () => {
  const scanned = validatePaperStructure({
    lines: [],
    readability: { total_chars: 0, is_scanned: true, truncated: false },
  })
  assert.equal(scanned.length, 9)
  for (const s of scanned) {
    assert.equal(s.status, 'Warning', `Scanned PDF ${s.name} must be Warning`)
    assert.equal(s.detected, false)
  }

  const truncated = byKey(validatePaperStructure({
    lines: [
      L('A very long paper with readable opening text that exceeds two hundred characters so insufficient text does not trigger here.', 1),
      L('Additional descriptive prose ensuring total extracted text length is well above the minimum validation threshold.', 1),
      L('1. Introduction', 1, 12),
      L('This introduction contains enough text to pass the minimum length check cleanly.', 1, 10),
    ],
    readability: { total_chars: 5000, is_scanned: false, truncated: true },
  }))
  assert.equal(truncated.introduction.status, 'Passed')
  assert.equal(truncated.references.status, 'Warning')
  assert.match(truncated.references.reason, /truncated/i)
})

test('analysePdf detects sections on later pages (>5) and preserves all legacy fields', async () => {
  const line = (text, y, size = 10) => ({ text, y, size })
  const pages = [
    [
      line('Scalable Indexing for Research Archives', 720, 18),
      line('Abstract', 680, 11),
      line('We study scalable indexing structures for academic archives with millions of full-text documents and metadata records.', 660, 10),
      line('Keywords: indexing, archives, search', 630, 10),
      line('1. Introduction', 600, 12),
      line('Searching millions of scholarly papers requires compact inverted indexes and fast query execution.', 580, 10),
    ],
    [line('2. Literature Review', 700, 12), line('Earlier systems used B-trees and basic term frequency ranking for bibliographic retrieval.', 680, 10)],
    [line('3. Methodology', 700, 12), line('We partition postings lists by topic cluster and compress document identifiers with variable-byte coding.', 680, 10)],
    [line('4. Results and Discussion', 700, 12), line('Cluster partitioning cuts median query latency by forty percent with identical recall at ten.', 680, 10)],
    [line('5. Conclusion', 700, 12), line('Topic-aware indexing delivers strong speedups for academic search engines at low storage cost.', 680, 10)],
    [
      line('References', 700, 12),
      line('[1] Zobel, J. and Moffat, A. Inverted files for text search engines. ACM CSUR 2006.', 680, 9),
      line('[2] Dean, J. and Ghemawat, S. MapReduce: Simplified data processing. OSDI 2004.', 660, 9),
    ],
  ]
  const result = await analysePdf(makePdf(pages))
  // Legacy frontend fields intact
  assert.equal(result.pages, 6)
  assert.equal(result.text_found, true)
  assert.equal(result.title, 'Scalable Indexing for Research Archives')
  assert.ok(result.abstract.startsWith('We study scalable indexing'))
  assert.deepEqual(result.tags, ['indexing', 'archives', 'search'])
  assert.equal(result.looks_like_paper, true)
  assert.ok('doi' in result && 'domain' in result && 'notes' in result && 'sources' in result && 'authors' in result)
  // Phase 4 fields extracted across page 6 (beyond old 5-page cap)
  assert.equal(result.references.found, true)
  assert.equal(result.references.page, 6)
  assert.equal(result.references.count, 2)
  const map = byKey(result.sections)
  assert.equal(map.references.status, 'Passed')
  assert.equal(map.conclusion.status, 'Passed')
  assert.equal(map.introduction.status, 'Passed')
})
