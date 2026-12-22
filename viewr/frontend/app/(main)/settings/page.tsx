import { getConfiguredPipedUrl } from '@/lib/app-config'
import { SettingsForm } from '@/components/settings/SettingsForm'

export const revalidate = 0

export default async function SettingsPage() {
  const pipedUrl = await getConfiguredPipedUrl()
  return (
    <div className="px-4 py-8 sm:px-8">
      <SettingsForm initialPipedUrl={pipedUrl ?? ''} />
    </div>
  )
}
