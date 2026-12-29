import { createHash } from 'node:crypto'

/**
 * Calculate SHA-256 hash of raw file bytes.
 * @param {Buffer} buffer - The file contents
 * @returns {string} Hex-encoded SHA-256 hash
 */
export function fileHash(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return null
  return createHash('sha256').update(buffer).digest('hex')
}

/**
 * Normalize extracted PDF text for consistent content hashing.
 * - Unicode NFC normalization
 * - Lowercase
 * - Collapse all whitespace (spaces, tabs, newlines) into single spaces
 * - Trim leading/trailing whitespace
 * @param {string} text
 * @returns {string}
 */
export function normalizeText(text) {
  if (typeof text !== 'string') return ''
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Calculate SHA-256 hash of normalized text extracted from a PDF.
 * Returns null if the text is empty or not a string, preventing
 * empty-text false matches.
 * @param {string} text - Raw extracted PDF text
 * @returns {string|null} Hex-encoded SHA-256 hash or null
 */
export function contentHash(text) {
  const normalized = normalizeText(text)
  if (!normalized) return null
  return createHash('sha256').update(normalized, 'utf8').digest('hex')
}

/**
 * Extract text from a PDF buffer using pdf-parse.
 * Returns the raw extracted text string.
 * Throws on corrupted/password-protected PDFs.
 * @param {Buffer} pdfBuffer
 * @returns {Promise<string>}
 */
export async function extractPdfText(pdfBuffer) {
  if (!Buffer.isBuffer(pdfBuffer) || pdfBuffer.length === 0) return ''
  const pdfParseMod = await import('pdf-parse')

  // v2 API: { PDFParse }
  if (pdfParseMod.PDFParse) {
    const parser = new pdfParseMod.PDFParse({ data: pdfBuffer })
    try {
      const result = await parser.getText()
      return result.text ?? ''
    } finally {
      if (typeof parser.destroy === 'function') {
        try {
          await parser.destroy()
        } catch {
          // ignore cleanup errors
        }
      }
    }
  }

  // v1 API: default function
  const pdfParse = pdfParseMod.default || pdfParseMod
  if (typeof pdfParse === 'function') {
    const result = await pdfParse(pdfBuffer, { max: 0 })
    return result.text ?? ''
  }

  throw new Error('Unsupported pdf-parse version')
}

/**
 * Normalize a DOI value for consistent comparison.
 * Strips common URL prefixes and lowercases. Returns null if empty.
 * @param {string|null|undefined} doi
 * @returns {string|null}
 */
export function normalizeDoi(doi) {
  if (!doi || typeof doi !== 'string') return null
  const cleaned = doi
    .trim()
    .replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '')
    .toLowerCase()
  return cleaned || null
}

/**
 * Check the database for an existing paper matching any of the provided fingerprints.
 * Checks file_hash, content_hash, and DOI (all statuses, all users).
 *
 * @param {import('pg').Pool|import('pg').PoolClient} db - Database connection
 * @param {object} fingerprints
 * @param {string|null} fingerprints.fileHash
 * @param {string|null} fingerprints.contentHash
 * @param {string|null} fingerprints.doi - Normalized DOI
 * @returns {Promise<{isDuplicate: boolean, matchType: string|null, existingId: string|null}>}
 */
export async function checkDuplicate(db, { fileHash, contentHash, doi }) {
  // Build conditions dynamically based on which fingerprints are available
  const conditions = []
  const params = []
  let paramIndex = 1

  if (fileHash) {
    conditions.push(`file_hash = $${paramIndex++}`)
    params.push(fileHash)
  }
  if (contentHash) {
    conditions.push(`content_hash = $${paramIndex++}`)
    params.push(contentHash)
  }
  if (doi) {
    conditions.push(`LOWER(TRIM(BOTH FROM REGEXP_REPLACE(doi, '^(?:https?://(?:dx\\.)?doi\\.org/|doi:\\s*)', '', 'i'))) = $${paramIndex++}`)
    params.push(doi)
  }

  if (conditions.length === 0) {
    return { isDuplicate: false, matchType: null, existingId: null }
  }

  const query = `SELECT id, file_hash, content_hash, doi FROM papers WHERE ${conditions.join(' OR ')} LIMIT 1`
  const { rows } = await db.query(query, params)

  if (rows.length === 0) {
    return { isDuplicate: false, matchType: null, existingId: null }
  }

  const match = rows[0]
  let matchType = 'unknown'
  if (fileHash && match.file_hash === fileHash) matchType = 'file_hash'
  else if (contentHash && match.content_hash === contentHash) matchType = 'content_hash'
  else if (doi && normalizeDoi(match.doi) === doi) matchType = 'doi'

  return { isDuplicate: true, matchType, existingId: String(match.id) }
}

