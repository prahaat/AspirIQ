# Release Notes

User-facing notes for each release. Day-to-day changes are in [`CHANGELOG.md`](CHANGELOG.md).

## No production release yet

AspirIQ has not been released to users. The only distributed build is the **internal Android preview APK** (debug-signed, created on demand by the *Build Android preview APK* workflow and kept for seven days). It is for internal device testing only.

### Internal preview: what testers can try (as of 2026-12-11)

**Web preview** (run locally, see [`SETUP_GUIDE.md`](SETUP_GUIDE.md)):
- A short timed practice sample with single-choice, multi-correct, assertion-reason and numerical questions.
- Question palette, mark for review, bookmarks, a one-minute-per-question countdown with auto-submit.
- Results with subject and topic breakdowns, answers and explanations, retries of incorrect or skipped questions, and personal notes.

**Android preview APK:**
- Offline practice with two synthetic questions on an encrypted on-device database. Unreviewed questions appear only if you opt in.

### Known limitations

- All questions are synthetic examples, not reviewed NEET content.
- Results are unofficial. Web data clears on refresh; nothing is saved to an account.
- There are no accounts, sign-in or server-backed tests.
- Preview scoring rules (exact match for multi-correct, no numeric tolerance) are not exam policies.
- Mobile device encryption, backup behaviour and recovery have not been verified on devices.

## Template for future releases

```markdown
## vX.Y.Z — YYYY-MM-DD

### Highlights
### New
### Improved
### Fixed
### Known issues
### Upgrade / migration notes
```
