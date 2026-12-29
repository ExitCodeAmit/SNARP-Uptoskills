const MAX_HEADING_LENGTH = 90
const MAX_REFERENCES_SCAN_CHARS = 150_000
const MAX_REFERENCES_RAW_CHARS = 20_000
const MAX_REFERENCE_ENTRIES = 200
const MAX_REFERENCE_ENTRY_CHARS = 500
const MIN_INSUFFICIENT_TEXT_CHARS = 200
const MIN_SECTION_BODY_CHARS = 40

// Optional leading section numbering: "1.", "1.2", "II.", "A)", etc.
const NUM_PREFIX = '(?:(?:\\d{1,2}(?:\\.\\d{1,2})*|[IVX]{1,4}|[A-Z])(?:\\.|\\)|\\s*-)?\\s+)?'
// Optional trailing punctuation allowed on standalone heading lines.
const TAIL = '\\s*[.:\\u2014\\u2013-]?\\s*$'
// Common sentence words that indicate a line is body prose, not a heading.
const PROSE_AFTER_WORD = /^(?:is|was|are|were|has|have|had|of|to|in|for|that|which|can|could|will|would|should|may|might|provides?|shows?|presents?|discusses?|summarizes?|summarises?|describes?|explains?|introduces?|section|part|chapter|figure|table|we|our|this|these|those|the|a|an|it|they|from|with|by|at|on)\b/i

const STOP_AFTER_REFERENCES = /^\s*(?:(?:\d{1,2}(?:\.\d{1,2})*|[IVX]{1,4}|[A-Z])[.)]?\s+)?(?:appendix|appendices|acknowledg(?:e)?ments?|author\s+contributions?|supplementary\s+(?:material|information|data)|biograph(?:y|ies)|about\s+the\s+authors?|funding|conflict(?:s)?\s+of\s+interest|data\s+availability|ethics\s+statement)\b\s*[.:\u2014\u2013-]?\s*$/i

const SECTION_DEFINITIONS = [
  {
    key: 'introduction',
    name: 'Introduction',
    allowInline: false,
    patterns: [
      new RegExp(`^\\s*${NUM_PREFIX}(?:general\\s+)?introduction(?:\\s+(?:and|&)\\s+(?:background|motivation|overview))?${TAIL}`, 'i'),
      new RegExp(`^\\s*${NUM_PREFIX}(?:background|overview)\\s+(?:and|&)\\s+introduction${TAIL}`, 'i'),
    ],
  },
  {
    key: 'literature_review',
    name: 'Literature Review',
    allowInline: false,
    patterns: [
      new RegExp(`^\\s*${NUM_PREFIX}(?:literature\\s+review|review\\s+of\\s+(?:the\\s+)?(?:related\\s+)?literature|literature\\s+survey|related\\s+works?|related\\s+studies|previous\\s+works?|prior\\s+works?|state\\s+of\\s+the\\s+art|theoretical\\s+background|background\\s+(?:and|&)\\s+related\\s+works?|background)${TAIL}`, 'i'),
    ],
  },
  {
    key: 'methodology',
    name: 'Methodology',
    allowInline: false,
    patterns: [
      new RegExp(`^\\s*${NUM_PREFIX}(?:research\\s+)?(?:methodology|methods?|materials?\\s+(?:and|&)\\s+methods?|methods?\\s+(?:and|&)\\s+materials?|data\\s+(?:and|&)\\s+methods?|methodology\\s+(?:and|&)\\s+data|design\\s+(?:and|&)\\s+methodology|proposed\\s+(?:method|methodology|approach|framework|model|system)|experimental\\s+(?:setup|design|methods?|methodology)|study\\s+design|system\\s+architecture|model\\s+architecture|implementation)${TAIL}`, 'i'),
    ],
  },
  {
    key: 'results_and_discussion',
    name: 'Results and Discussion',
    allowInline: false,
    subtypes: {
      combined: [
        new RegExp(`^\\s*${NUM_PREFIX}(?:experimental\\s+|empirical\\s+)?(?:results|findings|analysis)\\s*(?:,|and|&)\\s*discussion${TAIL}`, 'i'),
        new RegExp(`^\\s*${NUM_PREFIX}discussion\\s+(?:and|&)\\s+(?:results|findings)${TAIL}`, 'i'),
      ],
      results: [
        new RegExp(`^\\s*${NUM_PREFIX}(?:experimental\\s+|empirical\\s+|main\\s+|performance\\s+)?(?:results|findings|evaluation|results\\s+(?:and|&)\\s+analysis|data\\s+analysis|analysis)${TAIL}`, 'i'),
      ],
      discussion: [
        new RegExp(`^\\s*${NUM_PREFIX}(?:general\\s+)?discussion${TAIL}`, 'i'),
      ],
    },
  },
  {
    key: 'conclusion',
    name: 'Conclusion',
    allowInline: false,
    patterns: [
      new RegExp(`^\\s*${NUM_PREFIX}(?:conclusions?|concluding\\s+remarks?|final\\s+remarks?|summary\\s+(?:and|&)\\s+conclusions?|conclusions?\\s+(?:and|&)\\s+(?:future\\s+work|recommendations?|outlook|implications?)|future\\s+work\\s+(?:and|&)\\s+conclusions?)${TAIL}`, 'i'),
    ],
  },
  {
    key: 'references',
    name: 'References',
    allowInline: false,
    patterns: [
      new RegExp(`^\\s*${NUM_PREFIX}(?:references|bibliography|works\\s+cited|literature\\s+cited|reference\\s+list|cited\\s+literature|references\\s+(?:and|&)\\s+notes)${TAIL}`, 'i'),
    ],
  },
]

