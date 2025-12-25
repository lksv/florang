# English Tutor PoC

Proof-of-concept application for learning English using OpenAI Realtime API.

## Architecture

```
┌─────────────────┐         WebRTC (audio)          ┌─────────────────┐
│                 │◄──────────────────────────────►│                 │
│   React Client  │                                 │   OpenAI API    │
│   (Browser)     │         Data Channel            │   (Realtime)    │
│                 │◄──────────────────────────────►│                 │
└────────┬────────┘                                 └─────────────────┘
         │
         │ REST API (ephemeral key)
         │
         ▼
┌─────────────────┐
│  Python Backend │
│  (FastAPI)      │
└─────────────────┘
```

**Key points:**
- Audio stream goes **directly** between client and OpenAI (WebRTC)
- Backend only generates ephemeral key for secure connection
- Transcripts are received via WebRTC data channel

## Requirements

- Python 3.12+
- Node.js 18+
- [uv](https://docs.astral.sh/uv/) package manager
- OpenAI API key with access to Realtime API

## Installation and Running

### 1. Backend (Python/FastAPI)

```bash
cd backend

# Set up environment variables
cp .env.example .env
# Edit .env and add your OPENAI_API_KEY

# Install dependencies and run
uv sync
uv run python main.py
```

Backend runs on `http://localhost:8000`

For more details, see [backend/README.md](backend/README.md).

### 2. Frontend (React/Vite)

```bash
cd frontend

# Install dependencies
npm install

# Run dev server
npm run dev
```

Frontend runs on `http://localhost:5173`

## Usage

1. Open `http://localhost:5173` in your browser
2. Select a conversation topic
3. Click "Start Conversation"
4. Allow microphone access
5. Start speaking English!

## Features

- Direct WebRTC connection with OpenAI Realtime API
- Real-time transcription of student speech
- Real-time transcription of AI tutor responses
- Conversation topic selection
- Automatic voice activity detection (VAD)
- Child-friendly UI

## Topics

- **Greetings** - Greetings and introductions
- **Colors** - Colors
- **Animals** - Animals
- **Family** - Family members
- **Food** - Food and eating

## Technologies

- **Backend:** Python, FastAPI, httpx, uv
- **Frontend:** React, TypeScript, Vite
- **API:** OpenAI Realtime API (WebRTC)

## Future Development

- [ ] Student language detection
- [ ] Conversation history storage
- [ ] Pronunciation scoring
- [ ] Gamification (points, levels)
- [ ] Mobile app (React Native)
