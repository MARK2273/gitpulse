# GitPulse — Personal GitHub Activity Monitor PWA

**GitPulse** is a mobile-first Progressive Web Application (PWA) for monitoring commits and Pull Requests across multiple GitHub repositories using **manual checkpoints** and **hourly backend polling**—with zero GitHub Webhooks and zero external database setup required.

---

## Key Features

- **Encrypted GitHub Integration**: Connects via a fine-grained read-only GitHub Personal Access Token (PAT), encrypted at rest with AES-256-GCM. Tokens are never logged or exposed to the frontend.
- **Per-Repository Configuration**: Monitor multiple repositories independently (`DEFAULT_ONLY`, `ALL_BRANCHES`, or `SPECIFIC_BRANCHES`) with per-repo developer allowlists.
- **Checkpoint Baseline Engine**: Captures both timestamp and exact branch commit SHAs (`CheckpointBranch`), preventing missed commits from clock skew and preserving full checkpoint history (with restore & clear).
- **Hourly Background Polling (`node-cron`)**: Polls GitHub REST APIs every hour independently of whether the PWA is open, with per-repository concurrency locks, ETag conditional requests, exponential backoff on rate limits, and idempotent activity storage.
- **Web Push Notifications (iOS & Desktop)**: Delivers VAPID Web Push notifications via a custom Service Worker (`sw.ts`), automatically cleans up expired subscriptions, and provides a filterable Notification History screen.
- **Zero-Database Runtime**: Runs immediately out-of-the-box with an in-memory store and atomic JSON snapshot persistence (`backend/data/gitpulse-state.json`, configurable via `PERSIST_TO_FILE=true|false`).

---

## Local Development Setup

### 1. Environment Variables
Copy `.env.example` to `.env` in the project root:

```bash
cp .env.example .env
```

Generate VAPID keys for Web Push notifications (optional for local dev; ephemeral keys are auto-generated if omitted):

```bash
cd backend
npx web-push generate-vapid-keys
```

Paste `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` into `.env`.

### 2. Start the Backend
```bash
cd backend
npm install
npm run dev
```
The API server starts on `http://localhost:4000` with `/api/health` and the hourly `node-cron` scheduler.

### 3. Start the Frontend
```bash
cd frontend
npm install
npm run dev
```
The Vite PWA dev server starts on `http://localhost:5173` and proxies `/api` to `http://localhost:4000`.

### 4. Run Automated Tests
```bash
cd backend
npm test
```

---

## iPhone Home Screen PWA Installation & Push Notifications

Apple requires Web Push on iOS to run from an installed Home Screen Web App:

1. Deploy GitPulse over **HTTPS** (required by Service Workers and Web Push).
2. Open the deployed URL in **Safari** on your iPhone (iOS 16.4+).
3. Tap the **Share** button → **Add to Home Screen**.
4. Open **GitPulse** from your iPhone Home Screen.
5. Sign in, go to **Settings → Push Notifications**, and tap **Enable Push on This Device**.
6. Accept the iOS notification permission prompt.

---

## Manual End-to-End Testing Guide

1. **Create Account & Connect GitHub**:
   - Open `http://localhost:5173`, register an account, and go to **Settings**.
   - Enter a fine-grained GitHub PAT (read-only: `Metadata`, `Contents`, `Pull Requests`) and click **Validate & Connect GitHub**.
2. **Add Repositories & Developers**:
   - Go to **Repos**, add two repositories (e.g., `owner/frontend` and `owner/backend`).
   - Open each repository and add specific GitHub usernames under **Monitored Developers**.
3. **Set Independent Checkpoints**:
   - In each repository's detail page, click **Set Current Checkpoint** and verify the captured timestamp and branch commit SHA.
4. **Verify Activity Detection & Deduplication**:
   - Push commits or open a PR from a monitored developer on GitHub.
   - Click **Sync Now** on the Dashboard (or wait for the hourly cron run).
   - Verify commits/PRs appear in **Recent Activity** and **Alerts**, and clicking **Sync Now** again does not duplicate them.
   - Verify commits from non-monitored developers are ignored.

---

## Production Deployment

- **Frontend**: Deploy `frontend/` (`npm run build` → `dist/`) to **Cloudflare Pages** or **Vercel**. Set `VITE_API_URL` to your backend HTTPS URL.
- **Backend**: Deploy `backend/` (`npm run build` → `npm start`) to a persistent Node.js host (**Render**, **Railway**, **Fly.io**, or a VPS) so `node-cron` runs continuously.
- Set `NODE_ENV=production`, `FRONTEND_URL`, strong `JWT_SECRET`, 64-hex `ENCRYPTION_KEY`, and persistent `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`.