const SUMMARY_CONCLUSION_PATTERN = new RegExp(`^\\s*${NUM_PREFIX}summary${TAIL}`, 'i')
const ABSTRACT_INLINE_PATTERN = /^\s*(?:a\s?b\s?s\s?t\s?r\s?a\s?c\s?t|executive\s+summary|summary)\b\s*[:\u2014\u2013.-]?\s*/i
const KEYWORDS_INLINE_PATTERN = /^\s*(?:key\s?words?|index\s+terms|key\s+terms|subject\s+terms)\b\s*[:\u2014\u2013.-]?\s*/i
const REFERENCE_HEADING_PATTERNS = SECTION_DEFINITIONS.find((s) => s.key === 'references').patterns

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim()

const joinLines = (lines) => lines.reduce((text, line) => (
  /[a-z]-$/.test(text) && /^[a-z]/.test(line) ? text.slice(0, -1) + line : text ? `${text} ${line}` : line
), '')

function looksLikeHeadingLine(text) {
  const trimmed = clean(text)
  if (!trimmed || trimmed.length > MAX_HEADING_LENGTH) return false
  // Lines ending in comma or semicolon are almost always prose or table rows.
  if (/[,;]$/.test(trimmed)) return false
  // Sentences inside parentheses or starting with quotes/bullets aren't section headings.
  if (/^["'“‘(\[]/.test(trimmed)) return false
  return true
}

function matchesHeadingPatterns(text, patterns) {
  if (!looksLikeHeadingLine(text)) return false
  const trimmed = clean(text)
  // Guard against lines like "Introduction is presented" even if regex is loose.
  const withoutTrailing = trimmed.replace(/[.:—–-]+$/, '').trim()
  if (!withoutTrailing) return false
  for (const pattern of patterns) {
    if (pattern.test(trimmed)) return true
  }
  return false
}

function isAnyKnownSectionHeading(text) {
  if (!looksLikeHeadingLine(text)) return false
  for (const def of SECTION_DEFINITIONS) {
    if (def.patterns && matchesHeadingPatterns(text, def.patterns)) return true
    if (def.subtypes) {
      for (const group of Object.values(def.subtypes)) {
        if (matchesHeadingPatterns(text, group)) return true
      }
    }
  }
  return STOP_AFTER_REFERENCES.test(clean(text))
}

function isBodyProseMention(text, keyword) {
  const trimmed = clean(text)
  const re = new RegExp(`^\\s*${NUM_PREFIX}${keyword}\\b\\s+(.+)$`, 'i')
  const match = trimmed.match(re)
  if (!match) return false
  return PROSE_AFTER_WORD.test(match[1])
}

function findHeadingMatches(lines, patterns, { bodySize = 0, guardKeyword = null } = {}) {
  const matches = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const text = clean(line?.text)
    if (!text) continue
    if (guardKeyword && isBodyProseMention(text, guardKeyword)) continue
    if (!matchesHeadingPatterns(text, patterns)) continue
    // If font sizes are known and a line is much smaller than body text (footnote/caption), skip it.
    if (bodySize > 0 && line.size > 0 && line.size < bodySize * 0.75) continue
    matches.push({ index: i, page: line.page ?? null, text })
  }
  return matches
}

function contentCharsAfter(lines, startIndex, maxLines = 80) {
  let chars = 0
  for (let i = startIndex + 1; i < lines.length && i <= startIndex + maxLines; i++) {
    const text = clean(lines[i]?.text)
    if (!text) continue
    if (isAnyKnownSectionHeading(text)) break
    chars += text.length + 1
  }
  return chars
}

function medianSize(lines) {
  const sizes = lines.map((l) => Number(l?.size || 0)).filter((n) => n > 0).sort((a, b) => a - b)
  if (!sizes.length) return 0
  return sizes[Math.floor(sizes.length / 2)]
}

function parseReferenceEntries(rawText) {
  const text = String(rawText ?? '').trim()
  if (!text) return { count: 0, count_method: 'none', entries: [] }

  // 1. Bracketed numeric citations: [1] ..., [2] ...
  const bracketMatches = [...text.matchAll(/(?:^|\s)\[(\d{1,3})\]\s+/g)]
  if (bracketMatches.length >= 2) {
    const entries = []
    for (let i = 0; i < bracketMatches.length && entries.length < MAX_REFERENCE_ENTRIES; i++) {
      const start = bracketMatches[i].index + bracketMatches[i][0].length
      const end = i + 1 < bracketMatches.length ? bracketMatches[i + 1].index : text.length
      const entry = clean(text.slice(start, end))
      if (entry.length >= 10) entries.push(`[${bracketMatches[i][1]}] ${entry}`.slice(0, MAX_REFERENCE_ENTRY_CHARS))
    }
    if (entries.length >= 2) {
      return { count: entries.length, count_method: 'bracketed_numeric', entries }
    }
  } else if (bracketMatches.length === 1) {
    const start = bracketMatches[0].index + bracketMatches[0][0].length
    const entry = clean(text.slice(start))
    if (entry.length >= 15) {
      return {
        count: 1,
        count_method: 'bracketed_numeric',
        entries: [`[${bracketMatches[0][1]}] ${entry}`.slice(0, MAX_REFERENCE_ENTRY_CHARS)],
      }
    }
  }

  // 2. Numbered list style: "1. Author..." or "1) Author..." starting near 1
  const numberedMatches = [...text.matchAll(/(?:^|\s)(\d{1,3})[.)]\s+(?=[A-Z\p{Lu}])/gu)]
    .filter((m) => {
      const num = Number(m[1])
      // Avoid mistaking standalone years like "2023." for reference numbers.
      return num >= 1 && num <= 300
    })
  const sequential = numberedMatches.filter((m, idx) => idx === 0 ? Number(m[1]) === 1 : Number(m[1]) === Number(numberedMatches[idx - 1][1]) + 1)
  if (sequential.length >= 2 || (sequential.length === 1 && Number(sequential[0][1]) === 1 && text.length >= 20)) {
    const entries = []
    for (let i = 0; i < sequential.length && entries.length < MAX_REFERENCE_ENTRIES; i++) {
      const start = sequential[i].index + sequential[i][0].length
      const end = i + 1 < sequential.length ? sequential[i + 1].index : text.length
      const entry = clean(text.slice(start, end))
      if (entry.length >= 15) entries.push(`${sequential[i][1]}. ${entry}`.slice(0, MAX_REFERENCE_ENTRY_CHARS))
    }
    if (entries.length > 0) {
      return { count: entries.length, count_method: 'numbered', entries }
    }
  }

  return { count: 0, count_method: 'unparsed', entries: [] }
}

