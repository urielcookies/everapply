import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useMutation } from '@tanstack/react-query'
import axios from 'axios'
import { z } from 'zod'
import { filter, includes, isEmpty, isEqual, isNil, map, size, trim, without } from 'lodash'
import { useAuth } from '@clerk/clerk-react'
import { MapPin, DollarSign, ShieldAlert, Wifi, Target, Plus, X, Search } from 'lucide-react'
import { toast } from 'sonner'
import { useUserStore } from '#/stores/useUserStore'
import { everApplyApi } from '#/lib/api'
import Container from '#/components/Container'
import { Switch } from '#/components/ui/switch'
import LocationCombobox from '#/components/LocationCombobox'
import { Label } from '#/components/ui/label'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { Button } from '#/components/ui/button'
import { Slider } from '#/components/ui/slider'

export const Route = createFileRoute('/_authenticated/preferences')({
  component: Preferences,
})

type WorkType = 'remote' | 'hybrid' | 'onsite' | 'all'
type JobArrangement = Exclude<WorkType, 'all'>
type SearchMode = 'focused' | 'broad'

const SEARCH_MODES: SearchMode[] = ['focused', 'broad']
const SEARCH_MODE_HINTS: Record<SearchMode, string> = {
  focused: 'Only searches the job titles on your resume.',
  broad: 'Also searches a few related titles picked from your resume.',
}

const ARRANGEMENTS: JobArrangement[] = ['onsite', 'hybrid', 'remote']
const ARRANGEMENT_LABELS: Record<JobArrangement, string> = {
  onsite: 'On-site',
  hybrid: 'Hybrid',
  remote: 'Remote',
}

const RADIUS_OPTIONS = [5, 10, 15, 25, 50, 100] as const
const DEFAULT_RADIUS = 50
const MAX_LOCATIONS = 3
const SALARY_MAX = 300000

function formatSalary(val: number): string {
  if (val >= 1000000) return `$${(val / 1000000).toFixed(1)}M`
  return `$${Math.round(val / 1000)}k`
}

function salaryRangeLabel(range: [number, number]): string {
  const [min, max] = range
  if (min === 0 && max === SALARY_MAX) return 'Any'
  if (min === 0) return `Up to ${formatSalary(max)}`
  if (max === SALARY_MAX) return `${formatSalary(min)}+`
  return `${formatSalary(min)} – ${formatSalary(max)}`
}

const locationSchema = z.object({
  name: z.string(),
  radius_miles: z.number(),
  work_types: z.array(z.enum(['remote', 'hybrid', 'onsite'])).min(1),
})

type LocationPref = z.infer<typeof locationSchema>

const preferencesSchema = z.object({
  locations: z.array(locationSchema).max(MAX_LOCATIONS),
  remote_anywhere: z.boolean(),
  search_mode: z.enum(['focused', 'broad']),
  salary_min: z.number().min(0).optional(),
  salary_max: z.number().min(0).optional(),
  salary_enabled: z.boolean(),
  exclude_clearance: z.boolean(),
  min_match_score: z.number().min(0).max(100).nullable().optional(),
})

type Preferences = z.infer<typeof preferencesSchema>

// Prefs saved before multi-location support hold a single work_type + location.
// Mirrors the backend's conversion so the form shows what's actually being searched.
function legacyWorkType(prefs: Record<string, unknown> | null): WorkType | undefined {
  return (prefs?.work_type as WorkType) ?? (prefs?.remote_type as WorkType) ?? undefined
}

function getLocations(prefs: Record<string, unknown> | null): LocationPref[] {
  if (!isNil(prefs?.locations)) return prefs?.locations as LocationPref[]

  const workType = legacyWorkType(prefs)
  const name = trim((prefs?.preferred_location as string) ?? '')
  if (isEmpty(name) || !includes(['hybrid', 'onsite', 'all'], workType)) return []

  return [{
    name,
    radius_miles: (prefs?.radius_miles as number) ?? DEFAULT_RADIUS,
    work_types: isEqual(workType, 'all') ? ARRANGEMENTS : [workType as JobArrangement],
  }]
}

