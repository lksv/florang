# Changelog

All notable changes to the English Tutor PoC project.

## [Unreleased] - 2025-01-XX

### Added - Sprint 1: YAML Topic Configuration

- **YAML-based topic configuration system**
  - Created `backend/config/topics.yaml` with 5 global topics
  - Topics loaded at startup and cached in memory
  - Each topic includes: id, name, description, practice phrases, additional instructions
  - Added `pyyaml` dependency to backend

- **Refactored topic loading**
  - `load_global_topics()` function in `main.py`
  - Updated `/api/topics` endpoint to use YAML data
  - Updated `get_system_instructions()` to use YAML topics
  - Removed hardcoded topic dictionaries from main.py

### Added - Sprint 2: Mission-Based Instructions

- **Mission-based instruction architecture**
  - Created `backend/models.py` with dataclasses:
    - `StudentProfile` - level, age_group, interests, gamification_level
    - `LessonMission` - topic, primary_goal, target_vocab (max 3!)
    - `VocabularyItem` - vocab data with SRS fields
    - `InstructionContext` - complete context for prompt building

- **Instruction configuration system**
  - Created `backend/config/instructions.yaml` with:
    - Teaching personas for child/teen/adult age groups
    - Difficulty level configurations (beginner/elementary/intermediate)
    - Game mode templates (roleplay, i_spy, quiz, story)
    - Elicitation template for vocabulary practice
    - Topic-to-game-mode mapping for automatic selection

- **Modular prompt builder**
  - Created `backend/prompt_builder.py` with `build_prompt()` function
  - Hard instructions: Identity, Tools, Constraints, Safety
  - Soft instructions: Mission, Vocabulary Review, Custom Instructions
  - Automatic game mode selection based on topic + gamification level
  - Elicitation-based vocabulary review (students must use words, not just hear them)

- **Testing**
  - Created `backend/test_prompt_builder.py` with 31 comprehensive tests
  - Tests for identity building, mission generation, vocabulary elicitation
  - Tests for gamification levels and game mode selection
  - Tests for constraint generation and custom instructions

### Added - Sprint 3: Student Profile

- **Backend profile management**
  - Added `GET /api/profile` endpoint - Returns student profile with custom instructions
  - Added `PUT /api/profile` endpoint - Updates student profile fields
  - Updated `get_student_profile()` to return tuple `(profile, custom_instructions)`
  - Updated `save_student_profile()` to handle custom instructions
  - Session creation now uses student profile for instruction generation

- **Frontend profile UI**
  - Created `frontend/src/services/profileService.ts` - Profile API client
  - Created `frontend/src/pages/SettingsPage.tsx` + `.css` - Profile settings page
  - Profile fields: level, age_group, interests (chips), gamification slider
  - Added custom instructions textarea (global, advanced feature)
  - Added Settings link to navigation

- **Firestore data model**
  - Added `profile` map to `users/{userId}` document:
    - `level`: "beginner" | "elementary" | "intermediate"
    - `ageGroup`: "child" | "teen" | "adult"
    - `interests`: string[]
    - `gamificationLevel`: number (0.0-1.0)
    - `customInstructions`: string (optional)

### Added - Sprint 4: User Custom Topics

- **Backend custom topics API**
  - Added `GET /api/topics/custom` - Get user's custom topics
  - Added `POST /api/topics/custom` - Create custom topic
  - Added `PUT /api/topics/custom/{topic_id}` - Update custom topic
  - Added `DELETE /api/topics/custom/{topic_id}` - Archive custom topic (soft delete)
  - Updated `/api/topics` to merge global + user custom topics
  - Updated `get_system_instructions()` to handle custom topics

- **Frontend custom topics UI**
  - Created `frontend/src/services/topicService.ts` - Topics API client
  - Created `frontend/src/pages/TopicsPage.tsx` + `.css` - Custom topics CRUD UI
  - Modal form for creating/editing topics
  - Fields: name, description, practice phrases (chips), additional instructions
  - Shows global topics (read-only) and custom topics (with Edit/Delete)
  - Added Topics link to navigation

