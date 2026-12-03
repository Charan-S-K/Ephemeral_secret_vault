# Ephemeral Secret Vault

A full-stack ephemeral secret-sharing application built with a **Go** backend, **MongoDB**, **AES-GCM** authenticated encryption, and a responsive **HTML / CSS / Vanilla JavaScript** frontend. Users can encrypt confidential text, configure an expiration timestamp and maximum view count, share a unique retrieval link, and automatically destroy secrets once read or expired.

---

## Features

- **AES-GCM Encryption at Rest**: Plaintext secrets are encrypted server-side using `crypto/aes` + `crypto/cipher` (`cipher.NewGCM`) with a unique random nonce per secret before being stored in MongoDB.
- **Cryptographic Secret IDs**: Each secret receives a random 16-byte hex-encoded `secret_id` generated with `crypto/rand`.
- **Expiration & View Limits**: Enforces future `expires_at` timestamps and positive `maxView` limits, returning `410 Gone` when expired and `409 Conflict` when view limits are exceeded.
- **Burn After Read**: Newly created secrets have `BurnAfterRead` enabled (`true`), immediately deleting the secret document from MongoDB after its first successful retrieval.
- **Dedicated Creation & Retrieval UI**:
  - **Create Secret (`frontend/index.html`)**: Secret payload input with live character counter, `datetime-local` expiration selector with quick presets (`+1h`, `+24h`, `+7d`), maximum views input, validation, loading states, and a post-creation share link view with one-click copy.
  - **Retrieve Secret (`frontend/retrieve.html`)**: Explicit **Reveal Secret** confirmation step (so link previews do not prematurely burn secrets), safe plaintext display with copy-to-clipboard, manual link/ID lookup, and clear handling for invalid links, not-found/already-consumed, max-views-reached, expired, and server/network error states.
- **Accessible & Responsive**: Built with semantic HTML, keyboard-accessible focus states, `:user-invalid` validation feedback, ARIA live announcements, `prefers-reduced-motion` support, and desktop/tablet/mobile layouts.

---

## Tech Stack

- **Backend**: Go (`go 1.27.4`), `net/http`, `github.com/joho/godotenv`, `go.mongodb.org/mongo-driver/v2`
- **Database**: MongoDB
- **Frontend**: HTML5, CSS3, Vanilla JavaScript (zero frontend frameworks or build tools)

---

## Project Structure

```text
cipher/
├── main.go                 # HTTP server, CORS, env loading/validation, POST / and GET /message/{secretID}
├── go.mod
├── go.sum
├── .gitignore
├── database/
│   └── database.go         # MongoDB connection and CRUD/view-count operations
├── text/
│   └── generate.go         # Random ID generation and AES-GCM encrypt/decrypt helpers
└── frontend/
    ├── index.html          # Create Secret & Secret Created views
    ├── retrieve.html       # Retrieve Secret & Unavailable/Error views
    ├── css/
    │   └── style.css       # Design system, layout, glassmorphic styling, and animations
    └── js/
        ├── shared.js       # Backend API URL config, clipboard copy, ARIA validation, formatters
        ├── app.js          # Secret creation workflow & validation
        ├── retrieve.js     # Secret retrieval workflow & error mapping
        └── animations.js   # Non-blocking entrance trace, environmental motion, and transitions
```

---

## API Reference

### Create Secret

`POST /`

**Request Body**
```json
{
  "data": "My confidential message",
  "expires_at": "2026-12-04T10:00:00Z",
  "maxView": 3
}
```

**Success Response (`201 Created`)**
```json
{
  "message": "Successful",
  "secretid": "generated-secret-id"
}
```

### Retrieve Secret

`GET /message/{secretID}`

**Success Response (`200 OK`)**
```json
{
  "message": "Successful",
  "text": "My confidential message"
}
```

### Status Codes

| Status | Meaning |
| :--- | :--- |
| `201` | Secret encrypted and stored |
| `200` | Secret decrypted and returned |
| `400` | Invalid JSON, missing secret ID, empty secret, past expiry, or `maxView <= 0` |
| `404` | Secret not found (or already burned after read) |
| `409` | Secret conflict or maximum views reached |
| `410` | Secret has expired |
| `500` | Server, database, or encryption/decryption error |

---

## Environment Variables

Configure these variables in a local `.env` file (for development) or in your hosting provider's environment settings (for production):

| Variable | Required | Description |
| :--- | :--- | :--- |
| `MONGODB_URI` | Yes | MongoDB connection string |
| `DATABASE` | Yes | MongoDB database name |
| `COLLECTION` | Yes | MongoDB collection name |
| `KEY` | Yes | 32-byte AES-256 key encoded as 64 hexadecimal characters |
| `PORT` | No | HTTP listen port (defaults to `8080` if unset) |

Example `.env`:
```env
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/
DATABASE=secret_vault
COLLECTION=secrets
KEY=<64-hex-character-aes-256-key>
PORT=8080
```

> Never commit `.env` or real credentials. `.env` is excluded via `.gitignore`.

---

## Local Development

1. **Start the Go backend** (from the project root):
   ```sh
   go run .
   ```
   The server loads `.env` if present, validates required environment variables, and listens on `:8080` (or `:$PORT`).

2. **Serve the frontend** (from a separate terminal):
   ```sh
   python3 -m http.server 3000 --directory frontend
   ```
   When running on `localhost`, `127.0.0.1`, or `[::1]`, the frontend automatically targets `http://<host>:8080`.

3. Open `http://localhost:3000/index.html` in your browser.

---

## Deploying on Render

### 1. Backend — Render Web Service
- **Root Directory**: `.` (project root containing `main.go` and `go.mod`)
- **Build Command**: `go build -o app .`
- **Start Command**: `./app`
- **Environment Variables**: Add `MONGODB_URI`, `DATABASE`, `COLLECTION`, and `KEY` in the Render dashboard (`PORT` is automatically supplied by Render).

### 2. Frontend — Render Static Site
1. In `frontend/js/shared.js`, update `DEPLOYED_API_URL` to your deployed Render Web Service URL:
   ```js
   const DEPLOYED_API_URL = 'https://your-backend-service.onrender.com';
   ```
2. Create a Render Static Site with:
   - **Root Directory**: `frontend`
   - **Build Command**: *(leave blank)*
   - **Publish Directory**: `.`
