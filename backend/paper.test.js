import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isAllowedPdfType, isPdf, inspectPdfUpload, pdfUploadFileFilter, validatePaperSubmission, validatePdfFile } from './paper.js'

const fields = {
  title: 'A useful research paper',
  abstract: 'A concise summary of the research and its findings.',
  doi: 'https://doi.org/10.1234/example.paper',
  domain: 'Computer science',
  publicationDate: '2025-02-14',
  tags: JSON.stringify(['systems', 'research']),
  authors: JSON.stringify([{ name: 'A. Researcher', affiliation: 'UptoSkills' }]),
  additionalNotes: 'Please review the appendix.',
}
const file = {
  originalname: 'paper.pdf',
  size: 18,
  buffer: Buffer.from('%PDF-1.7\ncontents'),
}

test('validates and normalizes paper metadata and PDF bytes', () => {
  const result = validatePaperSubmission(fields, file)
  assert.equal(result.title, fields.title)
  assert.equal(result.doi, '10.1234/example.paper')
  assert.equal(result.publicationDate, '2025-02-14')
  assert.deepEqual(result.tags, ['systems', 'research'])
  assert.equal(result.authors[0].name, 'A. Researcher')
  assert.equal(result.filename, 'paper.pdf')
  assert.equal(result.pdfData, file.buffer)
})

test('requires the core metadata, an author, and a PDF', () => {
  for (const [changed, field] of [
    [{ ...fields, title: '' }, 'title'],
    [{ ...fields, abstract: '' }, 'abstract'],
    [{ ...fields, domain: '' }, 'domain'],
    [{ ...fields, authors: '[]' }, 'authors'],
  ]) {
    assert.throws(() => validatePaperSubmission(changed, file), { field })
  }
  assert.throws(() => validatePaperSubmission(fields, null), { field: 'pdf' })
})

test('rejects invalid DOI, malformed authors, oversized and non-PDF uploads', () => {
  assert.throws(() => validatePaperSubmission({ ...fields, doi: 'not-a-doi' }, file), { field: 'doi' })
  assert.throws(() => validatePaperSubmission({ ...fields, publicationDate: '2025-02-30' }, file), { field: 'publicationDate' })
  assert.throws(() => validatePaperSubmission({ ...fields, authors: '{bad json' }, file), { field: 'authors' })
  assert.throws(() => validatePaperSubmission(fields, { ...file, size: 10 * 1024 * 1024 + 1 }), { field: 'pdf' })
  assert.equal(isPdf(Buffer.from('<html>not a PDF</html>')), false)
  assert.throws(() => validatePaperSubmission(fields, { ...file, buffer: Buffer.from('<html>') }), { field: 'pdf' })
})

test('sanitizes path components from the uploaded filename', () => {
  const result = validatePaperSubmission(fields, { ...file, originalname: '..\\private\\paper.pdf' })
  assert.equal(result.filename, 'paper.pdf')
})

test('rejects empty PDF uploads in both metadata and file validators', () => {
  const empty = { originalname: 'empty.pdf', mimetype: 'application/pdf', size: 0, buffer: Buffer.alloc(0) }
  assert.throws(() => validatePaperSubmission(fields, empty), { field: 'pdf' })
  assert.throws(() => validatePdfFile(empty), { field: 'pdf', code: 'empty' })
  const report = inspectPdfUpload(empty)
  assert.equal(report.status, 'Failed')
  assert.equal(report.errors[0].code, 'empty')
})

test('file filter allows valid PDF MIME/extensions and blocks non-PDF files', () => {
  assert.equal(isAllowedPdfType('paper.pdf', 'application/pdf'), true)
  assert.equal(isAllowedPdfType('paper.pdf', 'application/octet-stream'), true)
  assert.equal(isAllowedPdfType('notes.txt', 'text/plain'), false)
  assert.equal(isAllowedPdfType('photo.png', 'image/png'), false)

  let okResult = null
  pdfUploadFileFilter({}, { originalname: 'paper.pdf', mimetype: 'application/pdf' }, (err, ok) => { okResult = { err, ok } })
  assert.equal(okResult.err, null)
  assert.equal(okResult.ok, true)

  let badResult = null
  pdfUploadFileFilter({}, { originalname: 'virus.exe', mimetype: 'application/x-msdownload' }, (err, ok) => { badResult = { err, ok } })
  assert.equal(badResult.err?.code, 'INVALID_FILE_TYPE')
  assert.equal(badResult.err?.field, 'pdf')
})

test('inspectPdfUpload reports non-PDF disguised as .pdf and oversized files', () => {
  const fake = { originalname: 'fake.pdf', mimetype: 'application/pdf', size: 12, buffer: Buffer.from('not a pdf!!!') }
  const fakeReport = inspectPdfUpload(fake)
  assert.equal(fakeReport.status, 'Failed')
  assert.equal(fakeReport.has_valid_signature, false)
  assert.equal(fakeReport.errors[0].code, 'invalid_pdf')

  const big = { originalname: 'huge.pdf', mimetype: 'application/pdf', size: 10 * 1024 * 1024 + 1, buffer: Buffer.alloc(0) }
  const bigReport = inspectPdfUpload({ ...big, buffer: Buffer.from('%PDF-1.4\n') })
  assert.equal(bigReport.status, 'Failed')
  assert.ok(bigReport.errors.some((e) => e.code === 'too_large'))
})
