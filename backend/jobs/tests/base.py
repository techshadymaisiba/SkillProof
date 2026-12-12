from django.contrib.auth import get_user_model

from accounts.choices import Role
from jobs.models import JobRequest
from skills.models import Skill, SkillCategory
from workers.models import WorkerProfile, WorkerSkill

User = get_user_model()
PASSWORD = "S3cure-Pass-9421"


def make_user(username, role):
    user = User.objects.create_user(username, f"{username}@example.com", PASSWORD)
    user.account.role = role
    user.account.save()
    return user


def make_worker(username, *skills):
    user = make_user(username, Role.WORKER)
    profile = WorkerProfile.objects.create(user=user, professional_name=username.title())
    for skill in skills:
        WorkerSkill.objects.create(worker=profile, skill=skill)
    return profile


def make_customer(username):
    return make_user(username, Role.CUSTOMER)


def make_skills():
    cat = SkillCategory.objects.create(name="Test Trade")
    return (
        Skill.objects.create(category=cat, name="Wiring"),
        Skill.objects.create(category=cat, name="Pipe repair"),
    )


def make_request(customer, skill, request_type=JobRequest.RequestType.OPEN, worker=None, **extra):
    status = JobRequest.Status.OPEN if request_type == "open" else JobRequest.Status.PENDING
    data = dict(
        customer=customer,
        skill=skill,
        title="Fix faulty wiring",
        description="Sockets in the kitchen trip the breaker.",
        location="Nairobi",
        request_type=request_type,
        assigned_worker=worker,
        status=status,
    )
    data.update(extra)
    return JobRequest.objects.create(**data)
