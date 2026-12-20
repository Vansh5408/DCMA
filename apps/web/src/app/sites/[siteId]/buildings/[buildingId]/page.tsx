import { BuildingDetailView } from '@/features/facilities/components/BuildingDetailView';

export default async function BuildingDetailPage({
  params,
}: {
  params: Promise<{ siteId: string; buildingId: string }>;
}) {
  const { siteId, buildingId } = await params;
  return <BuildingDetailView siteId={siteId} buildingId={buildingId} />;
}
