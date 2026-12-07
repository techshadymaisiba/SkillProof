# SkillProof

> Proof of skill beyond the certificate.

**Status: early development.** Sign-up and login exist, and workers can build a professional profile, list the skills they offer, and document completed projects with photographs, all of which customers can view. There are no dashboards, job requests, reviews or search yet.

## What is SkillProof?

SkillProof is a platform that helps skilled informal and independent workers build a verifiable professional reputation based on the work they have actually completed.

It is meant for people such as electricians, plumbers, mechanics, carpenters, welders, phone technicians, tailors, painters and appliance repair technicians.

## The problem

Many skilled workers are excellent at what they do but have no formal way to prove it. They often have no certificate, and their reputation lives only in word of mouth. Customers have no easy way to check who is reliable, and good workers struggle to stand out or charge what their skill is worth.

SkillProof aims to turn completed work into evidence that anyone can check.

## Where the project is going

The long-term goal is for workers to have profiles containing verified work history, completed jobs, customer feedback, repeat customers and evidence of their skills. None of this is built yet. The project is developed in small steps, with a Git commit after each one.

## Technology stack

| Layer    | Technology |
| -------- | ---------- |
| Frontend | React (Vite), Bootstrap 5, Bootstrap Icons, React Router, Axios; tests with Vitest and Testing Library |
| Backend  | Django, Django REST Framework, djangorestframework-simplejwt (JWT) |
| Database | SQLite |
| Tooling  | Git, GitHub |

## Project structure

```
skillproof/
├── backend/                 Django project
│   ├── config/              Settings, root URLs, WSGI/ASGI
│   ├── core/                Health-check endpoint
│   ├── accounts/            Roles, account status, registration, JWT endpoints
│   │   ├── choices.py       Role and AccountStatus definitions (single source)
│   │   ├── models.py        Account
│   │   ├── signals.py       Creates an Account for every new User
│   │   ├── services.py      register_user()
│   │   ├── serializers.py   Registration and current-user serializers
│   │   ├── views.py, urls.py
│   │   ├── permissions.py   IsActiveAccount
│   │   ├── validators.py    Phone and photo validation
│   │   ├── admin.py
│   │   └── tests/
│   ├── skills/              The catalogue of skill categories and skills (public, read-only API)
│   ├── workers/             Worker profiles and the skills each worker offers
│   ├── portfolio/           Documented projects and their photographs (private storage)
│   │   ├── models.py        WorkerProfile
│   │   ├── views.py, urls.py, serializers.py   Profile API
│   │   ├── admin.py, validators.py
│   │   └── tests/
│   ├── manage.py
│   └── requirements.txt
├── frontend/                React application (Vite)
│   ├── .env.example         Frontend environment variables
│   └── src/
│       ├── api/             client.js (Axios, token refresh), auth.js (endpoints), errors.js
│       ├── auth/            AuthProvider, useAuth, ProtectedRoute, PublicOnlyRoute,
│       │                    tokenStore.js, roles.js
│       ├── components/      Navbar, Footer, Layout, navigation.js, ui/ (loading, errors,
│       │                    notices, empty state, form fields)
│       ├── pages/           Landing, Register, Login, Account, MyProfile, PublicProfile, NotFound
│       ├── workers/         ProfileForm, Avatar, AvailabilityBadge, profile form logic
│       ├── skills/          SkillsSection (worker editor), SkillsList (public view)
│       ├── portfolio/       Project form (four steps), ProjectView, SelectedWork, ProtectedImage
│       ├── test/            Test setup and an in-memory fake of the API (tests only)
│       └── index.css        Design tokens and Bootstrap overrides
├── .gitignore
├── LICENSE
└── README.md
```

## Getting started

You need **Python 3.10+** and **Node.js 20+**. Run the backend and the frontend in two separate terminals.

### 1. Start the Django backend

From the project root:

