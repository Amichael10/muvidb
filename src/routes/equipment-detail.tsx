import { data } from 'react-router';
import { equipmentSeo, baseUrlFrom } from '../lib/seo.server';
import { loadEquipmentDetailData } from '../lib/ssrLoaders.server';
import { toMeta, CACHE_OK, CACHE_404 } from '../lib/seo';

export { default } from '../pages/marketplace/EquipmentDetail';

export async function loader({ params, request }: { params: any; request: Request }) {
  const base = baseUrlFrom(request);
  const slug = String(params.slug);
  const [{ seo, status }, equipment] = await Promise.all([
    equipmentSeo(slug, base),
    loadEquipmentDetailData(slug),
  ]);
  return data({ seo, equipment, seeded: Boolean(equipment) }, {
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
