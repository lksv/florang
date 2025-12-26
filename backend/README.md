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

## Architecture

The backend uses a **mission-based instruction system** that adapts teaching style based on student profiles:

- **YAML Configuration**: Topics and teaching personas loaded from `config/` directory
- **Python Dataclasses**: Structured data models in `models.py`
- **Prompt Builder**: Modular instruction generation in `prompt_builder.py`
- **Hard/Soft Instructions**: Fixed identity + dynamic missions

### Key Components

**config/topics.yaml**
- Global conversation topics
- Practice phrases and additional instructions
- Loaded at startup and cached

**config/instructions.yaml**
- Teaching personas (child/teen/adult)
- Difficulty configurations (beginner/elementary/intermediate)
- Game mode templates (roleplay, i_spy, quiz, story)
- Elicitation template for vocabulary practice

**models.py**
- `StudentProfile` - level, age_group, interests, gamification_level
- `LessonMission` - topic, primary_goal, target_vocab (max 3!)
- `VocabularyItem` - vocab data with SRS fields
- `InstructionContext` - complete context for prompt building

**prompt_builder.py**
- `build_prompt()` - Generates adaptive teaching instructions
- Hard instructions: Identity, Tools, Constraints, Safety
- Soft instructions: Mission, Vocabulary Review, Custom Instructions
- Automatic game mode selection based on topic + gamification level

## API Endpoints

### Session Management
| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/` | GET | No | Health check |
| `/api/session/create` | POST | Yes | Create OpenAI Realtime session with adaptive instructions |

### Student Profile
| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/api/profile` | GET | Yes | Get student profile (level, age_group, interests, gamification_level, custom_instructions) |
| `/api/profile` | PUT | Yes | Update student profile |

### Topics
| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/api/topics` | GET | Yes | Get all topics (global + user custom topics) |
| `/api/topics/custom` | GET | Yes | Get user's custom topics |
| `/api/topics/custom` | POST | Yes | Create custom topic |
| `/api/topics/custom/{topic_id}` | PUT | Yes | Update custom topic |
| `/api/topics/custom/{topic_id}` | DELETE | Yes | Archive custom topic |

### Vocabulary
| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/api/vocabulary` | GET | Yes | Get vocabulary items (with filters) |
| `/api/vocabulary/due` | GET | Yes | Get vocabulary due for review |
| `/api/vocabulary/review` | POST | Yes | Submit vocabulary review (updates SRS) |

### Conversations
| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/api/conversations` | GET | Yes | Get conversation history |
| `/api/conversations/{conversation_id}` | GET | Yes | Get conversation details with messages |
| `/api/conversations/{conversation_id}/complete` | POST | Yes | Mark conversation as complete |

## Testing

```bash
# Run all tests
uv run pytest

# Run with coverage
uv run pytest --cov=. --cov-report=html

# Run specific test file
uv run pytest test_prompt_builder.py
uv run pytest test_profile.py
uv run pytest test_topics.py
```

Current test coverage: 59 tests across:
- `test_main.py` - 15 tests (session creation, topics API)
- `test_prompt_builder.py` - 31 tests (instruction generation)
- `test_profile.py` - 6 tests (profile endpoints)
- `test_topics.py` - 7 tests (custom topics CRUD)
