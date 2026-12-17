# Security policy

## Reporting a vulnerability

Please **don't open a public issue** for security problems. Instead, use GitHub's private vulnerability reporting: open the repository's **Security** tab and choose **Report a vulnerability**.

Include what you found, how to reproduce it and the impact you expect. You'll get a reply as soon as possible, and credit in the fix if you'd like.

## Scope

Particularly relevant areas: authentication and sessions (GitHub OAuth, cookies), access control on `/api/me` and `/api/admin`, handling of untrusted GitHub content (including prompt injection into the AI analysis), and secrets handling.
