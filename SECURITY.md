# Security policy

These calculators produce clinical numbers (doses, thresholds, fluid rates), so a wrong or tampered result is a safety issue, not only a bug.

## Reporting a vulnerability

Please report privately through GitHub's "Report a vulnerability" button on the Security tab of this repository (private vulnerability reporting). Do not open a public issue for a security problem.

Include what you found, the steps or input that show it, and the calculator affected. You will get an acknowledgement within 3 business days and a plan within 10.

## What counts

- Code or data changes that could make any calculator return a wrong result.
- Script injection or anything that could run code on a user's device.
- Anything that sends values a user typed off their device. By design nothing should.
- Supply-chain issues in the test or build tooling.

## Supported versions

Only the latest commit on `main` is supported. Fixes ship as a new commit and a note in CHANGES.md.
