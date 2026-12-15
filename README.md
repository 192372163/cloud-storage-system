# Firebase Cloud Storage API

A Node.js 22+ Express REST API for a user-owned cloud file system. Firebase Authentication verifies client-issued ID tokens. Cloud Firestore stores user, file, folder, and share metadata. Cloudinary stores file bytes. All API routes are under `/api/v1`.

The backend does not create passwords, sign JWTs, or implement Firebase client sign-in. Clients sign up/sign in with Firebase Authentication and send `Authorization: Bearer <Firebase ID token>`. Firestore rules deny direct client access; the server uses the Firebase Admin SDK.

## Firebase project setup

1. In the [Firebase Console](https://console.firebase.google.com/), create or select a project.
2. Open **Authentication → Sign-in method** and enable the provider(s) used by your client (for example Email/Password or Google). Invitation recipients must verify the invited email address before access is activated; enable the corresponding Firebase email sign-in and verification flow if recipients will create accounts.
3. Open **Firestore Database → Create database** and create the database in the region appropriate for your users.
4. Open **Project settings → Service accounts → Firebase Admin SDK → Generate new private key**. Store the downloaded JSON as `config/serviceAccountKey.json`; do not commit it.
5. Copy `.env.example` to `.env`. The default `FIREBASE_SERVICE_ACCOUNT_PATH` points to `./config/serviceAccountKey.json`. Alternatively, provide `FIREBASE_SERVICE_ACCOUNT_JSON` or set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY`. The private key environment value may contain literal `\n` sequences.
6. Deploy `firestore.rules` and `firestore.indexes.json` with the Firebase CLI:

   ```sh
   firebase login
   firebase use --add
   firebase deploy --only firestore:rules,firestore:indexes
   ```

   If this project has no Firebase CLI configuration yet, run `firebase init firestore` and choose the existing project. Keep the generated `firebase.json` pointed at these root-level rules and index files.

7. Configure Cloudinary credentials and install/start:

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   npm install
   npm test
   npm run check
   npm start
   ```

   Put the generated value in `.env` as `FILE_ENCRYPTION_KEY`. Keep it private and stable;
   changing or losing it makes previously encrypted uploads unreadable.

The server initializes Firebase Admin before listening. `GET /health` is a liveness check and does not depend on Firebase. The first authenticated API request creates `users/{uid}` if needed; `GET /api/v1/auth/profile` also returns that profile.

## Hey Drive

Sign in and open the waveform icon. Type a command or unmute and start each spoken command with “Hey Drive”. Listening pauses in hidden tabs. The browser may process speech online. Mute is remembered per account on this browser.

- “Create folder Research” creates and opens the folder under the current location.
- “List files in Research” lists the contents. “Open Reports inside Work” navigates to a nested folder.
- “Create a PDF about solar energy in folder Research” previews a Wikipedia lookup. Say “Confirm request” to send the question and save the answer. Wikipedia excerpts include a source and license.
- “Summarize this file” reads a selected text file or selectable PDF. “Ask file Report about revenue” returns matching passages. These tools use CloudSpace extraction without sending documents to AI providers.
- “Ask ChatGPT to explain gravity and save it as a PDF” and “Ask Claude to explain gravity” use the named API after confirmation. “Open Claude” and “Open ChatGPT” simply open the corresponding website.
- “Save as text” or “Save as PDF” stores an answer. “Write a note Finish the slides” saves a text note. The default is the current Drive folder or My Drive. People who have access to the destination may see saved items.

The server exposes stateless MCP over HTTP POST at `/api/v1/mcp`. Each request uses the signed-in user's Firebase bearer token and the existing access rules. Voice commands select tools directly. Model output is treated as text and never executes actions. External chat clients would need compatible authentication. A ChatGPT or Claude website login does not supply API credentials.

Set `OPENAI_API_KEY` and `OPENAI_MODEL` or `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` on the API server for optional provider access. Use a model ID available to that API account. Configured providers are available to authenticated users and may incur usage charges. Never place keys in client-side variables. Regular uploads and generated documents require the same stable backend encryption key. Do not replace an existing key.

## Screen sharing between devices

Start **Screen Share** and select a window or display. On the second device open the same website at /watch and type the private eight-digit code. Each session lasts up to 15 minutes and accepts one viewer. Pause sends black frames. Stop ends capture.

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `NODE_ENV` | `development` | Controls request logging |
| `PORT` | `3000` | HTTP port |
| `CORS_ORIGIN` | `*` | Allowed origin(s); comma-separated |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | empty | Path to downloaded service-account JSON |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | empty | Service-account JSON string alternative |
| `FIREBASE_PROJECT_ID` | empty | Project ID for individual credential values |
| `FIREBASE_CLIENT_EMAIL` | empty | Service-account client email |
| `FIREBASE_PRIVATE_KEY` | empty | Service-account private key; escaped newlines are supported |
| `STORAGE_LIMIT_BYTES` | `1073741824` | Per-user storage quota (1 GiB) |
| `MAX_FILE_SIZE_BYTES` | `52428800` | Per-file limit (50 MiB) |
| `MAX_FILES_PER_UPLOAD` | `10` | Maximum files in a multipart upload |
| `ALLOWED_MIME_TYPES` | `*/*` | Comma-separated MIME allowlist; supports `image/*` patterns |
| `PUBLIC_APP_URL` | `http://localhost:3000` | Base URL used for generated public share links |
| `WEB_APP_URL` | `http://localhost:5173` | Frontend origin used in email invitations |
| `SMTP_HOST` | empty | SMTP server hostname for SMTP delivery |
| `GMAIL_SENDER` | empty | Bare email address of the authorized Google account. Use a dedicated mailbox because all users' invitations go through it. |
| `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` | empty | Backend-only web OAuth client for the project with Gmail API enabled. |
| `GMAIL_REFRESH_TOKEN` | empty | Offline grant for `https://www.googleapis.com/auth/gmail.send` only. All four Gmail settings together override SMTP and Resend. A failed send leaves manual delivery available. |
| `RESEND_API_KEY` | empty | Optional HTTP delivery instead of SMTP. Also set `SMTP_FROM` to a verified sender. Store the key on the backend only. |
| `SMTP_PORT` | `587` | SMTP server port |
| `SMTP_SECURE` | `false` | Use an implicit TLS SMTP connection; normally `true` for port 465 |
| `SMTP_USER` | empty | SMTP authentication username |
| `SMTP_PASSWORD` | empty | SMTP authentication password or app password |
| `SMTP_FROM` | empty | Sender address displayed on invitation emails |
| `CLOUDINARY_CLOUD_NAME` | empty | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | empty | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | empty | Cloudinary API secret |
| `FILE_ENCRYPTION_KEY` | empty | Server-side AES-256-GCM file encryption key; required for uploads |

Cloudinary assets use authenticated delivery. Cloudinary operations are contained in `services/storage.service.js`; signed download URLs expire after five minutes. Missing Cloudinary configuration returns `503 STORAGE_NOT_CONFIGURED`.

## Firestore data layout

- `users/{uid}`: `name`, `email`, `storageUsed`, `storageLimit`, `createdAt`, `updatedAt`
- `folders/{folderId}`: `name`, `name_lower`, `ownerId`, `parentId`, `isDeleted`, `deletedAt`, timestamps
- `files/{fileId}`: `name`, `name_lower`, `ownerId`, `storageOwnerId`, `folderId`, Cloudinary metadata including `cloudinaryDeliveryType`, `url`, `size`, `mimeType`, `isStarred`, `isDeleted`, `deletedAt`, `lastAccessedAt`, timestamps
- `shares/{shareId}`: `resourceId`, `resourceType`, `ownerId`, `sharedWithUid`, `permission`, `token`, `expiresAt`, timestamps

Email invitations are stored in the `shares` collection with `sharedWithEmail`, `invitationStatus`, `invitationTokenHash`, and `invitationExpiresAt`. Recipients must authenticate with a verified matching email before an invitation grants its selected permission. Invitation links expire after seven days.

`storageOwnerId` tracks which account's quota pays for a file created inside a folder shared with an editor; `ownerId` remains the resource owner. Storage quota is reserved and released with Firestore transactions and `FieldValue.increment`. Folder moves are transactional; subtree trash/restore/purge uses Firestore batched writes in safe-size chunks. Cursor search uses document IDs as opaque page cursors.

Set `WEB_APP_URL` to the public frontend origin and `PUBLIC_APP_URL` to the backend origin. SMTP or Resend enables automatic delivery for account invitations and public links. Without a provider, send the prepared draft yourself. Only account invitations require a verified matching address. Anyone with a public link can open it. Check `/health` for configuration flags and the deployed Render commit. These flags indicate settings are present, not successful delivery.

## Authentication and response format

Use the Firebase ID token in the `Authorization` header for every protected route:

```http
Authorization: Bearer <Firebase ID token>
```

Successful response:

```json
{
  "success": true,
  "message": "Profile retrieved",
  "data": {
    "id": "firebase-user-uid",
    "name": "Alex User",
    "email": "alex@example.com",
    "storageUsed": 0,
    "storageLimit": 1073741824
  }
}
```

Error response:

```json
{
  "success": false,
  "message": "Firebase ID token is invalid, revoked, or expired",
  "data": null,
  "error": { "code": "INVALID_TOKEN" }
}
```

Example folder response:

```json
{
  "success": true,
  "message": "Folder created",
  "data": {
    "id": "folder_document_id",
    "name": "Projects",
    "name_lower": "projects",
    "ownerId": "firebase-user-uid",
    "parentId": null,
    "isDeleted": false,
    "deletedAt": null,
    "createdAt": "2025-01-01T12:00:00.000Z",
    "updatedAt": "2025-01-01T12:00:00.000Z"
  }
}
```

Example cursor-search response:

```json
{
  "success": true,
  "message": "Search results retrieved",
  "data": {
    "items": [],
    "nextCursor": null,
    "hasMore": false
  }
}
```

## Endpoints

All endpoints except the public share endpoint and `/health` require a Firebase ID token. Resource routes enforce owner/editor/viewer permissions; folder shares are inherited by descendant resources. Request bodies are JSON unless marked **multipart**.

### Profile

| Method and path | Body | Result |
| --- | --- | --- |
| `GET /api/v1/auth/profile` | none | Creates the profile on first use and returns `users/{uid}` |
| `PUT /api/v1/auth/profile` | `{ "name": "Alex User" }` | Updates the profile display name |

Authentication sign-up, sign-in, and sign-out happen in the Firebase client SDK; the backend only verifies ID tokens. Sign-out/revocation is handled by Firebase.

### Folders

| Method and path | Body / query | Result |
| --- | --- | --- |
| `POST /api/v1/folders` | `{ "name": "Projects", "parentId": null }` | `201`, folder document |
| `GET /api/v1/folders/contents?folderId=:id` | Optional `folderId`; omit it for the user's root | `{ "folders": [...], "files": [...] }` |
| `PATCH /api/v1/folders/:folderId` | `{ "name": "Renamed" }` | Updated folder |
| `POST /api/v1/folders/:folderId/move` | `{ "parentId": ":folderId" }`; use `null` for root | Updated folder; cycles are rejected |
| `DELETE /api/v1/folders/:folderId` | none | Soft-deletes the folder subtree and files |

### Files

| Method and path | Body / query | Result |
| --- | --- | --- |
| `POST /api/v1/files/upload` | **multipart** `files` (repeat for multiple); optional `folderId` | `201`, array of file metadata |
| `GET /api/v1/files?folderId=:id` | Optional folder; omit for root | File metadata array |
| `GET /api/v1/files/search` | Query: `name` prefix, `mimeType`, `from`, `to`, `folderId`, `cursor`, `limit` | `{ "items": [...], "nextCursor": "...", "hasMore": true }` |
| `GET /api/v1/files/:fileId/meta` | none | File metadata; internal Cloudinary identifiers are omitted |
| `GET /api/v1/files/:fileId/download` | none | `302` to a short-lived signed Cloudinary URL; updates recent access |
| `POST /api/v1/files/:fileId/summarize` | none | Extractive summary for PDFs with selectable text and plain-text files; scanned PDFs require OCR |
| `PATCH /api/v1/files/:fileId` | `{ "name": "report.pdf" }` | Renamed file |
| `POST /api/v1/files/:fileId/move` | `{ "folderId": ":folderId" }`; `null` for root | Moved file |
| `POST /api/v1/files/:fileId/copy` | Optional `{ "folderId": ":folderId" }` | `201`, independently stored copy; caller's quota is charged |
| `DELETE /api/v1/files/:fileId` | none | Soft-deletes file to trash; quota remains in use |
| `PATCH /api/v1/files/:fileId/star` | `{ "isStarred": true }` | Updated favorite state |
| `GET /api/v1/files/starred` | none | Starred files |
| `GET /api/v1/files/recent?limit=20` | Optional `limit` (1–100) | Recently downloaded files |

Search supports cursor pagination (`limit` defaults to 20, maximum 100). Prefix searches are ordered by normalized name, then creation time; other searches are newest-first. `from` and `to` are ISO dates/timestamps. Deploy `firestore.indexes.json` before using composite-filter queries.

### Trash

| Method and path | Body | Result |
| --- | --- | --- |
| `GET /api/v1/trash` | none | `{ "files": [...], "folders": [...] }` |
| `POST /api/v1/trash/file/:resourceId/restore` | none | Restored file |
| `POST /api/v1/trash/folder/:resourceId/restore` | none | Restores folder subtree |
| `DELETE /api/v1/trash/file/:resourceId` | none | Deletes Cloudinary asset and Firestore record; frees quota |
| `DELETE /api/v1/trash/folder/:resourceId` | none | Permanently deletes subtree/assets; frees quota |

### Sharing

| Method and path | Body | Result |
| --- | --- | --- |
| `POST /api/v1/shares/:resourceType/:resourceId/public` | `{}` or `{ "expiresAt": "2027-01-01T00:00:00.000Z" }` | `201`, `{ "share": {...}, "url": "..." }` |
| `GET /api/v1/shares/:resourceType/:resourceId` | none | Active public and user shares |
| `POST /api/v1/shares/:resourceType/:resourceId/users` | `{ "email": "sam@example.com", "permission": "viewer" }` | `201`, emails the selected `viewer` or `editor` invitation; unregistered recipients must create an account and verify the invited email |
| `POST /api/v1/shares/invitations/:token/accept` | none | Accepts an invitation for the authenticated, verified matching email |
| `GET /api/v1/shares/with-me` | none | Resources shared directly with the authenticated user |
| `DELETE /api/v1/shares/:shareId` | none | Revokes a share |
| `GET /api/v1/shares/public/:token` | Public; optional `?folderId=:nestedFolderId` for a folder link | Public metadata; file links include short-lived `downloadUrl`; same token can navigate shared folder descendants |

The owner manages shares. Public links have no expiry unless `expiresAt` is provided, which must be in the future. Use `resourceType` `file` or `folder`. Configure SMTP credentials to send permission invitations; keep `SMTP_PASSWORD` private and set it only in the local or deployment environment, not in source control.

### Other

| Method and path | Result |
| --- | --- |
| `GET /health` | `{ "success": true, "message": "Service is healthy", "data": null }` |

## cURL examples

```sh
# Sign in from the client SDK and obtain an ID token first; then set TOKEN.

# Create a folder
curl -X POST http://localhost:3000/api/v1/folders \
  -H "Authorization: Bearer TOKEN" -H "Content-Type: application/json" \
  -d '{"name":"Work"}'

# Upload one or multiple files (repeat -F "files=@..." for more files)
curl -X POST http://localhost:3000/api/v1/files/upload \
  -H "Authorization: Bearer TOKEN" \
  -F "files=@./report.pdf" \
  -F "folderId=folder_document_id"

# Search and continue with the returned nextCursor
curl "http://localhost:3000/api/v1/files/search?name=report&limit=10" \
  -H "Authorization: Bearer TOKEN"

# Create a public link with expiry
curl -X POST http://localhost:3000/api/v1/shares/file/file_document_id/public \
  -H "Authorization: Bearer TOKEN" -H "Content-Type: application/json" \
  -d '{"expiresAt":"2027-01-01T00:00:00.000Z"}'
```

## Project layout

```text
config/       Firebase Admin, Cloudinary, environment
controllers/  HTTP handlers
middleware/   Firebase auth, permissions, validation, uploads, errors
routes/       versioned API modules
services/     Firestore business logic and isolated Cloudinary adapter
utils/        errors, async handling, response helpers
validators/   Joi request schemas
firestore.rules
firestore.indexes.json
app.js
server.js
```

## Frontend application

The React 18 + Vite client lives in `src/` and uses the Firebase **web** SDK for email/password and Google authentication. The REST API remains the backend described above.

### Deploying the frontend to Vercel

Import the repository into Vercel with the repository root as the project root. The included `vercel.json` builds the Vite frontend into `dist` and serves client-side routes through `index.html`.

Add these values in **Vercel → Project → Settings → Environment Variables** before deploying:

- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, and `VITE_FIREBASE_APP_ID` from the Firebase web app.
- `VITE_API_BASE_URL` set to the absolute API base URL, for example `https://your-api-host.example/api/v1`.

The Vercel deployment serves the frontend only; it does not run `server.js`. Deploy the Express API separately, set its `CORS_ORIGIN` to the Vercel site origin, and make sure its Firebase Admin and Cloudinary environment variables are configured. Leaving `VITE_API_BASE_URL` as `/api/v1` sends API requests to the frontend deployment, where there is no API server. Add the deployed Vercel domain to Firebase Authentication's authorized domains. Redeploy after changing environment variables because Vite embeds them during the build.

1. In Firebase Console, enable **Authentication → Sign-in method → Email/Password** and **Google**. Under **Project settings → General → Your apps**, register a Web app and copy its Firebase client configuration.
2. Copy `.env.example` to `.env` (keep the service-account JSON out of the frontend). The Vite configuration reuses `FIREBASE_WEB_API_KEY` and `FIREBASE_PROJECT_ID` for local auth setup; set explicit `VITE_FIREBASE_*` values from the Firebase web app config to override them.
3. For Google sign-in, add every deployed frontend domain (including `*.vercel.app` or the custom domain) to **Firebase Authentication → Settings → Authorized domains**. Add the Vercel domain to the Google provider's OAuth authorized redirect configuration if your deployment requires it. The app uses popup sign-in in a normal browser and automatically falls back to Firebase redirect sign-in when it is embedded in an iframe or popups are blocked.
3. By default, Vite proxies `/api` requests to `http://localhost:${PORT}` (or port `3000` when unset), so local frontend requests are same-origin. Set `VITE_API_BASE_URL` to an absolute backend URL only when you want to bypass that proxy; in that case, configure backend `CORS_ORIGIN` to allow the frontend origin. `VITE_BACKEND_ORIGIN` changes the proxy target when the backend runs on a different host.
4. Start the API and frontend together:

   ```sh
   npm install
   npm run dev:app
   ```

   Open `http://localhost:5173`. To create a production bundle, run `npm run build:web`; `npm run preview:web` serves that bundle locally.

The combined command waits for the API health check before launching Vite and stops both processes when you press Ctrl+C. To run them separately, use `npm run dev` and `npm run dev:web` in two terminals.

The client attaches a freshly obtained Firebase ID token to protected API requests and does not persist tokens itself. Its configured upload limit defaults to the backend's 50 MiB limit; override it with `VITE_MAX_FILE_SIZE_BYTES` if the backend limit changes. Storage quota is read from the authenticated profile. Public share links use the frontend's `/s/:token` route.

### Screen sharing

Choose **Screen Share** below Activity, then select **Share your screen** or **Connect to a screen**. To share, select a screen or window in the browser prompt and give the viewer the one-time 8-digit code. To watch, enter the code at `/watch`. Pairing codes expire after 15 minutes and allow one viewer. The viewer can move a pointer over the video to show a visual pointer to the host; it does not send clicks or control the host computer. The host can stop sharing at any time.

Screen capture requires HTTPS (localhost is allowed for development). Both devices must be able to reach the same deployed frontend and API; a localhost development URL is only reachable on the computer running the app. Live media uses WebRTC with a public STUN server. Video travels directly between devices. Some networks block direct connections. If pairing fails, try the same Wi-Fi network and a new code.
