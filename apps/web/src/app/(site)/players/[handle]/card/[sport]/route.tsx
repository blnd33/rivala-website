import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import sharp from 'sharp';
import { getTranslations } from 'next-intl/server';
import { isLocale, type PlayerSportDetailDto, type PublicPlayerDto } from '@rivala/shared';
import { getSettings } from '@/lib/site';

const API = (process.env.API_INTERNAL_URL ?? 'http://localhost:4000') + '/api/v1';
const MEDIA_ORIGIN = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
const SIZE = { width: 1200, height: 630 };

// Display face for Latin text (OFL). The image renderer has no right-to-left layout, so
// Arabic-script text is drawn by sharp (Pango shapes and orders it) with Noto Kufi Arabic (OFL).
const display = readFile(join(process.cwd(), 'public/fonts/barlow-condensed-latin-800-normal.woff'));
const KUFI = join(process.cwd(), 'public/fonts/noto-kufi-arabic-arabic-700-normal.woff');
const ARABIC = /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/;

const escapeMarkup = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Text at a given pixel size. Latin stays live text in the display face; Arabic-script text is
 * rendered to a transparent PNG at twice the size, shrunk to fit `maxWidth` when it is long.
 */
async function text(value: string, size: number, color: string, maxWidth = 1000, upper = false) {
  if (!ARABIC.test(value)) {
    return <span style={{ fontSize: size, color, lineHeight: 1.05, textTransform: upper ? 'uppercase' : 'none' }}>{value}</span>;
  }
  const { data, info } = await sharp({
    text: { text: `<span foreground="${color}">${escapeMarkup(value)}</span>`, font: `Noto Kufi Arabic Bold ${Math.round(size * 0.78)}`, fontfile: KUFI, rgba: true, dpi: 144 },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  const scale = Math.min(0.5, maxWidth / info.width);
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`data:image/png;base64,${data.toString('base64')}`} width={Math.round(info.width * scale)} height={Math.round(info.height * scale)} alt="" />;
}

async function get<T>(path: string): Promise<T | null> {
  const res = await fetch(API + path, { headers: { accept: 'application/json' }, cache: 'no-store' }).catch(() => null);
  if (!res?.ok) return null;
  return ((await res.json()) as { data: T }).data;
}

/** The photo as a data URL, or null (then the card shows initials). Our own /media files are fetched from the API. */
async function photo(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const abs = url.startsWith('/') ? MEDIA_ORIGIN + url : url;
    const res = await fetch(abs, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') ?? 'image/jpeg';
    if (!/^image\/(png|jpeg|webp)/.test(type)) return null;
    let bytes = Buffer.from(await res.arrayBuffer());
    // The image renderer reads PNG and JPEG only; our uploads are stored as WebP.
    if (type.startsWith('image/webp')) bytes = await sharp(bytes).resize(320, 320, { fit: 'cover' }).png().toBuffer();
    return `data:${type.startsWith('image/webp') ? 'image/png' : type};base64,${bytes.toString('base64')}`;
  } catch {
    return null;
  }
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

/** 1200×630 share image for a player in one sport: photo, name, Rivala ID, global standing, record and city. */
export async function GET(req: Request, { params }: { params: Promise<{ handle: string; sport: string }> }) {
  const settings = await getSettings();
  if (!settings.flags['module.players']) return new Response('Not found', { status: 404 });
  const { handle, sport } = await params;
  const [player, detail] = await Promise.all([
    get<PublicPlayerDto>(`/players/${encodeURIComponent(handle)}`),
    get<PlayerSportDetailDto>(`/players/${encodeURIComponent(handle)}/sports/${encodeURIComponent(sport)}`),
  ]);
  if (!player || !detail) return new Response('Not found', { status: 404 });

  const wanted = new URL(req.url).searchParams.get('locale');
  const t = wanted && isLocale(wanted) ? await getTranslations({ locale: wanted, namespace: 'players.card' }) : await getTranslations('players.card');
  const avatar = await photo(player.avatarUrl);
  const global = detail.rankings.find((r) => r.scope === 'GLOBAL');
  const placed = global && !global.provisional && global.position !== null ? global.position : null;
  const podium = placed !== null && placed <= 3;
  const accent = podium ? '#d4af37' : '#e11d48';
  const city = player.city ? [player.city, player.country].filter(Boolean).join(', ') : null;
  const muted = '#9fb0b8';
  const [name, sportName, cityText, globalLabel, pointsLabel, recordLabel, provisional, season] = await Promise.all([
    text(player.fullName, 84, '#f4efe6', 640, true),
    text(detail.sport.name, 32, muted),
    city ? text(city, 30, muted) : null,
    text(t('global'), 26, muted),
    text(t('points'), 26, muted),
    text(t('record'), 26, muted),
    text(t('provisional'), 56, '#f4efe6'),
    text(detail.season?.name ?? '', 30, muted),
  ]);

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#0b1418', color: '#f4efe6', fontFamily: 'Display' }}>
        <div style={{ width: 18, height: '100%', background: accent, display: 'flex' }} />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '56px 64px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 34, letterSpacing: 6 }}>
            <span style={{ color: '#e11d48' }}>{settings.branding.name}</span>
            <div style={{ display: 'flex' }}>{season}</div>
          </div>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 56 }}>
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatar} width={260} height={260} style={{ borderRadius: 130, border: `8px solid ${accent}`, objectFit: 'cover' }} alt="" />
            ) : (
              <div
                style={{
                  width: 260,
                  height: 260,
                  borderRadius: 130,
                  border: `8px solid ${accent}`,
                  background: '#17262d',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 110,
                }}
              >
                {initials(player.fullName)}
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex' }}>{name}</div>
              <div style={{ marginTop: 14, fontSize: 32, color: muted, display: 'flex', alignItems: 'center', gap: 18 }}>
                <span>{player.rivalaId}</span>
                <span>·</span>
                {sportName}
              </div>
              {cityText ? <div style={{ marginTop: 8, display: 'flex' }}>{cityText}</div> : null}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 64, borderTop: '2px solid #22343c', paddingTop: 28 }}>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex' }}>{globalLabel}</div>
              {placed !== null ? <span style={{ fontSize: 96, lineHeight: 1, color: podium ? '#d4af37' : '#f4efe6' }}>{`#${placed}`}</span> : <div style={{ display: 'flex', marginTop: 8 }}>{provisional}</div>}
            </div>
            {global ? (
              <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 16 }}>
                <div style={{ display: 'flex' }}>{pointsLabel}</div>
                <span style={{ fontSize: 64, lineHeight: 1 }}>{String(Math.round(global.points))}</span>
              </div>
            ) : null}
            {global ? (
              <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 16 }}>
                <div style={{ display: 'flex' }}>{recordLabel}</div>
                <span style={{ fontSize: 64, lineHeight: 1 }}>{`${global.wins}-${global.draws}-${global.losses}`}</span>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    ),
    {
      ...SIZE,
      fonts: [{ name: 'Display', data: await display, weight: 800, style: 'normal' }],
      headers: { 'cache-control': 'public, max-age=300, s-maxage=300' },
    },
  );
}
