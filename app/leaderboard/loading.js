import PageSkeleton from '@/components/Skeleton'

export default function Loading() {
  return <PageSkeleton blocks={[48, 100, 360]} label="Loading the leaderboard" />
}
