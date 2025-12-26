"""
Tests for English Tutor Backend API
"""

import pytest
from unittest.mock import patch, AsyncMock, MagicMock
from fastapi.testclient import TestClient

from main import app, get_system_instructions
from auth import CurrentUser


client = TestClient(app)


def get_mock_user():
    """Create a mock authenticated user for testing"""
    return CurrentUser(
        uid="test-user-123",
        email="test@example.com",
        name="Test User",
        picture=None
    )


class TestHealthCheck:
    """Tests for health check endpoint"""

    def test_health_check_returns_ok(self):
        response = client.get("/")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "ok"
        assert data["service"] == "English Tutor PoC API"


class TestGetTopics:
    """Tests for topics endpoint"""

    def test_get_topics_returns_topics(self):
        response = client.get("/api/topics")
        assert response.status_code == 200
        data = response.json()
        assert "topics" in data
        assert "difficulties" in data

    def test_get_topics_has_five_topics(self):
        response = client.get("/api/topics")
        data = response.json()
        assert len(data["topics"]) == 5
        topic_ids = [t["id"] for t in data["topics"]]
        assert "greeting" in topic_ids
        assert "colors" in topic_ids
        assert "animals" in topic_ids
        assert "family" in topic_ids
        assert "food" in topic_ids

    def test_get_topics_has_three_difficulties(self):
        response = client.get("/api/topics")
        data = response.json()
        assert len(data["difficulties"]) == 3
        difficulty_ids = [d["id"] for d in data["difficulties"]]
        assert "beginner" in difficulty_ids
        assert "elementary" in difficulty_ids
        assert "intermediate" in difficulty_ids


class TestGetSystemInstructions:
    """Tests for system instructions generation"""

    def test_default_instructions_contain_base_content(self):
        instructions = get_system_instructions()
        assert "English tutor" in instructions
        assert "children aged 8-12" in instructions

    def test_greeting_topic_instructions(self):
        instructions = get_system_instructions(topic="greeting")
        assert "Greetings and Introductions" in instructions
        assert "Hello! My name is" in instructions

    def test_colors_topic_instructions(self):
        instructions = get_system_instructions(topic="colors")
        assert "Colors" in instructions
        assert "favorite color" in instructions

    def test_beginner_difficulty_instructions(self):
        instructions = get_system_instructions(difficulty="beginner")
        assert "Beginner" in instructions
        assert "basic vocabulary" in instructions

    def test_intermediate_difficulty_instructions(self):
        instructions = get_system_instructions(difficulty="intermediate")
        assert "Intermediate" in instructions
        assert "varied vocabulary" in instructions

    def test_unknown_topic_falls_back_to_greeting(self):
        instructions = get_system_instructions(topic="unknown")
        assert "Greetings and Introductions" in instructions

    def test_unknown_difficulty_falls_back_to_beginner(self):
        instructions = get_system_instructions(difficulty="unknown")
        assert "Beginner" in instructions


class TestCreateSession:
    """Tests for session creation endpoint"""

    def test_create_session_missing_auth(self):
        """Session creation requires authentication"""
        response = client.post("/api/session/create", json={})
        assert response.status_code == 401
        assert "Missing authorization token" in response.json()["detail"]

    @patch("auth.verify_id_token")
    @patch("main.OPENAI_API_KEY", None)
    def test_create_session_missing_api_key(self, mock_verify):
        mock_verify.return_value = {
            "uid": "test-user-123",
            "email": "test@example.com"
        }
        response = client.post(
            "/api/session/create",
            json={},
            headers={"Authorization": "Bearer test-token"}
        )
        assert response.status_code == 500
        assert "OPENAI_API_KEY not configured" in response.json()["detail"]

    @patch("auth.verify_id_token")
    @patch("main.OPENAI_API_KEY", "test-api-key")
    def test_create_session_success(self, mock_verify):
        mock_verify.return_value = {
            "uid": "test-user-123",
            "email": "test@example.com"
        }
        with patch("main.httpx.AsyncClient") as mock_client:
            mock_response = MagicMock()
            mock_response.status_code = 200
            mock_response.json.return_value = {
                "client_secret": {"value": "ek_test_ephemeral_key"}
            }
            mock_client.return_value.__aenter__.return_value.post = AsyncMock(
                return_value=mock_response
            )

            response = client.post(
                "/api/session/create",
                json={"topic": "greeting", "difficulty": "beginner"},
                headers={"Authorization": "Bearer test-token"}
            )

            assert response.status_code == 200
            data = response.json()
            assert data["ephemeral_key"] == "ek_test_ephemeral_key"
            assert "session_config" in data
            assert "instructions" in data["session_config"]

    @patch("auth.verify_id_token")
    @patch("main.OPENAI_API_KEY", "test-api-key")
    def test_create_session_openai_error(self, mock_verify):
        mock_verify.return_value = {
            "uid": "test-user-123",
            "email": "test@example.com"
        }
        with patch("main.httpx.AsyncClient") as mock_client:
            mock_response = MagicMock()
            mock_response.status_code = 401
            mock_response.text = "Invalid API key"
            mock_client.return_value.__aenter__.return_value.post = AsyncMock(
                return_value=mock_response
            )

            response = client.post(
                "/api/session/create",
                json={},
                headers={"Authorization": "Bearer test-token"}
            )

            assert response.status_code == 401
            assert "OpenAI API error" in response.json()["detail"]
