import { RoomDetailView } from '@/features/facilities/components/RoomDetailView';

export default async function RoomDetailPage({
  params,
}: {
  params: Promise<{ siteId: string; roomId: string }>;
}) {
  const { siteId, roomId } = await params;
  return <RoomDetailView siteId={siteId} roomId={roomId} />;
}
