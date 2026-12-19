import { useSearchParams } from 'react-router-dom'

import { parseApiError } from '../api/errors.js'
import { getCategories } from '../api/skills.js'
import { getDirectory } from '../api/workers.js'
import { useResource } from '../api/useResource.js'
import { EmptyState, ErrorAlert, Loading } from '../components/ui/Feedback.jsx'
import { AVAILABILITY_OPTIONS } from '../workers/constants.js'
import WorkerCard from '../workers/WorkerCard.jsx'

const FIELDS = ['q', 'location', 'availability', 'category', 'sort']

/** The public directory. The address holds the search, so results can be bookmarked and shared. */
export default function Directory() {
  const [params, setParams] = useSearchParams()
  const query = Object.fromEntries(FIELDS.concat('page').map((k) => [k, params.get(k) ?? '']).filter(([, v]) => v))
  const key = JSON.stringify(query)

  const categories = useResource('directory-categories', () => getCategories().catch(() => []))
  const results = useResource(`directory-${key}`, () => getDirectory(query))

  function search(e) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const next = {}
    for (const field of FIELDS) {
      const value = String(form.get(field) ?? '').trim()
      if (value) next[field] = value
    }
    setParams(next)
  }

  const goToPage = (page) => setParams({ ...query, page: String(page) })
  const filtered = FIELDS.some((f) => query[f])
  const data = results.data

  return (
    <div className="container sp-editor">
      <p className="sp-eyebrow">Find a worker</p>
      <h1 className="sp-auth-title mb-3">Skilled workers</h1>
      <p className="sp-job-meta">Ratings come only from customers whose completed jobs the worker did through SkillProof.</p>

      {/* key remounts the uncontrolled form when the address changes (e.g. "Clear filters"). */}
      <form key={key} onSubmit={search} className="sp-directory-form" role="search" aria-label="Search workers">
        <div>
          <label htmlFor="dir-q" className="form-label">Name, trade or skill</label>
          <input id="dir-q" name="q" type="search" className="form-control" defaultValue={query.q ?? ''} maxLength={100} placeholder="e.g. electrician" />
        </div>
        <div>
          <label htmlFor="dir-location" className="form-label">Town or area</label>
          <input id="dir-location" name="location" type="search" className="form-control" defaultValue={query.location ?? ''} maxLength={100} placeholder="e.g. Nairobi" />
        </div>
        <div>
          <label htmlFor="dir-availability" className="form-label">Availability</label>
          <select id="dir-availability" name="availability" className="form-select" defaultValue={query.availability ?? ''}>
            <option value="">Any</option>
            {AVAILABILITY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="dir-category" className="form-label">Trade</label>
          <select id="dir-category" name="category" className="form-select" defaultValue={query.category ?? ''}>
            <option value="">Any</option>
            {(categories.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="dir-sort" className="form-label">Sort by</label>
          <select id="dir-sort" name="sort" className="form-select" defaultValue={query.sort ?? ''}>
            <option value="">Newest</option>
            <option value="rating">Highest rated</option>
          </select>
        </div>
        <div className="sp-directory-actions">
          <button type="submit" className="btn btn-primary">Search</button>
          {filtered && <button type="button" className="btn btn-outline-secondary" onClick={() => setParams({})}>Clear filters</button>}
        </div>
      </form>

      <div aria-live="polite" className="mt-4">
        {results.status === 'loading' && <Loading label="Finding workers…" />}
        {results.status === 'error' && (
          <ErrorAlert message={parseApiError(results.error, { fallback: "We couldn't load the directory." }).message} onRetry={results.reload} />
        )}
        {results.status === 'ready' && data.results.length === 0 && (
          <EmptyState icon="bi-search" title={filtered ? 'No workers match' : 'No workers yet'}>
            {filtered ? 'Try fewer filters or a different word.' : 'Workers will appear here once they have set up a profile.'}
          </EmptyState>
        )}
        {results.status === 'ready' && data.results.length > 0 && (
          <>
            <p className="sp-job-meta">{data.count} {data.count === 1 ? 'worker' : 'workers'} found</p>
            <ul className="sp-worker-list list-unstyled">
              {data.results.map((worker) => <WorkerCard key={worker.id} worker={worker} />)}
            </ul>
            {(data.previous || data.next) && (
              <nav className="sp-pager" aria-label="Pages">
                <button type="button" className="btn btn-outline-primary btn-sm" disabled={!data.previous} onClick={() => goToPage(Number(query.page || 1) - 1)}>Previous</button>
                <span>Page {query.page || 1}</span>
                <button type="button" className="btn btn-outline-primary btn-sm" disabled={!data.next} onClick={() => goToPage(Number(query.page || 1) + 1)}>Next</button>
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  )
}
