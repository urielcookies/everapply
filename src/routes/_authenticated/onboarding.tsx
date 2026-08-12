import { createFileRoute, useNavigate } from '@tanstack/react-router'
import axios from 'axios'
import { isEmpty, isEqual } from 'lodash'
import { useCallback, useEffect, useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useMutation } from '@tanstack/react-query'
import { z } from 'zod'
import { useAuth } from '@clerk/clerk-react'
import { useUserStore } from '#/stores/useUserStore'
import { everApplyApi } from '#/lib/api'
import { Progress } from '#/components/ui/progress'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '#/components/ui/card'
import { Button } from '#/components/ui/button'
import LocationCombobox from '#/components/LocationCombobox'
import { Label } from '#/components/ui/label'
import { Slider } from '#/components/ui/slider'
import { Switch } from '#/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { Upload, FileText, X, Loader2 } from 'lucide-react'

export const Route = createFileRoute('/_authenticated/onboarding')({
  component: Onboarding,
})

type WorkType = 'remote' | 'hybrid' | 'onsite' | 'all'

// The UI lets you tick several arrangements; the API takes a single work_type,
// where 'all' means remote anywhere plus hybrid/on-site within the radius.
function toWorkType(selected: string[]): WorkType {
  return selected.length > 1 ? 'all' : (selected[0] as WorkType)
}

const preferencesSchema = z.object({
  work_type: z.array(z.string()).min(1, 'Select at least one work type'),
  location: z.string().optional(),
  min_score: z.number().min(0).max(100),
  security_clearance: z.boolean(),
})

