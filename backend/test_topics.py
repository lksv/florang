"""
Tests for custom topics endpoints
"""

from unittest.mock import patch, MagicMock
from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


class TestCustomTopicsEndpoints:
    """Tests for custom topics CRUD endpoints"""

    @patch("auth.verify_id_token")
    @patch("main.firestore.client")
    def test_get_custom_topics_empty(self, mock_firestore, mock_verify):
        """GET /api/topics/custom returns empty list"""
        mock_verify.return_value = {
            "uid": "test-user-123",
            "email": "test@example.com"
        }
        # Mock empty custom topics
        mock_db = MagicMock()
        mock_firestore.return_value = mock_db
        mock_db.collection.return_value.document.return_value.collection.return_value.where.return_value.stream.return_value = []

        response = client.get(
            "/api/topics/custom",
            headers={"Authorization": "Bearer test-token"}
        )

        assert response.status_code == 200
        data = response.json()
        assert data["topics"] == []

    @patch("auth.verify_id_token")
    @patch("main.firestore.client")
    def test_get_custom_topics_with_data(self, mock_firestore, mock_verify):
        """GET /api/topics/custom returns custom topics"""
        mock_verify.return_value = {
            "uid": "test-user-123",
            "email": "test@example.com"
        }

        # Mock custom topic document
        mock_doc = MagicMock()
        mock_doc.id = "topic-123"
        mock_doc.to_dict.return_value = {
            "name": "Dinosaurs",
            "description": "Learn about dinosaurs",
            "practicePhrases": ["What is your favorite dinosaur?"],
            "additionalInstructions": "Focus on pronunciation",
            "isActive": True
        }

        mock_db = MagicMock()
        mock_firestore.return_value = mock_db
        mock_db.collection.return_value.document.return_value.collection.return_value.where.return_value.stream.return_value = [mock_doc]

        response = client.get(
            "/api/topics/custom",
            headers={"Authorization": "Bearer test-token"}
        )

        assert response.status_code == 200
        data = response.json()
        assert len(data["topics"]) == 1
        topic = data["topics"][0]
        assert topic["id"] == "topic-123"
        assert topic["name"] == "Dinosaurs"
        assert topic["isCustom"] is True
        assert topic["practicePhrases"] == ["What is your favorite dinosaur?"]

    @patch("auth.verify_id_token")
    @patch("main.firestore.client")
    def test_create_custom_topic(self, mock_firestore, mock_verify):
        """POST /api/topics/custom creates topic"""
        mock_verify.return_value = {
            "uid": "test-user-123",
            "email": "test@example.com"
        }

        mock_db = MagicMock()
        mock_firestore.return_value = mock_db
        mock_doc_ref = MagicMock()
        mock_doc_ref.id = "new-topic-123"
        mock_db.collection.return_value.document.return_value.collection.return_value.document.return_value = mock_doc_ref

        response = client.post(
            "/api/topics/custom",
            headers={"Authorization": "Bearer test-token"},
            json={
                "name": "Space",
                "description": "Learn about space",
                "practice_phrases": ["What is a planet?"],
                "additional_instructions": "Use analogies"
            }
        )

        assert response.status_code == 200
        data = response.json()
        assert "id" in data
        assert data["message"] == "Topic created"

    @patch("auth.verify_id_token")
    @patch("main.firestore.client")
    def test_update_custom_topic(self, mock_firestore, mock_verify):
        """PUT /api/topics/custom/{topic_id} updates topic"""
        mock_verify.return_value = {
            "uid": "test-user-123",
            "email": "test@example.com"
        }

        mock_db = MagicMock()
        mock_firestore.return_value = mock_db
        mock_doc_ref = MagicMock()
        mock_db.collection.return_value.document.return_value.collection.return_value.document.return_value = mock_doc_ref

        response = client.put(
            "/api/topics/custom/topic-123",
            headers={"Authorization": "Bearer test-token"},
            json={
                "name": "Updated Space",
                "description": "Updated description"
            }
        )

        assert response.status_code == 200
        assert response.json()["message"] == "Topic updated"
        mock_doc_ref.update.assert_called_once()

    @patch("auth.verify_id_token")
    @patch("main.firestore.client")
    def test_delete_custom_topic(self, mock_firestore, mock_verify):
        """DELETE /api/topics/custom/{topic_id} archives topic"""
        mock_verify.return_value = {
            "uid": "test-user-123",
            "email": "test@example.com"
        }

        mock_db = MagicMock()
        mock_firestore.return_value = mock_db
        mock_doc_ref = MagicMock()
        mock_db.collection.return_value.document.return_value.collection.return_value.document.return_value = mock_doc_ref

        response = client.delete(
            "/api/topics/custom/topic-123",
            headers={"Authorization": "Bearer test-token"}
        )

        assert response.status_code == 200
        assert response.json()["message"] == "Topic archived"
        # Check that isActive was set to False
        mock_doc_ref.update.assert_called_once()
        update_args = mock_doc_ref.update.call_args[0][0]
        assert update_args["isActive"] is False

    def test_create_custom_topic_requires_auth(self):
        """POST /api/topics/custom requires authentication"""
        response = client.post(
            "/api/topics/custom",
            json={"name": "Test", "description": "Test"}
        )
        assert response.status_code == 401

    def test_get_custom_topics_requires_auth(self):
        """GET /api/topics/custom requires authentication"""
        response = client.get("/api/topics/custom")
        assert response.status_code == 401
