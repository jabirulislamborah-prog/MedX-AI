import PageSkeleton from '@/components/Skeleton'

export default function Loading() {
  return <PageSkeleton blocks={[64, 96, 160, 140, 140]} label="Loading your dashboard" />
}
