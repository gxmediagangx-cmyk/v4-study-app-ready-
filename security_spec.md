# Security Specification & Dirty Dozen Test Matrix

## 1. Firestore Data Invariants

1. **Strict Ownership & Email Verification**: Every document under `/users/{userId}/private/{docId}` (`profile`, `preferences`), `/users/{userId}/state/current`, `/users/{userId}/records/{recordId}`, `/users/{userId}/templates/{templateId}`, `/users/{userId}/schedule/{eventId}`, `/users/{userId}/mistakes/{mistakeId}`, `/users/{userId}/otherStuff/{itemId}`, and `/users/{userId}/stopwatchLogs/{logId}` belongs strictly to `userId`. Only an authenticated, email-verified user (`request.auth != null && request.auth.token.email_verified == true`) with `request.auth.uid == userId` and `incoming().ownerId == userId` may read or write.
2. **Path Variable Hardening**: All `{userId}`, `{docId}`, `{stateId}`, `{recordId}`, `{templateId}`, `{eventId}`, `{mistakeId}`, `{itemId}`, and `{logId}` path parameters must pass `isValidId()` (`^[a-zA-Z0-9_\-]+$`, length `1..128`), with `{docId}` restricted to `'profile'` or `'preferences'` and `{stateId}` restricted to `'current'`. All other document paths hit the global default-deny rule.
3. **Immutable Ownership & Server Timestamps**: `ownerId`, `createdAt`, `createdAtMs` (where present), and `archivedAt` can never be mutated after creation. Every `createdAt`, `updatedAt`, and `archivedAt` timestamp must match `request.time`.
4. **Bounded Arrays & Strict Schemas**:
   - **DailyState (`/state/current`)**: `dayLabel` (`1..64`), `dateKey` (`YYYY-MM-DD`), `dayNote` (`<= 1500` chars), fixed 5-key `prayers` boolean map (`fajr`, `dhuhr`, `asr`, `maghrib`, `isha`), `physicalActivity`/`reviewVideo` (`completed` bool + `note <= 200`), `socialConnections` (`talkedFiveFriends` with optional `count` int `0..50`, `calledFriend`), and `studyTasks` (`<= 50` items, `subtasks <= 20`, decimal `plannedMinutes`/`actualMinutes` `> 0 && <= 1440`, bounded dual-timer integer fields and `focusSplits <= 20`). Note: Firestore CEL lacks universal `.all()` loop quantifiers, so rules enforce list caps and validate leading elements while client and server sanitizers normalize every item.
   - **DailyRecord (`/records/{recordId}`)**: Enforces `studyCompleted <= studyTotal`, `prayersTotal == 5`, `overallScore` `0..150`, optional `friendsTalkedCount` int `0..50`, `dayNote <= 1500`, and `archivedAt == request.time`.
   - **StudyTemplate (`/templates/{templateId}`)**: `name` (`1..80`), `subject` (`1..48`), `steps` (`1..20`), and optional `stepPlannedMinutes` parallel list (`<= 1440`).
   - **WeeklyScheduleEvent (`/schedule/{eventId}`)**: `title` (`1..120`), `subject` (`1..48`), `recurrence` (`weekly` | `once`), `dayOfWeek` (`0..6`), 24-hour `HH:MM` times, `priority` (`high` | `medium` | `low`), `note <= 200`, and optional `overrides` map (`<= 60` entries, only allowed on `weekly` events).
   - **MistakeEntry (`/mistakes/{mistakeId}`)**: Enumerated `category`, `subject <= 48`, `mistake`/`lesson`/`avoidRepeat` (`<= 20000` chars with at least one non-empty), `createdAtMs <= updatedAtMs`, `resolved` bool.
   - **OtherStuffItem (`/otherStuff/{itemId}`)**: `title` (`1..200`), `description <= 2000`, `priority` (`none` | `high` | `medium` | `low`), `dateKey` (`YYYY-MM-DD`), 24-hour times, `fromCalendar` bool, `sourceCalendarEventId <= 64`, `createdAtMs <= updatedAtMs`.
   - **StopwatchLogEntry (`/stopwatchLogs/{logId}`)**: Enumerated `action` (`save-stop` | `finish-task` | `finish-subtask` | `split`), `dateKey` (`YYYY-MM-DD`), `recordedAtMs` int, `taskId` (`1..64`), `taskTitle` (`1..200`), `subject` (`1..48`), `subtaskTitle <= 200`, bounded `focusedSec <= elapsedSec <= 604800`, `splitSec <= 604800`, `loggedMinutes <= 28800`, `splits <= 20`, immutable after creation (`create`, `get`, `list`, `delete`).
   - **UserPreferences (`/private/preferences`)**: `selectedAvatarId <= 64`, enumerated `themeSurface`, and `nextFocus` (`dateKey`, `activeTaskId <= 64`, `dismissedTaskIds <= 50`).
