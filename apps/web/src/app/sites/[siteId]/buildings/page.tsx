import { SiteBuildingsView } from '@/features/facilities/components/SiteBuildingsView';

export default async function SiteBuildingsPage({
  params,
}: {
  params: Promise<{ siteId: string }>;
}) {
  const { siteId } = await params;
  return <SiteBuildingsView siteId={siteId} />;
}