```bash
cd backend

# Create and activate a virtual environment (first time only)
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate

pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

The backend runs at <http://127.0.0.1:8000>. Check it at <http://127.0.0.1:8000/api/health/>, which should return `{"status": "ok", "service": "skillproof-backend"}`.

### 2. Start the React frontend

In a second terminal, from the project root:

```bash
cd frontend
npm install        # first time only
npm run dev
```

The frontend runs at <http://localhost:5173>. In development, Vite forwards `/api` (and `/admin`, `/static`) to Django on port 8000, so no CORS setup is needed. Start the backend first.

The API address comes from `VITE_API_BASE_URL` (default `/api`). You only need a `.env.local` file if you want to change it; see [Configuration](#configuration).

## Account architecture

Django's built-in `User` stays responsible for credentials: username, email and password (hashed by Django). Everything else about a person is split into two models with separate jobs:

| Model           | App        | Responsibility |
| --------------- | ---------- | -------------- |
| `User`          | Django     | Login credentials |
| `Account`       | `accounts` | Identity on SkillProof: role, account status, phone number, profile photo, location |
| `WorkerProfile` | `workers`  | Professional identity: professional name, headline, bio, years of experience, availability |

```
User ──1:1── Account          (user.account, created automatically)
User ──1:1── WorkerProfile    (user.worker_profile, only for Worker accounts)
```

No field appears in two places. Phone, photo and location are on `Account` only.

### Roles

Defined once in `accounts/choices.py` as `Role`:

| Role       | Stored value | Meaning |
| ---------- | ------------ | ------- |
| `WORKER`   | `worker`     | A skilled professional who offers services |
| `CUSTOMER` | `customer`   | A person who hires or interacts with workers |
| `ADMIN`    | `admin`      | A platform administrator |

Rules:

- Every new `User` gets an `Account` automatically. The default role is `CUSTOMER`; superusers start as `ADMIN`.
- Public registration accepts only `worker` or `customer`. `ADMIN` cannot be requested through the API, and `is_staff` and `is_superuser` in a request are ignored.
- Only a `WORKER` can have a `WorkerProfile`, and a role cannot be changed away from `WORKER` while a profile exists. Both rules are enforced by model validation (`full_clean()`, the admin and forms). Saving a model directly does not validate, as usual in Django.
- Registering as a worker does not create an empty profile; the profile is created later.
- The `ADMIN` role is application-level. Access to Django Admin is still controlled by Django's `is_staff` flag.

### Account status

Defined in `accounts/choices.py` as `AccountStatus`: `ACTIVE`, `SUSPENDED`, `DEACTIVATED`.

`Account.account_status` is the source of truth, and saving an `Account` mirrors it onto `User.is_active`. Anything other than `ACTIVE` therefore means the user cannot log in, cannot refresh a token, and existing access tokens stop working. `IsActiveAccount` (a default API permission) double-checks the status on every request. In Django Admin, `is_active` is read-only; change the account status instead.

## Authentication API

All endpoints are under `/api/auth/` and use JSON. Protected endpoints need the header `Authorization: Bearer <access token>`. Every API endpoint requires authentication by default; only `health`, `register`, `login` and `refresh` are public.

| Method | URL                   | Access        | Purpose |
| ------ | --------------------- | ------------- | ------- |
| POST   | `/api/auth/register/` | Public        | Create a worker or customer account |
| POST   | `/api/auth/login/`    | Public        | Exchange username and password for tokens |
| POST   | `/api/auth/refresh/`  | Public        | Exchange a refresh token for a new access token |
| GET    | `/api/auth/me/`       | Authenticated | Basic information about the current user |

### Flow

1. **Register.** `POST /api/auth/register/` with `username`, `email`, `password` and `role` (`worker` or `customer`). Returns `201` and the new account. It does not log the user in. The password must pass Django's validators; email and username must be unique.
2. **Log in.** `POST /api/auth/login/` with `username` and `password`. Returns `access` and `refresh` tokens, or `401` for wrong credentials or an inactive account.
3. **Call the API.** Send the access token as a Bearer token. Access tokens are short-lived.
4. **Refresh.** When the access token expires, `POST /api/auth/refresh/` with the `refresh` token to get a new `access` token. When the refresh token expires, log in again.

### Examples

```bash
curl -X POST http://127.0.0.1:8000/api/auth/register/ \
  -H "Content-Type: application/json" \
  -d '{"username": "juma", "email": "juma@example.com", "password": "S3cure-Pass-9421", "role": "worker"}'

