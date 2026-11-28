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
│   ├── core/                Small app holding the health-check endpoint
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

## Configuration

The backend reads these optional environment variables. The defaults are for local development only.

| Variable                | Default                              |
| ----------------------- | ------------------------------------ |
| `DJANGO_SECRET_KEY`     | an insecure development-only key     |
| `DJANGO_DEBUG`          | `True`                               |
| `DJANGO_ALLOWED_HOSTS`  | empty (comma-separated list)         |

## License

MIT. See [LICENSE](LICENSE).
