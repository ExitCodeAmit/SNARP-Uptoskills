export const FLAG_THRESHOLD = 30
export const HEURISTIC_MODEL_VERSION = 'snarp-heuristic-v2'
export const AI_MODEL_VERSION = 'gemini-contextual-v2'

export const FLAG_TARGET_TYPES = ['post', 'comment', 'paper_comment', 'reel_comment', 'paper', 'reel']
export const COMMENT_TARGETS = new Set(['comment', 'paper_comment', 'reel_comment'])

export const FLAG_CATEGORIES = {
  spam: 'Spam',
  abusive: 'Abusive content',
  suspicious_submission: 'Suspicious submission',
  inappropriate_comment: 'Inappropriate comment',
  mixed: 'Multiple concerns',
}

export const FLAG_STATUSES = ['clear', 'pending', 'reviewed', 'escalated', 'actioned', 'dismissed']
export const FLAG_SEVERITIES = ['low', 'medium', 'high', 'critical']
export const FLAG_RECOMMENDATIONS = ['approve', 'review', 'warn', 'reject', 'escalate', 'remove']

export const FLAG_ACTIONS = {
  approve: { from: ['pending', 'reviewed', 'escalated'], to: 'reviewed', resolution: 'approved' },
  reject: { from: ['pending', 'reviewed', 'escalated'], to: 'actioned', resolution: 'rejected' },
  escalate: { from: ['pending', 'reviewed'], to: 'escalated', resolution: 'escalated' },
  dismiss: { from: ['pending', 'reviewed', 'escalated'], to: 'dismissed', resolution: 'dismissed' },
  warn: { from: ['pending', 'reviewed', 'escalated'], to: 'actioned', resolution: 'warned' },
  remove: { from: ['pending', 'reviewed', 'escalated'], to: 'actioned', resolution: 'removed' },
}

export const FLAG_WARNING_MESSAGE = 'Your content was flagged by our moderation system and reviewed by a moderator for violating SNARP community standards. Repeated violations may result in account suspension.'

export const flagAction = (action) => FLAG_ACTIONS[action] ?? null

export function severityForScore(score) {
  if (score >= 80) return 'critical'
  if (score >= 60) return 'high'
  if (score >= 30) return 'medium'
  return 'low'
}

export const RISK_LEVEL_LABELS = {
  low: 'Low Risk',
  medium: 'Medium Risk',
  high: 'High Risk',
  critical: 'Critical Risk',
}

export function computeSubScores(reasons = []) {
  let spam = 0
  let abuse = 0
  for (const r of reasons) {
    const w = Number(r?.weight ?? 0)
    if (!Number.isFinite(w) || w <= 0) continue
    if (r.category === 'spam') {
      spam += w
    } else if (r.category === 'abusive') {
      abuse += w
    } else if (r.category === 'inappropriate_comment') {
      if (['excessive_links', 'spam_phrase', 'excessive_caps', 'repeated_chars', 'word_repetition'].includes(r.code)) {
        spam += w
      } else {
        abuse += w
      }
    }
  }
  return {
    spamScore: Math.min(100, Math.round(spam)),
    abuseScore: Math.min(100, Math.round(abuse)),
  }
}

