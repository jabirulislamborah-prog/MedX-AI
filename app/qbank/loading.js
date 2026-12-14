import PageSkeleton from '@/components/Skeleton'

export default function Loading() {
  return <PageSkeleton blocks={[48, 120, 56, 56, 56, 56]} label="Loading questions" />
}
