# FinTrack Pro — Automated Auth Testing Guide

See `/app/memory/auth_testing.md` for the primary copy of this document (identical content).

## TL;DR
- Login: `POST /api/auth/login` with `{"username":"demo","password":"Demo@123"}` → returns `access_token`
- Frontend stores it in `localStorage` under key `fintrack_token`
- Attach `Authorization: Bearer <token>` header on every `/api/*` request except auth ones
