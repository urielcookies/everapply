import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import axios from 'axios'
import { compact, isEmpty, uniq } from 'lodash'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxStatus,
} from '#/components/ui/combobox'

const PHOTON_URL = 'https://photon.komoot.io/api'
const MIN_QUERY_LENGTH = 3
const DEBOUNCE_MS = 300

interface PhotonResponse {
  features: { properties: { name?: string; state?: string } }[]
}

function useDebouncedValue(value: string, delay: number): string {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])

  return debounced
}

interface LocationComboboxProps {
  value: string
  onSelect: (location: string) => void
  invalid?: boolean
  id?: string
}

function LocationCombobox({ value, onSelect, invalid, id }: LocationComboboxProps) {
  const [query, setQuery] = useState(value)
  const debouncedQuery = useDebouncedValue(query, DEBOUNCE_MS)
  const trimmedQuery = debouncedQuery.trim()

  // Skip the request when the box still shows the saved value — reopening the
  // dropdown shouldn't re-query for something the user already picked.
  const enabled = trimmedQuery.length >= MIN_QUERY_LENGTH && trimmedQuery !== value

  const { data: options, isFetching, isError } = useQuery({
    queryKey: ['location-search', trimmedQuery],
    queryFn: async () => {
      const { data } = await axios.get<PhotonResponse>(PHOTON_URL, {
        params: { q: trimmedQuery, countrycode: 'us', layer: 'city', limit: 8 },
      })
      return uniq(
        compact(
          data.features.map(({ properties }) =>
            compact([properties.name, properties.state]).join(', '),
          ),
        ),
      )
    },
    enabled,
    staleTime: 5 * 60 * 1000,
  })

  // A previously saved location won't come back from Photon until the user
  // searches again, so keep it selectable rather than dropping it.
  const items = uniq(compact([value, ...(options ?? [])]))

  return (
    <Combobox<string>
      items={items}
      value={isEmpty(value) ? null : value}
      onValueChange={(next) => next && onSelect(next)}
      inputValue={query}
      onInputValueChange={setQuery}
      filter={null}
    >
      <ComboboxInput id={id} placeholder="e.g. Austin, Texas" aria-invalid={invalid} />
      <ComboboxContent>
        {isError ? (
          <ComboboxStatus>
            Couldn't reach the location service. Try again in a moment.
          </ComboboxStatus>
        ) : trimmedQuery.length < MIN_QUERY_LENGTH ? (
          <ComboboxStatus>
            Type at least {MIN_QUERY_LENGTH} characters to search.
          </ComboboxStatus>
        ) : isFetching ? (
          <ComboboxStatus>Searching…</ComboboxStatus>
        ) : (
          <>
            <ComboboxEmpty>No matching cities.</ComboboxEmpty>
            <ComboboxList>
              {(item: string) => (
                <ComboboxItem key={item} value={item}>
                  {item}
                </ComboboxItem>
              )}
            </ComboboxList>
          </>
        )}
      </ComboboxContent>
    </Combobox>
  )
}

export default LocationCombobox
