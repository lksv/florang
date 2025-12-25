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
