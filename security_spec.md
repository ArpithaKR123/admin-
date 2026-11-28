# NEXVIA Firestore Security Specification

## 1. Roles & Authentication
- **Unauthenticated / Anonymous**: Zero read or write access anywhere (`allow read, write: if false`).
- **Verified Admin (`isAdmin()`)**:
  - Must have `request.auth != null` and `request.auth.token.email_verified == true`.
  - Authorized either via `admins/{uid}` document existence OR bootstrapped super-admin email (`krarpitha812@gmail.com`).
  - Full read/write access across all operational fleet collections (`schoolConfig`, `buses`, `drivers`, `gpsDevices`, `routes`, `busStops`, `parents`, `students`, `trips`, `notifications`, `admins`) subject to schema validation.
- **Verified Parent (`isVerifiedUser()`)**:
  - Must have `request.auth != null` and `request.auth.token.email_verified == true`.
  - Strictly scoped to their own records and assigned transit entities:
    - `schoolConfig`: Read-only access to single-school campus settings.
    - `parents`: Read own parent profile (`resource.data.email == request.auth.token.email`), update only alert/contact preferences (`name`, `phone`, `inAppAlertsEnabled`, `pushAlertsEnabled`, `callConsent`, `updatedAt`).
    - `students`: Read-only access to own children (`resource.data.parentEmail == request.auth.token.email`).
    - `buses`, `drivers`, `routes`, `busStops`, `trips`: Read-only access ONLY when `request.auth.token.email in resource.data.authorizedParentEmails`.
    - `notifications`: Read own parent notifications (`audience == 'parent' && parentEmail == request.auth.token.email`), update only `read` and `updatedAt`.
    - `gpsDevices`: Strictly Admin-only (protects `pin` and `trackerLink` credentials).

## 2. Structural & Integrity Enforcement
1. Default deny catch-all `match /{document=**} { allow read, write: if false; }`.
2. Valid document ID regex `^[a-zA-Z0-9_-]{1,64}$` on all collection matches.
3. Strict field allowlists (`hasOnly` and `hasAll`) + type/bounds checks on every `create` and `update`.
4. Immutable `createdAt` (`createdAt == request.time` on create; `createdAt == resource.data.createdAt` on update) and server-side `updatedAt == request.time`.
5. Zero `JSON.stringify` blob fields (`drivers.history` is native `list` of maps; `trips.pickedUpStudentIds` is native `list` of numbers; `trips.startLocation` is native map or `null`).
