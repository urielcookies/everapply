import { format } from 'date-fns'
import { isEmpty, join, map, trim } from 'lodash'

export interface AutomationExportJob {
  title: string
  company: string
  source_url: string
  company_website: string | null
}

export interface AutomationExportMatch {
  ats_resume_url: string | null
  job: AutomationExportJob
}

// The agent reads this as raw text, so escaping would put backslashes into application forms
function cleanTitle(text: string): string {
  return trim(text)
}

// Scraped from the posting and sometimes plain wrong, so the agent is told to check
function companyWebsiteLine(url: string | null): string {
  return url
    ? `${url} (from the job posting, unverified: confirm this is the right company before applying)`
    : 'Not available, find the company careers page from the job posting'
}

function jobSection(match: AutomationExportMatch, index: number, includeAtsResume: boolean): string {
  const { job } = match
  const lines = [
    `## ${index + 1}. ${cleanTitle(job.title)} at ${cleanTitle(job.company)}`,
    '',
    `- **Position:** ${cleanTitle(job.title)}`,
    `- **Company:** ${cleanTitle(job.company)}`,
    `- **Company website:** ${companyWebsiteLine(job.company_website)}`,
    `- **Job posting:** ${job.source_url}`,
  ]
  if (includeAtsResume) {
    lines.push(`- **Resume to upload:** ${match.ats_resume_url ?? 'None tailored for this job, use the user\'s main resume'}`)
  }
  return join(lines, '\n')
}

// The intro is for a person who opens the file later; the rules are for the agent that applies
export function buildAutomationMarkdown(matches: AutomationExportMatch[], includeAtsResume: boolean): string {
  const exportedOn = format(new Date(), 'MMMM d, yyyy')
  const header = [
    '# EverApply job applications',
    '',
    `Exported from EverApply on ${exportedOn}. This file lists ${matches.length} job${matches.length === 1 ? '' : 's'} queued for an AI agent to apply to on your behalf. Give the whole file to your agent. Once you confirm an application went through, mark that job as applied in EverApply.`,
    '',
    '## Before you start',
    '',
    'Check every item below before opening any job. If one fails, stop and tell the user what is missing. Do not start applying until all of them pass.',
    '',
    '- [ ] **Browser control:** you can open websites, click, type into forms and upload files in a real browser. Without this you cannot apply, so stop.',
    includeAtsResume
      ? '- [ ] **Resume:** you can download the resume linked for each job below, and you have the user\'s main resume file for any job without one.'
      : '- [ ] **Resume:** the user has given you their resume as a file you can upload.',
    '- [ ] **Applicant details:** you have the user\'s full name, email, phone number, city and state, and work authorization. Ask for a LinkedIn or portfolio link and salary expectation too, since many forms ask for them.',
    '',
    '## Instructions for the agent',
    '',
    '- Apply to every job below, one at a time, on the user\'s behalf.',
    '- Apply on the company website first. Look for its careers or jobs page and find the matching position.',
    '- Use the job posting link to read the job details and confirm you have the right position.',
    '- Apply through the job posting link (Indeed or LinkedIn) only as a last resort, when the company website has no way to apply.',
    '- Never apply to the same job twice.',
  ]
  if (includeAtsResume) {
    header.push('- Upload the resume linked for each job when the application asks for one.')
  }
  header.push(
    '- Never guess answers about the user. If a form asks something you were not told (a screening question, references, a start date), skip that job and note the question.',
    '- Do not create accounts or type passwords. When a site needs a sign-in, ask the user to sign in, or skip the job if they are away.',
    '- If a CAPTCHA or payment request blocks a job, skip it and move on to the next one.',
    '',
    '## When you finish',
    '',
    'Give the user a list of every job with its result: **Applied**, **Skipped** with the reason, or **Already applied**. The user marks applied jobs in EverApply from this list.',
    '',
    '## Jobs',
  )

  const sections = isEmpty(matches)
    ? ['No jobs in this export.']
    : map(matches, (match, index) => jobSection(match, index, includeAtsResume))

  return `${join([...header, '', join(sections, '\n\n')], '\n')}\n`
}

export function automationExportFilename(): string {
  return `everapply-applications-${format(new Date(), 'yyyy-MM-dd-HHmm')}.md`
}
