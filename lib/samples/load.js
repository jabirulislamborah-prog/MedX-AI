// Load the learner's seeded sample pack for first-run surfaces. Returns null
// when no pack exists yet so callers can show the one-tap starter instead.
export async function loadSamplePack(supabase, userId) {
  if (!supabase || !userId) return null

  const { data, error } = await supabase
    .from('documents')
    .select('id,title,subject,source_type,status,generated_assets,lessons(id,title,is_completed,total_questions,xp_reward,lesson_order)')
    .eq('user_id', userId)
    .eq('source_type', 'sample')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error || !data) return null

  const lessons = [...(data.lessons || [])].sort(
    (a, b) => (a.lesson_order ?? 0) - (b.lesson_order ?? 0),
  )
  return { ...data, lessons }
}
