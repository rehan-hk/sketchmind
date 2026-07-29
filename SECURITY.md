# Security Policy

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting for this repository. Do not
open a public issue for suspected vulnerabilities or include live credentials
in a report.

Include the affected version or commit, reproduction steps, impact, and any
suggested mitigation. You should receive an acknowledgement within seven days.

## Current security boundary

SketchMind is a static, bring-your-own-key application. In production, model
requests go from the browser directly to the configured provider. The API key
is stored in browser local storage; it is not protected from other software or
people with access to that browser profile.

Use a restricted, revocable key and do not use SketchMind on a shared or
untrusted browser profile. SketchMind does not claim to provide a secure secret
vault, server-side access control, or isolation from malicious browser
extensions.

Only the latest commit on the default branch is supported while the project is
in early development.
