import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useAuth } from '@clerk/clerk-react'
import { AlertTriangle, Check, ClipboardCheck, Copy, FileOutput, Loader2, MessageSquareText, Sparkles } from 'lucide-react'
import { isAxiosError } from 'axios'
import { isEmpty, isEqual, map, trim } from 'lodash'
import { motion } from 'motion/react'
import { toast } from 'sonner'
import { useUserStore } from '#/stores/useUserStore'
import { everApplyApi } from '#/lib/api'
import Container from '#/components/Container'
import PdfViewerModal from '#/components/PdfViewerModal'
import { Button } from '#/components/ui/button'

// Kept at /targeted-resume so existing links keep working; the page is "Apply Kit" now
export const Route = createFileRoute('/_authenticated/targeted-resume')({
  component: ApplyKit,
})

/* ─── Types ──────────────────────────────────────────────────────────────── */

interface UsageData {
  used: number
  limit: number
  remaining: number
}

interface ApplicationAnswer {
  question: string
  answer: string
}

type FeedbackVerdict = 'apply' | 'stretch' | 'skip'

interface JobFeedbackData {
  verdict: FeedbackVerdict
  summary: string
  strengths: string[]
  gaps: { gap: string; severity: 'dealbreaker' | 'minor' }[]
  red_flags: string[]
  if_you_apply: string[]
}

const TEXTAREA_CLASS =
  'w-full resize-none rounded-lg border border-border bg-card px-4 py-3 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50'

/* ─── Shared pieces ──────────────────────────────────────────────────────── */

function TrialExpiredState() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center justify-center gap-4 py-24 text-center"
    >
      <div className="flex size-16 items-center justify-center rounded-2xl bg-destructive/10">
        <AlertTriangle size={24} className="text-destructive" />
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-semibold text-foreground">Your free trial has ended</p>
        <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
          Apply Kit is paused. Contact us to upgrade your account.
        </p>
      </div>
    </motion.div>
  )
}

