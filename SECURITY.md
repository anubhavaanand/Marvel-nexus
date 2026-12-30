# Security Policy

## Supported versions

The latest release on `main` is supported. Security fixes land there and are
listed in [CHANGELOG.md](./CHANGELOG.md).

## Reporting a vulnerability

Please **do not** open a public issue. Use GitHub's private reporting:

1. Go to the repository's **Security** tab.
2. Click **Report a vulnerability**.

Include the affected file or route, a short description of the impact, and
steps to reproduce if you have them.

You can expect an acknowledgement within a few days. If the report is valid we
will fix it on `main`, add a changelog entry, and credit you unless you prefer
to stay anonymous.

## Scope

In scope: the Next.js app (`src/`), database migrations and schema
(`supabase/`), admin auth and session handling, and the scripts in `scripts/`
that touch credentials or write to the database.

Out of scope: findings caused only by missing deployment secrets, and
self-XSS through the admin panel's own inputs.
