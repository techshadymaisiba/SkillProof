# SkillProof

> Proof of skill beyond the certificate.

**Status: initial development stage.** Only the project foundation exists. There is nothing to use yet.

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
| Backend  | Django, Django REST Framework |
| Database | SQLite |
| Tooling  | Git, GitHub |

## Project structure

```
skillproof/
├── backend/                 Django project
│   ├── config/              Settings, root URLs, WSGI/ASGI
│   ├── core/                Health-check endpoint
│   ├── accounts/            Future user accounts, authentication, roles (empty for now)
│   ├── workers/             Worker profiles
│   │   ├── models.py        WorkerProfile
│   │   ├── validators.py    Phone, photo and name validation
│   │   ├── admin.py         Django Admin configuration
│   │   ├── serializers.py   DRF serializer (not yet exposed by any endpoint)
│   │   ├── migrations/
│   │   └── tests/
│   ├── manage.py
│   └── requirements.txt
├── frontend/                React application (Vite)
│   ├── public/
│   ├── src/
│   │   ├── api/client.js    Axios instance (baseURL: /api)
│   │   ├── pages/Landing.jsx
│   │   ├── App.jsx          Routes
│   │   ├── main.jsx         Entry point, Bootstrap imports
│   │   └── index.css        SkillProof styles
│   ├── index.html
│   ├── package.json
│   └── vite.config.js       Dev server and /api proxy to Django
├── .gitignore
├── LICENSE
└── README.md
```

## Getting started

You need **Python 3.10+** and **Node.js 18+** (Node 20 or newer is recommended). Run the backend and the frontend in two separate terminals.

### 1. Start the Django backend

From the project root:

```bash
cd backend

# Create and activate a virtual environment (first time only)
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate

pip install -r requirements.txt

# Create the SQLite database (first time, and after model changes)
python manage.py migrate

python manage.py runserver
```

The backend runs at <http://127.0.0.1:8000>. To check it, open <http://127.0.0.1:8000/api/health/>. You should see:

```json
{"status": "ok", "service": "skillproof-backend"}
```

### 2. Start the React frontend

In a second terminal, from the project root:

```bash
cd frontend
npm install        # first time only
npm run dev
```

The frontend runs at <http://localhost:5173>. The landing page shows whether the frontend is running and whether it can reach the backend. In development, Vite forwards requests to `/api` to Django, so no CORS setup is needed.

## Backend apps and data model

| App        | Purpose |
| ---------- | ------- |
| `core`     | Health-check endpoint used by the landing page. |
| `accounts` | Reserved for user accounts, authentication and roles. Empty for now; SkillProof uses Django's built-in `User`. |
| `workers`  | Worker profiles, and later worker skills and professional information. |

### WorkerProfile

Professional information about a skilled worker, linked one-to-one to Django's `User` (`user.worker_profile`). Credentials, email and password stay on `User`.

| Field                 | Notes |
| --------------------- | ----- |
| `user`                | One-to-one with `User`; deleting the user deletes the profile |
| `professional_name`   | Required, up to 100 characters, cannot be whitespace only |
| `profile_photo`       | Optional image: JPG, PNG or WebP, up to 2 MB |
| `headline`            | Optional, up to 150 characters |
| `bio`                 | Optional, up to 2000 characters |
| `location`            | Optional, up to 100 characters |
| `phone_number`        | Optional; optional `+`, then 7 to 15 digits (spaces, dashes and brackets allowed) |
| `years_of_experience` | Whole number from 0 to 60, default 0 |
| `availability_status` | `available` (default), `busy` or `unavailable`; labels come from `WorkerProfile.AvailabilityStatus` |
| `created_at`, `updated_at` | Set automatically |

Validation runs through Django forms (including the admin) and `full_clean()`. Saving a model directly does not validate, which is standard Django behaviour. Uploaded photos are stored in `backend/media/` (ignored by Git).

`workers/serializers.py` holds a DRF serializer as groundwork for the future API. No worker endpoints exist yet.

### Database migrations

Run from `backend/` with the virtual environment active:

```bash
python manage.py makemigrations   # after changing a model
python manage.py migrate          # apply migrations to db.sqlite3
```

Never edit `db.sqlite3` by hand. Migration files are committed; `db.sqlite3` is not.

### Django Admin

```bash
python manage.py createsuperuser
python manage.py runserver
```

Sign in at <http://127.0.0.1:8000/admin/>. Under **Workers > Worker profiles** you can add and edit profiles (create the `User` first, or pick an existing one). The list shows name, location, experience, availability and creation date. You can search by name, location, phone, username or email, and filter by availability or creation date.

### Tests

```bash
cd backend
python manage.py test
```

The tests in `workers/tests/` cover profile creation, the link to `User`, validation (experience, name, bio, phone, photo), availability choices, `__str__` and the serializer.

## Configuration

The backend reads these optional environment variables. The defaults are for local development only.

| Variable                | Default                              |
| ----------------------- | ------------------------------------ |
| `DJANGO_SECRET_KEY`     | an insecure development-only key     |
| `DJANGO_DEBUG`          | `True`                               |
| `DJANGO_ALLOWED_HOSTS`  | empty (comma-separated list)         |

## License

MIT. See [LICENSE](LICENSE).
