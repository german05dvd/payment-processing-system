import pytest
from fastapi.testclient import TestClient
from unittest.mock import patch
from main import application

client = TestClient(application)

# Health
def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "payment-processor"}


# Validation
class TestValidation:

    def test_missing_amount(self):
        response = client.post("/process", json={"currency": "USD"})
        assert response.status_code == 422

    def test_amount_zero(self):
        response = client.post("/process", json={"amount": 0, "currency": "USD"})
        assert response.status_code == 422

    def test_amount_negative(self):
        response = client.post("/process", json={"amount": -50, "currency": "USD"})
        assert response.status_code == 422

    def test_invalid_currency(self):
        response = client.post("/process", json={"amount": 100, "currency": "GBP"})
        assert response.status_code == 422

    def test_valid_currencies(self):
        for currency in ["USD", "EUR", "MLC", "CUP"]:
            with patch("main.random.random", return_value=0.5):
                response = client.post("/process", json={"amount": 10, "currency": currency})
            assert response.status_code == 200


# Approved
class TestApproved:

    def test_random_lte(self):
        with patch("main.random.random", return_value=0.8):
            response = client.post("/process", json={"amount": 100, "currency": "USD"})
        assert response.json()["pay_status"] == "approved"

    def test_auth_code(self):
        with patch("main.random.random", return_value=0.5):
            response = client.post("/process", json={"amount": 50, "currency": "USD"})
        code = response.json()["authorization_code"]
        assert code.startswith("AUTH-")
        assert len(code) == 11

    def test_no_reason(self):
        with patch("main.random.random", return_value=0.5):
            response = client.post("/process", json={"amount": 50, "currency": "USD"})
        assert response.json().get("reason") is None


# Rejected
class TestRejected:

    def test_random08(self):
        with patch("main.random.random", return_value=0.81):
            response = client.post("/process", json={"amount": 100, "currency": "USD"})
        assert response.json()["pay_status"] == "rejected"

    def test_auth_code(self):
        with patch("main.random.random", return_value=0.99):
            response = client.post("/process", json={"amount": 100, "currency": "USD"})
        assert response.json().get("authorization_code") is None

    def test_reason(self):
        known = ["Insufficient funds", "Card blocked by issuer",
                 "Suspicious transaction", "Credit limit exceeded", "Bank gateway error"]
        with patch("main.random.random", return_value=0.99):
            response = client.post("/process", json={"amount": 100, "currency": "USD"})
        assert response.json()["reason"] in known


# Boundary 80/20
class TestBoundary:

    def test_exactly08_approved(self):
        with patch("main.random.random", return_value=0.8):
            response = client.post("/process", json={"amount": 1, "currency": "USD"})
        assert response.json()["pay_status"] == "approved"

    def test_above08_rejected(self):
        with patch("main.random.random", return_value=0.800001):
            response = client.post("/process", json={"amount": 1, "currency": "USD"})
        assert response.json()["pay_status"] == "rejected"