function UsageIndicator({ used, limit, remaining }: UsageData) {
  const pct = limit > 0 ? Math.round((used / limit) * 100) : 0
  const depleted = remaining === 0

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">Daily generations</span>
        <span className={depleted ? 'font-semibold text-destructive' : 'font-semibold text-foreground'}>
          {remaining} of {limit} remaining
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={`h-full rounded-full transition-all ${depleted ? 'bg-destructive' : 'bg-primary'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {depleted && (
        <p className="text-xs text-destructive">Daily limit reached — resets at midnight MT</p>
      )}
    </div>
  )
}

function SectionHeader({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 shrink-0 text-primary">{icon}</span>
      <div className="flex flex-col gap-0.5">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
      </div>
    </div>
  )
}

function ErrorNote({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3">
      <AlertTriangle size={14} className="mt-0.5 shrink-0 text-destructive" />
      <p className="text-sm text-destructive">{message}</p>
    </div>
  )
}

function apiErrorMessage(error: unknown): string | null {
  if (!error) return null
  return (isAxiosError(error) && error.response?.data?.detail) || 'Something went wrong. Please try again.'
}

/* ─── Feedback ───────────────────────────────────────────────────────────── */

const VERDICT_STYLES: Record<FeedbackVerdict, { label: string; className: string }> = {
  apply: { label: 'Apply', className: 'border-primary/30 bg-primary/10 text-primary' },
  stretch: {
    label: 'Stretch',
    className: 'border-[oklch(0.730_0.158_70/0.28)] bg-[oklch(0.730_0.158_70/0.14)] text-[oklch(0.640_0.148_70)]',
  },
  skip: { label: 'Skip', className: 'border-destructive/30 bg-destructive/10 text-destructive' },
}

function FeedbackSection({ title, items }: { title: string; items: React.ReactNode[] }) {
  if (isEmpty(items)) return null
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</p>
      <ul className="flex flex-col gap-1.5">
        {map(items, (item, i) => (
          <li key={i} className="flex gap-2 text-sm leading-relaxed text-foreground">
            <span className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function FeedbackCard({ feedback }: { feedback: JobFeedbackData }) {
  const verdict = VERDICT_STYLES[feedback.verdict]
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-card px-4 py-4">
      <div className="flex flex-col gap-2">
        <span className={`w-fit rounded border px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-wider ${verdict.className}`}>
          {verdict.label}
        </span>
        <p className="text-sm leading-relaxed text-foreground">{feedback.summary}</p>
      </div>
      <FeedbackSection title="Where you're strong" items={feedback.strengths} />
      <FeedbackSection
        title="Gaps"
        items={map(feedback.gaps, ({ gap, severity }) => (
          <>
            {isEqual(severity, 'dealbreaker') && (
              <span className="mr-1.5 font-semibold text-destructive">Dealbreaker:</span>
            )}
            {gap}
          </>
        ))}
      />
      <FeedbackSection title="Red flags" items={feedback.red_flags} />
      <FeedbackSection title="If you apply" items={feedback.if_you_apply} />
    </div>
  )
}

function JobFeedback({ jobDescription }: { jobDescription: string }) {
  const { getToken } = useAuth()

  const { mutate: getFeedback, data: feedback, isPending, error, reset } = useMutation({
    mutationFn: (text: string) =>
      everApplyApi<JobFeedbackData>('/resumes/feedback', getToken, {
        method: 'POST',
        data: { job_description: text },
      }),
  })

  // A new job description makes the old read stale
  useEffect(() => {
    reset()
  }, [jobDescription, reset])

  const errorMessage = apiErrorMessage(error)

  return (
    <div className="flex flex-col gap-4 border-t border-border pt-6">
      <SectionHeader
        icon={<ClipboardCheck size={16} />}
        title="Feedback"
        description="An honest read against your resume: whether to apply, where you're strong, what's missing, and what to watch for."
      />

      {errorMessage && <ErrorNote message={errorMessage} />}

      <div className="flex justify-end">
        <Button
          onClick={() => getFeedback(jobDescription)}
          disabled={isPending || !trim(jobDescription)}
          className="gap-2"
        >
          {isPending
            ? <><Loader2 size={14} className="animate-spin" />Reviewing…</>
            : <><Sparkles size={14} />Get Feedback</>
          }
        </Button>
      </div>

      {feedback && <FeedbackCard feedback={feedback} />}
    </div>
  )
}

/* ─── Targeted resume ────────────────────────────────────────────────────── */

function TargetedResume({ jobDescription }: { jobDescription: string }) {
  const { user } = useUserStore()
  const { getToken } = useAuth()
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null)
  const [downloadName, setDownloadName] = useState('Resume.pdf')
  const [modalOpen, setModalOpen] = useState(false)

  const { data: usage, refetch: refetchUsage } = useQuery({
    queryKey: ['targeted-resume-usage'],
    queryFn: () => everApplyApi<UsageData>('/resumes/targeted/usage', getToken),
    enabled: !user.trial_expired,
  })

  async function handleGenerate() {
    if (!jobDescription.trim()) return
    setIsGenerating(true)
    setError(null)

    try {
      const token = await getToken()
      const res = await fetch(`${import.meta.env.VITE_API_URL}/resumes/targeted`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ job_description: jobDescription }),
      })

      if (!res.ok) {
        const json = await res.json().catch(() => ({}))
        if (res.status === 429) {
          setError('Daily limit reached — resets at midnight MT')
        } else if (res.status === 403) {
          setError('Your free trial has ended. Upgrade to generate resumes.')
        } else {
          setError(json.detail ?? 'Something went wrong. Please try again.')
        }
        return
      }

      const disposition = res.headers.get('Content-Disposition')
      if (disposition) {
        const match = disposition.match(/filename\*?=(?:UTF-8'')?["']?([^"';\r\n]+)["']?/i)
        if (match?.[1]) setDownloadName(decodeURIComponent(match[1]))
      }

      const blob = await res.blob()
      const blobUrl = URL.createObjectURL(blob)
      setPreviewBlobUrl(blobUrl)
      setModalOpen(true)
      // The job description stays — feedback and answers still use it
      toast.success('Resume ready')
      refetchUsage()
    } catch {
      setError('Something went wrong. Please try again.')
    } finally {
      setIsGenerating(false)
    }
  }

  const depleted = usage ? usage.remaining === 0 : false

  return (
    <>
    <div className="flex flex-col gap-4 border-t border-border pt-6">
      <SectionHeader
        icon={<FileOutput size={16} />}
        title="Targeted resume"
        description="Your resume on file, rewritten to be as ATS-optimized as it can be for this role. Nothing is made up."
      />

      {usage && <UsageIndicator {...usage} />}

      {error && <ErrorNote message={error} />}

      <div className="flex items-center justify-between gap-4">
        {depleted ? (
          <p className="text-xs text-muted-foreground">
            Limit resets at midnight MT
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Your resume will open as a preview. Make sure to download it since it won't be saved.
          </p>
        )}
        <Button
          onClick={handleGenerate}
          disabled={isGenerating || depleted || !jobDescription.trim()}
          className="shrink-0 gap-2"
        >
          {isGenerating
            ? <><Loader2 size={14} className="animate-spin" />Generating…</>
            : <><Sparkles size={14} />Generate Resume</>
          }
        </Button>
      </div>
    </div>

    <PdfViewerModal
      open={modalOpen}
      onOpenChange={(open) => {
        setModalOpen(open)
        if (!open && previewBlobUrl) {
          URL.revokeObjectURL(previewBlobUrl)
          setPreviewBlobUrl(null)
        }
      }}
      externalBlobUrl={previewBlobUrl}
      title="Targeted Resume"
      downloadName={downloadName}
      notice="Like what you see? Download it. This resume isn't saved and won't be retrievable later."
    />
    </>
  )
}

/* ─── Application questions ──────────────────────────────────────────────── */

function AnswerCard({ question, answer }: ApplicationAnswer) {
  const [copied, setCopied] = useState(false)

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(answer)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error('Could not copy — select the text instead')
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-card px-4 py-3.5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-muted-foreground">{question}</p>
        <Button variant="outline" size="sm" className="shrink-0 gap-1.5" onClick={handleCopy}>
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <p className="text-sm leading-relaxed text-foreground">{answer}</p>
    </div>
  )
}

function ApplicationAnswers({ jobDescription }: { jobDescription: string }) {
  const { getToken } = useAuth()
  const [questions, setQuestions] = useState('')

  const { mutate: generateAnswers, data: answers, isPending, error, reset } = useMutation({
    mutationFn: (text: string) =>
      everApplyApi<{ answers: ApplicationAnswer[] }>('/resumes/answers', getToken, {
        method: 'POST',
        data: { page_text: text },
      }).then((res) => res.answers),
  })

  // The job description above goes along so answers lead with what this role cares about
  function handleAnswer() {
    const pageText = trim(jobDescription)
      ? `Job description:\n${jobDescription}\n\nApplication questions:\n${questions}`
      : questions
    generateAnswers(pageText)
  }

  const errorMessage = apiErrorMessage(error)

  return (
    <div className="flex flex-col gap-4 border-t border-border pt-6">
      <SectionHeader
        icon={<MessageSquareText size={16} />}
        title="Application questions"
        description="Paste the questions from the application form, or select all (⌘A) on the page and paste it all. Written questions are picked out and answered from your resume."
      />

      <textarea
        value={questions}
        onChange={(e) => {
          setQuestions(e.target.value)
          if (error) reset()
        }}
        placeholder="Paste the application questions…"
        rows={6}
        className={TEXTAREA_CLASS}
        disabled={isPending}
      />

      {errorMessage && <ErrorNote message={errorMessage} />}

      <div className="flex items-center justify-between gap-4">
        <p className="text-xs text-muted-foreground">Skim each answer before pasting it in.</p>
        <Button
          onClick={handleAnswer}
          disabled={isPending || !trim(questions)}
          className="shrink-0 gap-2"
        >
          {isPending
            ? <><Loader2 size={14} className="animate-spin" />Answering…</>
            : <><Sparkles size={14} />Answer Questions</>
          }
        </Button>
      </div>

      {answers && isEmpty(answers) && (
        <p className="text-sm text-muted-foreground">
          No written questions found. Name, contact, yes/no and survey fields are skipped.
        </p>
      )}

      {map(answers, (a) => (
        <AnswerCard key={a.question} question={a.question} answer={a.answer} />
      ))}
    </div>
  )
}

/* ─── Page ───────────────────────────────────────────────────────────────── */

function ApplyKit() {
  const { user } = useUserStore()
  const [jobDescription, setJobDescription] = useState('')

  if (user.trial_expired) {
    return (
      <Container title="Apply Kit">
        <TrialExpiredState />
      </Container>
    )
  }

  return (
    <Container
      title="Apply Kit"
      description="Copy a job posting from Indeed, LinkedIn, or anywhere else and paste it once. Get an honest read on it, a resume tailored to it, and answers to the application's questions, all from your resume on file."
    >
      <div className="flex max-w-2xl flex-col gap-6">

        <div className="flex flex-col gap-2">
          <label className="text-xs font-medium text-muted-foreground">
            Job description
          </label>
          <textarea
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="Paste the full job description here…"
            rows={12}
            className={TEXTAREA_CLASS}
          />
        </div>

        <JobFeedback jobDescription={jobDescription} />

        <TargetedResume jobDescription={jobDescription} />

        <ApplicationAnswers jobDescription={jobDescription} />

      </div>
    </Container>
  )
}
