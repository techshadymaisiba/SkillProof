# SkillProof

**Proof of skill beyond the certificate.**

SkillProof helps skilled people (electricians, plumbers, mechanics, carpenters, welders and
other service providers) show what they can do, and helps customers find them.

- **Workers** create a professional profile, list their skills, document completed projects
  with photographs, and respond to customer requests.
- **Customers** browse the public worker directory, then either ask one worker directly or
  publish an open request that workers with the right skill can answer. When the work is done
  they confirm it and can leave a rating and review.

> Portfolio projects are **the worker's own account of their work**. SkillProof does not
> independently verify them, and the interface never says it does.

## Stack

| Part | Technology |
|---|---|
| Backend | Python, Django, Django REST Framework, SQLite, JWT (simplejwt), Pillow |
| Frontend | React, JavaScript, Vite, Bootstrap 5, Bootstrap Icons, Axios, React Router |

## Repository layout

```
backend/    Django project (config/, accounts/, workers/, skills/, portfolio/, jobs/, reviews/, core/)
frontend/   React app (src/api, src/auth, src/pages, src/jobs, src/portfolio, ...)
```

| Django app | Responsibility |
|---|---|
| `accounts` | Users, roles (worker / customer / admin), JWT login, account status |
| `workers` | Worker professional profiles, selected skills and the public directory |
| `skills` | The skill catalogue (categories and skills) |
| `portfolio` | Projects and project photographs |
| `jobs` | Customer requests (direct or open), worker responses, completion workflow, status rules |
| `reviews` | Customer ratings and reviews of completed jobs, rating figures |
| `core` | Health check |

## Running it locally

### Backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # sets DJANGO_DEBUG=True for development
python manage.py migrate
python manage.py createsuperuser   # optional, for /admin/
python manage.py runserver         # http://127.0.0.1:8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev                        # http://localhost:5173
```

In development Vite forwards `/api`, `/admin`, `/static` and `/media` to Django on port 8000
(see `frontend/vite.config.js`), so no CORS setup is needed. If port 8000 is busy, stop the
other process; the proxy target is fixed.

## Configuration

Read from environment variables, or from `backend/.env` (real variables win). Never commit `.env`.

| Variable | Purpose |
|---|---|
| `DJANGO_DEBUG` | `True` for development only. **Off by default.** |
| `DJANGO_SECRET_KEY` | Required when debug is off, 32+ characters. Also signs JWTs. |
| `DJANGO_ALLOWED_HOSTS` | Comma-separated host names (production). |
| `DJANGO_BEHIND_PROXY` | `True` if a reverse proxy terminates HTTPS. |
| `DJANGO_SSL_REDIRECT`, `DJANGO_HSTS_SECONDS` | Production HTTPS settings (secure defaults). |
| `JWT_ACCESS_MINUTES`, `JWT_REFRESH_DAYS` | Token lifetimes (default 15 minutes, 7 days). |

Frontend: `VITE_API_BASE_URL` (default `/api`), see `frontend/.env.example`.

## Tests and checks

```bash
cd backend  && python manage.py check && python manage.py test
cd frontend && npm run lint && npm test && npm run build
```

## How requests work

- **Direct request**: addressed to one worker, who must list the requested skill. Only that
  worker can see and answer it. Status starts as `pending`.
- **Open request**: visible to workers who list the requested skill. Status starts as `open`.
- A worker sends one response (message, optional price, optional estimated days). They can
  edit or withdraw it while it is pending. A withdrawn response cannot be re-sent.
- The customer accepts one response. The request becomes `accepted`, the worker is assigned
  and other pending responses are declined. Two accepted responses are impossible (also
  enforced by a database constraint).
- Declining a response on an open request leaves it open. Declining the response to a direct
  request ends it (`declined`). The customer can cancel while it is `open` or `pending`.
- Status changes happen only through the functions in `backend/jobs/services.py`, never by
  editing the status field through the API.
- Finishing work is a separate workflow, described next.

## Job completion

1. After a response is accepted, **only the assigned worker** can submit the work as finished:
   a description (up to 2000 characters) and up to five optional photographs. The request moves
   to `awaiting_confirmation`. Each submission is stored with its time, so the history is kept.
2. The customer sees the submission (the My Requests page flags it) and decides:
   - **Confirm**: the request becomes `completed` and `completed_at` is recorded. This is final.
   - **Report incomplete work**: a reason (up to 1000 characters) is required. The request goes
     back to `accepted` and the worker can fix things and submit again. The rejected
     submission and its reason stay in the history.
3. Only the customer can complete a job. A worker cannot mark it completed, and nothing
   completes by timeout or automatically.
4. Completion photographs are private: only the customer and the submitting worker can open
   them, through an access-checked URL. Photographs are re-encoded and lose location data.
5. Only one submission can be open at a time, and only one can ever be confirmed (database
   constraints as well as service checks). Other users get 404 for requests they cannot see.

Endpoints (all under `/api/jobs/<id>/`): `completion/` (worker, POST), `completion/confirm/` and
`completion/reject/` (customer, POST).

## Ratings and reviews

- A review is one rating (a whole number from 1 to 5) and one written review (up to 1500
  characters). There are no default, automatic or placeholder reviews.
- **Who:** only the customer who made the request. Workers and other customers cannot review it.
- **When:** only after the customer has confirmed completion. Requests that are open, pending,
  accepted, awaiting confirmation, cancelled or declined cannot be reviewed.
- **How many:** one review per job (enforced by a unique database constraint). The customer can
  edit their review (`created_at` is kept, `updated_at` changes) but cannot delete it. Staff can
  see reviews in Django Admin but not add them.
- The worker and customer on a review are taken from the job itself, never from the request.
- Reviewers appear by first name only, or as "Customer". Usernames, emails and request details
  are never shown publicly.
- **Averages are calculated from the reviews every time** (database `AVG` and `COUNT`); no average
  is stored. A worker with no reviews has no rating: the API returns `null` and the interface
  says "No ratings yet." It never shows a default or invented rating.

Endpoints: `POST` / `PATCH /api/jobs/<id>/review/` (the owning customer); public
`GET /api/workers/<id>/reviews/` (newest first, paginated). The worker's public profile
(`GET /api/workers/<id>/`) includes `rating_average` and `rating_count`.

## Public worker directory

`GET /api/workers/` (page `/workers`) needs no sign-in and is read-only.

| Parameter | Meaning |
|---|---|
| `q` | Words matched against name, headline, skill and trade; every word must match |
| `location` | Part of the location text the worker gave (it is free text, not a town list) |
| `availability` | `available`, `busy` or `unavailable` |
| `category`, `skill` | Trade or skill id |
| `sort` | `newest` (default) or `rating`: highest rated first, unreviewed workers last |
| `page`, `page_size` | 12 per page by default, at most 50 |

- Only workers with an **active** account are listed. Customers, suspended and deactivated
  accounts never appear.
- A directory card shows only: name, headline, years of experience, availability, location,
  photo, up to six skill names, rating average and review count.
- It never exposes passwords, tokens, email, username, phone numbers, bio, account status or
  admin information, and it contains no portfolio data, so private projects cannot leak.
- Invalid filter values return 400 with a message, and the directory is rate limited per IP.

## What ratings do and do not mean

Ratings and reviews are **customers' own opinions**. SkillProof does not verify identities, the
quality of the work, or that a job really happened: a customer and a worker could in principle
agree to complete a job that was never done. Completion needs the customer's explicit
confirmation and a review needs a confirmed job, which makes casual fakery harder, but it is not
proof. The interface says "reviews", never "verified".

## Security notes

- Every API endpoint requires a signed-in user with an active account unless it explicitly
  opts out (health, register, login, refresh, the skill catalogue, public profiles and public
  portfolio projects).
- Permissions are enforced by the backend. React route guards are only a convenience.
- Another user's private data returns 404, not 403, so its existence is not revealed.
- Photographs (portfolio, job requests and profile photos) are decoded and re-encoded on
  upload, which proves they are images, removes EXIF data such as GPS position and limits their
  size. Portfolio and job photographs live in `private_media/`, which must never be served
  directly; they are delivered only through access-checked views.
- Login, registration, token refresh and the public directory are rate limited per IP; creating
  requests, responding, uploading photographs (request and completion) and posting reviews are
  rate limited per user.
- With debug off the settings enable secure cookies, HTTPS redirect and HSTS.
- **Known limits**: there is no logout endpoint or token blacklist, so a refresh token stays
  valid until it expires (default 7 days); the refresh token is kept in browser storage.
  Limit request body size at the web server too (Django only limits per file after upload).
  `/admin/` is served by the same host as the API; restrict it in production.
- SQLite is used for development. Back up `db.sqlite3`, `media/` and `private_media/` together.

## Not built yet

Payments, messaging, notifications, disputes (a rejected completion is only a reason and a
resubmission, nobody mediates), deleting or reporting reviews, a town list for location filters,
production deployment (planned as its own phase), and managing request photographs after a
request has been created.