function getRemoteAnywhere(prefs: Record<string, unknown> | null): boolean {
  if (!isNil(prefs?.remote_anywhere)) return prefs?.remote_anywhere as boolean
  if (!isNil(prefs?.locations)) return false
  // No preference yet defaults to remote, as the old Work type picker did
  return !includes(['hybrid', 'onsite'], legacyWorkType(prefs))
}

function getDefaults(prefs: Record<string, unknown> | null): Preferences {
  return {
    locations: getLocations(prefs),
    remote_anywhere: getRemoteAnywhere(prefs),
    search_mode: (prefs?.search_mode as SearchMode) ?? 'broad',
    salary_min: (prefs?.salary_min as number) ?? undefined,
    salary_max: (prefs?.salary_max as number) ?? undefined,
    salary_enabled: (prefs?.salary_enabled as boolean) ?? false,
    exclude_clearance: (prefs?.exclude_clearance as boolean) ?? false,
    min_match_score: (prefs?.min_match_score as number | null) ?? null,
  }
}

interface SectionProps {
  icon: React.ReactNode
  title: string
  description: string
  children: React.ReactNode
}

function Section({ icon, title, description, children }: SectionProps) {
  return (
    <div className="grid grid-cols-1 gap-6 border-b border-border pb-8 last:border-0 last:pb-0 sm:grid-cols-[1fr_1.6fr]">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            {icon}
          </span>
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground pl-9">
          {description}
        </p>
      </div>
      <div className="flex flex-col gap-4">{children}</div>
    </div>
  )
}

