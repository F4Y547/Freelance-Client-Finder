# Security Policy

## Supported versions

ClientFinder is an actively maintained project. Security fixes are applied to the `main` branch
and the latest tagged release. Older commits are not supported.

| Version | Supported |
| :--- | :---: |
| `main` / latest release | ✅ |
| Older commits | ❌ |

## Reporting a vulnerability

**Please do not open a public issue for a security vulnerability.**

Report it privately through GitHub's private vulnerability reporting:

1. Go to the [Security Advisories](https://github.com/F4Y547/Freelance-Client-Finder/security/advisories/new) page.
2. Describe the issue, the affected version or commit, and the impact.
3. Include a minimal reproduction or proof of concept if you have one.
4. Remove real credentials, tokens, and personal data from logs.

If GitHub private reporting is unavailable, contact the maintainer through the profile at
[@F4Y547](https://github.com/F4Y547).

## What to include

- A clear description of the vulnerability and its impact.
- The affected endpoint, page, or component.
- Reproduction steps or a proof of concept.
- Whether the issue requires authentication or a specific configuration.
- Any suggested mitigation.

## Scope

In scope:

- Authentication and session handling.
- Authorization and object-level access control.
- Injection, SSRF, XSS, CSRF, and request smuggling.
- Secret handling and credential storage.
- Webhook signature verification.
- Rate-limit bypasses.
- Security header regressions.
- Dependency vulnerabilities with a realistic exploit path.

Out of scope:

- Findings that require a compromised host or database file.
- Denial of service through unrealistic resource exhaustion.
- Social engineering, phishing, or physical access.
- Automated scanner output without a demonstrated impact.
- Issues in third-party services (report those upstream).

## Our process

- We aim to acknowledge a report within 3 business days.
- We will validate the issue, agree on a disclosure timeline, and keep you informed.
- We will credit reporters in the advisory unless you prefer to remain anonymous.
- Please give us a reasonable window to ship a fix before public disclosure.

## Safe harbor

We will not pursue legal action for good-faith security research that:

- Stays within the scope above.
- Avoids privacy violations, data destruction, and service disruption.
- Uses only accounts and data you own or have explicit permission to test.
- Reports the issue privately and gives us time to respond.

## Security practices in this repository

- `.env` files, local databases, cookies, logs, and deployment backups are gitignored.
- SMTP passwords are encrypted with AES-256-GCM.
- Sessions use httpOnly cookies and a revocable `tokenVersion`.
- Stripe and inbound email webhooks are signature-verified.
- The scraper container binds to `127.0.0.1` only.
- CI runs lint, the full Jest suite, and a production build on every push.
