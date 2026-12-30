import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  AI_MODEL_VERSION,
  analyzeContent,
  analyzeContentWithAI,
  buildHeuristicSummary,
  computeSubScores,
  flagActionProblem,
  FLAG_THRESHOLD,
  generateModeratorBrief,
  HEURISTIC_MODEL_VERSION,
  parseAiModerationResult,
  persistModerationFlag,
  severityForScore,
  suggestAction,
} from './contentModeration.js'

test('clean academic content is not flagged (no false positives)', () => {
  const post = analyzeContent({
    targetType: 'post',
    text: 'We completed a thorough assessment and classification analysis of transformer architectures for biomedical document retrieval. Feedback welcome!',
  })
  assert.equal(post.flagged, false)
  assert.equal(post.score, 0)

  const paper = analyzeContent({
    targetType: 'paper',
    title: 'Evaluating Retrieval-Augmented Generation in Clinical Classrooms',
    text: 'This empirical study evaluates retrieval-augmented language models across 120 clinical case discussions and reports measurable gains in citation accuracy.',
    doi: '10.1000/xyz123',
  })
  assert.equal(paper.flagged, false)
  assert.equal(paper.category, null)

  const comment = analyzeContent({
    targetType: 'comment',
    text: 'Great methodology section! Did you also compare against BM25 on the smaller benchmark split? https://arxiv.org/abs/2401.00001',
  })
  assert.equal(comment.flagged, false)
})

test('detects commercial and link spam', () => {
  const result = analyzeContent({
    targetType: 'post',
    text: 'FREE CRYPTO giveaway! Earn $500 per day now. Click here to claim via https://bit.ly/win1 https://bit.ly/win2 http://192.168.1.5/login',
  })
  assert.equal(result.flagged, true)
  assert.equal(result.category, 'spam')
  assert.ok(result.score >= FLAG_THRESHOLD)
  assert.ok(result.reasons.some((r) => r.code === 'spam_phrase'))
  assert.ok(result.reasons.some((r) => r.code === 'shortened_url'))
  assert.ok(result.reasons.some((r) => r.code === 'raw_ip_url'))
})

test('detects duplicate burst and high frequency posting', () => {
  const result = analyzeContent({
    targetType: 'post',
    text: 'Check out my new update today.',
    duplicateRecent: true,
    recentPostCount: 7,
  })
  assert.equal(result.flagged, true)
  assert.equal(result.category, 'spam')
  assert.ok(result.score >= 75)
})

test('detects abusive content and threats as critical', () => {
  const result = analyzeContent({
    targetType: 'post',
    text: 'I will kill you and leak your address if you post again. Call 555-123-4567.',
  })
  assert.equal(result.flagged, true)
  assert.equal(result.category, 'abusive')
  assert.equal(result.severity, 'critical')
  assert.ok(result.reasons.some((r) => r.code === 'threat'))
  assert.ok(result.reasons.some((r) => r.code === 'potential_doxxing'))

  const standaloneProfanity = analyzeContent({
    targetType: 'reel_comment',
    text: 'fuck',
  })
  assert.equal(standaloneProfanity.flagged, true)
  assert.equal(standaloneProfanity.category, 'abusive')
  assert.equal(standaloneProfanity.severity, 'medium')
  assert.ok(standaloneProfanity.reasons.some((r) => r.code === 'abusive_language'))
})

test('detects inappropriate comments and comment link spam', () => {
  const toxic = analyzeContent({
    targetType: 'paper_comment',
    text: 'You are an idiot and this is pure garbage.',
  })
  assert.equal(toxic.flagged, true)
  assert.equal(toxic.category, 'inappropriate_comment')

  const spamComment = analyzeContent({
    targetType: 'reel_comment',
    text: 'Check out my profile and follow me back! https://example.com/a https://example.com/b',
  })
  assert.equal(spamComment.flagged, true)
  assert.equal(spamComment.category, 'inappropriate_comment')
  assert.ok(spamComment.reasons.some((r) => r.code === 'excessive_links'))
})

