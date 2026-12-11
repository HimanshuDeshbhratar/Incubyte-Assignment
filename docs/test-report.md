# Test Report

## Commands run

```text
npm test
npm run typecheck
npm run build
```

## Result

All checks passed on the final local verification.

- Vitest: 3 test files, 10 tests passed.
- TypeScript: no type errors.
- Vite production build: completed successfully.

## Coverage by behaviour

- Registration, duplicate-email handling, credential validation, and JWT login.
- Root API health response and administrator-only mutations.
- Event creation, duplicate event-code rejection, search, update, additional seats, and deletion of unbooked events.
- Capacity handling, positive whole-number ticket validation, no booking for past events, total-price snapshotting, booking visibility, owner-only cancellation, no double cancellation, and seat restoration.

Run the commands above again immediately before submission and replace this report if any result differs.
