# Security Specification — WartaKlip Studio

## 1. Data Invariants
1. Every document across `/projects`, `/schedules`, `/factChecks`, and `/notifications` belongs strictly to a single verified Firebase Auth user (`ownerId == request.auth.uid`) with `request.auth.token.email_verified == true`.
2. Document IDs must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` characters.
3. No shadow fields are permitted: creates enforce `keys().hasAll(...) && keys().hasOnly(...)`; updates enforce action-specific `affectedKeys().hasOnly(...)` combined with `isValid[Entity](incoming())`.
4. Immutable ownership & creation timestamps: `ownerId` and `createdAt` can never change after creation; `createdAt == request.time` on create, `updatedAt == request.time` on update.
5. Terminal state lock: Once a `ScheduledPost` transitions to `status == 'published'` or `status == 'cancelled'`, no further updates are permitted.
6. Array guard: `tags` arrays are bounded to `size() <= 10` and if non-empty must have `tags[0] is string`.
7. List queries are strictly enforced server-side via `resource.data.ownerId == request.auth.uid` (no blanket `isSignedIn()` reads).

## 2. The Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/write** to `/projects/proj-1`
2. **Unverified email write** (`email_verified: false`) to `/projects/proj-1`
3. **Identity spoofing create** with `ownerId: "victim-uid"` while signed in as `"attacker-uid"`
4. **Shadow field injection** on `/projects/proj-1` adding `isAdmin: true`
5. **Document ID poisoning** creating `/projects/bad$id!with/invalidchars`
6. **Denial-of-wallet string overflow** sending a 5000-character `title` on `/projects/proj-1`
7. **Array overflow** sending 15 items in `tags` on `/projects/proj-1`
8. **Cross-user list scraping** attempting `list` on `/schedules` without filtering to own `ownerId`
9. **Immutable ownerId hijack** updating `ownerId` on an existing `/projects/proj-1`
10. **Client-forged timestamp** creating `/factChecks/fc-1` with a past timestamp instead of `request.time`
11. **Terminal state bypass** updating a `/schedules/sched-1` whose existing `status` is `'published'`
12. **Value poisoning** updating `/projects/proj-1` setting `accuracyScore: "invalid-string"` instead of a number
