const ANALYTICS_DATA_CTES = `
WITH citation_counts AS (
  SELECT pc.cited_paper_id AS paper_id, COUNT(*)::int AS citation_count
  FROM paper_citations pc
  JOIN papers citing
    ON citing.id = pc.citing_paper_id
    AND citing.status = 'published'
  JOIN users citing_user
    ON citing_user.id = citing.user_id
    AND citing_user.blocked_at IS NULL
  GROUP BY pc.cited_paper_id
),
published_papers AS (
  SELECT
    p.id,
    p.user_id,
    p.title,
    p.domain,
    p.tags,
    p.authors,
    submitter.name AS submitter_name,
    EXTRACT(YEAR FROM COALESCE(p.publication_date, p.published_at::date, p.created_at::date))::int AS year,
    EXTRACT(MONTH FROM COALESCE(p.publication_date, p.published_at::date, p.created_at::date))::int AS month,
    COALESCE(citation_counts.citation_count, 0)::int AS citation_count
  FROM papers p
  JOIN users submitter ON submitter.id = p.user_id
  LEFT JOIN citation_counts ON citation_counts.paper_id = p.id
  WHERE p.status = 'published'
    AND submitter.blocked_at IS NULL
),
author_candidates AS (
  SELECT
    p.id AS paper_id,
    p.user_id AS submitter_id,
    p.submitter_name,
    author.value AS author,
    linked_user.name AS linked_author_name,
    CASE
      WHEN author.value IS NULL THEN p.user_id::text
      WHEN author.value->>'user_id' ~ '^[1-9][0-9]{0,9}$' THEN author.value->>'user_id'
      ELSE NULL
    END AS user_id
  FROM published_papers p
  LEFT JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(p.authors) = 'array' THEN p.authors ELSE '[]'::jsonb END
  ) AS author(value) ON TRUE
  LEFT JOIN users linked_user ON linked_user.id::text = author.value->>'user_id'
),
paper_author_names AS (
  SELECT DISTINCT
    paper_id,
    COALESCE(
      NULLIF(BTRIM(
        CASE WHEN jsonb_typeof(author) = 'string' THEN author #>> '{}' ELSE author->>'name' END
      ), ''),
      linked_author_name,
      submitter_name
    ) AS author_name,
    user_id
  FROM author_candidates
),
paper_authors AS (
  SELECT
    paper_id,
    author_name,
    user_id,
    CASE WHEN user_id IS NOT NULL THEN 'user:' || user_id ELSE 'name:' || lower(author_name) END AS author_key
  FROM paper_author_names
),
paper_topics AS (
  SELECT DISTINCT p.id AS paper_id, BTRIM(topic.value) AS topic
  FROM published_papers p
  CROSS JOIN LATERAL unnest(ARRAY[p.domain]::text[] || COALESCE(p.tags, ARRAY[]::text[])) AS topic(value)
  WHERE NULLIF(BTRIM(topic.value), '') IS NOT NULL
)
`

const FILTER_OPTIONS_QUERY = `${ANALYTICS_DATA_CTES}
SELECT
  COALESCE((
    SELECT jsonb_agg(year ORDER BY year DESC)
    FROM (SELECT DISTINCT year FROM published_papers) years
  ), '[]'::jsonb) AS years,
  COALESCE((
    SELECT jsonb_agg(topic ORDER BY lower(topic), topic)
    FROM (SELECT DISTINCT topic FROM paper_topics) topics
  ), '[]'::jsonb) AS topics,
  COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object('key', author_key, 'name', author_name, 'user_id', user_id)
      ORDER BY lower(author_name), author_key
    )
    FROM (
      SELECT author_key, MIN(author_name) AS author_name, MIN(user_id) AS user_id
      FROM paper_authors
      GROUP BY author_key
    ) authors
  ), '[]'::jsonb) AS authors
`

