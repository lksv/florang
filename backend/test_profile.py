"""
Tests for profile endpoints
"""

from unittest.mock import patch
from fastapi.testclient import TestClient

from main import app
from models import StudentProfile

client = TestClient(app)


class TestProfileEndpoints:
    """Tests for profile GET/PUT endpoints"""

    @patch("auth.verify_id_token")
    @patch("main.get_student_profile")
    def test_get_profile_returns_default(self, mock_get_profile, mock_verify):
        """GET /api/profile returns default profile"""
        mock_verify.return_value = {
            "uid": "test-user-123",
            "email": "test@example.com"
        }
        mock_get_profile.return_value = (StudentProfile(), None)

        response = client.get(
            "/api/profile",
            headers={"Authorization": "Bearer test-token"}
        )

        assert response.status_code == 200
        data = response.json()
        assert data["level"] == "beginner"
        assert data["age_group"] == "child"
        assert data["gamification_level"] == 0.8
        assert data["interests"] == []
        assert data["custom_instructions"] is None

    @patch("auth.verify_id_token")
    @patch("main.get_student_profile")
    def test_get_profile_with_custom_instructions(self, mock_get_profile, mock_verify):
        """GET /api/profile returns profile with custom instructions"""
        mock_verify.return_value = {
            "uid": "test-user-123",
            "email": "test@example.com"
        }
        profile = StudentProfile(
            level="intermediate",
            age_group="teen",
            interests=["music", "sports"],
            gamification_level=0.5
        )
        custom_instructions = "Focus on pronunciation"
        mock_get_profile.return_value = (profile, custom_instructions)

        response = client.get(
            "/api/profile",
            headers={"Authorization": "Bearer test-token"}
        )

        assert response.status_code == 200
        data = response.json()
        assert data["level"] == "intermediate"
        assert data["age_group"] == "teen"
        assert data["gamification_level"] == 0.5
        assert data["interests"] == ["music", "sports"]
        assert data["custom_instructions"] == "Focus on pronunciation"

    @patch("auth.verify_id_token")
    @patch("main.get_student_profile")
    @patch("main.save_student_profile")
    def test_update_profile_level(self, mock_save, mock_get, mock_verify):
        """PUT /api/profile updates level"""
        mock_verify.return_value = {
            "uid": "test-user-123",
            "email": "test@example.com"
        }
        mock_get.return_value = (StudentProfile(), None)

        response = client.put(
            "/api/profile",
            headers={"Authorization": "Bearer test-token"},
            json={"level": "intermediate"}
        )

        assert response.status_code == 200
        assert response.json()["message"] == "Profile updated successfully"
        mock_save.assert_called_once()

    @patch("auth.verify_id_token")
    @patch("main.get_student_profile")
    @patch("main.save_student_profile")
    def test_update_profile_custom_instructions(self, mock_save, mock_get, mock_verify):
        """PUT /api/profile updates custom instructions"""
        mock_verify.return_value = {
            "uid": "test-user-123",
            "email": "test@example.com"
        }
        mock_get.return_value = (StudentProfile(), None)

        response = client.put(
            "/api/profile",
            headers={"Authorization": "Bearer test-token"},
            json={"custom_instructions": "Be patient"}
        )

        assert response.status_code == 200
        mock_save.assert_called_once()
        # Check that custom_instructions was passed to save
        call_args = mock_save.call_args
        assert call_args[0][2] == "Be patient"  # Third argument is custom_instructions

    def test_get_profile_requires_auth(self):
        """GET /api/profile requires authentication"""
        response = client.get("/api/profile")
        assert response.status_code == 401

    def test_update_profile_requires_auth(self):
        """PUT /api/profile requires authentication"""
        response = client.put("/api/profile", json={"level": "intermediate"})
        assert response.status_code == 401
