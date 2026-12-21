import { getStudio, dataDir } from '@/lib/studio';
import { StudioShell } from '@/components/StudioShell';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const studio = await getStudio();
  const [credentials, stats] = await Promise.all([studio.listCredentials(), studio.stats()]);

  return (
    <StudioShell
      initialProviders={studio.listProviders()}
      initialModels={studio.listModels()}
      initialCredentials={credentials}
      initialStats={stats}
      dataDir={dataDir}
    />
  );
}
