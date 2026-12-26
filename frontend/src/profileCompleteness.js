export const COMPLETENESS = [
  ['photo', 'Add a profile photo', (user) => Boolean(user.avatar_url)],
  ['institution', 'Add your affiliation', (user) => Boolean(user.institution)],
  ['department', 'Add your department', (user) => Boolean(user.department)],
  ['bio', 'Write a short bio', (user) => Boolean(user.bio)],
  ['interests', 'List your research interests', (user) => (user.research_interests ?? []).length > 0],
  ['skills', 'Add your skills', (user) => (user.skills ?? []).length > 0],
  ['links', 'Add a professional link', (user) => (user.links ?? []).length > 0],
]

export const profileCompletion = (user) => {
  const done = COMPLETENESS.filter(([, , check]) => check(user)).length
  return { percent: Math.round((done / COMPLETENESS.length) * 100), missing: COMPLETENESS.filter(([, , check]) => !check(user)) }
}
