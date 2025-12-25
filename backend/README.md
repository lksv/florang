# English Tutor PoC - Backend

FastAPI server for the English Tutor proof of concept. Provides API for generating ephemeral keys and session configuration for OpenAI Realtime API.

## Requirements

- Python 3.12+
- [uv](https://docs.astral.sh/uv/) package manager

## Configuration

Copy `.env.example` to `.env` and fill in the required values:

```bash
cp .env.example .env
```

## Usage

```bash
# Install dependencies
uv sync

# Run server
uv run python main.py

# Run server with hot-reload (development)
uv run uvicorn main:app --reload
```

The server will start on `http://localhost:8000`.

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/` | GET | Health check |
| `/api/session/create` | POST | Create a new realtime session |
| `/api/topics` | GET | Get available conversation topics |