const ANALYTICS_QUERY = `${ANALYTICS_DATA_CTES},
scoped_papers AS (
  SELECT p.*
  FROM published_papers p
  WHERE ($2::text = '' OR EXISTS (
    SELECT 1 FROM paper_topics t
    WHERE t.paper_id = p.id AND lower(t.topic) = lower($2)
  ))
    AND ($3::text = '' OR EXISTS (
      SELECT 1 FROM paper_authors a
      WHERE a.paper_id = p.id AND a.author_key = $3
    ))
),
filtered_papers AS (
  SELECT * FROM scoped_papers
  WHERE ($1::int IS NULL OR year = $1)
    AND ($4::int IS NULL OR month = $4)
),
filtered_authors AS (
  SELECT a.paper_id, a.author_name, a.user_id, a.author_key, p.citation_count
  FROM paper_authors a
  JOIN filtered_papers p ON p.id = a.paper_id
),
filtered_topics AS (
  SELECT t.paper_id, t.topic, p.year, p.month, p.citation_count
  FROM paper_topics t
  JOIN filtered_papers p ON p.id = t.paper_id
),
scoped_topics AS (
  SELECT t.paper_id, t.topic, p.year
  FROM paper_topics t
  JOIN scoped_papers p ON p.id = t.paper_id
),
publication_trends AS (
  SELECT year, COUNT(*)::int AS publications, SUM(citation_count)::int AS citations
  FROM filtered_papers
  GROUP BY year
),
monthly_topic_counts AS (
  SELECT year, month, topic, COUNT(DISTINCT paper_id)::int AS paper_count
  FROM filtered_topics
  GROUP BY year, month, topic
),
monthly_topic_rankings AS (
  SELECT
    year,
    month,
    topic,
    paper_count,
    RANK() OVER (PARTITION BY year, month ORDER BY paper_count DESC) AS topic_rank
  FROM monthly_topic_counts
),
monthly_publication_counts AS (
  SELECT year, month, COUNT(*)::int AS publications, SUM(citation_count)::int AS citations
  FROM filtered_papers
  GROUP BY year, month
),
monthly_top_topics AS (
  SELECT
    year,
    month,
    jsonb_agg(
      jsonb_build_object('topic', topic, 'paper_count', paper_count)
      ORDER BY lower(topic), topic
    ) AS top_topics
  FROM monthly_topic_rankings
  WHERE topic_rank = 1
  GROUP BY year, month
),
monthly_trends AS (
  SELECT
    counts.year,
    counts.month,
    counts.publications,
    counts.citations,
    COALESCE(topics.top_topics, '[]'::jsonb) AS top_topics
  FROM monthly_publication_counts counts
  LEFT JOIN monthly_top_topics topics USING (year, month)
),
popular_topics AS (
  SELECT topic, COUNT(DISTINCT paper_id)::int AS paper_count, SUM(citation_count)::int AS citation_count
  FROM filtered_topics
  GROUP BY topic
  ORDER BY paper_count DESC, citation_count DESC, lower(topic)
  LIMIT 8
),
topic_year_counts AS (
  SELECT topic, year, COUNT(DISTINCT paper_id)::int AS paper_count
  FROM scoped_topics
  GROUP BY topic, year
),
reference_year AS (
  SELECT COALESCE($1::int, MAX(year)) AS year
  FROM scoped_papers
),
topic_growth AS (
  SELECT
    topic,
    reference_year.year,
    COALESCE(MAX(paper_count) FILTER (WHERE topic_year_counts.year = reference_year.year), 0)::int AS current_papers,
    COALESCE(MAX(paper_count) FILTER (WHERE topic_year_counts.year = reference_year.year - 1), 0)::int AS previous_papers
  FROM topic_year_counts
  CROSS JOIN reference_year
  GROUP BY topic, reference_year.year
),
emerging_topics AS (
  SELECT
    topic,
    year,
    current_papers,
    previous_papers,
    CASE
      WHEN previous_papers = 0 THEN NULL
      ELSE ROUND((current_papers - previous_papers) * 100.0 / previous_papers, 1)
    END AS growth_percent,
    previous_papers = 0 AS is_new
  FROM topic_growth
  WHERE current_papers > 0 AND current_papers > previous_papers
  ORDER BY is_new DESC, growth_percent DESC NULLS LAST, current_papers - previous_papers DESC, lower(topic)
  LIMIT 8
),
author_metrics AS (
  SELECT
    author_key,
    MIN(author_name) AS author_name,
    MIN(user_id) AS user_id,
    COUNT(DISTINCT paper_id)::int AS paper_count,
    SUM(citation_count)::int AS citation_count
  FROM filtered_authors
  GROUP BY author_key
),
top_papers AS (
  SELECT
    p.id,
    p.title,
    p.domain,
    p.year,
    p.citation_count,
    COALESCE((
      SELECT jsonb_agg(author_name ORDER BY author_name)
      FROM (
        SELECT DISTINCT author_name
        FROM filtered_authors a
        WHERE a.paper_id = p.id
      ) paper_author_names
    ), '[]'::jsonb) AS authors
  FROM filtered_papers p
  ORDER BY p.citation_count DESC, p.year DESC, p.id DESC
  LIMIT 10
)
SELECT
  jsonb_build_object(
    'total_papers', (SELECT COUNT(*)::int FROM filtered_papers),
    'total_citations', COALESCE((SELECT SUM(citation_count)::int FROM filtered_papers), 0),
    'total_authors', (SELECT COUNT(DISTINCT author_key)::int FROM filtered_authors),
    'avg_citations_per_paper', COALESCE((SELECT ROUND(AVG(citation_count), 1)::float FROM filtered_papers), 0)
  ) AS summary,
  COALESCE((
    SELECT jsonb_agg(jsonb_build_object('year', year, 'publications', publications, 'citations', citations) ORDER BY year)
    FROM publication_trends
  ), '[]'::jsonb) AS publication_trends,
  COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'year', year,
      'month', month,
      'publications', publications,
      'citations', citations,
      'top_topics', top_topics
    ) ORDER BY year, month)
    FROM monthly_trends
  ), '[]'::jsonb) AS monthly_trends,
  COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object('topic', topic, 'paper_count', paper_count, 'citation_count', citation_count)
      ORDER BY paper_count DESC, citation_count DESC, lower(topic)
    )
    FROM popular_topics
  ), '[]'::jsonb) AS popular_topics,
  COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'topic', topic,
      'year', year,
      'current_papers', current_papers,
      'previous_papers', previous_papers,
      'growth_percent', growth_percent,
      'is_new', is_new
    ) ORDER BY is_new DESC, growth_percent DESC NULLS LAST, current_papers - previous_papers DESC, lower(topic))
    FROM emerging_topics
  ), '[]'::jsonb) AS emerging_topics,
  COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'author_key', author_key,
      'author_name', author_name,
      'user_id', user_id,
      'paper_count', paper_count,
      'citation_count', citation_count
    ) ORDER BY paper_count DESC, citation_count DESC, lower(author_name))
    FROM author_metrics
  ), '[]'::jsonb) AS authors,
  COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', id,
      'title', title,
      'domain', domain,
      'year', year,
      'citation_count', citation_count,
      'authors', authors
    ) ORDER BY citation_count DESC, year DESC, id DESC)
    FROM top_papers
  ), '[]'::jsonb) AS papers
`

