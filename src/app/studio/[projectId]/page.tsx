import { VideoStudioWorkspace } from '@/components/VideoStudioWorkspace';

export const dynamic = 'force-dynamic';

export default async function StudioProjectPage(props: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await props.params;
  return <VideoStudioWorkspace projectId={projectId} />;
}
