export const LEGAL_UPDATED = '31 December 2026'
export const LEGAL_CONTACT = 'info@uptoskills.com'
export const COOKIE_NOTICE_KEY = 'snarp-cookie-notice'

export const LEGAL_DOCS = {
  privacy: {
    title: 'Privacy Policy',
    sections: [
      {
        heading: 'Who we are',
        items: [
          'SNARP is run by UptoSkills, Palam, New Delhi, India.',
          `Questions about your data: ${LEGAL_CONTACT}.`,
        ],
      },
      {
        heading: 'What we collect',
        items: [
          'Account: name, email, password (stored only as a secure hash) and role.',
          'Profile: institution, department, bio, research interests, skills, links and photo, if you add them.',
          'Content: posts, comments, papers and PDFs, reels, stories, messages, docs and reviews.',
          'Activity: likes, follows, saves, views and notifications.',
          'Security: sign-in times, IP address and device type.',
        ],
      },
      {
        heading: 'How we use it',
        items: [
          'To run SNARP: your account, feed, messages, peer review and search.',
          'To keep accounts safe: sign-in alerts, two-step login and blocking abuse.',
          'To send emails you need: verification, password reset and security alerts.',
          'To moderate reported content.',
          'We do not sell your data or show ads.',
        ],
      },
      {
        heading: 'Who else processes it',
        items: [
          'Neon (database) and Render and Cloudflare (hosting).',
          'Brevo (sending emails).',
          'Groq (AI assistant and paper chat): the text you send and the paper text needed for the answer.',
          'ImageKit (reel and story videos).',
          'These services only process data to provide their service to us.',
        ],
      },
      {
        heading: 'What others can see',
        items: [
          'Your profile, posts, comments and published papers are public.',
          'Messages are visible only to the people in the chat, and to moderators if a message is reported.',
          'Papers under review are visible to you, assigned reviewers and moderators.',
        ],
      },
      {
        heading: 'How long we keep it',
        items: [
          'Account data: until you delete your account.',
          'Sign-in records: 90 days.',
          'Ended sessions: 30 days.',
        ],
      },
      {
        heading: 'Your rights',
        items: [
          'Download your data: Settings > Privacy.',
          'Correct your data: edit your profile at any time.',
          'Delete your account and data: Settings.',
          'Stop optional emails: the unsubscribe link in the email, or Settings > Notifications.',
          `Anything else, including complaints: ${LEGAL_CONTACT}.`,
        ],
      },
      {
        heading: 'Cookies and local storage',
        items: [
          'One essential cookie keeps you signed in. It cannot be read by scripts.',
          'Your browser also stores preferences like theme, colours and drafts.',
          'No advertising or tracking cookies.',
        ],
      },
      {
        heading: 'Children',
        items: ['Users under 18 should use SNARP only with a parent or guardian’s consent.'],
      },
      {
        heading: 'Changes',
        items: ['We will post changes on this page and update the date above.'],
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    sections: [
      {
        heading: 'Using SNARP',
        items: [
          'By creating an account or using SNARP you agree to these terms and the Privacy Policy.',
          'Users under 18 need a parent or guardian’s consent.',
          'Give accurate details and keep your password safe.',
          'One person, one account.',
        ],
      },
      {
        heading: 'Your content',
        items: [
          'You own what you post and upload.',
          'You allow SNARP to store, show and share it on the platform so the service works.',
          'Only upload work you wrote or have the right to share.',
          'Public content may be seen and linked to by anyone.',
        ],
      },
      {
        heading: 'Not allowed',
        items: [
          'Plagiarism, fake data or other people’s work posted as your own.',
          'Harassment, hate speech, threats or explicit content.',
          'Spam, fake accounts or misleading links.',
          'Malware, scraping, or trying to break or overload the service.',
          'Anything illegal under Indian law.',
        ],
      },
      {
        heading: 'Peer review',
        items: [
          'Reviews must be honest, respectful and confidential.',
          'Publication on SNARP is not a guarantee of correctness.',
        ],
      },
      {
        heading: 'AI features',
        items: ['AI answers can be wrong. Check important facts against the source.'],
      },
      {
        heading: 'Moderation',
        items: [
          'We may remove content or suspend accounts that break these terms.',
          `To appeal a decision, email ${LEGAL_CONTACT}.`,
        ],
      },
      {
        heading: 'Ending your account',
        items: ['You can delete your account at any time in Settings.'],
      },
      {
        heading: 'Service',
        items: [
          'SNARP is provided as is. We work to keep it running but cannot promise it will always be available.',
          'To the extent the law allows, UptoSkills is not liable for indirect losses from using SNARP.',
        ],
      },
      {
        heading: 'Law',
        items: ['These terms are governed by the laws of India. Courts in New Delhi have jurisdiction.'],
      },
      {
        heading: 'Changes',
        items: ['We will post changes on this page. Continuing to use SNARP means you accept them.'],
      },
    ],
  },
}
