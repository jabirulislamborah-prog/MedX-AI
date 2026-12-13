# App Store Connect draft — MedDrill

Bundle ID: `com.meddrill.app` (confirm before creating the record)
SKU: `meddrill-ios-001`
Primary language: English (U.S.)
Primary category: Education
Secondary category: Medical
Age rating: 12+ (medical/educational content; no graphic content)
Price: Free (no in-app purchases while checkout is disabled)

## Listing

**Name (30):** MedDrill

**Subtitle (30):** Medical study, drills & AI tutor

**Promotional text (170):**
Turn your notes into lessons, flashcards, and question drills. Study with an AI tutor, track your streak, and challenge classmates.

**Keywords (100):**
medical,study,flashcards,usmle,mbbs,nursing,questions,ai tutor,exam,revision,notes,quiz

**Description:**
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
• Optional Face ID / fingerprint app lock
• Share results and study progress

IMPORTANT
MedDrill is an educational study aid. It is not a medical device and does not provide diagnosis, treatment, or clinical advice. AI-generated content can be inaccurate; verify everything against trusted course material and your instructors. Do not upload patient records or identifiable health information.

**Support URL:** https://med-x-ai-eight.vercel.app/support
**Privacy URL:** https://med-x-ai-eight.vercel.app/privacy
**Account deletion URL:** https://med-x-ai-eight.vercel.app/account-deletion
**Marketing URL (optional):** https://med-x-ai-eight.vercel.app

## App Privacy answers

Data linked to the user, not used for tracking:

| Type | Collected | Purpose |
| --- | --- | --- |
| Contact info — email address | Yes | Account management, authentication |
| Contact info — name | Yes | Account/profile display |
| User content — uploaded files | Yes | App functionality (study material processing) |
| User content — other study content | Yes | App functionality |
| Identifiers — user ID | Yes | Account management, app functionality |
| Usage data — product interaction | Yes | App functionality, analytics if enabled |
| Diagnostics — crash data | Only if Sentry is enabled | App functionality |

Not collected: precise or coarse location, contacts, health/medical records, biometric identifiers,
advertising identifiers, browsing history, purchases, payment information, sensitive information.

- Tracking: **No**
- Biometrics: processed only by the device's operating system for the optional app lock; never
  transmitted to MedDrill.
- Notifications: local daily reminder only, scheduled on-device. No remote push.
- Encryption: HTTPS in transit; provider-managed encryption at rest.
- Account deletion: in-app, Profile → Delete account.

## Review notes

MedDrill is an education-only study app for adult learners. It does not diagnose or treat patients
and does not provide clinical decision support.

The app is a native shell around the hosted MedDrill web application. Native integrations include
the document picker, share sheet, haptics, status bar/splash, local notifications, biometric app
lock, network status, and Android back handling.

Reviewer demo account: **provide a dedicated account in App Store Connect** (do not commit
credentials). No upload is required: on the last onboarding step choose **Try the sample lesson
first**, or open Dashboard and tap **Start sample lesson**. The rights-cleared sample pack seeds
one 8-question lesson, 10 flashcards, and 8 board-style QBank questions into the account. The same
pack is always available from the Learn tab. See `sample-pack-rights.md`.

To test the optional features: Profile → App lock (Face ID/fingerprint) and Profile → Daily
reminder (notification permission). Both are off by default.

Account deletion: Profile → Delete account → type DELETE. Use the demo account only.

No purchases are offered. Pricing page checkout is disabled.

## Screenshots

See `screenshots.md`. Required at minimum:

- iPhone 6.9" (1320 × 2868 or 1290 × 2796)
- iPhone 6.5" (1284 × 2778 or 1242 × 2208)
- iPad 13" (2064 × 2752 or 2048 × 2732)
- Optional iPad 11"

## Export compliance

`ITSAppUsesNonExemptEncryption` is `false`. The app uses standard HTTPS and OS-provided cryptography
only.

## Blockers before submission

- Apple Developer Program membership and an App Store Connect app record
- A bundle ID on a domain you control (currently `com.meddrill.app` is an assumption)
- Xcode 26 on a Mac with enough free disk, or a cloud Mac
- Distribution certificate/provisioning profile
- A reviewer demo account
- Support email configured (`NEXT_PUBLIC_SUPPORT_EMAIL` in Vercel)
- Confirmation that guideline 4.2 (minimum functionality) risk is acceptable
