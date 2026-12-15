import { data } from 'react-router';
import { channelSeo, baseUrlFrom } from '../lib/seo.server';
import { loadChannelDetailData } from '../lib/ssrLoaders.server';
import { toMeta, CACHE_OK, CACHE_404 } from '../lib/seo';

export { default } from '../pages/ChannelDetail';

export async function loader({ params, request }: { params: any; request: Request }) {
  const base = baseUrlFrom(request);
  const { seo, status, data: channel } = await channelSeo(String(params.slug), base);
  const extra = channel ? await loadChannelDetailData(channel) : { owner: null, relatedChannels: [], videos: [], seeded: false };
  const effectiveSeo = status === 200 && (extra.videos?.length || 0) === 0
    ? { ...seo, robots: 'noindex, follow' }
    : seo;
  return data({ seo: effectiveSeo, channel, ...extra }, {
    status,
    headers: { 'Cache-Control': status === 200 ? CACHE_OK : CACHE_404 },
  });
}

export function meta({ data: d }: { data: any }) {
  return toMeta(d?.seo);
}

export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return { 'Cache-Control': loaderHeaders.get('Cache-Control') ?? CACHE_OK };
}
