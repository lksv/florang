# Firebase Setup Guide

This document describes the required Firebase configuration for the English Tutor application.

## 1. Create Firebase Project

1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Create a new project or select existing one
3. Enable Google Analytics (optional)

## 2. Enable Authentication

1. Go to **Authentication** → **Sign-in method**
2. Enable the following providers:
   - **Email/Password**
   - **Google**

## 3. Create Firestore Database

1. Go to **Firestore Database**
2. Click **Create database**
3. Choose **Start in production mode**
4. Select a location close to your users

## 4. Firestore Security Rules

Go to **Firestore Database** → **Rules** and paste:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Users can only access their own data
    match /users/{userId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;

      // Vocabulary subcollection
      match /vocabulary/{vocabId} {
        allow read, write: if request.auth != null && request.auth.uid == userId;

        // Reviews subcollection
        match /reviews/{reviewId} {
          allow read, write: if request.auth != null && request.auth.uid == userId;
        }
      }

      // Custom topics subcollection
      match /customTopics/{topicId} {
        allow read, write: if request.auth != null && request.auth.uid == userId;
      }
    }

    // Conversations
    match /conversations/{conversationId} {
      allow create: if request.auth != null;
      allow read, update, delete: if request.auth != null && resource.data.userId == request.auth.uid;

      match /messages/{messageId} {
        allow read, write: if request.auth != null;
      }

      match /toolCalls/{toolCallId} {
        allow read, write: if request.auth != null;
      }
    }
  }
}
```

Click **Publish** to apply the rules.

## 5. Firestore Indexes

The application requires composite indexes for efficient queries. Firebase will automatically prompt you to create them when you first run queries, or you can create them manually:

### Required Indexes

#### Conversations Index
- **Collection**: `conversations`
- **Fields**:
  - `userId` (Ascending)
  - `startedAt` (Descending)

#### Vocabulary Index 1 (Due items)
- **Collection Group**: `vocabulary`
- **Fields**:
  - `status` (Ascending)
  - `nextReviewDate` (Ascending)

#### Vocabulary Index 2 (Topic-based)
- **Collection Group**: `vocabulary`
- **Fields**:
  - `topicRelevance` (Array contains)
  - `status` (Ascending)
  - `nextReviewDate` (Ascending)

### Creating Indexes

1. Go to **Firestore Database** → **Indexes**
2. Click **Add Index**
3. Or click the link in browser console when the error appears

## 6. Firebase Configuration for Frontend

1. Go to **Project Settings** → **General**
2. Scroll to **Your apps** → Click **Web** icon
3. Register app and copy the config
4. Create `frontend/.env` file:

```env
VITE_FIREBASE_API_KEY=your-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project-id
VITE_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your-sender-id
VITE_FIREBASE_APP_ID=your-app-id
```

## 7. Firebase Admin SDK for Backend

1. Go to **Project Settings** → **Service accounts**
2. Click **Generate new private key**
3. Save the JSON file as `backend/firebase-credentials.json`
4. Create `backend/.env` file:

```env
GOOGLE_APPLICATION_CREDENTIALS=firebase-credentials.json
OPENAI_API_KEY=your-openai-api-key
```

**Important**: Never commit credential files to git!

## 8. Data Model Overview

### Collections Structure

```
users/{userId}
├── uid: string
├── email: string
├── displayName: string
├── photoURL: string
├── createdAt: timestamp
├── lastLogin: timestamp
├── profile (map)
│   ├── level: "beginner" | "elementary" | "intermediate"
│   ├── ageGroup: "child" | "teen" | "adult"
│   ├── interests: string[]
│   ├── gamificationLevel: number (0.0-1.0)
│   └── customInstructions: string (optional)
├── vocabulary/{vocabId}
│   ├── term: string
│   ├── definition: string
│   ├── exampleSentence: string
│   ├── importance: "high" | "medium" | "low"
│   ├── frequency: number (1-10)
│   ├── topicRelevance: string[]
│   ├── easeFactor: number
│   ├── interval: number
│   ├── repetitions: number
│   ├── nextReviewDate: timestamp
│   ├── masteryScore: number (0-100)
│   ├── status: "active" | "mastered" | "archived"
│   ├── sourceConversationId: string
│   ├── sourceTopic: string
│   ├── sourceContext: string
│   ├── detectedReason: string
│   ├── createdAt: timestamp
│   ├── lastReviewedAt: timestamp
│   └── reviews/{reviewId}
│       ├── reviewedAt: timestamp
│       ├── quality: number (0-5)
│       ├── responseTimeMs: number
│       └── reviewType: "flashcard" | "quiz" | "conversation"
└── customTopics/{topicId}
    ├── name: string
    ├── description: string
    ├── practicePhrases: string[] (optional)
    ├── additionalInstructions: string (optional)
    ├── isActive: boolean
    ├── createdAt: timestamp
    └── updatedAt: timestamp

conversations/{conversationId}
├── userId: string
├── topic: string
├── difficulty: string
├── voice: string
├── status: "active" | "completed" | "error"
├── messageCount: number
├── userMessageCount: number
├── assistantMessageCount: number
├── startedAt: timestamp
├── endedAt: timestamp
├── durationMs: number
├── errorMessage: string
├── messages/{messageId}
│   ├── id: string
│   ├── role: "user" | "assistant"
│   ├── text: string
│   ├── timestamp: timestamp
│   └── order: number
└── toolCalls/{toolCallId}
    ├── type: "report_vocabulary" | "report_vocabulary_review"
    ├── arguments: map
    ├── timestamp: timestamp
    └── conversationId: string
```

### Student Profile Fields

The `profile` map in `users/{userId}` contains:

- **level**: Student's English proficiency level
  - `beginner` - Learning basic words and phrases
  - `elementary` - Can form simple sentences
  - `intermediate` - Comfortable with conversations

- **ageGroup**: Student's age category (affects teaching persona)
  - `child` - Ages 6-12, friendly and playful teacher
  - `teen` - Ages 13-17, cool and relatable tutor
  - `adult` - Ages 18+, professional language coach

- **interests**: Array of student's interests for personalized conversations
  - Examples: `["dragons", "cars", "music", "sports"]`

- **gamificationLevel**: How playful lessons should be (0.0 to 1.0)
  - `0.0-0.4` - Professional and focused
  - `0.4-0.7` - Balanced with occasional games
  - `0.7-1.0` - Very playful with fun games

- **customInstructions**: Global teaching customizations (optional)
  - Example: "Focus on pronunciation", "Be more patient with mistakes"

### Custom Topics

User-created topics in `users/{userId}/customTopics/{topicId}`:

- **name**: Topic title (e.g., "Dinosaurs", "Space", "Cooking")
- **description**: What the topic is about
- **practicePhrases**: Example sentences for practice (optional)
- **additionalInstructions**: Topic-specific teaching guidance (optional)
- **isActive**: Whether the topic is visible (false = archived)
- **createdAt/updatedAt**: Timestamps for tracking

## Troubleshooting

### "Missing or insufficient permissions"
- Check that Firestore rules are published correctly
- Verify the user is authenticated
- Check that the userId in the document matches the authenticated user

### "Index required" / Query errors
- Click the link in the browser console to create the required index
- Wait 1-2 minutes for the index to build

### Authentication not working
- Verify the Firebase config in `.env` is correct
- Check that the auth providers are enabled in Firebase Console
- Ensure the domain is authorized in Firebase Authentication settings
