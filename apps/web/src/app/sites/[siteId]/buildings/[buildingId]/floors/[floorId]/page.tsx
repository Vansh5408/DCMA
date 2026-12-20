import { FloorDetailView } from '@/features/facilities/components/FloorDetailView';

export default async function FloorDetailPage({
  params,
}: {
  params: Promise<{ siteId: string; buildingId: string; floorId: string }>;
}) {
  const { siteId, buildingId, floorId } = await params;
  return <FloorDetailView siteId={siteId} buildingId={buildingId} floorId={floorId} />;
}