function parseLineBasedAuthorYearEntries(sectionLines) {
  const authorStart = /^[A-Z\p{Lu}][a-z\p{Ll}'’-]+,\s+(?:[A-Z\p{Lu}]\.|[A-Z\p{Lu}][a-z\p{Ll}]+)/u
  const hasYear = /\b(?:19|20)\d{2}[a-z]?\b/
  const entries = []
  let current = []
  for (const line of sectionLines) {
    const t = clean(line?.text)
    if (!t) continue
    if (authorStart.test(t) && current.length > 0) {
      const joined = clean(joinLines(current))
      if (joined.length >= 20 && hasYear.test(joined)) entries.push(joined.slice(0, MAX_REFERENCE_ENTRY_CHARS))
      current = [t]
    } else {
      current.push(t)
    }
    if (entries.length >= MAX_REFERENCE_ENTRIES) break
  }
  if (current.length > 0 && entries.length < MAX_REFERENCE_ENTRIES) {
    const joined = clean(joinLines(current))
    if (joined.length >= 20 && hasYear.test(joined)) entries.push(joined.slice(0, MAX_REFERENCE_ENTRY_CHARS))
  }
  if (entries.length >= 1 && entries.every((e) => hasYear.test(e))) {
    return { count: entries.length, count_method: 'author_year', entries }
  }
  return { count: 0, count_method: 'unparsed', entries: [] }
}

export function extractReferences(lines = []) {
  const bodySize = medianSize(lines)
  const matches = findHeadingMatches(lines, REFERENCE_HEADING_PATTERNS, { bodySize, guardKeyword: 'references' })
  // Use the last matching heading so a Table of Contents entry near page 1 is ignored.
  const heading = matches.at(-1)
  if (!heading) {
    return {
      found: false,
      heading: null,
      page: null,
      raw_text: '',
      count: 0,
      count_method: 'none',
      entries: [],
      truncated: false,
    }
  }

  const collectedLines = []
  let charCount = 0
  let truncated = false
  for (let i = heading.index + 1; i < lines.length; i++) {
    const text = clean(lines[i]?.text)
    if (!text) continue
    if (STOP_AFTER_REFERENCES.test(text)) break
    if (charCount + text.length > MAX_REFERENCES_SCAN_CHARS) {
      truncated = true
      break
    }
    collectedLines.push(lines[i])
    charCount += text.length + 1
  }

  const joined = clean(joinLines(collectedLines.map((l) => clean(l.text))))
  if (!joined) {
    return {
      found: true,
      heading: heading.text,
      page: heading.page,
      raw_text: '',
      count: 0,
      count_method: 'empty',
      entries: [],
      truncated,
    }
  }

  let parsed = parseReferenceEntries(joined)
  if (parsed.count === 0) {
    const byAuthorYear = parseLineBasedAuthorYearEntries(collectedLines)
    if (byAuthorYear.count > 0) parsed = byAuthorYear
  }

  const rawTruncated = truncated || joined.length > MAX_REFERENCES_RAW_CHARS
  return {
    found: true,
    heading: heading.text,
    page: heading.page,
    raw_text: joined.slice(0, MAX_REFERENCES_RAW_CHARS),
    count: parsed.count,
    count_method: parsed.count_method,
    entries: parsed.entries,
    truncated: rawTruncated,
  }
}

export function validatePaperStructure({
  lines = [],
  title = '',
  abstract = '',
  keywords = [],
  sources = {},
  readability = null,
  references = null,
} = {}) {
  const totalChars = readability ? readability.total_chars : lines.reduce((sum, l) => sum + clean(l?.text).length, 0)
  const insufficientText = totalChars < MIN_INSUFFICIENT_TEXT_CHARS || Boolean(readability?.is_scanned)
  const truncated = Boolean(readability?.truncated)
  const bodySize = medianSize(lines)
  const refs = references ?? extractReferences(lines)

  const make = (key, name, status, details = {}) => ({
    key,
    name,
    status,
    detected: status !== 'Missing' && !details.unverifiable,
    matched_heading: details.matched_heading ?? null,
    page: details.page ?? null,
    reason: details.reason ?? '',
  })

  const missingOrUnverifiable = (key, name, missingReason) => {
    if (insufficientText) {
      return make(key, name, 'Warning', {
        unverifiable: true,
        reason: 'Insufficient readable text to reliably verify this section (the PDF may be scanned or image-only).',
      })
    }
    if (truncated) {
      return make(key, name, 'Warning', {
        unverifiable: true,
        reason: `Section was not found within the inspected portion of the PDF (scan truncated at page/text limit).`,
      })
    }
    return make(key, name, 'Missing', { reason: missingReason })
  }

  const sections = []

  // 1. Title
  const cleanTitle = clean(title)
  if (cleanTitle.length >= 10 && cleanTitle.length <= 300 && (sources.title === 'layout' || sources.title === 'metadata')) {
    sections.push(make('title', 'Title', 'Passed', {
      page: 1,
      reason: sources.title === 'layout' ? 'Title detected from first-page layout.' : 'Title detected from PDF metadata.',
    }))
  } else if (cleanTitle.length > 0) {
    sections.push(make('title', 'Title', 'Warning', {
      page: 1,
      reason: cleanTitle.length < 10
        ? 'Detected title is very short; verify that it is the complete paper title.'
        : 'Title could not be confirmed from standard layout or metadata.',
    }))
  } else {
    sections.push(missingOrUnverifiable('title', 'Title', 'No paper title was detected on the first page or in PDF metadata.'))
  }

  // 2. Abstract
  const cleanAbstract = clean(abstract)
  const hasAbstractHeading = lines.some((l) => (l.page ?? 1) <= 2 && ABSTRACT_INLINE_PATTERN.test(clean(l.text)))
  if (sources.abstract === 'text' && cleanAbstract.length >= 80) {
    sections.push(make('abstract', 'Abstract', 'Passed', {
      matched_heading: 'Abstract',
      page: lines.find((l) => (l.page ?? 1) <= 2 && ABSTRACT_INLINE_PATTERN.test(clean(l.text)))?.page ?? 1,
      reason: 'Abstract section found with readable content.',
    }))
  } else if (hasAbstractHeading || (sources.abstract === 'metadata' && cleanAbstract.length >= 80)) {
    sections.push(make('abstract', 'Abstract', 'Warning', {
      matched_heading: hasAbstractHeading ? 'Abstract' : null,
      reason: hasAbstractHeading
        ? 'Abstract heading found, but the extracted abstract text is very short.'
        : 'Abstract was read from PDF metadata; no Abstract heading was found inside the document text.',
    }))
  } else if (sources.abstract === 'first-paragraph') {
    sections.push(make('abstract', 'Abstract', 'Warning', {
      unverifiable: false,
      page: 1,
      reason: 'No explicit Abstract heading was found; only an opening paragraph was detected.',
    }))
  } else {
    sections.push(missingOrUnverifiable('abstract', 'Abstract', 'No Abstract section was found.'))
  }

  // 3. Keywords
  const hasKeywordsHeading = lines.some((l) => (l.page ?? 1) <= 2 && KEYWORDS_INLINE_PATTERN.test(clean(l.text)))
  if (sources.tags === 'text' && Array.isArray(keywords) && keywords.length > 0) {
    sections.push(make('keywords', 'Keywords', 'Passed', {
      matched_heading: 'Keywords',
      page: lines.find((l) => (l.page ?? 1) <= 2 && KEYWORDS_INLINE_PATTERN.test(clean(l.text)))?.page ?? 1,
      reason: `Keywords section found (${keywords.length} term${keywords.length === 1 ? '' : 's'}).`,
    }))
  } else if (sources.tags === 'metadata' && Array.isArray(keywords) && keywords.length > 0) {
    sections.push(make('keywords', 'Keywords', 'Warning', {
      reason: 'Keywords were found in PDF metadata, but no Keywords heading appeared in the paper text.',
    }))
  } else if (hasKeywordsHeading) {
    sections.push(make('keywords', 'Keywords', 'Warning', {
      matched_heading: 'Keywords',
      reason: 'Keywords heading found, but no individual keyword terms could be parsed.',
    }))
  } else {
    sections.push(missingOrUnverifiable('keywords', 'Keywords', 'No Keywords or Index Terms section was found.'))
  }

  // 4–6: Introduction, Literature Review, Methodology
  for (const key of ['introduction', 'literature_review', 'methodology']) {
    const def = SECTION_DEFINITIONS.find((s) => s.key === key)
    const found = findHeadingMatches(lines, def.patterns, { bodySize, guardKeyword: key === 'introduction' ? 'introduction' : null })[0]
    if (!found) {
      sections.push(missingOrUnverifiable(def.key, def.name, `No ${def.name} section heading was found.`))
      continue
    }
    const chars = contentCharsAfter(lines, found.index)
    if (chars >= MIN_SECTION_BODY_CHARS) {
      sections.push(make(def.key, def.name, 'Passed', {
        matched_heading: found.text,
        page: found.page,
        reason: `${def.name} section found.`,
      }))
    } else {
      sections.push(make(def.key, def.name, 'Warning', {
        matched_heading: found.text,
        page: found.page,
        reason: `${def.name} heading found, but very little readable text follows it.`,
      }))
    }
  }

  // 7. Results and Discussion
  const rdDef = SECTION_DEFINITIONS.find((s) => s.key === 'results_and_discussion')
  const combinedMatch = findHeadingMatches(lines, rdDef.subtypes.combined, { bodySize })[0]
  const resultsMatch = findHeadingMatches(lines, rdDef.subtypes.results, { bodySize })[0]
  const discussionMatch = findHeadingMatches(lines, rdDef.subtypes.discussion, { bodySize })[0]
  if (combinedMatch) {
    const chars = contentCharsAfter(lines, combinedMatch.index)
    sections.push(make('results_and_discussion', 'Results and Discussion', chars >= MIN_SECTION_BODY_CHARS ? 'Passed' : 'Warning', {
      matched_heading: combinedMatch.text,
      page: combinedMatch.page,
      reason: chars >= MIN_SECTION_BODY_CHARS
        ? 'Combined Results and Discussion section found.'
        : 'Results and Discussion heading found, but very little readable text follows it.',
    }))
  } else if (resultsMatch && discussionMatch) {
    sections.push(make('results_and_discussion', 'Results and Discussion', 'Passed', {
      matched_heading: `${resultsMatch.text} / ${discussionMatch.text}`,
      page: resultsMatch.page,
      reason: 'Separate Results and Discussion sections were both found.',
    }))
  } else if (resultsMatch || discussionMatch) {
    const match = resultsMatch || discussionMatch
    const missingPart = resultsMatch ? 'Discussion' : 'Results'
    sections.push(make('results_and_discussion', 'Results and Discussion', 'Warning', {
      matched_heading: match.text,
      page: match.page,
      reason: `Found "${match.text}", but no separate ${missingPart} heading was detected.`,
    }))
  } else {
    sections.push(missingOrUnverifiable('results_and_discussion', 'Results and Discussion', 'No Results or Discussion section heading was found.'))
  }

  // 8. Conclusion
  const concDef = SECTION_DEFINITIONS.find((s) => s.key === 'conclusion')
  let conclusionMatch = findHeadingMatches(lines, concDef.patterns, { bodySize, guardKeyword: 'conclusion' }).at(-1)
  if (!conclusionMatch) {
    // Only treat standalone "Summary" as Conclusion if it is not near the very top of page 1 (Abstract slot).
    const totalLines = lines.length
    const summaryMatches = findHeadingMatches(lines, [SUMMARY_CONCLUSION_PATTERN], { bodySize })
      .filter((m) => (m.page ?? 1) > 1 || m.index >= Math.floor(totalLines * 0.4))
    conclusionMatch = summaryMatches.at(-1)
  }
  if (!conclusionMatch) {
    sections.push(missingOrUnverifiable('conclusion', 'Conclusion', 'No Conclusion section heading was found.'))
  } else {
    const chars = contentCharsAfter(lines, conclusionMatch.index)
    sections.push(make('conclusion', 'Conclusion', chars >= MIN_SECTION_BODY_CHARS ? 'Passed' : 'Warning', {
      matched_heading: conclusionMatch.text,
      page: conclusionMatch.page,
      reason: chars >= MIN_SECTION_BODY_CHARS
        ? 'Conclusion section found.'
        : 'Conclusion heading found, but very little readable text follows it.',
    }))
  }

  // 9. References
  if (refs.found && (refs.count > 0 || refs.raw_text.length >= MIN_SECTION_BODY_CHARS)) {
    const countNote = refs.count > 0
      ? `Detected ${refs.count} reference entr${refs.count === 1 ? 'y' : 'ies'} (${refs.count_method}).`
      : 'References section text extracted, but individual entries could not be reliably counted.'
    sections.push(make('references', 'References', refs.count > 0 ? 'Passed' : 'Warning', {
      matched_heading: refs.heading,
      page: refs.page,
      reason: refs.truncated ? `${countNote} (Reference text was truncated at safety limit.)` : countNote,
    }))
  } else if (refs.found) {
    sections.push(make('references', 'References', 'Warning', {
      matched_heading: refs.heading,
      page: refs.page,
      reason: 'References heading found, but little or no readable reference text follows it.',
    }))
  } else {
    sections.push(missingOrUnverifiable('references', 'References', 'No References or Bibliography section was found.'))
  }

  return sections
}

export function mapPdfErrorToHttp(err) {
  const code = err?.code ?? 'unreadable'
  if (code === 'busy') {
    return {
      status: 503,
      code: 'busy',
      message: 'The server is reading other PDFs. Try again in a few seconds.',
    }
  }
  if (code === 'empty') {
    return {
      status: 400,
      code: 'empty',
      message: 'The uploaded PDF file is empty.',
    }
  }
  if (code === 'invalid_pdf') {
    return {
      status: 400,
      code: 'invalid_pdf',
      message: 'The selected file is not a valid PDF.',
    }
  }
  if (code === 'timeout') {
    return {
      status: 422,
      code: 'timeout',
      message: 'This PDF took too long to read. Fill in the details by hand.',
    }
  }
  if (code === 'password_protected') {
    return {
      status: 422,
      code: 'password_protected',
      message: 'This PDF is password-protected. Remove the password and try again.',
    }
  }
  if (code === 'corrupted') {
    return {
      status: 422,
      code: 'corrupted',
      message: 'This PDF appears to be corrupted or damaged. Upload a valid PDF file.',
    }
  }
  return {
    status: 422,
    code: 'unreadable',
    message: 'We could not read this PDF. It may be damaged or protected; fill in the details by hand.',
  }
}

function emptyReadability() {
  return {
    status: 'empty',
    total_pages: 0,
    pages_checked: 0,
    readable_pages: 0,
    unreadable_pages: 0,
    empty_pages: 0,
    page_errors: [],
    total_chars: 0,
    avg_chars_per_page: 0,
    is_scanned: false,
    needs_ocr: false,
    truncated: false,
  }
}

function emptyReferences() {
  return {
    found: false,
    heading: null,
    page: null,
    count: 0,
    count_method: 'none',
    entries: [],
    truncated: false,
    raw_text_length: 0,
  }
}

export function buildErrorValidationReport({ fileValidation = null, errorCode = 'unreadable', errorMessage = 'The PDF could not be read.' } = {}) {
  const fv = fileValidation ?? {
    status: 'Failed',
    filename: '',
    size_bytes: 0,
    max_size_bytes: 10 * 1024 * 1024,
    mime_type: 'unknown',
    has_pdf_extension: false,
    has_valid_signature: false,
    errors: [],
  }
  const errors = fv.errors?.length ? [...fv.errors] : [{ code: errorCode, message: errorMessage }]
  if (fv.errors?.length && errorCode && !errors.some((e) => e.code === errorCode)) {
    errors.push({ code: errorCode, message: errorMessage })
  }
  const recommendations = []
  if (errorCode === 'password_protected') {
    recommendations.push('Remove the password protection from the PDF and re-upload an unlocked copy.')
  } else if (errorCode === 'corrupted') {
    recommendations.push('Export or save a fresh copy of the PDF and try uploading it again.')
  } else if (errorCode === 'empty') {
    recommendations.push('Choose a non-empty PDF file containing your research paper.')
  } else if (errorCode === 'invalid_pdf' || errorCode === 'invalid_type') {
    recommendations.push('Upload a genuine PDF file (.pdf) with a valid PDF header.')
  } else if (errorCode === 'too_large') {
    recommendations.push('Compress or reduce the PDF file size to 10 MB or smaller.')
  } else if (errorCode === 'timeout') {
    recommendations.push('Try uploading a smaller or simpler PDF, or enter the paper details manually.')
  } else {
    recommendations.push('Check that the PDF opens properly in a PDF viewer and try again.')
  }

  return {
    filename: fv.filename || '',
    overall_status: 'Failed',
    file_validation: fv,
    readability: emptyReadability(),
    page_count: 0,
    text_extraction: {
      status: 'Failed',
      text_found: false,
      total_chars: 0,
      avg_chars_per_page: 0,
      is_scanned: false,
      needs_ocr: false,
      truncated: false,
    },
    extracted_metadata: {
      title: null,
      abstract: null,
      authors: [],
      doi: null,
      keywords: [],
      research_domain: null,
      sources: { title: null, abstract: null, authors: null, tags: null },
      looks_like_paper: false,
    },
    authors: [],
    doi: null,
    keywords: [],
    research_domain: null,
    section_validation: [],
    references: emptyReferences(),
    missing_sections: [],
    warnings: [],
    errors,
    recommendations,
  }
}

export function buildValidationReport({ fileValidation = null, analysis = {} } = {}) {
  const fv = fileValidation ?? {
    status: 'Passed',
    filename: '',
    size_bytes: 0,
    max_size_bytes: 10 * 1024 * 1024,
    mime_type: 'application/pdf',
    has_pdf_extension: true,
    has_valid_signature: true,
    errors: [],
  }
  const readability = analysis.readability ?? emptyReadability()
  const sources = analysis.sources ?? { title: null, abstract: null, authors: null, tags: null }
  const sectionValidation = Array.isArray(analysis.sections) ? analysis.sections : []
  const refsRaw = analysis.references ?? null
  const references = refsRaw ? {
    found: Boolean(refsRaw.found),
    heading: refsRaw.heading ?? null,
    page: refsRaw.page ?? null,
    count: Number(refsRaw.count || 0),
    count_method: refsRaw.count_method ?? 'none',
    entries: Array.isArray(refsRaw.entries) ? refsRaw.entries : [],
    truncated: Boolean(refsRaw.truncated),
    raw_text_length: typeof refsRaw.raw_text === 'string' ? refsRaw.raw_text.length : Number(refsRaw.raw_text_length || 0),
  } : emptyReferences()

  // Never invent missing metadata: only include genuinely extracted keywords (not auto-generated tags).
  const realKeywords = (sources.tags === 'text' || sources.tags === 'metadata') && Array.isArray(analysis.tags)
    ? analysis.tags.filter(Boolean)
    : []
  const authors = Array.isArray(analysis.authors) ? analysis.authors : []
  const title = clean(analysis.title) || null
  const abstract = clean(analysis.abstract) || null
  const doi = clean(analysis.doi) || null
  const domain = clean(analysis.domain) || null
  const pageCount = Number(analysis.pages ?? readability.total_pages ?? 0)

  const errors = [...(fv.errors ?? [])]
  const warnings = []
  const recommendations = []

  const textExtractionStatus = readability.is_scanned || readability.status === 'empty'
    ? 'Warning'
    : readability.unreadable_pages > 0
      ? 'Warning'
      : analysis.text_found
        ? 'Passed'
        : 'Warning'

  if (readability.is_scanned) {
    warnings.push({
      code: 'scanned_pdf',
      message: 'This PDF appears to be scanned or image-only with little or no selectable text.',
    })
    recommendations.push('Run OCR on the PDF so text, sections, and references can be extracted accurately.')
  }
  if (readability.unreadable_pages > 0) {
    warnings.push({
      code: 'unreadable_pages',
      message: `${readability.unreadable_pages} of ${readability.pages_checked} checked page(s) could not be read.`,
    })
    recommendations.push('Check the unreadable pages and re-export the PDF if any pages appear blank or broken.')
  }
  if (readability.truncated) {
    warnings.push({
      code: 'scan_truncated',
      message: `PDF analysis stopped at the safety limit (${readability.pages_checked} of ${pageCount} pages checked).`,
    })
  }
  if (analysis.looks_like_paper === false && !readability.is_scanned) {
    warnings.push({
      code: 'not_standard_paper',
      message: 'The document does not clearly show standard research paper elements (abstract heading, authors, or keywords).',
    })
  }

  const missingSections = []
  for (const section of sectionValidation) {
    if (section.status === 'Missing') {
      missingSections.push(section.name)
      warnings.push({
        code: `missing_${section.key}`,
        section: section.name,
        message: section.reason || `${section.name} section is missing.`,
      })
    } else if (section.status === 'Warning') {
      warnings.push({
        code: `warning_${section.key}`,
        section: section.name,
        message: section.reason || `${section.name} section needs review.`,
      })
    }
  }

  if (missingSections.length > 0) {
    recommendations.push(`Consider adding the missing section(s): ${missingSections.join(', ')}.`)
  }
  if (!doi) {
    recommendations.push('Add a DOI if this paper has already been published or assigned one.')
  }
  if (references.found && references.count_method === 'unparsed') {
    recommendations.push('Format references consistently (for example [1], [2] or numbered entries) so they can be counted reliably.')
  }

  const overallStatus = errors.length > 0 || fv.status === 'Failed'
    ? 'Failed'
    : warnings.length > 0
      ? 'Warning'
      : 'Passed'

  return {
    filename: fv.filename || '',
    overall_status: overallStatus,
    file_validation: fv,
    readability,
    page_count: pageCount,
    text_extraction: {
      status: textExtractionStatus,
      text_found: Boolean(analysis.text_found),
      total_chars: readability.total_chars,
      avg_chars_per_page: readability.avg_chars_per_page,
      is_scanned: Boolean(readability.is_scanned),
      needs_ocr: Boolean(readability.needs_ocr),
      truncated: Boolean(readability.truncated),
    },
    extracted_metadata: {
      title,
      abstract,
      authors,
      doi,
      keywords: realKeywords,
      research_domain: domain,
      sources,
      looks_like_paper: Boolean(analysis.looks_like_paper),
    },
    authors,
    doi,
    keywords: realKeywords,
    research_domain: domain,
    section_validation: sectionValidation,
    references,
    missing_sections: missingSections,
    warnings,
    errors,
    recommendations: [...new Set(recommendations)],
  }
}