function Onboarding() {
  const { user, fetchUser } = useUserStore()
  const { getToken } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (user.resume_url) {
      navigate({ to: '/dashboard' })
    }
  }, [user.resume_url])

  const [step, setStep] = useState<1 | 2>(1)
  const [dragOver, setDragOver] = useState(false)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [detectedName, setDetectedName] = useState<string | null>(null)

  const handleFile = useCallback((file: File) => {
    if (!isEqual(file.type, 'application/pdf')) {
      setUploadError('Only PDF files are accepted.')
      return
    }
    setUploadError(null)
    setSelectedFile(file)
  }, [])

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      setDragOver(false)
      const file = e.dataTransfer.files[0]
      if (file) handleFile(file)
    },
    [handleFile],
  )

  const handleFileInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      if (file) handleFile(file)
    },
    [handleFile],
  )

  const { mutate: uploadResume, isPending: isUploading } = useMutation({
    mutationFn: (file: File) => {
      const formData = new FormData()
      formData.append('file', file)
      return everApplyApi<{ parsed_data?: { name?: string } }>('/users/resume', getToken, {
        method: 'POST',
        data: formData,
      })
    },
    onSuccess: (data) => {
      setDetectedName(data.parsed_data?.name ?? null)
      setStep(2)
    },
    onError: (err) => {
      const detail = axios.isAxiosError(err) ? err.response?.data?.detail : null
      setUploadError(detail ?? 'Failed to upload resume. Please try again.')
    },
  })

  const [prefsError, setPrefsError] = useState<string | null>(null)
  const [locationError, setLocationError] = useState<string | null>(null)

  const { mutateAsync: savePreferences } = useMutation({
    mutationFn: (data: { work_type: WorkType; preferred_location?: string }) =>
      everApplyApi('/users/preferences', getToken, {
        method: 'PUT',
        data,
      }),
    onSuccess: async () => {
      setPrefsError(null)
      await fetchUser(getToken)
      navigate({ to: '/dashboard' })
    },
    onError: (err) => {
      const detail = axios.isAxiosError(err) ? err.response?.data?.detail : null
      setPrefsError(detail ?? 'Failed to save preferences. Please try again.')
    },
  })

  const form = useForm({
    defaultValues: {
      work_type: ['remote'] as string[],
      location: '',
      min_score: 70,
      security_clearance: false,
    },
    onSubmit: async ({ value }) => {
      const result = preferencesSchema.safeParse(value)
      if (!result.success) {
        console.error('Preferences validation failed:', result.error.flatten())
        return
      }
      const work_type = toWorkType(result.data.work_type)
      const location = result.data.location?.trim()

      if (!isEqual(work_type, 'remote') && isEmpty(location)) {
        setLocationError('Pick a preferred location, or choose Remote only.')
        return
      }
      setLocationError(null)

      try {
        await savePreferences({
          work_type,
          preferred_location: isEqual(work_type, 'remote') ? undefined : location,
        })
      } catch {
        // surfaced by the mutation's onError
      }
    },
  })

  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <div className="mb-8">
        <div className="mb-2 flex items-center justify-between text-sm text-muted-foreground">
          <span>Step {step} of 2</span>
          <span>{isEqual(step, 1) ? 'Resume Upload' : 'Preferences'}</span>
        </div>
        <Progress value={isEqual(step, 1) ? 50 : 100} />
      </div>

      {isEqual(step, 1) && (
        <Card>
          <CardHeader>
            <CardTitle>Upload your resume</CardTitle>
            <CardDescription>
              We'll parse your resume to match you with the best job opportunities.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              className={`relative flex cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed px-6 py-12 text-center transition-colors ${dragOver ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50 hover:bg-muted/40'}`}
              onClick={() => document.getElementById('resume-input')?.click()}
            >
              <input
                id="resume-input"
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={handleFileInput}
              />
              {selectedFile ? (
                <>
                  <FileText size={32} className="text-primary" />
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-foreground">{selectedFile.name}</span>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={(e) => { e.stopPropagation(); setSelectedFile(null) }}
                      className="hover:text-destructive"
                    >
                      <X size={14} />
                    </Button>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {(selectedFile.size / 1024).toFixed(0)} KB
                  </span>
                </>
              ) : (
                <>
                  <Upload size={32} className="text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      Drag & drop your resume here
                    </p>
                    <p className="text-xs text-muted-foreground">or click to browse — PDF only</p>
                  </div>
                </>
              )}
            </div>

            <p className="text-xs leading-relaxed text-muted-foreground">
              Tip: AI-generated resumes are only as strong as your base resume — the more detail and specific achievements you include, the better your tailored resumes will be.
            </p>

            {uploadError && (
              <p className="text-sm text-destructive">{uploadError}</p>
            )}

            <Button
              onClick={() => selectedFile && uploadResume(selectedFile)}
              disabled={!selectedFile || isUploading}
              className="w-full"
            >
              {isUploading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Uploading...
                </>
              ) : (
                'Upload & Continue'
              )}
            </Button>
          </CardContent>
        </Card>
      )}

      {isEqual(step, 2) && (
        <Card>
          <CardHeader>
            <CardTitle>Set your preferences</CardTitle>
            <CardDescription>
              {detectedName ? `Resume detected for ${detectedName}. ` : ''}Help us find jobs that match exactly what you're looking for.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                form.handleSubmit()
              }}
              className="flex flex-col gap-6"
            >
              {/* Work Type */}
              <form.Field name="work_type">
                {(field) => (
                  <div className="flex flex-col gap-2">
                    <Label>Work type</Label>
                    <ToggleGroup
                      value={field.state.value}
                      onValueChange={(val: string[]) => {
                        field.handleChange(val)
                        if (val.length > 0 && val.every((t) => isEqual(t, 'remote'))) {
                          form.setFieldValue('location', '')
                        }
                      }}
                      className="justify-start"
                    >
                      <ToggleGroupItem value="remote">Remote</ToggleGroupItem>
                      <ToggleGroupItem value="hybrid">Hybrid</ToggleGroupItem>
                      <ToggleGroupItem value="onsite">On-site</ToggleGroupItem>
                    </ToggleGroup>
                    {field.state.meta.errors.length > 0 && (
                      <p className="text-xs text-destructive">{field.state.meta.errors[0]}</p>
                    )}
                  </div>
                )}
              </form.Field>

              {/* Location */}
              <form.Subscribe selector={(s) => s.values.work_type}>
                {(workType) =>
                  workType.length > 0 && workType.every((t) => isEqual(t, 'remote')) ? null : (
                    <form.Field name="location">
                      {(field) => (
                        <div className="flex flex-col gap-2">
                          <Label htmlFor="location">Preferred location</Label>
                          <LocationCombobox
                            id="location"
                            value={field.state.value ?? ''}
                            onSelect={(location) => {
                              field.handleChange(location)
                              setLocationError(null)
                            }}
                            invalid={!isEmpty(locationError)}
                          />
                          {locationError && (
                            <p className="text-xs text-destructive">{locationError}</p>
                          )}
                        </div>
                      )}
                    </form.Field>
                  )
                }
              </form.Subscribe>

              {/* Min Score */}
              <form.Field name="min_score">
                {(field) => (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <Label>Minimum match score</Label>
                      <span className="text-sm font-medium text-foreground">
                        {field.state.value}%
                      </span>
                    </div>
                    <Slider
                      min={0}
                      max={100}
                      step={5}
                      value={[field.state.value]}
                      onValueChange={(val) => field.handleChange(typeof val === 'number' ? val : val[0])}
                    />
                    <p className="text-xs text-muted-foreground">
                      Only show jobs with a match score above this threshold.
                    </p>
                  </div>
                )}
              </form.Field>

              {/* Security Clearance */}
              <form.Field name="security_clearance">
                {(field) => (
                  <div className="flex items-center justify-between rounded-lg border border-border p-4">
                    <div className="flex flex-col gap-0.5">
                      <Label htmlFor="clearance" className="text-sm font-medium">
                        Security clearance
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Include jobs that require a security clearance.
                      </p>
                    </div>
                    <Switch
                      id="clearance"
                      checked={field.state.value}
                      onCheckedChange={(val) => field.handleChange(val)}
                    />
                  </div>
                )}
              </form.Field>

              {prefsError && (
                <p className="text-xs text-destructive">{prefsError}</p>
              )}

              <form.Subscribe selector={(s) => s.isSubmitting}>
                {(isSubmitting) => (
                  <Button type="submit" disabled={isSubmitting} className="w-full">
                    {isSubmitting ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Saving...
                      </>
                    ) : (
                      'Save & Go to Dashboard'
                    )}
                  </Button>
                )}
              </form.Subscribe>
            </form>
          </CardContent>
        </Card>
      )}
    </main>
  )
}