test('detects suspicious paper submissions', () => {
  const result = analyzeContent({
    targetType: 'paper',
    title: 'Test',
    text: 'Lorem ipsum dolor sit amet.',
    doi: 'not-a-doi',
    similarityScore: 0.91,
  })
  assert.equal(result.flagged, true)
  assert.equal(result.category, 'suspicious_submission')
  assert.ok(result.reasons.some((r) => r.code === 'placeholder_content'))
  assert.ok(result.reasons.some((r) => r.code === 'short_title'))
  assert.ok(result.reasons.some((r) => r.code === 'short_abstract'))
  assert.ok(result.reasons.some((r) => r.code === 'suspicious_doi'))
  assert.ok(result.reasons.some((r) => r.code === 'high_similarity'))
})

test('detects gibberish text in submissions', () => {
  const result = analyzeContent({
    targetType: 'paper',
    title: 'bcdfghjklmnp qrstvwxzbcdfg',
    text: 'bcdfghjklmnp qrstvwxzbcdfg 1234567890 !!! ### @@@ $$$',
  })
  assert.equal(result.flagged, true)
  assert.equal(result.category, 'suspicious_submission')
  assert.ok(result.reasons.some((r) => r.code === 'gibberish_text'))
})

test('severityForScore maps score buckets correctly', () => {
  assert.equal(severityForScore(0), 'low')
  assert.equal(severityForScore(29), 'low')
  assert.equal(severityForScore(30), 'medium')
  assert.equal(severityForScore(59), 'medium')
  assert.equal(severityForScore(60), 'high')
  assert.equal(severityForScore(79), 'high')
  assert.equal(severityForScore(80), 'critical')
  assert.equal(severityForScore(100), 'critical')
})

test('heuristic results include sub-scores, model version, and null confidence', () => {
  const spam = analyzeContent({
    targetType: 'post',
    text: 'Limited time offer! Use promo code SAVE50 for passive income and guaranteed profit.',
  })
  assert.equal(spam.flagged, true)
  assert.equal(spam.category, 'spam')
  assert.ok(spam.spamScore > 0)
  assert.equal(spam.abuseScore, 0)
  assert.equal(spam.confidenceScore, null)
  assert.equal(spam.modelVersion, HEURISTIC_MODEL_VERSION)
  assert.equal(spam.riskLevel, 'Medium Risk')

  const harassment = analyzeContent({
    targetType: 'comment',
    text: 'Nobody likes you and you are worthless.',
  })
  assert.equal(harassment.flagged, true)
  assert.ok(harassment.abuseScore > 0)
  assert.equal(harassment.confidenceScore, null)

  const subs = computeSubScores([
    { code: 'spam_phrase', category: 'spam', weight: 40 },
    { code: 'threat', category: 'abusive', weight: 75 },
    { code: 'excessive_links', category: 'inappropriate_comment', weight: 35 },
  ])
  assert.equal(subs.spamScore, 75)
  assert.equal(subs.abuseScore, 75)
})

test('parseAiModerationResult validates confidence_score and sub-scores', () => {
  const withConf = parseAiModerationResult({
    flagged: true,
    score: 72,
    spam_score: 10,
    abuse_score: 78,
    confidence_score: 0.8764,
    category: 'abusive',
    explanation: 'Targeted harassment detected.',
  })
  assert.equal(withConf.severity, 'high')
  assert.equal(withConf.riskLevel, 'High Risk')
  assert.equal(withConf.spamScore, 10)
  assert.equal(withConf.abuseScore, 78)
  assert.equal(withConf.confidenceScore, 0.876)
  assert.equal(withConf.modelVersion, AI_MODEL_VERSION)

  const badConf = parseAiModerationResult({
    flagged: true,
    score: 50,
    confidence_score: 1.8,
    category: 'spam',
  })
  assert.equal(badConf.confidenceScore, null)
})

