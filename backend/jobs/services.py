"""
Business rules for job requests and responses.

Every status change goes through a function here, inside a transaction that locks the
request row, so two customers' or workers' simultaneous actions cannot leave a request
in a contradictory state. Views call these and translate JobRuleError into a response.

Request status:
    OPEN (open requests) / PENDING (direct requests)  --accept a response-->  ACCEPTED
    OPEN / PENDING  --cancel-->  CANCELLED
    PENDING (direct)  --customer declines the only response-->  DECLINED
    COMPLETED is reserved for a later phase; nothing here sets it.
Response status:
    PENDING  --accept--> ACCEPTED, --decline--> DECLINED, --withdraw--> WITHDRAWN
    Anything else is final.
"""

from django.db import transaction

from accounts.choices import AccountStatus, Role
from workers.models import WorkerProfile

from .models import JobRequest, JobResponse

Status = JobRequest.Status
RStatus = JobResponse.Status
RequestType = JobRequest.RequestType

# A request still waiting for a worker; only these can be edited, cancelled or responded to.
LIVE_STATUSES = (Status.OPEN, Status.PENDING)


class JobRuleError(Exception):
    """A business rule forbids the action. The message is safe to show to the user."""


def worker_has_skill(worker, skill_id):
    return worker.worker_skills.filter(skill_id=skill_id).exists()


def active_customer_requests():
    return JobRequest.objects.filter(
        customer__account__account_status=AccountStatus.ACTIVE,
        customer__account__role=Role.CUSTOMER,
    )


def available_requests_for(worker):
    """Open requests still taking responses whose skill the worker lists."""
    return active_customer_requests().filter(
        request_type=RequestType.OPEN,
        status=Status.OPEN,
        skill__worker_skills__worker=worker,
    )


def requests_sent_to(worker):
    """Direct requests addressed to this worker."""
    return active_customer_requests().filter(request_type=RequestType.DIRECT, assigned_worker=worker)


def requests_visible_to(worker):
    """
    Everything a worker may open: requests they can still answer, those sent to them, and
    any they have responded to. Other workers' direct requests are never included.
    """
    from django.db.models import Q

    return (
        active_customer_requests()
        .filter(
            Q(request_type=RequestType.OPEN, status=Status.OPEN, skill__worker_skills__worker=worker)
            | Q(assigned_worker=worker)
            | Q(responses__worker=worker)
        )
        .distinct()
    )


def _lock_request(pk):
    return JobRequest.objects.select_for_update().get(pk=pk)


# --- requests ---------------------------------------------------------------------


def validate_direct_worker(worker, skill):
    """A direct request goes only to a worker who lists the skill (decision: no exceptions,
    so the skill system keeps meaning something)."""
    if worker.user.account.account_status != AccountStatus.ACTIVE:
        raise JobRuleError("That worker is not available for requests.")
    if not worker_has_skill(worker, skill.pk):
        raise JobRuleError("That worker does not list this skill.")


@transaction.atomic
def cancel_request(request_id):
    job = _lock_request(request_id)
    if job.status not in LIVE_STATUSES:
        raise JobRuleError(f"A {job.get_status_display().lower()} request cannot be cancelled.")
    job.status = Status.CANCELLED
    job.save(update_fields=["status", "updated_at"])
    job.responses.filter(status=RStatus.PENDING).update(status=RStatus.DECLINED)
    return job


def ensure_editable(job):
    if job.status not in LIVE_STATUSES:
        raise JobRuleError(f"A {job.get_status_display().lower()} request can no longer be edited.")
    if job.responses.filter(status=RStatus.ACCEPTED).exists():
        raise JobRuleError("A request with an accepted response can no longer be edited.")


# --- responses --------------------------------------------------------------------


@transaction.atomic
def create_response(request_id, worker, message, proposed_price=None, estimated_completion_days=None):
    job = _lock_request(request_id)
    if job.status not in LIVE_STATUSES:
        raise JobRuleError("This request is no longer accepting responses.")
    if job.request_type == RequestType.DIRECT:
        if job.assigned_worker_id != worker.pk:
            raise JobRuleError("This request was sent to a different worker.")
    elif not worker_has_skill(worker, job.skill_id):
        raise JobRuleError("You can only respond to requests for skills on your profile.")
    if JobResponse.objects.filter(
        job_request=job, worker=worker, status__in=[RStatus.PENDING, RStatus.ACCEPTED]
    ).exists():
        raise JobRuleError("You have already responded to this request.")
    if JobResponse.objects.filter(job_request=job, worker=worker).exists():
        raise JobRuleError("You can no longer respond to this request.")
    return JobResponse.objects.create(
        job_request=job,
        worker=worker,
        message=message,
        proposed_price=proposed_price,
        estimated_completion_days=estimated_completion_days,
    )


@transaction.atomic
def update_response(response_id, **fields):
    response = JobResponse.objects.select_for_update().get(pk=response_id)
    job = _lock_request(response.job_request_id)
    if response.status != RStatus.PENDING or job.status not in LIVE_STATUSES:
        raise JobRuleError("Only a pending response on a live request can be changed.")
    for name, value in fields.items():
        setattr(response, name, value)
    response.save()
    return response


@transaction.atomic
def withdraw_response(response_id):
    response = JobResponse.objects.select_for_update().get(pk=response_id)
    if response.status != RStatus.PENDING:
        raise JobRuleError(f"A {response.get_status_display().lower()} response cannot be withdrawn.")
    response.status = RStatus.WITHDRAWN
    response.save(update_fields=["status", "updated_at"])
    return response


def _lock_pair(request_id, response_id):
    job = _lock_request(request_id)
    # The response must belong to this very request (DoesNotExist otherwise -> 404).
    response = JobResponse.objects.select_for_update().get(pk=response_id, job_request=job)
    return job, response


@transaction.atomic
def accept_response(request_id, response_id):
    job, response = _lock_pair(request_id, response_id)
    if job.status not in LIVE_STATUSES:
        raise JobRuleError(f"A {job.get_status_display().lower()} request cannot accept a response.")
    if response.status != RStatus.PENDING:
        raise JobRuleError(f"A {response.get_status_display().lower()} response cannot be accepted.")
    response.status = RStatus.ACCEPTED
    response.save(update_fields=["status", "updated_at"])
    job.responses.filter(status=RStatus.PENDING).exclude(pk=response.pk).update(status=RStatus.DECLINED)
    job.status = Status.ACCEPTED
    job.assigned_worker = response.worker
    job.save(update_fields=["status", "assigned_worker", "updated_at"])
    return job, response


@transaction.atomic
def decline_response(request_id, response_id):
    job, response = _lock_pair(request_id, response_id)
    if job.status not in LIVE_STATUSES:
        raise JobRuleError(f"A {job.get_status_display().lower()} request cannot decline a response.")
    if response.status != RStatus.PENDING:
        raise JobRuleError(f"A {response.get_status_display().lower()} response cannot be declined.")
    response.status = RStatus.DECLINED
    response.save(update_fields=["status", "updated_at"])
    # Other workers can still answer an open request. A direct request has only one
    # possible worker, so declining their response ends it.
    if job.request_type == RequestType.DIRECT:
        job.status = Status.DECLINED
        job.save(update_fields=["status", "updated_at"])
    return job, response
