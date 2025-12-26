# How to Test

## Commands

```bash
# Backend
cd backend && uv run pytest

# Frontend - unit tests
cd frontend && npm run lint && npm run build && npm run test:run

# Frontend - E2E tests (requires backend running)
cd frontend && npm run test:e2e
```

## Checklist

Before finishing any task, verify:

1. `uv run pytest` passes (backend)
2. `npm run lint` has no errors (frontend)
3. `npm run build` compiles without errors (frontend)
4. `npm run test:run` passes (frontend)
5. `npm run test:e2e` passes (frontend, optional for UI changes)

## Adding Tests

- Backend: `backend/test_main.py`
- Frontend unit: `frontend/src/*.test.tsx`
- Frontend E2E: `frontend/e2e/*.spec.ts`

## Debug Tools

### Firestore Debug Script

`backend/debug_firestore.py` - Tool for managing Firebase users and inspecting Firestore data.

**User Management (for E2E tests):**
```bash
# List users
uv run python debug_firestore.py list-users

# Create test user
uv run python debug_firestore.py create-user test-playwright@example.com test123456

# Verify user exists
uv run python debug_firestore.py verify-user test-playwright@example.com test123456

# Update password
uv run python debug_firestore.py set-password test-playwright@example.com newpassword
```

**Data Inspection:**
```bash
# List conversations
uv run python debug_firestore.py list

# View messages with VOCAB markers
uv run python debug_firestore.py messages <conversation_id>

# View user vocabulary
uv run python debug_firestore.py vocab <user_id>
```

Use this tool when:
- E2E tests fail due to authentication issues
- Debugging vocabulary detection/parsing
- Inspecting conversation data structure