test('persistModerationFlag records clean scans when recordClear is true', async () => {
  const calls = []
  const fakeDb = {
    query: async (sql, params) => {
      calls.push({ sql, params })
      return { rows: [{ id: 1, severity: 'low', category: null, score: 0, status: 'clear' }] }
    },
  }
  const clean = analyzeContent({ targetType: 'post', text: 'Sharing our peer-reviewed dataset on climate modeling.' })
  const skipped = await persistModerationFlag(fakeDb, { targetType: 'post', targetId: 10, authorId: 1, analysis: clean })
  assert.equal(skipped, null)
  assert.equal(calls.length, 0)

  const recorded = await persistModerationFlag(fakeDb, { targetType: 'post', targetId: 10, authorId: 1, analysis: clean, recordClear: true })
  assert.equal(recorded.status, 'clear')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].params[15], 'clear')
  assert.equal(calls[0].params[9], HEURISTIC_MODEL_VERSION)
})

test('suggestAction and buildHeuristicSummary assist moderators clearly', () => {
  const critical = suggestAction({ severity: 'critical', category: 'abusive', reasons: [{ code: 'threat' }] })
  assert.equal(critical.recommendedAction, 'remove')
  assert.equal(critical.confidence, 'high')

  const paper = suggestAction({ severity: 'medium', category: 'suspicious_submission', reasons: [{ code: 'short_abstract' }] })
  assert.equal(paper.recommendedAction, 'review')

  const summary = buildHeuristicSummary({
    targetType: 'comment',
    category: 'inappropriate_comment',
    severity: 'medium',
    score: 50,
    reasons: [{ label: 'Hostile or inappropriate comment' }],
    priorFlags: 2,
  })
  assert.match(summary, /MEDIUM \(50\/100\)/)
  assert.match(summary, /2 prior flags/)
})

test('generateModeratorBrief falls back gracefully when AI is unavailable or fails', async () => {
  const flag = {
    target_type: 'post',
    category: 'spam',
    severity: 'high',
    score: 72,
    reasons: [{ label: 'Commercial spam or scam wording', evidence: 'free crypto' }],
    content_excerpt: 'Free crypto giveaway right now',
  }
  const fallback = await generateModeratorBrief(flag, { chatFn: null, priorFlags: 1 })
  assert.equal(fallback.source, 'heuristic')
  assert.match(fallback.summary, /HIGH \(72\/100\)/)

  const prevKey = process.env.GEMINI_API_KEY
  process.env.GEMINI_API_KEY = 'test-key'
  try {
    const aiOk = await generateModeratorBrief(flag, {
      chatFn: async () => 'Promotional crypto scam post. Recommend removing and warning the account.',
      priorFlags: 1,
    })
    assert.equal(aiOk.source, 'ai')
    assert.match(aiOk.summary, /Recommend removing/)

    const aiFail = await generateModeratorBrief(flag, {
      chatFn: async () => { throw new Error('quota exceeded') },
    })
    assert.equal(aiFail.source, 'heuristic')
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = prevKey
  }
})

test('flagActionProblem enforces RBAC, conflict of interest, and status transitions', () => {
  const flag = { id: 1, status: 'pending', author_id: 20 }
  assert.equal(flagActionProblem({ flag, action: 'approve', actorId: 30, actorRole: 'moderator', ownerRole: 'user' }), null)
  assert.equal(flagActionProblem({ flag, action: 'reject', actorId: 30, actorRole: 'moderator', ownerRole: 'user' }), null)
  assert.equal(flagActionProblem({ flag, action: 'escalate', actorId: 30, actorRole: 'moderator', ownerRole: 'user' }), null)
  assert.equal(flagActionProblem({ flag, action: 'remove', actorId: 30, actorRole: 'moderator', ownerRole: 'user' }), null)
  assert.equal(flagActionProblem({ flag: { ...flag, status: 'escalated' }, action: 'reject', actorId: 30, actorRole: 'moderator', ownerRole: 'user' }).status, 403)
  assert.equal(flagActionProblem({ flag: { ...flag, status: 'escalated' }, action: 'reject', actorId: 30, actorRole: 'admin', ownerRole: 'user' }), null)
  assert.equal(flagActionProblem({ flag, action: 'remove', actorId: 20, actorRole: 'admin', ownerRole: 'user' }).status, 403)
  assert.equal(flagActionProblem({ flag, action: 'dismiss', actorId: 30, actorRole: 'moderator', ownerRole: 'moderator' }).status, 403)
  assert.equal(flagActionProblem({ flag, action: 'dismiss', actorId: 30, actorRole: 'admin', ownerRole: 'moderator' }), null)
  assert.equal(flagActionProblem({ flag: { ...flag, status: 'dismissed' }, action: 'approve', actorId: 30, actorRole: 'admin', ownerRole: 'user' }).status, 409)
  assert.equal(flagActionProblem({ flag, action: 'nuke', actorId: 30, actorRole: 'admin', ownerRole: 'user' }).status, 400)
})

