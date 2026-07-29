# Contributing to SketchMind

SketchMind is an early project. Small fixes, focused tests, and concrete failure
reports are more useful than broad rewrites.

## Before opening a change

1. Search existing issues and design notes in `docs/superpowers/`.
2. For behavior or architecture changes, open an issue describing the user
   problem, expected behavior, and important trade-offs.
3. Keep pull requests narrow enough to review independently.

## Local verification

```bash
npm install
npm run lint
npm test
npm run build
```

Add or update tests when changing parsing, validation, stream handling, graph
repair, or other deterministic behavior. For canvas and animation changes,
include concise manual reproduction and verification steps in the pull request.

## Pull-request expectations

- Explain the problem and why the chosen boundary is appropriate.
- Call out user-visible, privacy, security, or compatibility implications.
- Include screenshots or a short recording for visual changes.
- Do not include API keys, generated build output, or unrelated refactors.

By contributing, you agree that your work will be licensed under the MIT
License.
