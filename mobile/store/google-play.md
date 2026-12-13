# Google Play Console draft — MedDrill

Package name: `com.meddrill.app` (confirm before creating the record)
App name: MedDrill
Category: Education
Tags: Medical, Study, Flashcards
Content rating: Everyone 10+ / Teen (educational medical content)
Ads: No
In-app purchases: No (checkout disabled)

## Listing

**Short description (80):**
Turn medical notes into lessons, flashcards, and question drills with an AI study tutor.

**Full description:**
MedDrill is a study workspace for medical and health-science learners.

Upload your own lecture notes, PDFs, or slides and turn them into structured lessons, flashcards, and practice questions. Drill weak areas, review with spaced repetition, and ask the AI tutor to explain concepts in simpler terms. Track streaks and progress, and challenge classmates to quiz battles.

BUILT FOR MEDICAL STUDY
• Turn PDF, DOCX, PPTX, XLSX, CSV, and TXT study material into lessons and cards
• A free, no-upload sample lesson for your first session
• Question-bank drills with explanations
• Spaced-repetition flashcards
• AI tutor for concept explanations and study help
• Progress, streaks, and leaderboards
• Quiz battles with friends
• Curated study notes

DESIGNED FOR FOCUS
• Dark, low-distraction interface
• Daily study reminder you can turn on or off
• Optional fingerprint / face unlock app lock
• Share results and study progress

IMPORTANT
MedDrill is an educational study aid. It is not a medical device and does not provide diagnosis, treatment, or clinical advice. AI-generated content can be inaccurate; verify everything against trusted course material and your instructors. Do not upload patient records or identifiable health information.

## Data safety draft

**Does your app collect or share user data?** Yes — collected, not shared for advertising.
**Is all data encrypted in transit?** Yes.
**Can users request deletion?** Yes — in-app (Profile → Delete account) and at
`https://med-x-ai-eight.vercel.app/account-deletion`.

| Data type | Collected | Shared | Purpose | Optional |
| --- | --- | --- | --- | --- |
| Email address | Yes | No | Account management, authentication | No |
| Name | Yes | No | Account/profile | No |
| User IDs | Yes | No | Account management, app functionality | No |
| Files and docs | Yes | No | App functionality (study processing) | No |
| Other user-generated content | Yes | No | App functionality | No |
| App interactions | Yes | No | Analytics/app functionality if enabled | Yes |
| Crash logs | Only if Sentry enabled | No | Diagnostics | Yes |
| Device or other IDs | No | — | — | — |
| Location | No | — | — | — |
| Contacts | No | — | — | — |
| Health data | No | — | — | — |
| Photos/videos | No | — | — | — |
| Financial info | No | — | — | — |
| Biometric data | No (device-local OS check) | No | App lock | Yes |

Data is linked to the user's account. No data is used for tracking or advertising.

## Permissions declaration

- `INTERNET` — load the hosted MedDrill service and sync study data.
- `POST_NOTIFICATIONS` — optional local daily study reminder. Declared as a one-off local
  notification, not push. The app requests it only when the user enables the reminder.
- `VIBRATE` — haptic feedback on answers and completions.
- No location, camera, microphone, contacts, SMS, or broad storage permissions.

## Account deletion

In-app: Profile → Delete account → type DELETE. Deletes the account, uploads, lessons, flashcards,
question history, battles, and progress. Public instructions:
`https://med-x-ai-eight.vercel.app/account-deletion`

Provide that URL in the Play Console data-deletion field.

## Reviewer path

No upload is required. On the last onboarding step choose **Try the sample lesson first**, or open
Dashboard and tap **Start sample lesson**. The original MedDrill sample pack (CC BY 4.0) seeds an
8-question lesson, 10 flashcards, and 8 QBank questions. It is also always available from the
Learn tab. Rights record: `sample-pack-rights.md`.

## Release

- Build: `cd android && ./gradlew bundleRelease` → `app/build/outputs/bundle/release/app-release.aab`
- Target SDK 36, min SDK 24
- Use Play App Signing; keep the upload keystore backed up
- Complete the content rating questionnaire, data safety form, and closed testing track before production

## Blockers before submission

- Google Play Console account
- Final package name confirmation (currently `com.meddrill.app`)
- Upload keystore (generate locally; never commit)
- A reviewer/demo account for the testing track (the sample pack means no content upload is
  needed)
- Support email configured
- Screenshots and feature graphic (see `screenshots.md`)
