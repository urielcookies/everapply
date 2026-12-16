import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useAuth } from '@clerk/clerk-react'
import { useEffect } from 'react'
import { pageHead } from '#/lib/seo'

export const Route = createFileRoute('/about')({
  head: () => {
    const head = pageHead({
      title: 'About EverApply',
      description:
        'Why EverApply exists and what it does: scheduled job searches, AI match scores, company size filters, and an Apply Kit for every job.',
      path: '/about',
    })
    return { ...head, meta: [...head.meta, { name: 'robots', content: 'index, follow' }] }
  },
  component: About,
})

function About() {
  const { isSignedIn } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (isSignedIn) navigate({ to: '/dashboard' })
  }, [isSignedIn, navigate])

  return (
    <main className="mx-auto max-w-5xl px-4 py-20">

      <section className="mb-16">
        <p className="mb-4 font-mono text-sm font-medium text-primary">About</p>
        <h1 className="mb-4 text-4xl font-bold leading-tight tracking-tight text-foreground sm:text-5xl">
          Built because job searching is broken.
        </h1>
        <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
          EverApply started as a personal tool. Spending hours scrolling job boards every day,
          opening the same kinds of roles, realizing most weren't worth the time — that problem
          has a technical solution.
        </p>
      </section>

      <section className="mb-16 border-t border-border pt-12">
        <h2 className="mb-6 text-xl font-bold tracking-tight text-foreground">
          What it actually does
        </h2>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['Searches four times a day', 'New job listings are pulled at 6, 10, 2, and 6 Mountain Time on weekdays so you don\'t have to.'],
            ['Scores against your resume', 'DeepSeek reads your resume and each job description, then gives a 0–100 match score with a short explanation.'],
            ['Filters your preferences', 'Titles, locations, remote or onsite, salary, clearance. Set once, applied to everything.'],
            ['Spots smaller companies', 'Each match shows company size and applicant count, so you can focus on small and mid-size teams.'],
            ['Builds your Apply Kit', 'Honest feedback on the fit, a tailored ATS resume, and drafted answers to application questions.'],
            ['Tracks your pipeline', 'Save jobs for later, mark them applied, or dismiss them. Email alerts bring strong matches to you.'],
          ].map(([title, desc]) => (
            <div key={title} className="rounded-lg border border-border bg-card p-5">
              <h3 className="mb-2 text-sm font-semibold text-foreground">{title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-border pt-12">
        <h2 className="mb-6 text-xl font-bold tracking-tight text-foreground">
          Stack
        </h2>
        <div className="flex flex-wrap gap-2">
          {['React', 'TypeScript', 'TanStack Router', 'TanStack Query', 'Tailwind CSS', 'shadcn/ui', 'Clerk', 'Zustand', 'DeepSeek AI', 'FastAPI', 'Python', 'PostgreSQL', 'Apify', 'Cloudflare R2'].map((tech) => (
            <span
              key={tech}
              className="rounded border border-border bg-card px-3 py-1 font-mono text-xs text-muted-foreground"
            >
              {tech}
            </span>
          ))}
        </div>
      </section>

    </main>
  )
}