curl -X POST http://127.0.0.1:8000/api/auth/login/ \
  -H "Content-Type: application/json" \
  -d '{"username": "juma", "password": "S3cure-Pass-9421"}'

curl http://127.0.0.1:8000/api/auth/me/ \
  -H "Authorization: Bearer <access token>"
```

`/me/` returns `id`, `username`, `email`, `role`, `account_status`, `phone_number`, `location`, `profile_photo` and `date_joined`. Passwords are never returned.

### Security notes

- Passwords are handled only by Django (hashed, validated). No endpoint ever returns one.
- Login, registration and refresh are rate-limited per IP address (10, 10 and 30 requests per minute). The limit uses Django's local-memory cache, which is fine for development; a shared cache is needed once several server processes run.
- Tokens are signed with `DJANGO_SECRET_KEY`. Outside `DEBUG` the app refuses to start without a key of at least 32 characters.
- Refresh tokens are not rotated or blacklisted, and there is no logout endpoint yet; both belong to a later phase.

## Frontend authentication

The React app talks to the Django API described above. Nothing is mocked in the app itself.

### Screens

- **Home** (`/`): public landing page. The examples on it are labelled illustrative.
- **Register** (`/register`): choose Worker or Customer, then username, email, password and confirmation. `/register?role=worker` or `?role=customer` preselects the role. Administrator is not offered, and the backend would reject it anyway.
- **Log in** (`/login`): username and password, with show/hide password and an optional "keep me signed in on this device".
- **Account** (`/account`): protected. Shows the signed-in user's basic account information and role.
- Navigation shows Home, How it works, Log in and Join SkillProof to visitors. Signed-in users get Account, their username and role, and Log out; workers also get My Profile. Administrators also get a link to Django Admin.

The backend accepts the same four fields for workers and customers, so the registration form has no worker-only or customer-only fields. Login uses the username; the backend does not support logging in with an email address.

### Flow

1. **Register.** `POST /api/auth/register/` creates the account. The backend does not sign the user in, so the app sends them to the login page with a confirmation and their username filled in.
2. **Log in.** `POST /api/auth/login/` returns an access and a refresh token. The app then calls `GET /api/auth/me/` to load the user and their role.
3. **Use the app.** Every API call sends `Authorization: Bearer <access token>`.
4. **Renew.** If a call returns 401, the app calls `POST /api/auth/refresh/` once, then retries the original request. Simultaneous failures share one refresh, and a request is never retried twice, so there are no refresh loops.
5. **End.** If the refresh token is rejected, the session is cleared and the person is sent to the login page with a notice. If the refresh fails only because the network is down, the session is kept. Log out discards the tokens on this device.
6. **Reload.** On page load the app uses the stored refresh token to restore the session.

### Token handling

The Django API returns tokens in the JSON response and does not use cookies, so HttpOnly cookies are not available without changing the backend. The app therefore does this:

| Token | Where it lives | Why |
| ----- | -------------- | --- |
| Access token (15 minutes by default) | In memory only; lost on reload | Never written to storage |
| Refresh token (7 days by default) | `sessionStorage` by default, or `localStorage` if "keep me signed in" is ticked | Needed to restore the session after a reload |
| Password | Nowhere | Sent once to log in |

Limitations to be aware of:

- Browser storage is readable by any script on the page. A cross-site scripting (XSS) flaw could steal the refresh token. In-memory access tokens reduce the exposure, but this is weaker than an HttpOnly cookie. The usual mitigations are a strict Content-Security-Policy and not rendering untrusted HTML; React escapes output by default.
- There is no logout endpoint. Logging out discards the tokens in the browser, but a copied refresh token stays valid on the server until it expires. Token rotation and a blacklist would fix this and belong to a later phase.
- Moving to HttpOnly cookies later means a backend change plus CSRF protection; the frontend keeps all token handling in `src/auth/tokenStore.js` and `src/api/client.js`, so the change would be contained.

### Route protection

`ProtectedRoute` sends signed-out visitors to the login page and returns them to the page they wanted afterwards. It also accepts a role list, for example `<ProtectedRoute roles={[ROLES.WORKER]} />`, and shows a "not available for your account" page to other roles. `/profile` uses it to keep the profile editor to workers; customers who open it see a "not available for your account" page. This only improves the interface: the backend enforces permissions on every request.

### API endpoints used

| Endpoint | Used for |
| -------- | -------- |
| `POST /api/auth/register/` | Registration |
| `POST /api/auth/login/` | Login |
| `POST /api/auth/refresh/` | Silent renewal and session restore |
| `GET /api/auth/me/` | Loading the current user |
| `GET /api/health/` | Not used by the app screens |

### Trying it out

1. Start the backend and frontend as described above.
2. Open <http://localhost:5173>, choose **Join as a worker**, and fill in the form. You land on the login page.
3. Log in. The Account page shows your username, role and status.
4. Reload the page: you stay signed in. Choose **Log out** (in the menu on a phone): you return to the login page.
5. Try the error paths: a wrong password, a username that already exists, mismatched passwords, or opening `/account` while signed out.
6. To see an administrator, run `python manage.py createsuperuser` in `backend/`, then log in with it. The navigation shows the Administrator role and a Django Admin link.

The backend limits login and registration to a handful of attempts per minute per IP, so repeated testing can show a "Too many attempts" message. Wait a minute, or restart the Django server.

## Worker profiles

A worker's professional identity is split across two models so nothing is stored twice:

| Stored on | Fields |
| --------- | ------ |
| `WorkerProfile` | professional name, headline, bio, years of experience, availability |
| `Account` | location, phone number, profile photo |

The profile API presents both together and writes the account fields through to the account in one transaction, so no migration was needed.

### Endpoints

| Method and URL | Who | Behaviour |
| -------------- | --- | --------- |
| `GET /api/workers/me/` | Worker | Own profile, including the private phone number. `404` until created |
| `POST /api/workers/me/` | Worker | Create it (`201`). `409` if it already exists |
| `PATCH` or `PUT /api/workers/me/` | Worker | Update your own profile (`PATCH` changes only the fields sent) |
| `GET /api/workers/<id>/` | Anyone | Public, read-only profile |

There is no `DELETE`. Requests may be JSON, or `multipart/form-data` when a photo is included.

### Permissions

Enforced by Django, not by the React app:

- `/me/` always acts on the signed-in user, so a worker can only ever touch their own profile. Customers and administrators get `403`; signed-out visitors get `401`.
- `/<id>/` has no write methods, so any attempt to change a profile through it returns `405`, whoever asks.
- Sending `role`, `account_status`, `username`, `email` or `password` to the profile endpoint has no effect.
- Profiles of suspended or deactivated accounts are not public (`404`).
- The public response contains only the profile id, name, headline, bio, years of experience, availability, location, photo and skills. It never includes the phone number, email, username or account status.

### Validation

Professional name is required (up to 100 characters, not just spaces). Headline up to 150, bio up to 2000, location up to 100. Years of experience 0 to 60. Availability must be `available`, `busy` or `unavailable`. The phone number follows the account rule (optional `+`, 7 to 15 digits). The React form repeats the simple checks for instant feedback; the backend decides.

### Profile photos

Uploaded as `multipart/form-data` to the same endpoint. JPG, PNG or WebP up to 2 MB, and Django checks that the file really is an image. Files are stored under `backend/media/account_photos/` (ignored by Git) and served by the development server at `/media/`; Vite forwards `/media` to Django. Replacing or removing a photo deletes the old file.

### Screens and routes

| Route | Who | What |
| ----- | --- | ---- |
| `/profile` | Workers only | "Build your professional profile" for a new worker, otherwise the edit form. Account details are shown separately; the form never touches login details |
| `/workers/:id` | Anyone | The public profile, including skills. A worker viewing their own sees an edit link; customers see no editing controls |
| `/account` | Signed in | Workers also see a prompt to build their profile, or links to edit and view it |

Workers get a **My Profile** link in the navigation; customers do not. There is no way to browse or search workers yet, so a public profile is reached by its link.

## Skills and specializations

Workers say which services they offer by choosing from a shared catalogue.

| Model | App | Purpose |
| ----- | --- | ------- |
| `SkillCategory` | `skills` | A trade or field, e.g. Plumbing (name, slug, description) |
| `Skill` | `skills` | A service within one category, e.g. Leak detection and repair |
| `WorkerSkill` | `workers` | Links a worker to a skill, with an optional experience in years and an optional proficiency level. A worker can have a skill only once |

`WorkerProfile.skills` is a many-to-many relation through `WorkerSkill`. Proficiency is one of Beginner, Intermediate, Advanced or Expert. It, and the years, are the worker's own description and are shown as such; nothing is verified.

`python manage.py migrate` also loads a starting catalogue of ten categories (Electrical Services, Plumbing, Automotive Repair, Carpentry, Tailoring, Electronics Repair, Welding, Painting, Masonry, Appliance Repair) with a handful of skills each. Administrators change it in Django Admin afterwards; the migration only runs once.

**Deleting catalogue entries.** A skill that any worker has chosen cannot be deleted, and neither can a category that still has skills. Django Admin says so instead of removing anyone's selections. A worker deleting their own profile removes their own skill selections only.

### Endpoints

| Method and URL | Who | Behaviour |
| -------------- | --- | --------- |
| `GET /api/skills/categories/` | Anyone | All categories |
| `GET /api/skills/` | Anyone | All skills, each with its category |
| `GET /api/skills/?category=<id>` | Anyone | One category's skills (a category slug also works) |
| `GET /api/workers/me/skills/` | Worker | The worker's own skills |
| `POST /api/workers/me/skills/` | Worker | Add one: `{ skill, category?, experience_years?, proficiency_level? }` |
| `PATCH /api/workers/me/skills/<id>/` | Worker | Change experience or proficiency |
| `DELETE /api/workers/me/skills/<id>/` | Worker | Remove it from the profile |

The public profile (`GET /api/workers/<id>/`) lists the worker's skills grouped by category, so categories with none never appear.

### Permissions and validation

- The catalogue is read-only through the API; only administrators change it, in Django Admin.
- The worker endpoints act on the signed-in worker's own skills. Another worker's skill id returns 404 exactly as if it did not exist. Customers and administrators get 403, signed-out visitors 401.
- Adding a skill checks that it exists, that it is not already on the profile, and, when a category is sent, that the skill really belongs to it. Experience is 0 to 60 and proficiency must be one of the four levels. The skill itself cannot be swapped by an update; remove it and add another.
- A worker must create their profile before adding skills.

### In the app

Workers see **Skills & Specializations** under their profile form at `/profile` once the profile exists. They pick a category, pick a skill, optionally add years and a level, and add it; they can add as many as they like, edit them, and remove them after a confirmation. Skills save as they are added, so the profile form does not need saving again. Customers and visitors see the same skills on the public profile, read-only.

## Portfolio and project evidence

Workers document work they have completed. **A portfolio entry is the worker's own account of the work. It is never presented as verified**, and the public pages say so.

| Model | Purpose |
| ----- | ------- |
| `PortfolioProject` | Title, description (the work), problem, solution, completion date (not in the future), optional location, and visibility: Public or Private. New projects are **Private** until the worker publishes them |
| `ProjectSkill` | Links a project to skills. Only skills already on the worker's own profile can be linked, and removing a skill from the profile removes it from that worker's projects |
| `ProjectImage` | A photograph with an optional caption and a display order. At most **8** per project |

### Endpoints

| Method and URL | Who | Behaviour |
| -------------- | --- | --------- |
| `GET`, `POST /api/workers/me/portfolio/` | Worker | List own projects (public and private) / create one (JSON) |
| `GET`, `PATCH`, `DELETE /api/workers/me/portfolio/<id>/` | Worker | One of their own projects |
| `POST /api/workers/me/portfolio/<id>/images/` | Worker | Upload one photograph (`multipart/form-data`: `image`, optional `caption`) |
| `PATCH`, `DELETE /api/workers/me/portfolio/<id>/images/<image_id>/` | Worker | Change a caption or order / remove a photograph |
| `GET /api/workers/<worker_id>/portfolio/` | Anyone | That worker's public projects |
| `GET /api/portfolio/<id>/` | Anyone | One public project in full |
| `GET /api/portfolio/images/<id>/` | See below | The photograph itself |

Skills are written with `skill_ids` (a list). Photographs are sent one request each so progress and errors are per photograph.

### Permissions

- The worker endpoints act only on the signed-in worker's own projects. Another worker's project or photograph returns `404`, exactly as if it did not exist. Customers and administrators get `403`, signed-out visitors `401`.
- The public endpoints are read-only and only ever see **public** projects of active worker accounts. A private project is a `404` to everyone, including a worker asking about someone else's.
- A project's photographs follow its visibility the moment it changes. Suspended or deactivated accounts' projects are not public.

### How photographs are stored and protected

Hiding a private photograph in the page would not protect it if its address were public, so the files are kept where no address leads to them:

- Photographs are written to **`backend/private_media/`**, not `backend/media/`. Only `media/` is served at `/media/`. `private_media/` has no URL at all.
- Every photograph is delivered by one Django view, `GET /api/portfolio/images/<id>/`. For a **public** project anyone may fetch it. For a **private** project only its owner can, and must send their access token; everyone else gets `404`. Private photographs are sent with `Cache-Control: private, no-store`.
- Because an `<img>` tag cannot send a token, the owner's screens fetch photographs with the token and show a local copy. Public pages use ordinary images.
- Stored file names are random, and no API response contains them.
- Every upload is checked and **re-encoded**: it must really be a JPEG, PNG or WebP image (a renamed file is refused), up to 5 MB and 50 megapixels. Re-encoding removes EXIF metadata, **including the GPS position phones put in photographs**, so job sites and customers' homes are not revealed. It also applies the camera's rotation and reduces the longest side to 1600 pixels.
- Deleting a photograph, or a project, deletes the files from disk.

**Local setup.** Nothing to configure: `private_media/` is created when the first photograph is uploaded, and both `media/` and `private_media/` are ignored by Git. Back up `private_media/` along with the database. **In production, never serve `private_media/` from the web server;** only the Django view should read it. One limit worth knowing: once a public photograph has been fetched, a browser or someone who saved it may still have a copy after the project is made private. Private photographs are never cached.

### In the app

- **My Portfolio** (`/profile/portfolio`, workers only) lists the worker's projects with their visibility, a cover photograph, and actions to edit, make public or private, and delete (after a confirmation).
- **Add a project / Edit** is a four-step form: **Project** (title, description, problem, solution), **Details** (completion date, location, skills from the worker's own profile), **Photographs** (previews, captions, remove before upload, up to 8), and **Review** (a preview exactly as visitors will see it, and the Public/Private choice). Saving creates or updates the project, then uploads each new photograph. If a photograph fails, the project stays saved and nothing is created twice.
- **Selected Work** on a public profile lists public projects. Each opens `/workers/:workerId/portfolio/:projectId`, a full page with the work, problem, solution, skills used and photographs with captions. There are no editing controls, ratings, reviews, customer names or badges.

## Database migrations

Run from `backend/` with the virtual environment active:

```bash
python manage.py makemigrations   # after changing a model
python manage.py migrate          # apply migrations to db.sqlite3
```

Never edit `db.sqlite3` by hand. Migration files are committed; `db.sqlite3` is not.

Upgrading from the earlier worker-profile-only version is automatic: a migration gives every existing user an `Account` (workers with a profile become `WORKER`, superusers `ADMIN`, everyone else `CUSTOMER`, inactive users `DEACTIVATED`) and moves each profile's phone, photo and location onto it before those columns are removed from `WorkerProfile`.

## Django Admin

```bash
python manage.py createsuperuser
python manage.py runserver
```

Sign in at <http://127.0.0.1:8000/admin/>.

- **Users** lists username, email, role, status, staff flag and date joined, and can be searched by username, name, email, phone and location and filtered by role, status and staff flags. A user's page shows the Account (role, status, phone, location, photo) inline once the user exists.
- **Accounts** gives the same information as a list focused on the account. Accounts cannot be added by hand because they are created with their user.
- **Worker profiles** lists name, user, location, experience, availability and creation date, with search and filters. The user must have the Worker role. A profile's skills are edited on the same page.
- **Skill categories** and **Skills** manage the catalogue: search, filter skills by category, and add skills to a category on its own page.
- **Worker skills** lists which worker has which skill, with search and filters by category and proficiency.
- **Portfolio projects** lists each project with its worker, visibility and number of photographs, with search and filters. Skills are edited inline. Photographs can be reviewed and removed there but not uploaded, because uploads go through the API, which checks and cleans every file.

To suspend someone, open their user (or account) and set the status to Suspended.

## Configuration

### Backend

Set these environment variables for the backend. Defaults are for local development only; never commit real values.

| Variable                | Default                           | Notes |
| ----------------------- | --------------------------------- | ----- |
| `DJANGO_SECRET_KEY`     | insecure development key          | Required when `DJANGO_DEBUG` is not `True`; at least 32 characters. Also signs JWTs |
| `DJANGO_DEBUG`          | `True`                            | Set to `False` in production |
| `DJANGO_ALLOWED_HOSTS`  | empty                             | Comma-separated hostnames, needed when `DEBUG` is off |
| `JWT_ACCESS_MINUTES`    | `15`                              | Access token lifetime |
| `JWT_REFRESH_DAYS`      | `7`                               | Refresh token lifetime |

Example (macOS/Linux) for a realistic setup:

```bash
export DJANGO_SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(50))')"
export DJANGO_DEBUG=False
export DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1
```

On Windows PowerShell use `$env:DJANGO_SECRET_KEY = "..."`. Plain local development needs none of these.

### Frontend

Copy `frontend/.env.example` to `frontend/.env.local` to override a value. Vite exposes every `VITE_*` variable to the browser, so never put secrets in these files; the Django secret key must stay in the backend environment.

| Variable            | Default | Notes |
| ------------------- | ------- | ----- |
| `VITE_API_BASE_URL` | `/api`  | Where the app finds the Django API. The default works in development through the Vite proxy, and in production behind a reverse proxy that serves both on one origin. An absolute URL such as `https://api.example.com/api` means the browser calls Django directly, which also needs CORS enabled on the backend (not set up yet). |

