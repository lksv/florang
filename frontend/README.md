# English Tutor Frontend

React frontend for the English Tutor PoC application.

## Tech Stack

- React 19 + TypeScript
- Vite 7

## Development

In development mode, Vite proxy automatically forwards all `/api/*` requests to the backend at `http://localhost:8000`. No additional configuration needed.

```bash
# Install dependencies
npm install

# Start dev server (requires backend running on port 8000)
npm run dev
```

Frontend runs at http://localhost:5173

## Production Build

For production, set the `VITE_API_URL` environment variable to your backend URL:

```bash
# Option 1: Set env variable directly
VITE_API_URL=https://api.example.com npm run build

# Option 2: Edit .env.production file
echo "VITE_API_URL=https://api.example.com" > .env.production
npm run build
```

Build output is in the `dist/` directory.

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `VITE_API_URL` | Backend API URL | Production only |

## Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build locally
- `npm run lint` - Run ESLint
