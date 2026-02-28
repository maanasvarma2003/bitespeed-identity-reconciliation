# Bitespeed Identity Reconciliation Service

A Node.js + TypeScript REST API that reconciles customer identities across multiple purchases made with different contact details.

## Tech Stack
- **Runtime**: Node.js
- **Language**: TypeScript
- **Framework**: Express.js
- **Database**: SQLite (via `better-sqlite3`)

## Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Run in Development Mode
```bash
npm run dev
```

### 3. Build for Production
```bash
npm run build
npm start
```

The server starts on **http://localhost:3000** by default. Set the `PORT` environment variable to change it.

---

## API Reference

### `POST /identify`

Identify and reconcile a customer's contact information.

**Request Body** (at least one field required):
```json
{
  "email": "string (optional)",
  "phoneNumber": "string | number (optional)"
}
```

**Response** `200 OK`:
```json
{
  "contact": {
    "primaryContatctId": 1,
    "emails": ["lorraine@hillvalley.edu", "mcfly@hillvalley.edu"],
    "phoneNumbers": ["123456"],
    "secondaryContactIds": [23]
  }
}
```

### `GET /health`

Health check endpoint.

**Response** `200 OK`:
```json
{ "status": "ok", "timestamp": "2024-01-01T00:00:00.000Z" }
```

---

## Business Logic

| Scenario | Behaviour |
|---|---|
| No existing contact matches | Create a new `primary` contact |
| Partial match with new info | Create a `secondary` contact linked to the primary |
| Exact match, no new info | Return the existing consolidated contact |
| Two separate primaries become linked | Older primary wins; newer primary is demoted to `secondary` and all its secondaries are re-linked |

---

## Example Scenarios

### Scenario 1 — Create new contact
```bash
curl -X POST http://localhost:3000/identify \
  -H "Content-Type: application/json" \
  -d '{"email":"lorraine@hillvalley.edu","phoneNumber":"123456"}'
```

### Scenario 2 — Add secondary with new email
```bash
curl -X POST http://localhost:3000/identify \
  -H "Content-Type: application/json" \
  -d '{"email":"mcfly@hillvalley.edu","phoneNumber":"123456"}'
```

### Scenario 3 — Merge two primaries
```bash
# After george@hillvalley.edu (id=11) and biffsucks@hillvalley.edu (id=27) exist as separate primaries:
curl -X POST http://localhost:3000/identify \
  -H "Content-Type: application/json" \
  -d '{"email":"george@hillvalley.edu","phoneNumber":"717171"}'
# id=27 gets demoted to secondary under id=11
```

---

## Database

SQLite database is stored at `./data/contacts.db` and is created automatically on first run.

### Schema

```sql
CREATE TABLE Contact (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  phoneNumber    TEXT,
  email          TEXT,
  linkedId       INTEGER,
  linkPrecedence TEXT NOT NULL CHECK(linkPrecedence IN ('primary', 'secondary')),
  createdAt      TEXT NOT NULL,
  updatedAt      TEXT NOT NULL,
  deletedAt      TEXT,
  FOREIGN KEY (linkedId) REFERENCES Contact(id)
);
```