function invalidFilter(name) {
  return Object.assign(new Error(`Invalid ${name} filter`), { status: 400 })
}

function readTextFilter(query, name, maxLength) {
  const value = query[name]
  if (value === undefined) return ''
  if (typeof value !== 'string') throw invalidFilter(name)
  const trimmed = value.trim()
  if (trimmed.length > maxLength || /[\u0000-\u001f\u007f]/.test(trimmed)) throw invalidFilter(name)
  return trimmed
}

export function parseAnalyticsFilters(query) {
  if (!query || typeof query !== 'object' || Array.isArray(query)) throw invalidFilter('query')

  const yearText = readTextFilter(query, 'year', 4)
  const monthText = readTextFilter(query, 'month', 2)
  const topic = readTextFilter(query, 'topic', 120)
  const author = readTextFilter(query, 'author', 130)
  const year = yearText ? Number(yearText) : null
  const month = monthText ? Number(monthText) : null

  if (yearText && (!/^\d{4}$/.test(yearText) || year < 1900 || year > new Date().getFullYear() + 1)) {
    throw invalidFilter('year')
  }
  if (monthText && (!/^\d{1,2}$/.test(monthText) || month < 1 || month > 12)) {
    throw invalidFilter('month')
  }
  if (author && !/^user:[1-9]\d{0,9}$/.test(author) && !/^name:.{1,120}$/iu.test(author)) {
    throw invalidFilter('author')
  }

  return { year, month, topic, author }
}

export async function loadResearchAnalytics(pool, filters) {
  const analytics = await pool.query(ANALYTICS_QUERY, [filters.year, filters.topic, filters.author, filters.month])
  const availableFilters = await pool.query(FILTER_OPTIONS_QUERY)

  if (!analytics.rows[0] || !availableFilters.rows[0]) {
    throw new Error('Research analytics query returned no result rows')
  }

  return { ...analytics.rows[0], filters: availableFilters.rows[0] }
}
