import type { AddressSource, RealAddress } from '../../types/identity';

type SourceAddressFields = Pick<
  RealAddress,
  'source' | 'sourceId' | 'sourceDataset' | 'sourceLicense' | 'sourceRelease' | 'sourceUrl'
>;

export const OVERTURE_ATTRIBUTION_URL = 'https://docs.overturemaps.org/attribution/#addresses';

export function isSourcedAddress(address: Pick<RealAddress, 'source'> | undefined | null): boolean {
  return address?.source === 'OpenStreetMap' || address?.source === 'OvertureMaps';
}

export function isSourcedName(source: string | undefined): source is AddressSource {
  return source === 'OpenStreetMap' || source === 'OvertureMaps';
}

export function getAddressSourceUrl(address: SourceAddressFields | undefined | null): string | undefined {
  if (!address?.source) return undefined;
  if (address.source === 'OpenStreetMap') {
    return address.sourceId ? `https://www.openstreetmap.org/${address.sourceId}` : undefined;
  }
  if (address.source === 'OvertureMaps') {
    if (address.sourceUrl) return address.sourceUrl;
    if (address.sourceRelease) {
      return `https://stac.overturemaps.org/${address.sourceRelease}/addresses/address/collection.json`;
    }
    return OVERTURE_ATTRIBUTION_URL;
  }
  return undefined;
}

export function getOvertureLicenseTag(address: Pick<RealAddress, 'sourceDataset' | 'sourceLicense'>): string {
  const parts = [address.sourceDataset, address.sourceLicense].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'open-data';
}

export function getAddressSourceBadge(address: Pick<RealAddress, 'source'>, locale: 'zh' | 'en'): string {
  if (address.source === 'OvertureMaps') {
    return locale === 'zh' ? 'Overture 住宅建筑门牌' : 'Overture-sourced building';
  }
  return locale === 'zh' ? 'OSM 住宅建筑门牌' : 'OSM-sourced building';
}

export function getAddressSourceLinkLabel(address: Pick<RealAddress, 'source'>, locale: 'zh' | 'en'): string {
  if (address.source === 'OvertureMaps') {
    return locale === 'zh' ? '核对 Overture 来源 ↗' : 'View Overture source ↗';
  }
  return locale === 'zh' ? '核对 OSM 原始对象 ↗' : 'View OSM source ↗';
}

export function getAddressSourceRuleSummary(address: SourceAddressFields, locale: 'zh' | 'en'): string {
  if (address.source === 'OvertureMaps') {
    const tag = getOvertureLicenseTag(address);
    return locale === 'zh'
      ? `Overture Maps (${tag}) · 公开住宅建筑门牌，无房号或投递认证`
      : `Overture Maps (${tag}) · Public residential building, no verified unit or delivery`;
  }
  return locale === 'zh'
    ? '© OpenStreetMap contributors (ODbL) · 建筑门牌，无房号或投递认证'
    : '© OpenStreetMap contributors (ODbL) · Building address, no verified unit or delivery';
}

export function getAddressSourceCsvMode(address: Pick<RealAddress, 'source'>): string {
  return address.source === 'OvertureMaps' ? 'Overture-sourced building' : 'OSM-sourced building';
}

export function getAddressSourceCsvVerification(address: SourceAddressFields): string {
  if (address.source === 'OvertureMaps') {
    return `Residential Building (AVS unverified) Overture Maps Foundation (${getOvertureLicenseTag(address)})`;
  }
  return 'Residential Building (AVS unverified) © OpenStreetMap contributors (ODbL)';
}

export function getAddressSourceTextVerification(address: SourceAddressFields, locale: 'zh' | 'en'): string {
  if (address.source === 'OvertureMaps') {
    const tag = getOvertureLicenseTag(address);
    return locale === 'zh'
      ? `Overture 住宅建筑门牌 · AVS 未验证 (Overture Maps Foundation, ${tag})`
      : `Overture Residential Building · AVS Unverified (Overture Maps Foundation, ${tag})`;
  }
  return locale === 'zh'
    ? 'OSM 住宅建筑门牌 · AVS 未验证 (© OpenStreetMap contributors, ODbL)'
    : 'OSM Residential Building · AVS Unverified (© OpenStreetMap contributors, ODbL)';
}
