import { SettingsForms, type AllSettings, type HomepageOptions } from '@/components/admin/settings-forms';
import { Forbidden, PageHeader } from '@/components/admin/ui';
import { requireAdmin } from '@/lib/admin.server';
import { apiGet } from '@/lib/api.server';

export const metadata = { title: 'Settings' };

const JUMP = [
  ['branding', 'Branding'],
  ['homepage', 'Homepage'],
  ['contact', 'Contact'],
  ['socials', 'Social links'],
  ['seo', 'Search & sharing'],
  ['maintenance', 'Maintenance'],
  ['locales', 'Languages'],
  ['registration', 'Registration'],
  ['monetization', 'Monetization'],
] as const;

export default async function SettingsPage() {
  const { can } = await requireAdmin();
  if (!can('settings.write')) return <Forbidden />;
  const [settings, options] = await Promise.all([apiGet<AllSettings>('/admin/settings'), apiGet<HomepageOptions>('/admin/homepage-options')]);
  return (
    <>
      <PageHeader title="Settings" description="Platform-wide settings. Each card saves on its own and every save is recorded in the audit log." />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[12rem_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="hidden lg:block">
          <ul className="sticky top-24 space-y-0.5 text-sm">
            {JUMP.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="block rounded-md px-3 py-1.5 text-muted hover:bg-fg/5 hover:text-fg">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <SettingsForms initial={settings} options={options} />
      </div>
    </>
  );
}