const URL_RE = /https?:\/\/[^\s<>()]+/gi
const SHORTENER_RE = /https?:\/\/(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|rb\.gy|cutt\.ly|is\.gd|shorturl\.at)\/[^\s<>()]+/gi
const RAW_IP_URL_RE = /https?:\/\/(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?(?:\/[^\s<>()]*)?/gi

const SPAM_PHRASES = [
  /\b(?:free\s+(?:crypto|bitcoin|eth|nft|money|followers|subscribers|gift\s*card))\b/i,
  /\b(?:earn\s+\$?\d[\d,.]*\s*(?:per|a|\/)\s*(?:day|hour|week|month))\b/i,
  /\b(?:make\s+money\s+(?:fast|online\s+now))\b/i,
  /\b(?:dm\s+(?:me|us)\s+for\s+(?:promo|promotion|deals?|guaranteed|cheap))\b/i,
  /\b(?:click\s+(?:here|the\s+link\s+below|now)\s+to\s+(?:claim|win|earn))\b/i,
  /\b(?:guaranteed\s+(?:profit|returns?|income)|100%\s+guaranteed\s+win)\b/i,
  /\b(?:whatsapp\s+(?:me|us|\+?\d{7,})|telegram\s*[:@]|join\s+(?:our|my)\s+telegram)\b/i,
  /\b(?:buy\s+(?:cheap|real)\s+(?:followers|views|likes|essay|thesis|paper))\b/i,
  /\b(?:double\s+your\s+(?:money|bitcoin|crypto))\b/i,
  /\b(?:casino|sports\s+betting|online\s+slots|viagra|cialis)\b/i,
  /\b(?:limited\s+time\s+offer|act\s+now|buy\s+now\s+and\s+save|exclusive\s+discount|use\s+(?:promo\s+)?code)\b/i,
  /\b(?:passive\s+income|get\s+rich\s+quick|crypto\s+signals?|guaranteed\s+roi|financial\s+freedom\s+now)\b/i,
  /\b(?:link\s+in\s+(?:my\s+)?bio|subscribe\s+for\s+more|check\s+out\s+my\s+store)\b/i,
]

const THREAT_PATTERNS = [
  /\b(?:i(?:'ll| will| am going to)\s+(?:kill|murder|hurt|find|doxx?|destroy|beat)\s+(?:you|them|him|her))\b/i,
  /\b(?:go\s+kill\s+yourself|kys\b|kill\s+yourself)\b/i,
  /\b(?:hope\s+you\s+die|you\s+should\s+die|burn\s+in\s+hell)\b/i,
  /\b(?:death\s+threat|swat\s+you|leak\s+your\s+(?:address|phone|nudes|info))\b/i,
]

const HATE_AND_SEVERE_ABUSE_PATTERNS = [
  /\b(?:subhuman|vermin|go\s+back\s+to\s+where\s+you\s+came\s+from)\b/i,
  /\b(?:you\s+(?:people|idiots?)\s+don'?t\s+deserve\s+to\s+(?:live|exist|be\s+here))\b/i,
  /\b(?:f+u+c+k+(?:ing|ed|er|ers|s)?|f[\W_*]+c?k|motherf+u+c+k+e*r*|piece\s+of\s+shit|son\s+of\s+a\s+bitch)\b/i,
  /\b(?:shut\s+the\s+f+u+c+k+\s+up|stfu|sh+i+t+(?:ty|head)?|sh[\W_*]+t|bullshit|asshole|dickhead|dick|bastard|cunt|bitch(?:es)?|slut|whore|pussy)\b/i,
  /\b(?:retard(?:ed)?|faggot|nigger|kike|spic|chink)\b/i,
]

const TOXIC_COMMENT_PATTERNS = [
  /\b(?:you(?:'re|\s+are)\s+(?:an?\s+)?(?:idiot|moron|loser|stupid|dumb|trash|garbage|pathetic|clown|fraud|fake))\b/i,
  /\b(?:this\s+is\s+(?:pure\s+)?(?:trash|garbage|dogshit|bullshit|crap|worthless|a\s+joke))\b/i,
  /\b(?:shut\s+up\s+(?:idiot|moron|loser|dummy)|nobody\s+cares\s+(?:about\s+)?your\s+(?:trash|garbage|stupid))\b/i,
  /\b(?:scam(?:mer)?|total\s+fraud|fake\s+author|stop\s+spamming\s+this\s+trash)\b/i,
  /\b(?:nobody\s+likes\s+you|everyone\s+hates\s+you|you(?:'re|\s+are)\s+worthless|pathetic\s+excuse|you\s+should\s+quit)\b/i,
  /\b(?:check\s+out\s+my\s+(?:channel|profile|page|link|bio)|follow\s+me\s+back|sub\s*4\s*sub)\b/i,
]

const PLACEHOLDER_PATTERNS = [
  /\blorem\s+ipsum\b/i,
  /\b(?:dolor\s+sit\s+amet|consectetur\s+adipiscing)\b/i,
  /\b(?:asdf(?:gh|jk)?|qwerty(?:ui)?|zxcvbn|abcdefg){1,}\b/i,
  /^(?:test(?:ing)?\s*){1,5}[.!?]*$/i,
  /^(?:sample|demo|placeholder|dummy|untitled)\s*(?:paper|post|text|content|submission)?\s*\d*[.!?]*$/i,
]

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g
const REPEATED_CHARS_RE = /(.)\1{6,}/i
const DOI_VALID_RE = /^10\.\d{4,9}\/[-._;()/:A-Z0-9]+$/i

function safeExcerpt(text, max = 280) {
  const cleaned = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (cleaned.length <= max) return cleaned
  return `${cleaned.slice(0, max - 1).trimEnd()}…`
}

function capsRatio(text) {
  const letters = text.match(/[A-Za-z]/g) ?? []
  if (letters.length < 18) return 0
  const upper = letters.filter((ch) => ch === ch.toUpperCase()).length
  return upper / letters.length
}

function repeatedWordRatio(text) {
  const words = text.toLowerCase().match(/[a-z]{3,}/g) ?? []
  if (words.length < 8) return 0
  const counts = new Map()
  for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1)
  let top = 0
  for (const n of counts.values()) if (n > top) top = n
  return top / words.length
}

function isGibberish(text) {
  const cleaned = text.trim()
  if (cleaned.length < 12) return false
  const alpha = (cleaned.match(/[a-z]/gi) ?? []).length
  const total = cleaned.replace(/\s+/g, '').length
  if (!total) return false
  if (alpha / total < 0.35 && cleaned.length >= 20) return true
  const words = cleaned.split(/\s+/).filter((w) => w.length >= 10)
  const vowelLess = words.filter((w) => /^[a-z]+$/i.test(w) && !/[aeiouy]/i.test(w))
  return vowelLess.length >= 2
}

function matchFirst(patterns, text) {
  for (const re of patterns) {
    const match = text.match(re)
    if (match) return match[0]
  }
  return null
}

function pickPrimaryCategory(reasons, targetType) {
  if (!reasons.length) return null
  const totals = new Map()
  for (const r of reasons) {
    totals.set(r.category, (totals.get(r.category) ?? 0) + r.weight)
  }
  const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1])
  if (ranked.length >= 2 && ranked[1][1] >= 25 && ranked[1][1] >= ranked[0][1] * 0.65) {
    return 'mixed'
  }
  const top = ranked[0][0]
  if (COMMENT_TARGETS.has(targetType) && top === 'abusive') return 'abusive'
  return top
}

/**
 * Analyze text content (and optional metadata) for spam, abuse,
 * suspicious submissions, and inappropriate comments.
 */
export function analyzeContent({
  targetType = 'post',
  title = '',
  text = '',
  doi = '',
  recentPostCount = 0,
  duplicateRecent = false,
  similarityScore = 0,
} = {}) {
  const isComment = COMMENT_TARGETS.has(targetType)
  const isPaper = targetType === 'paper'
  const combined = [title, text].filter(Boolean).join('\n').trim()
  const reasons = []
  const seenCodes = new Set()

  const add = (code, label, category, weight, evidence = '') => {
    if (seenCodes.has(code)) return
    seenCodes.add(code)
    reasons.push({ code, label, category, weight, ...(evidence ? { evidence: safeExcerpt(evidence, 120) } : {}) })
  }

  if (!combined) {
    return {
      flagged: false,
      score: 0,
      riskScore: 0,
      severity: 'low',
      riskLevel: RISK_LEVEL_LABELS.low,
      spamScore: 0,
      abuseScore: 0,
      confidenceScore: null,
      category: null,
      reasons: [],
      excerpt: '',
      modelVersion: HEURISTIC_MODEL_VERSION,
    }
  }

  // 1. Threats & severe abuse
  const threatMatch = matchFirst(THREAT_PATTERNS, combined)
  if (threatMatch) {
    add('threat', 'Violent threat or self-harm encouragement', 'abusive', 75, threatMatch)
  }

  const abuseMatch = matchFirst(HATE_AND_SEVERE_ABUSE_PATTERNS, combined)
  if (abuseMatch) {
    add('abusive_language', 'Abusive, hateful, or severely profane language', 'abusive', 50, abuseMatch)
  }

  // 2. Inappropriate / toxic comments
  const toxicMatch = matchFirst(TOXIC_COMMENT_PATTERNS, combined)
  if (toxicMatch) {
    add(
      isComment ? 'inappropriate_comment' : 'hostile_language',
      isComment ? 'Hostile or inappropriate comment' : 'Hostile or insulting language',
      isComment ? 'inappropriate_comment' : 'abusive',
      isComment ? 35 : 30,
      toxicMatch,
    )
  }

  // 3. Spam signals
  const urls = combined.match(URL_RE) ?? []
  const uniqueUrls = new Set(urls.map((u) => u.toLowerCase()))
  const shortUrls = combined.match(SHORTENER_RE) ?? []
  const rawIpUrls = combined.match(RAW_IP_URL_RE) ?? []

  if (urls.length >= 4 || (isComment && urls.length >= 2)) {
    add('excessive_links', `Excessive number of links (${urls.length})`, isComment ? 'inappropriate_comment' : 'spam', isComment ? 35 : 30, urls.slice(0, 2).join(', '))
  }
  if (urls.length >= 3 && uniqueUrls.size < urls.length) {
    add('duplicate_links', 'Repeated promotional links', 'spam', 20, urls[0])
  }
  if (shortUrls.length > 0) {
    add('shortened_url', 'Shortened or obfuscated URL', 'spam', isPaper ? 35 : 22, shortUrls[0])
  }
  if (rawIpUrls.length > 0) {
    add('raw_ip_url', 'Direct IP-address link (possible phishing)', 'spam', 40, rawIpUrls[0])
  }

  const spamMatch = matchFirst(SPAM_PHRASES, combined)
  if (spamMatch) {
    add('spam_phrase', 'Commercial spam or scam wording', isComment ? 'inappropriate_comment' : 'spam', 40, spamMatch)
  }

  const emails = combined.match(EMAIL_RE) ?? []
  const phones = combined.match(PHONE_RE) ?? []
  if ((threatMatch || abuseMatch) && (emails.length > 0 || phones.length > 0)) {
    add('potential_doxxing', 'Personal contact details inside hostile content', 'abusive', 35, emails[0] || phones[0])
  } else if (phones.length >= 2 && spamMatch) {
    add('spam_contact_info', 'Repeated phone numbers in promotional message', 'spam', 20, phones[0])
  }

  // 4. Formatting / flooding signals
  const caps = capsRatio(combined)
  if (caps >= 0.72 && combined.length >= 20) {
    add('excessive_caps', 'Excessive use of capital letters', isComment ? 'inappropriate_comment' : 'spam', 22, combined)
  }

  const repeatedChar = combined.match(REPEATED_CHARS_RE)
  if (repeatedChar) {
    add('repeated_chars', 'Excessive repeated characters', isComment ? 'inappropriate_comment' : 'spam', 18, repeatedChar[0])
  }

  const repWord = repeatedWordRatio(combined)
  if (repWord >= 0.42 && combined.split(/\s+/).length >= 10) {
    add('word_repetition', 'Highly repetitive text (possible flooding)', isComment ? 'inappropriate_comment' : 'spam', 26, combined)
  }

  // 5. Behavioral signals (burst & duplicates)
  if (duplicateRecent) {
    add('duplicate_burst', 'Duplicate content posted repeatedly in a short window', 'spam', 45)
  }
  if (recentPostCount >= 6) {
    add('high_frequency', `Unusually high submission rate (${recentPostCount} items recently)`, isPaper ? 'suspicious_submission' : 'spam', 30)
  }

  // 6. Suspicious submissions (papers and posts)
  const placeholderMatch = matchFirst(PLACEHOLDER_PATTERNS, combined)
  if (placeholderMatch && (isPaper || targetType === 'post')) {
    add('placeholder_content', 'Placeholder or test text detected', 'suspicious_submission', isPaper ? 45 : 30, placeholderMatch)
  }

  if (isGibberish(combined)) {
    add('gibberish_text', 'Text appears to be gibberish or low-entropy input', 'suspicious_submission', isPaper ? 45 : 28, combined)
  }

  if (isPaper) {
    if (String(title ?? '').trim().length > 0 && String(title ?? '').trim().length < 10) {
      add('short_title', 'Paper title is unusually short', 'suspicious_submission', 20, title)
    }
    if (String(text ?? '').trim().length > 0 && String(text ?? '').trim().length < 40) {
      add('short_abstract', 'Paper abstract is unusually short or incomplete', 'suspicious_submission', 26, text)
    }
    const cleanDoi = String(doi ?? '').trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '')
    if (cleanDoi && !DOI_VALID_RE.test(cleanDoi)) {
      add('suspicious_doi', 'Provided DOI does not match standard format', 'suspicious_submission', 22, doi)
    }
    if (urls.length >= 2) {
      add('paper_spam_links', 'Multiple external links inside submission metadata', 'suspicious_submission', 26, urls.slice(0, 2).join(', '))
    }
    if (similarityScore >= 0.8) {
      add('high_similarity', `Very high text overlap (${Math.round(similarityScore * 100)}%) with an existing paper`, 'suspicious_submission', 45)
    }
  }

  const rawScore = reasons.reduce((sum, r) => sum + r.weight, 0)
  const score = Math.min(100, Math.round(rawScore))
  const severity = severityForScore(score)
  const { spamScore, abuseScore } = computeSubScores(reasons)
  const flagged = score >= FLAG_THRESHOLD
  const category = flagged ? pickPrimaryCategory(reasons, targetType) : null

  return {
    flagged,
    score,
    riskScore: score,
    severity,
    riskLevel: RISK_LEVEL_LABELS[severity],
    spamScore,
    abuseScore,
    // Rule-based risk scores are uncalibrated heuristics, not probabilities.
    confidenceScore: null,
    category,
    reasons,
    excerpt: safeExcerpt(combined),
    modelVersion: HEURISTIC_MODEL_VERSION,
  }
}

export function suggestAction({ severity, category, reasons = [], priorFlags = 0 } = {}) {
  const hasThreat = reasons.some((r) => r.code === 'threat' || r.code === 'potential_doxxing')
  if (hasThreat || severity === 'critical') {
    return {
      recommendedAction: 'remove',
      confidence: 'high',
      guidance: 'Remove promptly and consider issuing an official warning or escalating to a Super Admin for account review.',
    }
  }
  if (severity === 'high' || (category === 'spam' && priorFlags >= 2)) {
    return {
      recommendedAction: 'remove',
      confidence: 'high',
      guidance: 'Strong policy signals detected. Remove the content and warn the author to prevent repeat violations.',
    }
  }
  if (category === 'suspicious_submission') {
    return {
      recommendedAction: 'review',
      confidence: 'medium',
      guidance: 'Inspect the submission details (title, abstract, DOI, or duplicate overlap) before approving or rejecting it.',
    }
  }
  if (severity === 'medium') {
    return {
      recommendedAction: 'warn',
      confidence: 'medium',
      guidance: 'Review the flagged excerpt in context. If inappropriate or promotional, warn the author or remove the content.',
    }
  }
  return {
    recommendedAction: 'approve',
    confidence: 'low',
    guidance: 'Low-severity automated flag. Confirm whether the wording is benign academic discussion and mark safe if appropriate.',
  }
}

export function buildHeuristicSummary({ targetType = 'post', category, severity, score, reasons = [], priorFlags = 0 } = {}) {
  const catLabel = FLAG_CATEGORIES[category] ?? 'Policy concern'
  const reasonText = reasons.length
    ? reasons.slice(0, 3).map((r) => r.label.toLowerCase()).join('; ')
    : 'automated risk signals'
  const rec = suggestAction({ severity, category, reasons, priorFlags })
  const history = priorFlags > 0 ? ` Author has ${priorFlags} prior flag${priorFlags === 1 ? '' : 's'}.` : ''
  return `${severity.toUpperCase()} (${score}/100) ${catLabel.toLowerCase()} on ${targetType.replace('_', ' ')}: ${reasonText}.${history} Suggested action: ${rec.recommendedAction} — ${rec.guidance}`
}

export async function generateModeratorBrief(flag, { chatFn = null, priorFlags = 0 } = {}) {
  const reasons = Array.isArray(flag?.reasons) ? flag.reasons : []
  const fallback = buildHeuristicSummary({
    targetType: flag?.target_type ?? flag?.targetType ?? 'post',
    category: flag?.category,
    severity: flag?.severity ?? severityForScore(Number(flag?.score ?? 0)),
    score: Number(flag?.score ?? 0),
    reasons,
    priorFlags,
  })
  const recommendation = suggestAction({
    severity: flag?.severity,
    category: flag?.category,
    reasons,
    priorFlags,
  })

  if (!chatFn || !String(process.env.GEMINI_API_KEY || '').trim()) {
    return { summary: fallback, source: 'heuristic', recommendation }
  }

  try {
    const prompt = [
      'You are assisting a content moderator on SNARP, an academic research social platform.',
      'Summarize the risk briefly in 2-3 neutral sentences and recommend one action: approve, dismiss, warn, or remove.',
      `Target type: ${flag.target_type}`,
      `Category: ${flag.category}`,
      `Severity: ${flag.severity} (${flag.score}/100)`,
      `Prior flags on author: ${priorFlags}`,
      `Detected signals: ${reasons.map((r) => `${r.label}${r.evidence ? ` ("${r.evidence}")` : ''}`).join(' | ')}`,
      `Content excerpt: ${safeExcerpt(flag.content_excerpt, 500)}`,
    ].join('\n')

    const text = await chatFn([
      { role: 'system', content: 'Be concise, objective, and helpful to human moderators. Never repeat slurs verbatim.' },
      { role: 'user', content: prompt },
    ])
    const cleaned = String(text ?? '').trim().slice(0, 1000)
    if (!cleaned) return { summary: fallback, source: 'heuristic', recommendation }
    return { summary: cleaned, source: 'ai', recommendation }
  } catch {
    return { summary: fallback, source: 'heuristic', recommendation }
  }
}

const VALID_CATEGORIES = new Set(Object.keys(FLAG_CATEGORIES))

/**
 * Safely parse and validate structured JSON returned by an LLM/NLP classifier.
 * Returns null if the output cannot be parsed or lacks required fields.
 */
export function parseAiModerationResult(raw) {
  if (!raw) return null
  let parsed = raw
  if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
    try {
      parsed = JSON.parse(cleaned)
    } catch {
      return null
    }
  }
  if (!parsed || typeof parsed !== 'object') return null

  const rawScore = Number(parsed.score ?? parsed.riskScore ?? parsed.risk_score)
  if (!Number.isFinite(rawScore)) return null
  const score = Math.max(0, Math.min(100, Math.round(rawScore)))
  const severity = severityForScore(score)
  const rawCat = String(parsed.category ?? '').trim().toLowerCase()
  const category = VALID_CATEGORIES.has(rawCat) ? rawCat : (score >= FLAG_THRESHOLD ? 'mixed' : null)
  const flagged = typeof parsed.flagged === 'boolean' ? (parsed.flagged || score >= FLAG_THRESHOLD) : score >= FLAG_THRESHOLD
  const rawRec = String(parsed.recommendation ?? parsed.recommendedAction ?? '').trim().toLowerCase()
  const recommendation = FLAG_RECOMMENDATIONS.includes(rawRec)
    ? rawRec
    : (score >= 80 ? 'escalate' : score >= 60 ? 'reject' : score >= 30 ? 'warn' : 'approve')
  const rawConf = parsed.confidenceScore ?? parsed.confidence_score ?? parsed.confidence
  const confidenceScore = rawConf != null && Number.isFinite(Number(rawConf)) && Number(rawConf) >= 0 && Number(rawConf) <= 1
    ? Number(Number(rawConf).toFixed(3))
    : null
  const rawSpam = parsed.spamScore ?? parsed.spam_score
  const rawAbuse = parsed.abuseScore ?? parsed.abuse_score
  const explanation = safeExcerpt(parsed.explanation ?? parsed.summary ?? '', 600)
  const reasons = Array.isArray(parsed.reasons)
    ? parsed.reasons
        .slice(0, 8)
        .map((r, i) => {
          if (typeof r === 'string') {
            return { code: `ai_signal_${i + 1}`, label: safeExcerpt(r, 120), category: category ?? 'mixed', weight: Math.max(5, Math.round(score / Math.max(1, parsed.reasons.length))) }
          }
          if (!r || typeof r !== 'object') return null
          const label = safeExcerpt(r.label ?? r.reason ?? '', 120)
          if (!label) return null
          const rCat = VALID_CATEGORIES.has(String(r.category ?? '')) ? String(r.category) : (category ?? 'mixed')
          const weight = Number.isFinite(Number(r.weight)) ? Math.max(1, Math.min(100, Math.round(Number(r.weight)))) : 15
          const evidence = r.evidence ? safeExcerpt(String(r.evidence), 120) : ''
          return {
            code: String(r.code ?? `ai_signal_${i + 1}`).replace(/[^a-z0-9_]/gi, '_').slice(0, 40),
            label,
            category: rCat,
            weight,
            ...(evidence ? { evidence } : {}),
          }
        })
        .filter(Boolean)
    : []

  const derivedSubs = computeSubScores(reasons)
  const spamScore = rawSpam != null && Number.isFinite(Number(rawSpam))
    ? Math.max(0, Math.min(100, Math.round(Number(rawSpam))))
    : derivedSubs.spamScore
  const abuseScore = rawAbuse != null && Number.isFinite(Number(rawAbuse))
    ? Math.max(0, Math.min(100, Math.round(Number(rawAbuse))))
    : derivedSubs.abuseScore

  return {
    flagged,
    score,
    riskScore: score,
    severity,
    riskLevel: RISK_LEVEL_LABELS[severity],
    spamScore,
    abuseScore,
    confidenceScore,
    category: flagged ? category : null,
    reasons,
    explanation,
    recommendation,
    modelVersion: AI_MODEL_VERSION,
  }
}

/**
 * Run contextual NLP moderation inference via Gemini (chatFn) and combine
 * with deterministic behavioral signals (bursts, duplicates, paper similarity).
 * Falls back transparently to analyzeContent() when AI is not configured or fails.
 */
export async function analyzeContentWithAI({
  targetType = 'post',
  title = '',
  text = '',
  doi = '',
  recentPostCount = 0,
  duplicateRecent = false,
  similarityScore = 0,
  imageBuffer = null,
  imageMime = null,
  chatFn = null,
  visionFn = null,
} = {}) {
  const hasImage = Boolean(imageBuffer && imageMime)
  const heuristic = analyzeContent({ targetType, title, text, doi, recentPostCount, duplicateRecent, similarityScore })
  const hasKey = Boolean(String(process.env.GEMINI_API_KEY || '').trim())
  const canUseVision = hasImage && visionFn && hasKey
  const canUseTextAI = Boolean(heuristic.excerpt) && chatFn && hasKey

  if (!canUseVision && !canUseTextAI) {
    const rec = suggestAction({ severity: heuristic.severity, category: heuristic.category, reasons: heuristic.reasons })
    return {
      ...heuristic,
      excerpt: heuristic.excerpt || (hasImage ? '[Image post]' : ''),
      source: 'auto',
      recommendation: heuristic.flagged ? (rec.recommendedAction === 'remove' ? 'reject' : rec.recommendedAction) : 'approve',
      explanation: heuristic.flagged
        ? buildHeuristicSummary({ targetType, category: heuristic.category, severity: heuristic.severity, score: heuristic.score, reasons: heuristic.reasons })
        : (hasImage ? 'Image moderation unavailable (configure GEMINI_API_KEY for visual scanning).' : 'No policy violations detected.'),
    }
  }

  try {
    const contextLines = [
      `Content type: ${targetType}`,
      title ? `Title: ${safeExcerpt(title, 200)}` : null,
      doi ? `DOI: ${safeExcerpt(doi, 120)}` : null,
      `Recent items by this author in last 15m: ${recentPostCount}`,
      duplicateRecent ? 'Behavioral signal: Exact duplicate posted recently by this author.' : null,
      similarityScore >= 0.6 ? `Behavioral signal: High text similarity (${Math.round(similarityScore * 100)}%) to an existing paper.` : null,
      hasImage ? 'An image attachment is included. Inspect it carefully for disturbing/graphic violence, nudity/NSFW, hate symbols, threatening or abusive text inside the image, or promotional spam banners.' : null,
      heuristic.excerpt ? `Text to analyze:\n"""\n${safeExcerpt(text || title, 1500)}\n"""` : 'Text caption: (none — image-only post)',
    ].filter(Boolean).join('\n')

    const systemInstructions = [
      'You are an NLP and visual content moderation classifier for SNARP, an academic research social platform.',
      'Evaluate context carefully: do NOT flag legitimate academic discussion, clinical terms, or polite critique.',
      'Detect: spam (promo/scam/suspicious links/repetition/spam banners), abusive (insults, harassment, threats, hate speech, severe profanity, disturbing/violent/NSFW imagery), suspicious_submission (placeholder/gibberish/duplicate/anomalous papers), inappropriate_comment (hostile, offensive, or off-topic spam comments).',
      'Return ONLY a JSON object with keys:',
      '- flagged (boolean)',
      '- score (integer 0 to 100 risk score; 0-29 Low Risk, 30-59 Medium Risk, 60-79 High Risk, 80-100 Critical Risk)',
      '- spam_score (integer 0 to 100 spam risk score)',
      '- abuse_score (integer 0 to 100 abuse/harassment/threat/disturbing-image risk score)',
      '- confidence_score (optional float 0.0 to 1.0 ONLY if well-supported, otherwise null)',
      '- category ("spam" | "abusive" | "suspicious_submission" | "inappropriate_comment" | "mixed" | null)',
      '- recommendation ("approve" | "review" | "warn" | "reject" | "escalate")',
      '- explanation (concise 1-2 sentence neutral explanation of why it was or was not flagged; do not repeat slurs verbatim)',
      '- reasons (array of up to 5 objects: { code, label, category, weight, evidence })',
    ].join('\n')

    const raw = canUseVision
      ? await visionFn(`${systemInstructions}\n\n${contextLines}`, { imageBuffer, mimeType: imageMime })
      : await chatFn([
          { role: 'system', content: systemInstructions },
          { role: 'user', content: contextLines },
        ], { json: true })

    const ai = parseAiModerationResult(raw)
    if (!ai) throw new Error('Invalid AI moderation JSON')

    // Merge behavioral signals that the LLM cannot verify on its own
    const behavioralCodes = new Set(['duplicate_burst', 'high_frequency', 'high_similarity', 'suspicious_doi', 'raw_ip_url'])
    const extraReasons = heuristic.reasons.filter((r) => behavioralCodes.has(r.code))
    const mergedReasons = [...ai.reasons]
    const existingCodes = new Set(mergedReasons.map((r) => r.code))
    for (const r of extraReasons) {
      if (!existingCodes.has(r.code)) mergedReasons.push(r)
    }

    const boost = extraReasons.reduce((sum, r) => sum + Math.round(r.weight * 0.5), 0)
    const finalScore = Math.max(ai.score, heuristic.score >= 70 ? heuristic.score : 0, Math.min(100, ai.score + boost))
    const finalSeverity = severityForScore(finalScore)
    const flagged = ai.flagged || finalScore >= FLAG_THRESHOLD
    const category = flagged ? (ai.category ?? heuristic.category ?? 'mixed') : null
    const finalReasons = mergedReasons.length ? mergedReasons : heuristic.reasons
    const derivedSubs = computeSubScores(finalReasons)
    const spamScore = Math.max(ai.spamScore ?? 0, derivedSubs.spamScore, heuristic.spamScore >= 70 ? heuristic.spamScore : 0)
    const abuseScore = Math.max(ai.abuseScore ?? 0, derivedSubs.abuseScore, heuristic.abuseScore >= 70 ? heuristic.abuseScore : 0)
    const recommendation = flagged
      ? (finalScore >= 80 ? 'escalate' : ai.recommendation)
      : 'approve'

    return {
      flagged,
      score: finalScore,
      riskScore: finalScore,
      severity: finalSeverity,
      riskLevel: RISK_LEVEL_LABELS[finalSeverity],
      spamScore: Math.min(100, spamScore),
      abuseScore: Math.min(100, abuseScore),
      confidenceScore: ai.confidenceScore,
      category,
      reasons: finalReasons,
      excerpt: heuristic.excerpt || (hasImage ? '[Image post]' : ''),
      source: 'ai',
      modelVersion: AI_MODEL_VERSION,
      recommendation,
      explanation: ai.explanation || buildHeuristicSummary({ targetType, category, severity: finalSeverity, score: finalScore, reasons: finalReasons }),
    }
  } catch {
    const rec = suggestAction({ severity: heuristic.severity, category: heuristic.category, reasons: heuristic.reasons })
    return {
      ...heuristic,
      excerpt: heuristic.excerpt || (hasImage ? '[Image post]' : ''),
      source: 'auto',
      recommendation: heuristic.flagged ? (rec.recommendedAction === 'remove' ? 'reject' : rec.recommendedAction) : 'approve',
      explanation: heuristic.flagged
        ? buildHeuristicSummary({ targetType, category: heuristic.category, severity: heuristic.severity, score: heuristic.score, reasons: heuristic.reasons })
        : (hasImage ? 'Image moderation unavailable; fallback scan completed on text only.' : 'No policy violations detected.'),
    }
  }
}

export function flagActionProblem({ flag, action, actorId, actorRole, ownerRole }) {
  const rule = flagAction(action)
  if (!rule) return { status: 400, error: 'Unknown moderation action' }
  if (!flag) return { status: 404, error: 'Flag not found' }
  if (flag.author_id != null && String(flag.author_id) === String(actorId)) {
    return { status: 403, error: 'You cannot moderate your own flagged content' }
  }
  if (actorRole !== 'admin' && ['moderator', 'admin'].includes(ownerRole)) {
    return { status: 403, error: 'Only the Super Admin can moderate flagged content from a moderator or admin' }
  }
  if (flag.status === 'escalated' && actorRole !== 'admin') {
    return { status: 403, error: 'This escalated flag can only be resolved by a Super Admin' }
  }
  if (!rule.from.includes(flag.status)) {
    return { status: 409, error: 'This flag has already been handled. Reload to see its current status.' }
  }
  return null
}

export async function persistModerationFlag(db, {
  targetType,
  targetId,
  authorId,
  analysis,
  source = 'auto',
  recordClear = false,
}) {
  if (!analysis) return null
  if (!analysis.flagged && !recordClear) return null
  const isFlagged = Boolean(analysis.flagged)
  const initialStatus = isFlagged ? 'pending' : 'clear'
  const summary = analysis.explanation || (isFlagged
    ? buildHeuristicSummary({
        targetType,
        category: analysis.category,
        severity: analysis.severity,
        score: analysis.score,
        reasons: analysis.reasons,
      })
    : 'No policy violations detected.')
  const recommendation = isFlagged
    ? (analysis.recommendation || suggestAction({
        severity: analysis.severity,
        category: analysis.category,
        reasons: analysis.reasons,
      }).recommendedAction)
    : 'approve'
  const actualSource = analysis.source || source
  const derivedSubs = computeSubScores(analysis.reasons)
  const spamScore = Number.isFinite(Number(analysis.spamScore)) ? Math.max(0, Math.min(100, Math.round(Number(analysis.spamScore)))) : derivedSubs.spamScore
  const abuseScore = Number.isFinite(Number(analysis.abuseScore)) ? Math.max(0, Math.min(100, Math.round(Number(analysis.abuseScore)))) : derivedSubs.abuseScore
  const confidenceScore = analysis.confidenceScore != null && Number.isFinite(Number(analysis.confidenceScore))
    ? Number(Math.max(0, Math.min(1, Number(analysis.confidenceScore))).toFixed(3))
    : null
  const modelVersion = String(analysis.modelVersion || (actualSource === 'ai' ? AI_MODEL_VERSION : HEURISTIC_MODEL_VERSION)).slice(0, 64)

  const { rows: [flag] } = await db.query(
    `INSERT INTO moderation_flags
       (target_type, target_id, author_id, category, severity, score, spam_score, abuse_score, confidence_score, model_version, reasons, content_excerpt, ai_summary, recommendation, source, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14, $15, $16)
     ON CONFLICT (target_type, target_id) DO UPDATE SET
       category = EXCLUDED.category,
       severity = EXCLUDED.severity,
       score = EXCLUDED.score,
       spam_score = EXCLUDED.spam_score,
       abuse_score = EXCLUDED.abuse_score,
       confidence_score = EXCLUDED.confidence_score,
       model_version = EXCLUDED.model_version,
       reasons = EXCLUDED.reasons,
       content_excerpt = EXCLUDED.content_excerpt,
       ai_summary = EXCLUDED.ai_summary,
       recommendation = EXCLUDED.recommendation,
       source = EXCLUDED.source,
       status = EXCLUDED.status,
       updated_at = now()
     WHERE moderation_flags.status IN ('pending', 'clear')
     RETURNING id, severity, category, score, status`,
    [
      targetType,
      targetId,
      authorId ?? null,
      isFlagged ? analysis.category : null,
      analysis.severity ?? severityForScore(Number(analysis.score ?? 0)),
      Math.max(0, Math.min(100, Math.round(Number(analysis.score ?? 0)))),
      spamScore,
      abuseScore,
      confidenceScore,
      modelVersion,
      JSON.stringify(Array.isArray(analysis.reasons) ? analysis.reasons : []),
      analysis.excerpt ?? '',
      summary,
      recommendation,
      actualSource,
      initialStatus,
    ],
  )
  if (flag && isFlagged && flag.severity === 'critical') {
    await db.query(
      `INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
       SELECT id, NULL, 'moderation_alert', 'moderation_flag', $1, $2
       FROM users WHERE role IN ('admin', 'moderator') AND blocked_at IS NULL AND ($3::int IS NULL OR id <> $3::int)`,
      [flag.id, `Critical ${targetType.replace('_', ' ')} flag (${flag.score}/100): review needed in the moderation queue.`.slice(0, 500), authorId ?? null],
    )
  }
  return flag ?? null
}
