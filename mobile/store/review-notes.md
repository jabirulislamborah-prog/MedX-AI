# Reviewer notes (shared)

Paste the relevant section into App Store Connect and Play Console. Never commit real credentials.

## Demo account

- Email: `<CREATE A DEDICATED REVIEW ACCOUNT>`
- Password: `<STORE ONLY — never commit>`
- No uploaded document is required. The dashboard offers a free, rights-cleared sample lesson
  that seeds a lesson, flashcards, and QBank questions in one tap.

Create the account through the normal signup flow and confirm the email. If email confirmation is
disabled for the demo account, note that in the review notes.

## What the app is

MedDrill is an education-only study app for medical and health-science learners. It is not a medical
device, does not diagnose or treat patients, and does not provide clinical decision support.
AI-generated study content may be inaccurate and is labelled as educational.

## Native functionality

- Native document picker for study uploads
- Share sheet for results and invites
- Haptics on answers/completions
- Local daily reminder (off by default; notification permission requested only when enabled)
- Optional Face ID / fingerprint / passcode app lock (off by default)
- Network status banner and branded offline/retry screen
- Android hardware back handling
- `meddrill://` URL scheme

## Sample pack (no upload)

A new account can experience the full study loop without preparing material. On the last
onboarding step choose **Try the sample lesson first**, or open Dashboard and tap **Start sample
lesson**. The pack is original MedDrill content under CC BY 4.0 and includes one 8-question
lesson, 10 flashcards, and 8 board-style QBank questions. The same pack is always available from
the **Learn** tab. See `sample-pack-rights.md` for the authorship and licence record.

## Paths to test

1. Sign in with the demo account.
2. Dashboard → **Start sample lesson** (no upload) → answer a question (haptic). Complete the
   lesson and use the links to its flashcards and QBank questions.
3. Qbank → complete a short drill → share results.
4. Flashcards → review a card.
5. Tutor → send a study question.
6. Upload → choose a PDF with the native picker (optional; the sample pack needs no upload).
7. Profile → enable daily reminder (permission prompt) → disable.
8. Profile → enable app lock → background/foreground the app → unlock.
9. Profile → Delete account is present; **do not complete deletion on the review account** unless
   you intend to remove it. A second disposable account can be used to test deletion.

## Account deletion

Profile → Delete account → type DELETE. This permanently removes the account and study data. Public
instructions: `https://med-x-ai-eight.vercel.app/account-deletion`.

## Purchases

Checkout is disabled; no purchases or subscriptions are offered in the app.

## Contact

Use the Support page in the app or the support email configured in Vercel
(`NEXT_PUBLIC_SUPPORT_EMAIL`). Configure that variable before submission; the page currently says a
support address will be shown once configured.

## Known review risk

Apple guideline 4.2 (minimum functionality): the app is a hosted web app in a native shell. The
native document picker, share sheet, haptics, reminders, biometric lock, offline handling, and deep
links are the differentiators. If rejected, the fallback is a bundled client-rendered app with token
authentication — a separate, larger project.