function Preferences() {
  const { user, fetchUser } = useUserStore()
  const { getToken } = useAuth()

  type PreferencesPayload = Omit<Preferences, 'salary_min' | 'salary_max'> & {
    salary_min?: number | null
    salary_max?: number | null
  }

  const { mutateAsync: savePreferences } = useMutation({
    mutationFn: (payload: PreferencesPayload) =>
      everApplyApi('/users/preferences', getToken, {
        method: 'PUT',
        data: payload,
      }),
    onSuccess: async () => {
      await fetchUser(getToken)
      toast.success('Preferences saved')
    },
    onError: (err) => {
      const detail = axios.isAxiosError(err) ? err.response?.data?.detail : null
      toast.error(detail ?? 'Failed to save preferences')
    },
  })

  const [locationError, setLocationError] = useState<string | null>(null)

  const form = useForm({
    defaultValues: getDefaults(user.preferences),
    onSubmit: async ({ value }) => {
      const result = preferencesSchema.safeParse(value)
      if (!result.success) return

      // A row without a city yet is still being filled in — it isn't searchable.
      const locations = filter(result.data.locations, (loc) => !isEmpty(trim(loc.name)))

      // Something has to be searched: a location, or remote anywhere.
      if (isEmpty(locations) && !result.data.remote_anywhere) {
        setLocationError('Add at least one location or turn on remote anywhere.')
        return
      }
      setLocationError(null)

      await savePreferences({
        ...result.data,
        locations,
        salary_min: result.data.salary_min ?? null,
        salary_max: result.data.salary_max ?? null,
      })
    },
  })

  const triggerSave = () => form.handleSubmit()

  return (
    <Container
      title="Preferences"
      description="Control how EverApply finds and scores jobs for you."
    >
      <div className="flex flex-col gap-8">
        {/* Locations — each place keeps only the arrangements picked for it */}
        <Section
          icon={<MapPin size={14} />}
          title="Locations"
          description={`Up to ${MAX_LOCATIONS} places to search, and which work types you'd take in each. A remote job listed in one of these places counts as that place.`}
        >
          <form.Field name="locations">
            {(field) => {
              const locations = field.state.value
              const updateLocation = (index: number, patch: Partial<LocationPref>, save = true) => {
                field.handleChange(map(locations, (loc, i) => (i === index ? { ...loc, ...patch } : loc)))
                if (save) triggerSave()
              }

              return (
                <div className="flex flex-col gap-3">
                  {map(locations, (loc, index) => (
                    <div
                      key={`${index}-${loc.name}`}
                      className="flex flex-col gap-3 rounded-xl border border-border bg-muted/30 p-4"
                    >
                      <div className="flex items-center gap-2">
                        <div className="flex-1">
                          <LocationCombobox
                            value={loc.name}
                            onSelect={(name) => updateLocation(index, { name })}
                            invalid={!isEmpty(locationError) && isEmpty(trim(loc.name))}
                          />
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${loc.name || 'location'}`}
                          onClick={() => {
                            field.handleChange(filter(locations, (_, i) => i !== index))
                            triggerSave()
                          }}
                        >
                          <X size={14} />
                        </Button>
                      </div>

                      <div className="flex flex-col gap-2">
                        <Label className="text-xs font-medium text-muted-foreground">
                          Work types
                        </Label>
                        <ToggleGroup
                          multiple
                          value={loc.work_types}
                          onValueChange={(val: string[]) => {
                            // Every location needs at least one work type
                            if (isEmpty(val)) return
                            updateLocation(index, { work_types: val as JobArrangement[] })
                          }}
                          className="justify-start gap-2"
                        >
                          {map(ARRANGEMENTS, (type) => (
                            <ToggleGroupItem
                              key={type}
                              value={type}
                              className="rounded-lg border border-border px-4 py-2 text-xs font-medium aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
                            >
                              {ARRANGEMENT_LABELS[type]}
                            </ToggleGroupItem>
                          ))}
                        </ToggleGroup>
                      </div>

                      <div className="flex flex-col gap-2">
                        <Label className="text-xs font-medium text-muted-foreground">
                          Search radius
                        </Label>
                        <div className="flex flex-wrap gap-2">
                          {RADIUS_OPTIONS.map((r) => (
                            <Button
                              key={r}
                              variant="outline"
                              size="sm"
                              onClick={() => updateLocation(index, { radius_miles: r })}
                              className={isEqual(loc.radius_miles, r) ? 'border-primary bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary' : ''}
                            >
                              {r} mi
                            </Button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}

                  {size(locations) < MAX_LOCATIONS && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="self-start"
                      // Not saved until a city is picked — a blank row isn't searchable
                      onClick={() => field.handleChange([
                        ...locations,
                        { name: '', radius_miles: DEFAULT_RADIUS, work_types: without(ARRANGEMENTS, 'hybrid') },
                      ])}
                    >
                      <Plus size={14} />
                      Add location
                    </Button>
                  )}

                  {locationError && (
                    <p className="text-xs text-destructive">{locationError}</p>
                  )}
                </div>
              )
            }}
          </form.Field>
        </Section>

        {/* Remote anywhere — nationwide, not tied to any location above */}
        <Section
          icon={<Wifi size={14} />}
          title="Remote anywhere"
          description="Also search remote jobs across the whole US. Your locations get most of each search, so this adds a smaller nationwide sample."
        >
          <form.Field name="remote_anywhere">
            {(field) => (
              <div className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-4 py-3.5">
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">
                    Include remote jobs anywhere in the US
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {field.state.value
                      ? 'Searching remote jobs nationwide'
                      : 'Only searching your locations'}
                  </span>
                </div>
                <Switch
                  checked={field.state.value}
                  onCheckedChange={(val) => { field.handleChange(val); triggerSave() }}
                />
              </div>
            )}
          </form.Field>
        </Section>

        {/* Search Style */}
        <Section
          icon={<Search size={14} />}
          title="Search style"
          description="Focused keeps results tight to your titles. Broad casts a wider net — your match score still filters out weak fits."
        >
          <form.Field name="search_mode">
            {(field) => (
              <div className="flex flex-col gap-2">
                <ToggleGroup
                  value={[field.state.value]}
                  onValueChange={(val: string[]) => {
                    const next = val.find((v) => v !== field.state.value)
                    if (next) { field.handleChange(next as SearchMode); triggerSave() }
                  }}
                  className="justify-start gap-2"
                >
                  {map(SEARCH_MODES, (mode) => (
                    <ToggleGroupItem
                      key={mode}
                      value={mode}
                      className="rounded-lg border border-border px-4 py-2 text-xs font-medium capitalize aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
                    >
                      {mode}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <p className="text-xs text-muted-foreground">
                  {SEARCH_MODE_HINTS[field.state.value]}
                </p>
              </div>
            )}
          </form.Field>
        </Section>

        {/* Salary */}
        <Section
          icon={<DollarSign size={14} />}
          title="Salary range"
          description="Set your expected compensation range. Toggle the filter to apply it when browsing matches."
        >
          <form.Field name="salary_enabled">
            {(enabledField) => (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-4 py-3.5">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium text-foreground">
                      Enable salary filter
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {enabledField.state.value
                        ? 'Only show jobs within your salary range'
                        : 'Salary range will not be used as a filter'}
                    </span>
                  </div>
                  <Switch
                    checked={enabledField.state.value}
                    onCheckedChange={(val) => { enabledField.handleChange(val); triggerSave() }}
                  />
                </div>

                {enabledField.state.value && (
                  <form.Field name="salary_min">
                    {(minField) => (
                      <form.Field name="salary_max">
                        {(maxField) => {
                          const range: [number, number] = [
                            minField.state.value ?? 0,
                            maxField.state.value ?? SALARY_MAX,
                          ]
                          return (
                            <div className="flex flex-col gap-2 px-1">
                              <span className="font-mono text-xs font-semibold text-foreground">
                                {salaryRangeLabel(range)}
                              </span>
                              <Slider
                                value={range}
                                min={0}
                                max={SALARY_MAX}
                                step={5000}
                                onValueChange={(val) => {
                                  const [min, max] = val as [number, number]
                                  minField.handleChange(min === 0 ? undefined : min)
                                  maxField.handleChange(max === SALARY_MAX ? undefined : max)
                                }}
                                onValueCommitted={() => triggerSave()}
                              />
                            </div>
                          )
                        }}
                      </form.Field>
                    )}
                  </form.Field>
                )}
              </div>
            )}
          </form.Field>
        </Section>

        {/* Min. Match Score */}
        <Section
          icon={<Target size={14} />}
          title="Min. match score"
          description="Hide jobs below this score on your dashboard. Disable to show all matches."
        >
          <form.Field name="min_match_score">
            {(field) => (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-4 py-3.5">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium text-foreground">
                      Apply minimum match score
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {field.state.value != null
                        ? `Hiding jobs below ${field.state.value}%`
                        : 'All matches are visible regardless of score'}
                    </span>
                  </div>
                  <Switch
                    checked={field.state.value != null}
                    onCheckedChange={(val) => {
                      field.handleChange(val ? 70 : null)
                      triggerSave()
                    }}
                  />
                </div>

                {field.state.value != null && (
                  <div className="flex flex-col gap-2 px-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-foreground">
                        {field.state.value}%
                      </span>
                    </div>
                    <Slider
                      value={[field.state.value]}
                      min={0}
                      max={100}
                      step={5}
                      onValueChange={(val) => {
                        const v = typeof val === 'number' ? val : val[0]
                        field.handleChange(v)
                      }}
                      onValueCommitted={() => triggerSave()}
                    />
                  </div>
                )}
              </div>
            )}
          </form.Field>
        </Section>

        {/* Security Clearance */}
        <Section
          icon={<ShieldAlert size={14} />}
          title="Security clearance"
          description="Toggle on to exclude jobs that require a government security clearance."
        >
          <form.Field name="exclude_clearance">
            {(field) => (
              <div className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-4 py-3.5">
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">
                    Exclude clearance-required jobs
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {field.state.value
                      ? 'Jobs requiring clearance are hidden'
                      : 'All jobs are visible including clearance roles'}
                  </span>
                </div>
                <Switch
                  checked={field.state.value}
                  onCheckedChange={(val) => { field.handleChange(val); triggerSave() }}
                />
              </div>
            )}
          </form.Field>
        </Section>

      </div>
    </Container>
  )
}
