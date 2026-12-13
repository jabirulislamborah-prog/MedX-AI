# Sample lesson pack — rights record and reviewer path

## Pack identity

| Field | Value |
| --- | --- |
| Title | Blood Pressure Regulation |
| Pack ID | `blood-pressure-regulation-v1` |
| Version | 1.0.0 |
| Published | 2026-11-21 |
| Author | MedDrill editorial team |
| Rights holder | MedDrill |
| Licence | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| In-app label | Original MedDrill content · CC BY 4.0 · Educational use only |

## Rights basis

- All lesson prose, questions, answer options, explanations, and flashcards were written for
  MedDrill for this pack.
- No third-party textbook, question bank, exam paper, figure, image, or table is reproduced.
- No patient data or identifiable health information is included.
- The content was checked against standard physiology teaching. It is educational material, not
  medical advice, diagnosis, or treatment.
- The same content is available to every learner at no cost. Seeding it does not call an AI
  provider, does not consume the upload or AI-document quota, and does not use the private
  documents storage bucket.

## What the learner receives

Tapping **Start sample lesson** copies the pack into that learner's own rows in the existing
schema:

- one `documents` row with `source_type = 'sample'`
- one `lessons` row with 8 questions
- 8 `flashcards` rows, due immediately
- 8 `qbank_questions` rows with explanations

The seed is idempotent per learner: a second tap returns the existing pack instead of creating
duplicates. Deleting the account deletes these rows through the existing cascade.

## Reviewer path (no upload)

1. Sign in with the reviewer account. A newly confirmed account also works.
2. On the last onboarding step choose **Try the sample lesson first**, or open **Dashboard** and
   tap **Start sample lesson**. No document upload is required.
3. Complete the 8-question lesson. The completion screen links to the sample flashcards and QBank.
4. Alternatively open **Learn** at any time; the sample pack panel is always present and links to
   the lesson, 10 flashcards, and 8 board-style questions.
5. The pack also appears under **My Uploads** as “Original MedDrill sample · CC BY 4.0”, where the
   usual asset buttons work unchanged.

## Review note

This pack exists so a reviewer can evaluate the complete study loop — lesson, spaced-repetition
flashcards, and graded QBank questions — without preparing study material. It is not a substitute
for a licensed question bank and is not presented as one.
