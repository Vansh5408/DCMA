import { EditSiteView } from '@/features/facilities/components/EditSiteView';

export default async function EditSitePage({ params }: { params: Promise<{ siteId: string }> }) {
  const { siteId } = await params;
  return <EditSiteView siteId={siteId} />;
}
