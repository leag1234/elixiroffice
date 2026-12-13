# Contributing to ElixirOffice

Thank you for helping. This page explains how to send a change so we can review it quickly.

## Before 1.0: fixes only

Until version 1.0 we accept bug fixes and Microsoft Office parity fixes (fidelity, localized
shortcuts, labels that differ from Office). New features wait until after 1.0. For a feature,
open an issue first so we can agree on it before you write code.

## One change per pull request

- Base your branch on the current `main` and keep it up to date.
- One fix or one feature per pull request, with a title that says what changes for the user.
- Link the issue it fixes (`Fixes #123`).
- Keep unrelated formatting, renames and refactoring out of the diff.
- Do not commit generated files, build output, binaries or private documents.
- Write code comments, commit messages and documentation in English.

## Tests

- Add or update a test that fails without your change and passes with it.
- Run the desktop suite from `desktop/`: `node --test ../tests/desktop/*.test.cjs`
  (Node.js 22).
- Say in the pull request what you tested and on which system (Windows, macOS, Linux).

## Sign-off (DCO)

Every commit must carry a `Signed-off-by:` line (`git commit -s`). It certifies the
[Developer Certificate of Origin](https://developercertificate.org/): you wrote the change or
have the right to submit it under the project license.

## License

ElixirOffice is licensed under the AGPLv3. By contributing, you agree that your contribution is
released under the same license.

## Security

Do not report vulnerabilities in public issues or pull requests. See [SECURITY.md](SECURITY.md).
