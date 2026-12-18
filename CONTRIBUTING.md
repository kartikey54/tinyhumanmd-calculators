# Contributing

Thank you for helping. Corrections to clinical logic are the most valuable contribution.

1. Open an issue first for any change to a formula, threshold or dose. Cite the guideline or source, with the edition and page or table.
2. Keep pull requests small: one calculator or one fix each.
3. Every logic change needs a test case that pins the expected value from the cited source. Run `npm test` before opening the pull request.
4. No new runtime dependencies, trackers or network calls. Everything must keep running in the browser with values staying on the user's device.
5. Security problems go through private reporting (see SECURITY.md), not public issues.

By contributing you agree your work is licensed under Apache-2.0, the licence of this repository.
