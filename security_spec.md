# Security Specification & Data Invariants

## Core Data Invariants
1. **Identity Isolation**: A user can only create or read their own `users/{userId}` document (`uid == request.auth.uid`) and cannot self-assign `role == 'admin'` or mutate `accountStatus`.
2. **Credit Integrity**: Ordinary users cannot create, increment, or mutate `user_credits/{userId}` from the client SDK. Only verified administrators or authoritative backend operations can adjust credit balances.
3. **Generation Ownership & Terminal Locking**: `video_generations/{generationId}` and `generation_queue/{queueId}` belong strictly to `userId == request.auth.uid`. Once `status` reaches `'completed'` or `'failed'`, non-admins cannot revert or modify the record.
4. **Admin RBAC**: Access to `admin_users`, `ai_models`, `model_providers`, `system_settings`, and `generation_logs` mutations is strictly gated by `isAdmin()`, requiring `request.auth.token.email_verified == true` and either the bootstrapped owner email (`adhikarygamingyt@gmail.com`) or existence in `/admin_users/{uid}`.
5. **Path & Payload Bounds**: Every document ID matches `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), every string enforces explicit `.size()` bounds, and every timestamp validates `request.time`.

## The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Self-Admin Escalation (`users`)**: User creates `/users/u1` with `role: "admin"` -> DENIED by `incoming().role == 'user'`.
2. **Account Unban (`users`)**: Suspended user updates `/users/u1` setting `accountStatus: "active"` -> DENIED by `affectedKeys().hasOnly(...)` excluding `accountStatus`.
3. **PII Snooping (`users`)**: Authenticated User B calls `get` on `/users/userA` -> DENIED by `userId == request.auth.uid || isAdmin()`.
4. **Self-Credit Minting (`user_credits`)**: User A writes `{ balance: 999999 }` to `/user_credits/userA` -> DENIED by `allow write: if isAdmin()`.
5. **Shadow Field Injection (`users`)**: User A updates profile adding `isAdmin: true` -> DENIED by `affectedKeys().hasOnly(...)` + `keys().hasOnly(...)`.
6. **Spoofed Email Admin (`system_settings`)**: Unverified token (`email_verified: false`) with admin email attempts to write `/system_settings/global` -> DENIED by `request.auth.token.email_verified == true`.
7. **Orphan Generation Spoof (`video_generations`)**: User A creates generation with `userId: "userB"` -> DENIED by `incoming().userId == request.auth.uid`.
8. **Terminal State Tampering (`video_generations`)**: User A updates a `'completed'` generation back to `'queued'` -> DENIED by terminal state lock.
9. **Blanket List Scraping (`video_generations`)**: User A runs unbounded `list` query across another user's generations -> DENIED by `allow list: if isAdmin() || resource.data.userId == request.auth.uid`.
10. **ID Poisoning (`video_generations`)**: User writes doc ID containing 1.5KB junk or `/` characters -> DENIED by `isValidId(generationId)`.
11. **Backdated Timestamp (`contact_messages`)**: User creates contact message with `createdAt` in the past -> DENIED by `incoming().createdAt == request.time`.
12. **Model Catalog Hijack (`ai_models`)**: Standard user writes `{ status: "available" }` to `/ai_models/veo` -> DENIED by `allow write: if isAdmin()`.