5. **Bounded Client Queries**: All Firestore collection subscriptions apply explicit `.limit(...)` bounds matching domain limits (`records <= 500`, `templates <= 40`, `schedule <= 100`, `mistakes <= 250`, `otherStuff <= 120`, `stopwatchLogs <= 250`).

## 2. Codex Read-Only Bridge Security Invariants

1. **Strict Capability Separation**: Read tokens (`ruvo_ro_...`) may only access `GET /api/codex/read` and return `HTTP 401`/`403` on `/api/codex/snapshot` or `/api/codex/pair`. Write HTTP verbs (`POST`, `PUT`, `PATCH`, `DELETE`) on `/api/codex/read` permanently return `HTTP 405 Method Not Allowed`.
2. **Hashed Storage & Constant-Time Comparison**: Pairing tokens and sync secrets are hashed with SHA-256 on the server and compared using `crypto.timingSafeEqual`. Server responses set `Cache-Control: no-store`.
3. **Owner Binding & No Cross-User Leakage**: When paired by a signed-in Firebase user, the server verifies the Firebase ID token signature against Google's official public x509 certificates and binds the pairing to `ownerUid`, preventing anonymous callers from evicting authenticated users' pairings and keeping `RUVO_CODEX_READONLY_TOKEN` strictly isolated from user workspaces.
4. **Rate Limiting & Payload Caps**: Pairing, snapshot uploads, and reads enforce per-IP sliding-window rate limits (`429`) and snapshot payload size limits (`<= 2 MB`, `413`).

## 3. The "Dirty Dozen" Payloads (Must Return `PERMISSION_DENIED`)

1. **Unauthenticated Read/Write**: `request.auth == null` reading `/users/u1/state/current`.
2. **Unverified Email**: `request.auth.token.email_verified == false` writing `/users/u1/state/current`.
3. **Cross-User Read**: User `u2` reading `/users/u1/records/rec1` or `/users/u1/private/preferences`.
4. **Cross-User List**: User `u2` querying `/users/u1/records`, `/templates`, `/schedule`, `/mistakes`, or `/otherStuff`.
5. **Owner Spoofing**: User `u1` creating `/users/u1/state/current` with `ownerId: "u2"`.
6. **Shadow / Ghost Field Injection**: User `u1` adding `isAdmin: true` or `extraField: "hack"` to `DailyState`, `MistakeEntry`, `OtherStuffItem`, or `UserPreferences`.
7. **ID Poisoning**: User `u1` creating `/users/u1/records/bad$id..with..chars` or `/users/u1/private/secret`.
8. **Client Timestamp Forgery**: User `u1` setting `updatedAt` to a past timestamp instead of `request.time`.
9. **Prayer / Theme Tampering**: User `u1` omitting `isha` in `prayers` or writing an invalid `themeSurface` on `/users/u1/private/preferences`.
10. **Array Exhaustion**: User `u1` pushing 51 items into `studyTasks` (exceeds `<= 50` cap).
11. **String Exhaustion**: User `u1` submitting a 2,000-character `dayNote` (exceeds `<= 1500` limit).
12. **Immutable Field Mutation**: User `u1` updating `createdAt`, `ownerId`, or `createdAtMs` on `/users/u1/state/current` or `/users/u1/mistakes/{mistakeId}`.
