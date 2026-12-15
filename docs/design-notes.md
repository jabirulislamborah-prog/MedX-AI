# Where Duolingo and the real FMGE screen do it better

Written 2026-12-14. Duolingo points are from general knowledge of the product,
not a fresh audit. NBEMS points are only partly confirmed (see the end).

## Duolingo: drill feedback and streaks

| Duolingo does | MedDrill today | Worth doing |
|---|---|---|
| A full-width bottom sheet, green or red, with Continue under the thumb | Verdict and button sit below the options; long explanations push Continue off screen | Pin verdict and Continue to the bottom |
| Missed questions return at the end of the lesson | A wrong answer is recorded but not asked again in that session | Re-queue misses |
| Choose, then "Check" | One tap submits, so a mis-tap counts | Keep one tap for drills; the mock already allows changes |
| Week calendar and streak freeze on the streak screen | A number and milestone chips. The freeze flag exists in the database with no screen | Show the week, expose the freeze |
| Hearts matter and can be earned back | Hearts drop in the drill but block nothing and reset on retry | Make them mean something or remove them |
| Sound plus haptic | Vibration only, and none on iPhone browsers | Optional sound |

## NBEMS FMGE computer test: timer, mark for review, palette

| NBEMS does | `/fmge/mock` today | Worth doing |
|---|---|---|
| Two parts, sat separately | One paper with one clock | Add Part A and Part B |
| Time-bound sections inside a part; a closed section cannot be reopened | Free movement across the whole paper | Add section timers. This changes strategy the most |
| Palette tells apart not visited, not answered, answered, marked, answered and marked | Three states: untouched, answered, flagged | Five states plus a legend |
| "Mark for review and next" as one button | "Flag" toggles, then a separate Next | Combine them |
| Palette stays beside the question, with counts | Palette sits below the question, so phones must scroll to it | Collapsible drawer with counts |

## What is and is not confirmed

Time-bound sections come from a coaching provider's 2026 blueprint citing the
NBEMS bulletin
(https://www.doctutorials.com/wp-content/uploads/2026/10/FMGE_2026_Syllabus_and_Exam_Blueprint_DocTutorials-compressed.pdf).
The five palette states are the usual pattern in Indian computer-based tests and
were not confirmed for FMGE 2026. Check the NBEMS demo test
(https://natboard.edu.in) before building any of it.
