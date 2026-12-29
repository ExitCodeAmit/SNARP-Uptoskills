export const DEFAULT_MAX_PDF_BYTES = 10 * 1024 * 1024
export const ALLOWED_PDF_MIME_TYPES = new Set(['application/pdf', 'application/x-pdf'])

export function isPdf(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length >= 5 && buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))
}

export function sanitizePdfFilename(originalname) {
  return String(originalname || 'paper.pdf')
    .replace(/\\/g, '/')
    .split('/')
    .at(-1)
    .replace(/[\r\n\0]/g, '')
    .slice(0, 255) || 'paper.pdf'
}

export function hasPdfExtension(filename) {
  return /\.pdf$/i.test(String(filename || '').trim())
}

export function isAllowedPdfType(originalname, mimetype) {
  const mime = String(mimetype || '').toLowerCase().split(';')[0].trim()
  if (ALLOWED_PDF_MIME_TYPES.has(mime)) return true
  if ((!mime || mime === 'application/octet-stream') && hasPdfExtension(originalname)) return true
  return false
}

export function pdfUploadFileFilter(_req, file, cb) {
  if (!isAllowedPdfType(file?.originalname, file?.mimetype)) {
    return cb(Object.assign(new Error('Only PDF files are allowed'), {
      status: 400,
      field: 'pdf',
      code: 'INVALID_FILE_TYPE',
    }))
  }
  cb(null, true)
}

export function validatePdfFile(file, maxPdfBytes = DEFAULT_MAX_PDF_BYTES) {
  const limit = Number.isSafeInteger(maxPdfBytes) && maxPdfBytes > 0
    ? Math.min(maxPdfBytes, DEFAULT_MAX_PDF_BYTES)
    : DEFAULT_MAX_PDF_BYTES
  if (!file) throw Object.assign(new Error('Choose a PDF to upload'), { field: 'pdf', code: 'missing' })
  if (!isAllowedPdfType(file.originalname, file.mimetype)) {
    throw Object.assign(new Error('Only PDF files are allowed'), { field: 'pdf', code: 'invalid_type' })
  }
  if (!file.buffer || !Buffer.isBuffer(file.buffer) || file.size === 0 || file.buffer.length === 0) {
    throw Object.assign(new Error('The uploaded PDF file is empty'), { field: 'pdf', code: 'empty' })
  }
  if (file.size > limit || file.buffer.length > limit) {
    throw Object.assign(new Error(`PDF must be ${Math.floor(limit / 1024 / 1024)} MB or smaller`), { field: 'pdf', code: 'too_large' })
  }
  if (!isPdf(file.buffer)) {
    throw Object.assign(new Error('The uploaded file is not a valid PDF'), { field: 'pdf', code: 'invalid_pdf' })
  }
  return {
    filename: sanitizePdfFilename(file.originalname),
    pdfSize: file.buffer.length,
    mimeType: String(file.mimetype || 'application/pdf').toLowerCase().split(';')[0].trim() || 'application/pdf',
    pdfData: file.buffer,
  }
}

export function inspectPdfUpload(file, maxPdfBytes = DEFAULT_MAX_PDF_BYTES) {
  const limit = Number.isSafeInteger(maxPdfBytes) && maxPdfBytes > 0
    ? Math.min(maxPdfBytes, DEFAULT_MAX_PDF_BYTES)
    : DEFAULT_MAX_PDF_BYTES
  const errors = []
  const mimeType = String(file?.mimetype || '').toLowerCase().split(';')[0].trim() || 'unknown'
  const filename = file ? sanitizePdfFilename(file.originalname) : ''
  const size = file ? Math.max(Number(file.size || 0), Buffer.isBuffer(file.buffer) ? file.buffer.length : 0) : 0
  const hasExtension = file ? hasPdfExtension(file.originalname) : false
  const hasValidMime = file ? isAllowedPdfType(file.originalname, file.mimetype) : false
  const hasMagicHeader = file ? isPdf(file.buffer) : false

  if (!file) {
    errors.push({ code: 'missing', message: 'No PDF file was uploaded.' })
  } else {
    if (!hasValidMime) errors.push({ code: 'invalid_type', message: 'Only PDF files are allowed.' })
    if (size === 0) errors.push({ code: 'empty', message: 'The uploaded PDF file is empty.' })
    else if (size > limit) errors.push({ code: 'too_large', message: `PDF must be ${Math.floor(limit / 1024 / 1024)} MB or smaller.` })
    if (size > 0 && !hasMagicHeader) errors.push({ code: 'invalid_pdf', message: 'The uploaded file does not have a valid PDF signature (%PDF-).' })
  }

  return {
    status: errors.length === 0 ? 'Passed' : 'Failed',
    filename,
    size_bytes: size,
    max_size_bytes: limit,
    mime_type: mimeType,
    has_pdf_extension: hasExtension,
    has_valid_signature: hasMagicHeader,
    errors,
  }
}

