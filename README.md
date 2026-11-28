# SkillProof

> Proof of skill beyond the certificate.

**Status: early development.** The foundation, worker profile model and authentication API exist. There is no login screen or other user interface yet.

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
| Frontend | React (Vite), Bootstrap 5, Bootstrap Icons, React Router, Axios |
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
│   ├── workers/             Worker profiles
│   │   ├── models.py        WorkerProfile
│   │   ├── admin.py, serializers.py, validators.py
│   │   └── tests/
│   ├── manage.py
│   └── requirements.txt
├── frontend/                React application (Vite)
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

The frontend runs at <http://localhost:5173>. In development, Vite forwards requests to `/api` to Django, so no CORS setup is needed.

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

## Worker profiles

`WorkerProfile` fields: `user`, `professional_name` (required, up to 100 characters), `headline` (up to 150), `bio` (up to 2000), `years_of_experience` (0 to 60), `availability_status` (`available`, `busy` or `unavailable`), `created_at`, `updated_at`. No worker endpoints exist yet; `workers/serializers.py` is groundwork for them.

`Account` contact validation: phone is an optional `+` followed by 7 to 15 digits (spaces, dashes and brackets allowed); the photo is JPG, PNG or WebP up to 2 MB. Uploaded photos are stored in `backend/media/`, which Git ignores.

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
- **Worker profiles** lists name, user, location, experience, availability and creation date, with search and filters. The user must have the Worker role.

To suspend someone, open their user (or account) and set the status to Suspended.

## Configuration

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

## Tests

```bash
cd backend
python manage.py test
```

The suite covers worker profile validation and role rules (`workers/tests/`), accounts, roles, status and contact validation (`accounts/tests/test_models.py`), and the API: registration, login, refresh, `/me/`, roles, suspension and rate limiting (`accounts/tests/test_api.py`). The full run takes about half a minute because of password hashing.

## License

MIT. See [LICENSE](LICENSE).
