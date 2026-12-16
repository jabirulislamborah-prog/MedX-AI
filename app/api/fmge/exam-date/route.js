import { resolveNextFmge } from '@/lib/fmge/exam-date-feed'
import { examCountdown } from '@/lib/fmge/exam-date'

// Public: the next FMGE date as MedDrill currently believes it, and whether the
// news feed behind it was reachable. Safe to cache briefly at the edge.
export async function GET() {
  const exam = await resolveNextFmge()
  return Response.json(
    { ...exam, countdown: examCountdown(exam) },
    { headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=21600' } },
  )
}