- **Firestore data model**
  - Added `customTopics` subcollection to `users/{userId}`:
    - `name`: string
    - `description`: string
    - `practicePhrases`: string[] (optional)
    - `additionalInstructions`: string (optional)
    - `isActive`: boolean (for soft delete)
    - `createdAt`, `updatedAt`: timestamp

- **Firebase security rules**
  - Added security rules for `customTopics` subcollection

### Added - Sprint 5: Custom Instructions

- **Two-level custom instructions system**
  - Global custom instructions in user profile (applies to all topics)
  - Per-topic custom instructions in custom topics (applies to specific topic)
  - Instructions combined during session creation with labels

- **Backend changes**
  - Added `custom_instructions` field to `ProfileResponse` and `ProfileUpdate`
  - Updated session creation to combine global + per-topic instructions
  - Combined instructions passed to `build_prompt()` in `InstructionContext`

- **Frontend changes**
  - Added custom instructions textarea to SettingsPage
  - Added additional instructions textarea to TopicsPage
  - Help text explaining the difference between global and per-topic instructions

### Added - Sprint 6: Testing & Documentation

- **Test coverage**
  - Created `backend/test_profile.py` with 6 tests for profile endpoints
  - Created `backend/test_topics.py` with 7 tests for custom topics CRUD
  - All 59 tests passing (15 main + 31 prompt_builder + 6 profile + 7 topics)

- **Documentation updates**
  - Updated `README.md` with new architecture, features, and configuration
  - Updated `docs/firebase-setup.md` with profile and custom topics data model
  - Updated `backend/README.md` with new API endpoints and testing info
  - Created `docs/custom-instructions-guide.md` with comprehensive usage guide

### Changed

- **Session creation flow**
  - Now loads student profile from Firestore
  - Builds `InstructionContext` with profile, mission, and custom instructions
  - Uses `prompt_builder.build_prompt()` instead of inline string concatenation
  - Automatically selects game mode based on topic + gamification level

- **Topic system**
  - Topics now loaded from YAML instead of hardcoded dictionaries
  - Supports merging global (YAML) and user custom (Firestore) topics
  - Topic data includes practice phrases and additional instructions

- **Test updates**
  - Updated test mocks to match new `get_student_profile()` return type (tuple)
  - Updated test expectations for YAML topic names

### Technical Details

- **Hard vs Soft instruction philosophy**
  - Hard (fixed): Identity, Tools, Constraints, Safety
  - Soft (dynamic): Mission, Vocabulary Review, Custom Instructions
  - Allows personalization without breaking core teaching framework

- **Elicitation principle**
  - AI creates situations where students MUST use vocabulary words
  - Instead of: "Today we'll learn about apples"
  - Better: "I'm thinking of a red fruit. What is it?"

- **Gamification levels**
  - 0.0-0.4: Professional and focused
  - 0.4-0.7: Balanced with occasional games
  - 0.7-1.0: Very playful with game modes
  - Automatic game mode selection: roleplay, i_spy, quiz, story

- **Vocabulary review constraints**
  - Maximum 3 vocabulary items per session
  - Prevents overwhelming the AI model
  - Ensures focused practice

### Dependencies Added

- `pyyaml` - YAML configuration file parsing

### Breaking Changes

- `get_student_profile()` now returns tuple `(StudentProfile, str | None)` instead of just `StudentProfile`
- System instructions are now generated by `prompt_builder.build_prompt()` instead of inline string concatenation

---

## Previous Releases

### [Initial Release] - 2024-XX-XX

- OpenAI Realtime API integration with WebRTC
- FastAPI backend with ephemeral key generation
- React frontend with real-time audio streaming
- Firebase Authentication (Email/Password, Google)
- Firestore conversation history storage
- Vocabulary tracking with spaced repetition (SRS)
- 5 built-in topics: Greetings, Colors, Animals, Family, Food
- Real-time transcription of student and tutor speech
- Automatic voice activity detection (VAD)
