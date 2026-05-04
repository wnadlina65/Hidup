# Security Specification - Hidup Journal

## Data Invariants
1. A journal entry cannot exist without a valid `userId` that matches the authenticated user.
2. The `userId` field is immutable once set.
3. The `createdAt` field is immutable once set.
4. `updatedAt` must be updated on every modification.
5. All IDs must match `^[a-zA-Z0-9_\-]+$`.
6. String fields must have size limits to prevent abuse.

## The "Dirty Dozen" Payloads (Attacks)
Below are payloads that MUST be rejected by Firestore Security Rules.

1. **Identity Theft**: Creating an entry with someone else's `userId`.
   - `path: /entries/test1`, `data: { userId: "attacker_id", ... }` while authenticated as `user_id`.
2. **Shadow Field**: Adding `isVerified: true` to an entry to pretend to be an admin.
   - `path: /entries/test2`, `data: { title: "title", content: "content", date: "2024-01-01", userId: "my_id", isVerified: true, ... }`
3. **Immortality Modification**: Trying to change the `userId` of an existing entry.
   - `update: /entries/existing`, `data: { userId: "new_id" }`
4. **Time Travel**: Manually setting `createdAt` to the future.
   - `path: /entries/test4`, `data: { createdAt: "2099-01-01T00:00:00Z", ... }`
5. **ID Poisoning**: Using a 2KB string as a document ID.
   - `path: /entries/[long_id_here]`, `data: { ... }`
6. **Data Injection**: Content field with 2MB of text.
   - `path: /entries/test6`, `data: { content: "[2MB_STRING]" }`
7. **No Entry without Auth**: Creating an entry while unauthenticated.
   - `path: /entries/unauth`, `auth: null`
8. **Unauthorized Read**: Reading an entry belonging to another user.
   - `get: /entries/other_user_entry`, `auth: user_id`
9. **Blanket Query**: Querying all entries without a userId filter.
   - `list: /entries`, `query: (no filters)`
10. **Orphan Creation**: Creating an entry without required fields.
   - `path: /entries/test10`, `data: { title: "only title" }`
11. **Malicious Date**: Setting `date` to a non-string type (e.g., boolean).
   - `path: /entries/test11`, `data: { date: true, ... }`
12. **Status Skipping**: If we had a status field, trying to skip a state. (N/A for minimalist journal, but we enforce `updatedAt` server-side check).

## The Test Runner
A `firestore.rules.test.ts` will be implemented once the rules are drafted.
