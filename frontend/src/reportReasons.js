export const REPORT_REASONS = [
  { value: 'copyright', short: 'Copyright', label: 'Copyright infringement', hint: 'It uses work I own without permission' },
  { value: 'pdf_copied', short: 'PDF re-uploaded', label: 'My PDF was copied and re-uploaded', hint: 'My document was uploaded again by someone else' },
  { value: 'post_copied', short: 'Post copied', label: 'My post was copied', hint: 'My post, text or images were reposted as theirs' },
  { value: 'unauthorized_use', short: 'Unauthorized use', label: 'Unauthorized use of my content', hint: 'My material is used without my permission' },
  { value: 'impersonation', short: 'Impersonation', label: 'Impersonation', hint: 'They are pretending to be me or someone else' },
  { value: 'other', short: 'Other', label: 'Other', hint: 'Another problem with this content' },
]

export const REPORT_REASON_LABEL = Object.fromEntries(REPORT_REASONS.map((reason) => [reason.value, reason.label]))

export const REPORT_STATUS_LABEL = {
  pending: 'Pending',
  under_review: 'Under review',
  verified: 'Verified',
  rejected: 'Rejected',
  resolved: 'Resolved',
}
