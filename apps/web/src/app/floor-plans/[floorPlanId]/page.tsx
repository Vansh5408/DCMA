import { FloorPlanEditorView } from '@/features/floor-plans/components/FloorPlanEditorView';

export default async function FloorPlanEditorPage({
  params,
}: {
  params: Promise<{ floorPlanId: string }>;
}) {
  const { floorPlanId } = await params;
  return <FloorPlanEditorView floorPlanId={floorPlanId} />;
}
