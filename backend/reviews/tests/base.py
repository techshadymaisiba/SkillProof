from jobs import services
from jobs.tests.base import make_request


def completed_job(case, customer=None, worker=None):
    """A request taken all the way through the real workflow to COMPLETED."""
    customer = customer or case.customer
    worker = worker or case.electrician
    job = make_request(customer, case.wiring)
    response = services.create_response(job.pk, worker, "I can do it")
    services.accept_response(job.pk, response.pk)
    services.submit_completion(job.pk, worker, "Done.", [])
    services.confirm_completion(job.pk)
    job.refresh_from_db()
    return job
