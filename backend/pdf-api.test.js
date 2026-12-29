import { test } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import multer from 'multer'
import { DEFAULT_MAX_PDF_BYTES, inspectPdfUpload, pdfUploadFileFilter, validatePaperSubmission } from './paper.js'
import { analysePdf } from './pdf-analysis.js'
import { buildErrorValidationReport, buildValidationReport, mapPdfErrorToHttp } from './pdf-validation.js'

const REQUIRED_REPORT_KEYS = [
  'filename',
  'overall_status',
  'file_validation',
  'readability',
  'page_count',
  'text_extraction',
  'extracted_metadata',
  'authors',
  'doi',
  'keywords',
  'research_domain',
  'section_validation',
  'references',
  'missing_sections',
  'warnings',
  'errors',
  'recommendations',
]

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

function makeEncryptedPdf() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
    '<< /Filter /Standard /V 1 /R 2 /O <0000000000000000000000000000000000000000000000000000000000000000> /U <0000000000000000000000000000000000000000000000000000000000000000> /P -4 >>',
  ]
  let out = '%PDF-1.4\n'
  const offsets = []
  objects.forEach((body, i) => { offsets.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${body}\nendobj\n` })
  const xref = Buffer.byteLength(out)
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Encrypt 4 0 R /ID [<01020304> <01020304>] >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

function makeCompletePaperPdf() {
  const line = (text, y, size = 10) => ({ text, y, size })
  return makePdf([
    [
      line('Scalable Indexing for Research Archives', 720, 18),
      line('Meera Iyer1, Arjun Rao1', 692, 11),
      line('1 Indian Institute of Science, Bangalore', 676, 9),
      line('Abstract', 654, 11),
      line('We study scalable indexing structures for academic archives with millions of full-text documents and metadata records.', 636, 10),
      line('Keywords: indexing, archives, search', 610, 10),
      line('1. Introduction', 586, 12),
      line('Searching millions of scholarly papers requires compact inverted indexes and fast query execution.', 566, 10),
      line('DOI: 10.1000/snarp.2026', 548, 9),
    ],
    [
      line('2. Literature Review', 700, 12),
      line('Earlier systems used B-trees and basic term frequency ranking for bibliographic retrieval and search.', 680, 10),
      line('3. Methodology', 640, 12),
      line('We partition postings lists by topic cluster and compress document identifiers with variable-byte coding.', 620, 10),
      line('4. Results and Discussion', 580, 12),
      line('Cluster partitioning cuts median query latency by forty percent with identical recall at ten across queries.', 560, 10),
      line('5. Conclusion', 520, 12),
      line('Topic-aware indexing delivers strong speedups for academic search engines at low storage cost.', 500, 10),
      line('References', 460, 12),
      line('[1] Zobel, J. and Moffat, A. Inverted files for text search engines. ACM CSUR 2006.', 440, 9),
      line('[2] Dean, J. and Ghemawat, S. MapReduce: Simplified data processing. OSDI 2004.', 422, 9),
    ],
  ])
}

function makeIncompletePaperPdf() {
  const line = (text, y, size = 10) => ({ text, y, size })
  return makePdf([
    [
      line('Preliminary Study on Campus Energy Usage', 720, 18),
      line('Abstract', 686, 11),
      line('We collect initial electricity meter readings across three university buildings over a two-week period to observe daily demand peaks.', 666, 10),
      line('1. Introduction', 630, 12),
      line('Understanding campus electricity consumption helps facility teams schedule equipment maintenance and reduce wasted load during off-peak hours.', 610, 10),
    ],
  ])
}

function createTestApp() {
  const app = express()
  const store = new Map()
  let nextId = 1
  const paperUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: DEFAULT_MAX_PDF_BYTES, files: 1 },
    fileFilter: pdfUploadFileFilter,
  })

  app.post('/api/papers/analyze', paperUpload.single('pdf'), async (req, res) => {
    const fileValidation = inspectPdfUpload(req.file, DEFAULT_MAX_PDF_BYTES)
    if (fileValidation.status === 'Failed') {
      const first = fileValidation.errors[0]
      const message = first.code === 'missing' ? 'Choose a PDF to analyse' : first.code === 'invalid_pdf' ? 'The selected file is not a valid PDF' : first.message
      return res.status(400).json({ error: message, code: first.code, field: 'pdf', validation_report: buildErrorValidationReport({ fileValidation, errorCode: first.code, errorMessage: message }) })
    }
    try {
      const analysis = await analysePdf(req.file.buffer)
      const validation_report = buildValidationReport({ fileValidation, analysis })
      res.json({ ...analysis, validation_report })
    } catch (err) {
      const mapped = mapPdfErrorToHttp(err)
      res.status(mapped.status).json({ error: mapped.message, code: mapped.code, field: 'pdf', validation_report: buildErrorValidationReport({ fileValidation, errorCode: mapped.code, errorMessage: mapped.message }) })
    }
  })

  app.post('/api/papers/submit', paperUpload.single('pdf'), async (req, res) => {
    const idempotencyKey = req.get('Idempotency-Key') || null
    let paper
    try {
      paper = validatePaperSubmission(req.body ?? {}, req.file, DEFAULT_MAX_PDF_BYTES)
    } catch (err) {
      return res.status(400).json({ error: err.message, field: err.field })
    }
    const fileValidation = inspectPdfUpload(req.file, DEFAULT_MAX_PDF_BYTES)
    let validationReport
    try {
      const analysis = await analysePdf(paper.pdfData)
      validationReport = buildValidationReport({ fileValidation, analysis })
    } catch (err) {
      const mapped = mapPdfErrorToHttp(err)
      return res.status(mapped.status).json({ error: mapped.message, code: mapped.code, field: 'pdf', validation_report: buildErrorValidationReport({ fileValidation, errorCode: mapped.code, errorMessage: mapped.message }) })
    }

    if (idempotencyKey && store.has(idempotencyKey)) {
      const existing = store.get(idempotencyKey)
      return res.status(200).json({ ...existing, validation_report: validationReport })
    }
    const created = { id: nextId++, title: paper.title, status: 'pending', submittedAt: new Date().toISOString() }
    if (idempotencyKey) store.set(idempotencyKey, created)
    res.status(201).json({ ...created, validation_report: validationReport })
  })

  app.use((err, _req, res, _next) => {
    res.status(err.status || 500).json({ error: err.message, ...(err.field ? { field: err.field } : {}), ...(err.code ? { code: err.code } : {}) })
  })

  return app
}

async function withServer(app, fn) {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const port = server.address().port
  try {
    await fn(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

function pdfForm(buffer, filename = 'paper.pdf', mime = 'application/pdf', extra = {}) {
  const form = new FormData()
  for (const [k, v] of Object.entries(extra)) form.append(k, v)
  form.append('pdf', new Blob([buffer], { type: mime }), filename)
  return form
}

const VALID_SUBMIT_FIELDS = {
  title: 'Preliminary Study on Campus Energy Usage',
  abstract: 'We collect initial electricity meter readings across three university buildings over a two-week period.',
  doi: '',
  domain: 'Engineering',
  publicationDate: '',
  tags: JSON.stringify(['energy', 'campus']),
  authors: JSON.stringify([{ user_id: 1, name: 'Test Author', affiliation: 'Test Lab' }]),
  additionalNotes: '',
}

test('POST /api/papers/analyze returns complete validation_report and preserves legacy frontend fields', async () => {
  await withServer(createTestApp(), async (base) => {
    const res = await fetch(`${base}/api/papers/analyze`, { method: 'POST', body: pdfForm(makeCompletePaperPdf(), 'complete.pdf') })
    assert.equal(res.status, 200)
    const data = await res.json()
    // Existing frontend contract fields
    for (const key of ['pages', 'text_found', 'looks_like_paper', 'title', 'abstract', 'domain', 'doi', 'tags', 'notes', 'authors', 'sources']) {
      assert.ok(key in data, `Missing legacy field: ${key}`)
    }
    const report = data.validation_report
    for (const key of REQUIRED_REPORT_KEYS) {
      assert.ok(key in report, `Missing report field: ${key}`)
    }
    assert.equal(report.filename, 'complete.pdf')
    assert.equal(report.overall_status, 'Passed')
    assert.equal(report.page_count, 2)
    assert.equal(report.doi, '10.1000/snarp.2026')
    assert.deepEqual(report.keywords, ['indexing', 'archives', 'search'])
    assert.equal(report.references.count, 2)
    assert.deepEqual(report.missing_sections, [])
    assert.deepEqual(report.errors, [])
  })
})

test('POST /api/papers/analyze reports missing sections as Warning and does not invent keywords', async () => {
  await withServer(createTestApp(), async (base) => {
    const res = await fetch(`${base}/api/papers/analyze`, { method: 'POST', body: pdfForm(makeIncompletePaperPdf(), 'draft.pdf') })
    assert.equal(res.status, 200)
    const data = await res.json()
    const report = data.validation_report
    assert.equal(report.overall_status, 'Warning')
    assert.ok(report.missing_sections.includes('Keywords'))
    assert.ok(report.missing_sections.includes('Literature Review'))
    assert.ok(report.missing_sections.includes('Methodology'))
    assert.ok(report.missing_sections.includes('Results and Discussion'))
    assert.ok(report.missing_sections.includes('Conclusion'))
    assert.ok(report.missing_sections.includes('References'))
    assert.deepEqual(report.keywords, [])
    assert.equal(report.doi, null)
    assert.ok(report.recommendations.length > 0)
  })
})

test('POST /api/papers/analyze rejects non-PDF, disguised PDF, empty, corrupted, and encrypted PDFs', async () => {
  await withServer(createTestApp(), async (base) => {
    const txtRes = await fetch(`${base}/api/papers/analyze`, { method: 'POST', body: pdfForm(Buffer.from('hello world'), 'notes.txt', 'text/plain') })
    assert.equal(txtRes.status, 400)
    assert.equal((await txtRes.json()).code, 'INVALID_FILE_TYPE')

    const fakeRes = await fetch(`${base}/api/papers/analyze`, { method: 'POST', body: pdfForm(Buffer.from('<html>fake</html>'), 'fake.pdf') })
    assert.equal(fakeRes.status, 400)
    const fakeData = await fakeRes.json()
    assert.equal(fakeData.code, 'invalid_pdf')
    assert.equal(fakeData.validation_report.overall_status, 'Failed')

    const emptyRes = await fetch(`${base}/api/papers/analyze`, { method: 'POST', body: pdfForm(Buffer.alloc(0), 'empty.pdf') })
    assert.equal(emptyRes.status, 400)
    assert.equal((await emptyRes.json()).code, 'empty')

    const corruptRes = await fetch(`${base}/api/papers/analyze`, { method: 'POST', body: pdfForm(Buffer.from('%PDF-1.4\ncorrupt data'), 'bad.pdf') })
    assert.equal(corruptRes.status, 422)
    const corruptData = await corruptRes.json()
    assert.equal(corruptData.code, 'corrupted')
    assert.equal(corruptData.validation_report.overall_status, 'Failed')

    const encRes = await fetch(`${base}/api/papers/analyze`, { method: 'POST', body: pdfForm(makeEncryptedPdf(), 'locked.pdf') })
    assert.equal(encRes.status, 422)
    const encData = await encRes.json()
    assert.equal(encData.code, 'password_protected')
    assert.equal(encData.validation_report.overall_status, 'Failed')
  })
})

test('POST /api/papers/analyze flags scanned PDFs with Warning and OCR recommendation', async () => {
  await withServer(createTestApp(), async (base) => {
    const res = await fetch(`${base}/api/papers/analyze`, { method: 'POST', body: pdfForm(makePdf([[]]), 'scan.pdf') })
    assert.equal(res.status, 200)
    const data = await res.json()
    assert.equal(data.text_found, false)
    assert.equal(data.validation_report.overall_status, 'Warning')
    assert.equal(data.validation_report.readability.is_scanned, true)
    assert.equal(data.validation_report.readability.needs_ocr, true)
    assert.ok(data.validation_report.recommendations.some((r) => /OCR/i.test(r)))
  })
})

test('POST /api/papers/submit allows incomplete readable papers with warnings, blocks corrupted/encrypted, and preserves idempotency', async () => {
  await withServer(createTestApp(), async (base) => {
    const key = '11111111-1111-4111-8111-111111111111'
    const first = await fetch(`${base}/api/papers/submit`, {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: pdfForm(makeIncompletePaperPdf(), 'draft.pdf', 'application/pdf', VALID_SUBMIT_FIELDS),
    })
    assert.equal(first.status, 201)
    const firstBody = await first.json()
    assert.equal(firstBody.title, VALID_SUBMIT_FIELDS.title)
    assert.equal(firstBody.status, 'pending')
    assert.ok(firstBody.id && firstBody.submittedAt)
    assert.equal(firstBody.validation_report.overall_status, 'Warning')

    // Retry with same Idempotency-Key -> 200 with same submission ID
    const retry = await fetch(`${base}/api/papers/submit`, {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: pdfForm(makeIncompletePaperPdf(), 'draft.pdf', 'application/pdf', VALID_SUBMIT_FIELDS),
    })
    assert.equal(retry.status, 200)
    assert.equal((await retry.json()).id, firstBody.id)

    // Corrupted PDF -> blocked
    const corrupt = await fetch(`${base}/api/papers/submit`, {
      method: 'POST',
      body: pdfForm(Buffer.from('%PDF-1.4\nbroken'), 'broken.pdf', 'application/pdf', VALID_SUBMIT_FIELDS),
    })
    assert.equal(corrupt.status, 422)
    assert.equal((await corrupt.json()).code, 'corrupted')

    // Password-protected PDF -> blocked
    const locked = await fetch(`${base}/api/papers/submit`, {
      method: 'POST',
      body: pdfForm(makeEncryptedPdf(), 'locked.pdf', 'application/pdf', VALID_SUBMIT_FIELDS),
    })
    assert.equal(locked.status, 422)
    assert.equal((await locked.json()).code, 'password_protected')
  })
})