export const SHINGLE_WORDS = 5
export const SIGNATURE_SIZE = 128
export const BAND_ROWS = 2
export const MIN_SHINGLES = 40
export const SIMILARITY_FLAG = 0.3

const SEEDS = Array.from({ length: SIGNATURE_SIZE }, (_, i) => Math.imul(i + 1, 0x9e3779b1) >>> 0)

function hashWords(text) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

function mix(x) {
  let h = x
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}

export function shingleHashes(text, size = SHINGLE_WORDS) {
  const words = normalizeText(text).match(/[\p{L}\p{N}]+/gu) ?? []
  const out = new Set()
  for (let i = 0; i + size <= words.length; i += 1) out.add(hashWords(words.slice(i, i + size).join(' ')))
  return out
}

export function minhashSignature(text) {
  const shingles = shingleHashes(text)
  if (shingles.size < MIN_SHINGLES) return { signature: null, shingles: shingles.size }
  const signature = new Array(SIGNATURE_SIZE).fill(0xffffffff)
  for (const shingle of shingles) {
    for (let i = 0; i < SIGNATURE_SIZE; i += 1) {
      const value = mix(shingle ^ SEEDS[i])
      if (value < signature[i]) signature[i] = value
    }
  }
  return { signature, shingles: shingles.size }
}

export function signatureBands(signature) {
  const bands = []
  for (let band = 0; band * BAND_ROWS < signature.length; band += 1) {
    const rows = signature.slice(band * BAND_ROWS, band * BAND_ROWS + BAND_ROWS)
    bands.push({ band, hash: mix(hashWords(rows.join(','))) | 0 })
  }
  return bands
}

export function signatureSimilarity(a, b) {
  if (!a || !b || a.length !== b.length || a.length === 0) return 0
  let same = 0
  for (let i = 0; i < a.length; i += 1) if (Number(a[i]) === Number(b[i])) same += 1
  return same / a.length
}

export async function saveFingerprint(db, paperId, text) {
  const { signature, shingles } = minhashSignature(text)
  await db.query('DELETE FROM paper_lsh WHERE paper_id = $1', [paperId])
  await db.query(
    `INSERT INTO paper_fingerprints (paper_id, signature, shingle_count, updated_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (paper_id) DO UPDATE SET signature = EXCLUDED.signature, shingle_count = EXCLUDED.shingle_count, updated_at = now()`,
    [paperId, signature, shingles],
  )
  if (!signature) {
    await db.query('DELETE FROM paper_similarities WHERE paper_id = $1', [paperId])
    return []
  }
  const bands = signatureBands(signature)
  await db.query(
    'INSERT INTO paper_lsh (paper_id, band, hash) SELECT $1, unnest($2::smallint[]), unnest($3::integer[])',
    [paperId, bands.map((b) => b.band), bands.map((b) => b.hash)],
  )
  const { rows } = await db.query(
    `SELECT f.paper_id, f.signature FROM paper_fingerprints f
     WHERE f.paper_id <> $1 AND f.signature IS NOT NULL AND f.paper_id IN (
       SELECT DISTINCT other.paper_id FROM paper_lsh other
       JOIN paper_lsh mine ON mine.paper_id = $1 AND mine.band = other.band AND mine.hash = other.hash
       WHERE other.paper_id <> $1)`,
    [paperId],
  )
  const matches = rows
    .map((row) => ({ otherId: String(row.paper_id), score: signatureSimilarity(signature, row.signature) }))
    .filter((m) => m.score >= SIMILARITY_FLAG)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
  await db.query('DELETE FROM paper_similarities WHERE paper_id = $1', [paperId])
  if (matches.length) {
    await db.query(
      `INSERT INTO paper_similarities (paper_id, other_id, score)
       SELECT $1, unnest($2::bigint[]), unnest($3::real[])`,
      [paperId, matches.map((m) => m.otherId), matches.map((m) => m.score)],
    )
  }
  return matches
}
