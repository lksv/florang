# English Tutor PoC

Proof-of-concept application for learning English using OpenAI Realtime API with adaptive teaching, custom topics, and spaced repetition.

## Architecture

```
┌─────────────────┐         WebRTC (audio)          ┌─────────────────┐
│                 │◄──────────────────────────────►│                 │
│   React Client  │                                 │   OpenAI API    │
│   (Browser)     │         Data Channel            │   (Realtime)    │
│                 │◄──────────────────────────────►│                 │
└────────┬────────┘                                 └─────────────────┘
         │
         │ REST API (session, profile, topics)
         │
         ▼
┌─────────────────┐         ┌─────────────────┐
│  Python Backend │◄───────►│    Firestore    │
│  (FastAPI)      │         │   (Firebase)    │
└─────────────────┘         └─────────────────┘
        │
        │ Mission-Based Instructions
        ▼
┌──────────────────────────────────────────────┐
│  YAML Configuration                           │
│  ├── topics.yaml - Topic definitions         │
│  └── instructions.yaml - Teaching personas   │
└──────────────────────────────────────────────┘
```

**Key points:**
- Audio stream goes **directly** between client and OpenAI (WebRTC)
- Backend generates ephemeral keys and builds adaptive teaching instructions
- Student profiles and custom topics stored in Firestore
- Mission-based instruction system adapts to student's level, age, and learning style
- Spaced repetition system (SRS) for vocabulary review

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

### Core Features
- **Direct WebRTC connection** with OpenAI Realtime API
- **Real-time transcription** of both student and tutor speech
- **Automatic voice activity detection** (VAD)
- **Conversation history** with message storage in Firestore

### Adaptive Teaching
- **Mission-based instruction system** - Adapts teaching style based on student profile
- **Age-appropriate personas** - Different teaching styles for children (6-12), teens (13-17), and adults (18+)
- **Difficulty levels** - Beginner, Elementary, and Intermediate with vocabulary and sentence complexity matching
- **Gamification slider** - Adjustable playfulness (0-100%) with automatic game mode selection
- **Custom instructions** - Global and per-topic teaching customizations

### Topics & Content
- **5 built-in topics** loaded from YAML configuration:
  - Greetings - Say hello and introduce yourself
  - Colors - Learn color names
  - Animals - Talk about animals
  - Family - Family members and relationships
  - Food - Food and eating conversations
- **User custom topics** - Create, edit, and manage your own conversation topics
- **Per-topic instructions** - Add specific teaching guidance for each topic

### Student Profile
- **Learning level** - Track student's English proficiency (beginner/elementary/intermediate)
- **Age group** - Personalize teaching style for child/teen/adult
- **Interests** - Tailor conversation topics to student's interests
- **Gamification preferences** - Adjust how playful lessons should be

### Vocabulary Management
- **Spaced repetition system (SRS)** - SM-2 algorithm for optimal vocabulary review
- **Automatic vocabulary detection** - AI identifies mistakes and unknown words
- **Vocabulary review** - Max 3 words per session with elicitation-based practice
- **Mastery tracking** - Monitor progress with ease factor and mastery scores

## Technologies

- **Backend:** Python 3.12+, FastAPI, Firebase Admin SDK, pyyaml, httpx, uv
- **Frontend:** React, TypeScript, Vite, Firebase SDK
- **Database:** Firebase Firestore
- **Authentication:** Firebase Authentication (Email/Password, Google)
- **API:** OpenAI Realtime API (WebRTC)

## Configuration

### Backend Configuration Files

**backend/config/topics.yaml**
- Defines global conversation topics
- Each topic includes: id, name, description, practice phrases, additional instructions
- Loaded at startup and cached in memory

**backend/config/instructions.yaml**
- Teaching personas for different age groups (child/teen/adult)
- Difficulty level configurations (beginner/elementary/intermediate)
- Game mode templates (roleplay, i_spy, quiz, story)
- Elicitation template for vocabulary practice

**backend/.env**
```env
GOOGLE_APPLICATION_CREDENTIALS=firebase-credentials.json
OPENAI_API_KEY=your-openai-api-key
```

### Frontend Configuration

**frontend/.env**
```env
VITE_FIREBASE_API_KEY=your-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project-id
VITE_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your-sender-id
VITE_FIREBASE_APP_ID=your-app-id
VITE_API_URL=http://localhost:8000
```

See [docs/firebase-setup.md](docs/firebase-setup.md) for detailed Firebase setup instructions.

## Mission-Based Instruction System

The application uses a sophisticated instruction system based on the "Hard vs Soft" instruction philosophy:

### Hard Instructions (Fixed)
- **Identity**: Age-appropriate teaching persona (child/teen/adult)
- **Tools**: AI functions (report_vocabulary, report_vocabulary_review)
- **Constraints**: Sentence length, vocabulary complexity, response format
- **Safety**: Age-appropriate content, English-only responses

### Soft Instructions (Dynamic)
- **Mission**: Current topic and primary goal
- **Vocabulary Review**: Max 3 words with elicitation-based practice
- **Custom Instructions**: User's global and per-topic teaching preferences

### Elicitation Principle
Instead of simply telling students words, the AI creates situations where students **must use** the words themselves:
- ❌ Bad: "Today we will learn about apples"
- ✅ Good: "I'm thinking of a red fruit. It grows on trees. What is it?"

This approach ensures active learning and better retention.

## API Endpoints

### Session Management
- `POST /api/session/create` - Create OpenAI Realtime session with adaptive instructions

### Student Profile
- `GET /api/profile` - Get student profile (level, age_group, interests, gamification_level, custom_instructions)
- `PUT /api/profile` - Update student profile

### Topics
- `GET /api/topics` - Get all topics (global + user custom topics)
- `GET /api/topics/custom` - Get user's custom topics
- `POST /api/topics/custom` - Create custom topic
- `PUT /api/topics/custom/{topic_id}` - Update custom topic
- `DELETE /api/topics/custom/{topic_id}` - Archive custom topic

### Vocabulary
- `GET /api/vocabulary` - Get vocabulary items
- `GET /api/vocabulary/due` - Get vocabulary due for review
- `POST /api/vocabulary/review` - Submit vocabulary review

### Conversations
- `GET /api/conversations` - Get conversation history
- `GET /api/conversations/{conversation_id}` - Get conversation details
- `POST /api/conversations/{conversation_id}/complete` - Mark conversation as complete

## Future Development

- [ ] Photo-based topic generation (scan textbook pages to create topics)
- [ ] Callan Method support (structured Q&A format)
- [ ] Two-phase instruction system (Planner + Persona LLM)
- [ ] Pronunciation scoring with detailed feedback
- [ ] Mobile app (React Native)
- [ ] Multi-language support for native speakers