function readJsonArray(value, field, label) {
  try {
    const parsed = JSON.parse(value ?? '[]')
    if (!Array.isArray(parsed)) throw new Error()
    return parsed
  } catch {
    throw Object.assign(new Error(`${label} must be a valid list`), { field })
  }
}

function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function publicationDate(value) {
  const date = text(value)
  if (!date) return null
  const parsed = new Date(`${date}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw Object.assign(new Error('Enter a valid publication date'), { field: 'publicationDate' })
  }
  return date
}

export function validatePaperSubmission(fields, file, maxPdfBytes = DEFAULT_MAX_PDF_BYTES, { requireFile = true } = {}) {
  const title = text(fields.title)
  const abstract = text(fields.abstract)
  const domain = text(fields.domain)
  const publishedOn = publicationDate(fields.publicationDate)
  const doiInput = text(fields.doi)
  const doi = doiInput.replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '')
  const additionalNotes = text(fields.additionalNotes)

  if (!title) throw Object.assign(new Error('Enter the paper title'), { field: 'title' })
  if (title.length > 300) throw Object.assign(new Error('Paper title must be 300 characters or fewer'), { field: 'title' })
  if (!abstract) throw Object.assign(new Error('Enter the abstract'), { field: 'abstract' })
  if (abstract.length > 20000) throw Object.assign(new Error('Abstract must be 20,000 characters or fewer'), { field: 'abstract' })
  if (!domain) throw Object.assign(new Error('Enter a research domain or category'), { field: 'domain' })
  if (domain.length > 120) throw Object.assign(new Error('Research domain must be 120 characters or fewer'), { field: 'domain' })
  if (doi && (doi.length > 255 || !/^10\.\d{4,9}\/[^\s<>]+$/i.test(doi))) {
    throw Object.assign(new Error('Enter a valid DOI, such as 10.1000/example'), { field: 'doi' })
  }
  if (additionalNotes.length > 5000) throw Object.assign(new Error('Additional notes must be 5,000 characters or fewer'), { field: 'additionalNotes' })

  const tags = readJsonArray(fields.tags, 'tags', 'Research tags')
    .map((tag) => text(tag))
    .filter(Boolean)
  if (tags.length > 20 || tags.some((tag) => tag.length > 40)) {
    throw Object.assign(new Error('Use up to 20 tags, each 40 characters or fewer'), { field: 'tags' })
  }

  const authors = readJsonArray(fields.authors, 'authors', 'Authors').map((author) => {
    if (!author || typeof author !== 'object' || Array.isArray(author)) {
      throw Object.assign(new Error('Each author must include a name'), { field: 'authors' })
    }
    const name = text(author.name)
    const affiliation = text(author.affiliation)
    const email = text(author.email)
    if (!name || name.length > 120 || affiliation.length > 200 || (email && (!/^\S+@\S+\.\S+$/.test(email) || email.length > 255))) {
      throw Object.assign(new Error('Check each author name, affiliation, and email'), { field: 'authors' })
    }
    if (author.user_id != null && !(Number.isSafeInteger(Number(author.user_id)) && Number(author.user_id) > 0)) {
      throw Object.assign(new Error('Check each author account'), { field: 'authors' })
    }
    return author.user_id != null ? { name, affiliation, email, user_id: Number(author.user_id) } : { name, affiliation, email }
  })
  if (!authors.length || authors.length > 25) {
    throw Object.assign(new Error('Add between 1 and 25 authors'), { field: 'authors' })
  }

  const limit = Number.isSafeInteger(maxPdfBytes) && maxPdfBytes > 0
    ? Math.min(maxPdfBytes, DEFAULT_MAX_PDF_BYTES)
    : DEFAULT_MAX_PDF_BYTES
  if (!file && !requireFile) {
    return { title, abstract, doi: doi || null, domain, tags, authors, additionalNotes: additionalNotes || null, filename: null, pdfSize: null, pdfData: null }
  }
  if (!file) throw Object.assign(new Error('Choose a PDF to upload'), { field: 'pdf' })
  if (file.size === 0 || (Buffer.isBuffer(file.buffer) && file.buffer.length === 0)) {
    throw Object.assign(new Error('The uploaded PDF file is empty'), { field: 'pdf' })
  }
  if (file.size > limit) throw Object.assign(new Error(`PDF must be ${Math.floor(limit / 1024 / 1024)} MB or smaller`), { field: 'pdf' })
  if (!isPdf(file.buffer)) throw Object.assign(new Error('The uploaded file is not a valid PDF'), { field: 'pdf' })

  const filename = sanitizePdfFilename(file.originalname)

  return {
    title,
    abstract,
    doi: doi || null,
    domain,
    publicationDate: publishedOn,
    tags,
    authors,
    additionalNotes: additionalNotes || null,
    filename,
    pdfSize: file.size,
    pdfData: file.buffer,
  }
}
