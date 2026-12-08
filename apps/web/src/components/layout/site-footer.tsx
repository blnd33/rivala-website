import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import type { PublicSettingsDto } from '@rivala/shared';
import { Logo } from '@/components/brand/logo';
import { cn } from '@/lib/cn';
import type { NavItem } from '@/lib/site';

export async function SiteFooter({ settings, items }: { settings: PublicSettingsDto; items: NavItem[] }) {
  const t = await getTranslations();
  const year = new Date().getFullYear();
  const heading = 'mb-4 text-xs font-bold uppercase tracking-[0.16em] text-muted';
  const link = 'text-sm text-fg/80 transition-colors hover:text-fg';
  return (
    <footer className="border-t border-line bg-surface-sunken pb-24 pt-14 md:pb-10">
      <div className="wrap grid gap-10 md:grid-cols-12">
        <div className="md:col-span-5">
          <Logo name={settings.branding.name} />
          <p className="mt-4 font-display text-xl font-bold uppercase tracking-tight text-fg">{t('footer.tagline')}</p>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted">{t('footer.about')}</p>
        </div>
        <div className="md:col-span-2">
          <p className={heading}>{t('footer.platform')}</p>
          <ul className="space-y-2.5">
            {items.map((item) => (
              <li key={item.key}>
                <Link href={item.href} className={link}>
                  {t(`nav.${item.key}`)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="md:col-span-2">
          <p className={heading}>{t('footer.company')}</p>
          <ul className="space-y-2.5">
            <li>
              <Link href="/register" className={link}>
                {t('nav.join')}
              </Link>
            </li>
            <li>
              <Link href="/login" className={link}>
                {t('nav.signIn')}
              </Link>
            </li>
          </ul>
        </div>
        <div className="md:col-span-3">
          {settings.contact.email || settings.contact.phone || settings.contact.address ? (
            <p className={heading}>{t('footer.contact')}</p>
          ) : null}
          <ul className="space-y-2.5 text-sm text-fg/80">
            {settings.contact.email ? (
              <li>
                <a href={`mailto:${settings.contact.email}`} className={link}>
                  {settings.contact.email}
                </a>
              </li>
            ) : null}
            {settings.contact.phone ? (
              <li dir="ltr" className="text-start rtl:text-end">
                <a href={`tel:${settings.contact.phone.replace(/\s/g, '')}`} className={link}>
                  {settings.contact.phone}
                </a>
              </li>
            ) : null}
            {settings.contact.address ? <li>{settings.contact.address}</li> : null}
          </ul>
          {settings.socials.length ? (
            <>
              <p className={cn(heading, (settings.contact.email || settings.contact.phone || settings.contact.address) && 'mt-6')}>
                {t('footer.follow')}
              </p>
              <ul className="flex flex-wrap gap-x-4 gap-y-2">
                {settings.socials.map((s) => (
                  <li key={s.platform}>
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className={`${link} capitalize`}>
                      {s.platform}
                    </a>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      </div>
      <div className="wrap mt-12 flex flex-col gap-2 border-t border-line pt-6 text-xs text-muted md:flex-row md:items-center md:justify-between">
        <p>
          © {year} {settings.branding.name}. {t('footer.rights')} {t('footer.builtBy')}.
        </p>
        <p>{t('footer.photoCredit')}</p>
      </div>
    </footer>
  );
}