## Tests

### Backend

```bash
cd backend
python manage.py test
```

The suite covers worker profile validation and role rules the profile API: ownership, customer restrictions, public access, validation and photo upload (`workers/tests/`), the skills catalogue (`skills/tests/`), the worker skills API (`workers/tests/test_skills_api.py`), portfolio projects, ownership and visibility, photograph validation and processing, and **private photograph access** (`portfolio/tests/`), accounts, roles, status and contact validation (`accounts/tests/test_models.py`), and the API: registration, login, refresh, `/me/`, roles, suspension and rate limiting (`accounts/tests/test_api.py`). The full run takes about half a minute because of password hashing.

### Frontend

```bash
cd frontend
npm test            # run once
npm run test:watch  # re-run on change
npm run lint
```

The tests run the real app, router, auth provider and Axios interceptors against a small in-memory fake of the Django API (`src/test/fakeBackend.js`, used only by tests; it follows the real endpoints, including the worker profile ones). They cover registration (worker, customer, validation, duplicates, no administrator option), login (success, wrong password, suspended account, throttling, network failure, "keep me signed in"), session restore after a reload, logout, protected routes with the return-to-page behaviour, role-restricted routes, role-based navigation, access-token renewal, a failed refresh, and where tokens are stored (and that the password never is). `src/portfolio/Portfolio.test.jsx` covers the portfolio list, the four-step form (validation, photographs, saving, editing and partial failures) and the public Selected Work and project pages. `src/skills/Skills.test.jsx` covers the skills editor (browsing, adding, editing, removing, duplicates, validation, loading and errors) and the public skills list. `src/workers/Profiles.test.jsx` covers the profile screens: onboarding, validation, create and edit (only changed fields are sent), photo preview, upload and removal, loading and error states, access for customers, and the public profile.

## License

MIT. See [LICENSE](LICENSE).
