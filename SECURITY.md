# Security policy

## Supported versions

Security fixes go into the latest minor release. Run the newest `ghcr.io/lobojoel2003/curbtally` image or the latest tagged release.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub's [private vulnerability reporting](https://github.com/lobojoel2003/Curbtally/security/advisories/new) rather than in a public issue. Include the version (shown in the footer and at `/api/health`), what you found and how to reproduce it. You should hear back within a week.

## How Curbtally protects studies

- Access uses 192-bit random keys. Organizer keys are stored only as SHA-256 hashes; volunteer keys only allow entering counts.
- Keys travel in an httpOnly, SameSite=Lax cookie per study, or in an `Authorization: Bearer` header. Share links swap the key for a cookie and redirect, so the key does not stay in the address bar or leak through the Referer header.
- Requests that change data from another origin are refused, and pages are served with a strict Content Security Policy.
- Volunteer names are never exported or shown publicly.
- Run Curbtally behind HTTPS and set `COOKIE_SECURE=true`.
