from rest_framework.test import APITestCase


class HealthTests(APITestCase):
    def test_health_is_public_and_reports_ok(self):
        response = self.client.get("/api/health/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok", "service": "skillproof-backend"})

    def test_health_exposes_nothing_sensitive(self):
        self.assertEqual(set(self.client.get("/api/health/").json()), {"status", "service"})
