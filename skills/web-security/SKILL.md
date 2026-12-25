---
name: web-security
description: Defensive security checks for websites, apps and APIs. Use when building or reviewing login, permissions, forms, file uploads, payments, webhooks, database queries or anything that handles personal data.
---

# Web and API security

Check these while building, not at the end.

## Every endpoint
- Confirm on the server who the caller is, then whether they may touch **this record**. Hiding a button is not a permission check.
- Validate type, length and range on the server. Reject unknown fields so a user cannot set `role` or `price`.
- Use parameterised queries or the ORM. Never build SQL from strings.
- Return only the fields the screen needs. Never send password hashes or internal notes.
- Rate-limit login, password reset, sign-up and anything that sends a message or costs money.

## Accounts
- Hash passwords with Argon2id or bcrypt through a maintained library. Prefer the framework's own auth.
- Session cookies: `HttpOnly`, `Secure`, `SameSite=Lax`. Change the session ID at login.
- Protect cookie-based writes against CSRF.
- Login and reset replies must not reveal whether an account exists.

## Content and files
- Let the framework escape output. Sanitise HTML with a maintained library before showing it raw.
- Uploads: limit size, check the real type, rename the file, store it outside the web root.
- If the server fetches a URL from a user, allow only known hosts.

## Money and webhooks
- Take prices from the database, never from the browser.
- Verify webhook signatures and make handlers safe to run twice.

## Secrets
- Keep them in environment variables. Commit an `.env.example` with empty values.
- Anything in the browser or mobile bundle is public.
- If a secret was ever committed, tell the user to replace it. Deleting the line is not enough.

## Report
List what you checked, what you fixed and what is still open, worst first. Say what you could not test.
