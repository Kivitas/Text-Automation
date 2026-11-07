"""Unit tests for Laya Microservice (FastAPI + TestClient)."""
import os
import pytest
from fastapi.testclient import TestClient

from server import app

client = TestClient(app)


def test_health_endpoint():
    """Verify health endpoint returns status ok without leaking internal engine state."""
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    # Ensure no internal engine or model names leaked
    assert "engine" not in response.json()
    assert "native_loaded" not in response.json()


def test_auth_not_enforced_by_default(monkeypatch):
    """When LAYA_REQUIRE_KEY is not set and ENV != production, unauthenticated requests pass."""
    monkeypatch.delenv("LAYA_REQUIRE_KEY", raising=False)
    monkeypatch.delenv("ENV", raising=False)
    monkeypatch.delenv("NODE_ENV", raising=False)
    monkeypatch.delenv("VIBE_API_KEY", raising=False)

    response = client.post("/predict", json={"incoming_message": "Hey there!"})
    assert response.status_code == 200
    assert response.json().get("success") is True


def test_auth_enforced_when_laya_require_key_true(monkeypatch):
    """When LAYA_REQUIRE_KEY=true, requests without key must be rejected with 401."""
    monkeypatch.setenv("LAYA_REQUIRE_KEY", "true")
    monkeypatch.setenv("VIBE_API_KEY", "test-secret-key-123")

    response = client.post("/predict", json={"incoming_message": "Hey there!"})
    assert response.status_code == 401
    assert "Unauthorized" in response.json().get("detail", "")


def test_auth_enforced_when_env_production(monkeypatch):
    """When ENV=production, requests without key must be rejected with 401."""
    monkeypatch.delenv("LAYA_REQUIRE_KEY", raising=False)
    monkeypatch.setenv("ENV", "production")
    monkeypatch.setenv("VIBE_API_KEY", "test-secret-key-123")

    response = client.post("/predict", json={"incoming_message": "Hey there!"})
    assert response.status_code == 401


def test_auth_rejects_invalid_key(monkeypatch):
    """Providing an invalid key fails with 401."""
    monkeypatch.setenv("LAYA_REQUIRE_KEY", "true")
    monkeypatch.setenv("VIBE_API_KEY", "test-secret-key-123")

    # Wrong header value
    response = client.post(
        "/predict",
        headers={"X-Vibe-Api-Key": "wrong-key"},
        json={"incoming_message": "Hey there!"},
    )
    assert response.status_code == 401

    # Wrong bearer token
    response_bearer = client.post(
        "/predict",
        headers={"Authorization": "Bearer wrong-key"},
        json={"incoming_message": "Hey there!"},
    )
    assert response_bearer.status_code == 401


def test_auth_accepts_valid_x_vibe_api_key(monkeypatch):
    """Requests with valid X-Vibe-Api-Key header succeed."""
    monkeypatch.setenv("LAYA_REQUIRE_KEY", "true")
    monkeypatch.setenv("VIBE_API_KEY", "test-secret-key-123")

    response = client.post(
        "/predict",
        headers={"X-Vibe-Api-Key": "test-secret-key-123"},
        json={"incoming_message": "Are you free tonight?"},
    )
    assert response.status_code == 200
    assert response.json().get("success") is True


def test_auth_accepts_valid_bearer_token(monkeypatch):
    """Requests with valid Authorization: Bearer <key> header succeed."""
    monkeypatch.setenv("ENV", "production")
    monkeypatch.setenv("VIBE_API_KEY", "test-secret-key-123")

    response = client.post(
        "/predict",
        headers={"Authorization": "Bearer test-secret-key-123"},
        json={"incoming_message": "Dinner this Friday?"},
    )
    assert response.status_code == 200
    assert response.json().get("success") is True


def test_predict_fallback_mode(monkeypatch):
    """Verify predict endpoint produces valid fallback response structure when native checkpoint is omitted."""
    monkeypatch.delenv("LAYA_REQUIRE_KEY", raising=False)
    monkeypatch.delenv("ENV", raising=False)
    monkeypatch.delenv("VIBE_API_KEY", raising=False)

    payload = {
        "incoming_message": "What are you up to this weekend?",
        "recent_history": [
            {"sender": "contact", "text": "Hey"},
            {"sender": "user", "text": "Hey! Working on a project"},
        ],
        "relationship_stage": "dating",
        "primary_personality": "witty_tease",
        "hours_since_last_msg": 1.5,
        "hour_of_day": 20,
    }

    response = client.post("/predict", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True

    # Validate fallback response format
    if data.get("fallback"):
        assert data["routing"]["engine"] == "laya-contextual-calibrated"
        assert data["routing"]["model"] == "convaiinnovations/laya-calibrated"
        assert "latencyMs" in data["routing"]
        assert isinstance(data["routing"]["latencyMs"], (int, float))
