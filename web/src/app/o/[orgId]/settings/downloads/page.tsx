import { requireOrg } from "@/lib/v2/access";
import { installerUrl, loadLatestRelease } from "@/lib/v2/downloads";
import { DownloadsContent } from "@/components/downloads-content";

export default async function DownloadsPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  await requireOrg(orgId);
  const result = await loadLatestRelease();
  return <DownloadsContent result={result} url={installerUrl(process.env.NEXT_PUBLIC_INSTALLER_URL)} />;
}