test('parseAiModerationResult validates, clamps, and handles fenced JSON', () => {
  const parsed = parseAiModerationResult('```json\n{"flagged":true,"score":142,"category":"abusive","recommendation":"escalate","explanation":"Direct harassment","reasons":[{"label":"Insult","category":"abusive","weight":50,"evidence":"idiot"}]}\n```')
  assert.equal(parsed.score, 100)
  assert.equal(parsed.severity, 'critical')
  assert.equal(parsed.category, 'abusive')
  assert.equal(parsed.recommendation, 'escalate')
  assert.equal(parsed.reasons.length, 1)
  assert.equal(parseAiModerationResult('not json'), null)
  assert.equal(parseAiModerationResult({ flagged: true }), null)
})

test('analyzeContentWithAI performs contextual NLP inference and merges behavioral signals', async () => {
  const prevKey = process.env.GEMINI_API_KEY
  process.env.GEMINI_API_KEY = 'test-key'
  try {
    const aiResult = await analyzeContentWithAI({
      targetType: 'reel_comment',
      text: 'I disagree with your methodology, maybe try a larger sample size.',
      duplicateRecent: true,
      chatFn: async () => JSON.stringify({
        flagged: false,
        score: 10,
        category: null,
        recommendation: 'approve',
        explanation: 'Constructive academic feedback.',
        reasons: [],
      }),
    })
    assert.equal(aiResult.source, 'ai')
    assert.ok(aiResult.reasons.some((r) => r.code === 'duplicate_burst'))
    assert.equal(aiResult.flagged, true)
    assert.ok(aiResult.score >= FLAG_THRESHOLD)

    const fallback = await analyzeContentWithAI({
      targetType: 'reel_comment',
      text: 'fuck',
      chatFn: async () => { throw new Error('timeout') },
    })
    assert.equal(fallback.source, 'auto')
    assert.equal(fallback.flagged, true)
    assert.equal(fallback.category, 'abusive')
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = prevKey
  }
})

test('analyzeContentWithAI inspects image-only posts via visionFn and falls back gracefully', async () => {
  const prevKey = process.env.GEMINI_API_KEY
  process.env.GEMINI_API_KEY = 'test-key'
  try {
    let sawImage = false
    const imgResult = await analyzeContentWithAI({
      targetType: 'post',
      text: '',
      imageBuffer: Buffer.from('fake-image-bytes'),
      imageMime: 'image/png',
      visionFn: async (prompt, opts) => {
        sawImage = Boolean(opts?.imageBuffer && opts?.mimeType === 'image/png' && prompt.includes('disturbing/graphic'))
        return JSON.stringify({
          flagged: true,
          score: 72,
          spam_score: 0,
          abuse_score: 72,
          confidence_score: 0.91,
          category: 'abusive',
          recommendation: 'review',
          explanation: 'Image displays a disturbing content warning banner.',
          reasons: [{ code: 'disturbing_image', label: 'Disturbing content graphic warning', category: 'abusive', weight: 72 }],
        })
      },
    })
    assert.equal(sawImage, true)
    assert.equal(imgResult.flagged, true)
    assert.equal(imgResult.severity, 'high')
    assert.equal(imgResult.excerpt, '[Image post]')
    assert.equal(imgResult.confidenceScore, 0.91)
    assert.equal(imgResult.source, 'ai')

    const imgFail = await analyzeContentWithAI({
      targetType: 'post',
      text: '',
      imageBuffer: Buffer.from('fake-image-bytes'),
      imageMime: 'image/png',
      visionFn: async () => { throw new Error('vision unavailable') },
    })
    assert.equal(imgFail.source, 'auto')
    assert.equal(imgFail.excerpt, '[Image post]')
    assert.equal(imgFail.flagged, false)
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = prevKey
  }
})
