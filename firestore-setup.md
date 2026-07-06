# Firestore Database Setup

This project uses **Firebase Firestore** as its database. Follow the steps below to set up your Firebase project.

## 1. Create a Firebase Project

1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Click **Add project** and follow the wizard
3. Enable **Google Analytics** (optional)

## 2. Enable Firestore

1. In your Firebase project, go to **Build → Firestore Database**
2. Click **Create database**
3. Choose **Production mode** (recommended) or **Test mode** for development
4. Select a region close to your users

## 3. Enable Firebase Authentication

1. Go to **Build → Authentication**
2. Click **Get started**
3. Under **Sign-in method**, enable **Email/Password**
4. Create an admin user via **Authentication → Users → Add user**

## 4. Configure Security Rules

In **Firestore Database → Rules**, use the following rules:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // Admin-only collections (requires authenticated user)
    match /pays/{docId} {
      allow read, write: if request.auth != null;
      // Allow unauthenticated writes for visitor data collection
      allow create, update: if true;
    }

    match /settings/{docId} {
      allow read: if true;
      allow write: if request.auth != null;
    }

    match /blocked_bins/{docId} {
      allow read: if true;
      allow write: if request.auth != null;
    }
  }
}
```

## 5. Get Your Firebase Config

1. Go to **Project Settings** (gear icon) → **Your apps**
2. Click **Add app** → **Web** (`</>`)
3. Register your app and copy the config object
4. Add the values to your `.env` file:

```env
VITE_FIREBASE_API_KEY=AIzaSy...
VITE_FIREBASE_AUTH_DOMAIN=your-project-id.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project-id
VITE_FIREBASE_STORAGE_BUCKET=your-project-id.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=123456789
VITE_FIREBASE_APP_ID=1:123456789:web:abcdef123456
```

## 6. Collections

The app uses the following Firestore collections:

| Collection | Description | Primary Key |
|---|---|---|
| `pays` | Visitor payment / session data | `visitorId` (string) |
| `settings` | Admin settings (e.g., `blockedIps`) | `key` (string) |
| `blocked_bins` | Blocked card BINs | `bin` (6-digit string) |

### `settings/blockedIps` document structure

```json
{
  "ips": ["1.2.3.4", "5.6.7.8"]
}
```

### `blocked_bins/{bin}` document structure

```json
{
  "bin": "411111",
  "blockedAt": "2024-01-01T00:00:00.000Z",
  "bankName": "Example Bank",
  "cardBrand": "Visa",
  "country": "SA"
}
```
