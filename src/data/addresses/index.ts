import type { CountryCode, RealAddress, AddressMode } from '../../types/identity';
import { COUNTRIES } from '../countries';
import { US_ADDRESSES } from './us';
import { GB_ADDRESSES } from './gb';
import { JP_ADDRESSES } from './jp';
import { CA_ADDRESSES } from './ca';
import { AU_ADDRESSES } from './au';
import { DE_ADDRESSES } from './de';
import { FR_ADDRESSES } from './fr';
import { HK_ADDRESSES } from './hk';
import { TW_ADDRESSES } from './tw';
import { SG_ADDRESSES } from './sg';
import { EXTENDED_ADDRESSES } from './extended';
import { STREET_DERIVATION_RULES, getDerivationRule, getDerivationCandidates, deriveStreetAddress, matchesState } from './schemes/derivationRules';
import { getResidentialAddress, getResidentialCandidates, RESIDENTIAL_ADDRESSES } from './schemes/residentialAddresses';
import osmApartments from './osmApartments.json';
import overtureResidential from './overtureResidential.json';
import { isSourcedAddress, getAddressSourceRuleSummary } from './sourceMeta';

type OsmApartment = Pick<RealAddress, 'street' | 'city' | 'state' | 'postcode' | 'lat' | 'lng' | 'postcodeStatus'> & {
  id: string;
  building?: string;
  countryCode?: CountryCode;
  stateFull?: string;
};

type OvertureSnapshotEntry = Pick<RealAddress, 'street' | 'city' | 'state' | 'postcode' | 'lat' | 'lng'> & {
  id: string;
  building: string;
  countryCode: CountryCode;
  dataset: string;
  license: string;
  release: string;
  stateFull?: string;
};

interface OsmRegionMeta {
  country: string;
  stateFull: string;
  isTaxFree: boolean;
  taxRate: string;
  timezone: string;
  timezoneCode: string;
}

const US_STATE_META: Record<string, Omit<OsmRegionMeta, 'country'>> = {
  DE: { stateFull: 'Delaware', isTaxFree: true, taxRate: '0.00% (No Sales Tax)', timezone: 'America/New_York (EST/EDT)', timezoneCode: 'EST' },
  OR: { stateFull: 'Oregon', isTaxFree: true, taxRate: '0.00% (No Sales Tax)', timezone: 'America/Los_Angeles (PST/PDT)', timezoneCode: 'PST' },
  NH: { stateFull: 'New Hampshire', isTaxFree: true, taxRate: '0.00% (No Sales Tax)', timezone: 'America/New_York (EST/EDT)', timezoneCode: 'EST' },
  MT: { stateFull: 'Montana', isTaxFree: true, taxRate: '0.00% (No Sales Tax)', timezone: 'America/Denver (MST/MDT)', timezoneCode: 'MST' },
  AK: { stateFull: 'Alaska', isTaxFree: true, taxRate: '0.00% (No Sales Tax)', timezone: 'America/Anchorage (AKST)', timezoneCode: 'AKST' },
  WA: { stateFull: 'Washington', isTaxFree: false, taxRate: '10.25%', timezone: 'America/Los_Angeles (PST/PDT)', timezoneCode: 'PST' },
  NY: { stateFull: 'New York', isTaxFree: false, taxRate: '8.875%', timezone: 'America/New_York (EST/EDT)', timezoneCode: 'EST' },
  IL: { stateFull: 'Illinois', isTaxFree: false, taxRate: '10.25%', timezone: 'America/Chicago (CST/CDT)', timezoneCode: 'CST' },
  CA: { stateFull: 'California', isTaxFree: false, taxRate: '8.625%', timezone: 'America/Los_Angeles (PST/PDT)', timezoneCode: 'PST' },
  TX: { stateFull: 'Texas', isTaxFree: false, taxRate: '8.25%', timezone: 'America/Chicago (CST/CDT)', timezoneCode: 'CST' }
};

const HK_DISTRICT_FULL: Record<string, string> = {
  CW: '中西區 (Central & Western)',
  WC: '灣仔區 (Wan Chai)',
  YTM: '油尖旺區 (Yau Tsim Mong)',
  KC: '九龍城區 (Kowloon City)',
  ST: '沙田區 (Sha Tin)',
  IS: '離島區 (Islands)',
  EA: '東區 (Eastern)',
  KT: '觀塘區 (Kwun Tong)'
};

const TW_CITY_FULL: Record<string, string> = {
  TPE: '台北市 (Taipei City)',
  NTP: '新北市 (New Taipei City)',
  TXG: '台中市 (Taichung City)',
  KHH: '高雄市 (Kaohsiung City)',
  HSZ: '新竹市 (Hsinchu City)',
  TYN: '桃園市 (Taoyuan City)',
  TNN: '台南市 (Tainan City)'
};

function resolveOsmMeta(a: OsmApartment): OsmRegionMeta & { countryCode: CountryCode } {
  const countryCode: CountryCode = a.countryCode || 'US';
  const countryInfo = COUNTRIES.find(c => c.code === countryCode);
  const country = countryCode === 'HK' ? 'Hong Kong' : countryCode === 'TW' ? 'Taiwan' : (countryInfo?.nameEn || 'United States');

  if (countryCode === 'US') {
    const meta = US_STATE_META[a.state] || {
      stateFull: a.stateFull || a.state,
      isTaxFree: false,
      taxRate: 'Standard Tax',
      timezone: 'America/New_York (EST/EDT)',
      timezoneCode: 'EST'
    };
    return { ...meta, country, countryCode };
  }

  if (countryCode === 'HK') {
    return {
      country,
      countryCode,
      stateFull: a.stateFull || HK_DISTRICT_FULL[a.state] || a.state,
      isTaxFree: true,
      taxRate: '0.00% (No Sales Tax)',
      timezone: 'Asia/Hong_Kong (HKT)',
      timezoneCode: 'HKT'
    };
  }

  if (countryCode === 'TW') {
    return {
      country,
      countryCode,
      stateFull: a.stateFull || TW_CITY_FULL[a.state] || a.state,
      isTaxFree: false,
      taxRate: '5.00% (營業稅)',
      timezone: 'Asia/Taipei (CST)',
      timezoneCode: 'CST'
    };
  }

const SOURCED_COUNTRY_META: Partial<Record<CountryCode, { taxRate: string; taxFreeRate?: string; timezone: string; timezoneCode: string }>> = {
  DE: { taxRate: '19.00% (MwSt.)', timezone: 'Europe/Berlin (CET/CEST)', timezoneCode: 'CET' },
  FR: { taxRate: '20.00% (TVA)', timezone: 'Europe/Paris (CET/CEST)', timezoneCode: 'CET' },
  ES: { taxRate: '21.00% (IVA)', timezone: 'Europe/Madrid (CET/CEST)', timezoneCode: 'CET' },
  NL: { taxRate: '21.00% (BTW)', timezone: 'Europe/Amsterdam (CET/CEST)', timezoneCode: 'CET' },
  LU: { taxRate: '17.00% (TVA)', taxFreeRate: 'Tax Favored Zone', timezone: 'Europe/Luxembourg (CET/CEST)', timezoneCode: 'CET' },
  NZ: { taxRate: '15.00% (GST)', timezone: 'Pacific/Auckland (NZST/NZDT)', timezoneCode: 'NZST' },
  PT: { taxRate: '23.00% (IVA)', timezone: 'Europe/Lisbon (WET/WEST)', timezoneCode: 'WET' },
  BE: { taxRate: '21.00% (VAT/BTW)', timezone: 'Europe/Brussels (CET/CEST)', timezoneCode: 'CET' },
  AT: { taxRate: '20.00% (USt.)', timezone: 'Europe/Vienna (CET/CEST)', timezoneCode: 'CET' },
  SE: { taxRate: '25.00% (Moms)', timezone: 'Europe/Stockholm (CET/CEST)', timezoneCode: 'CET' },
  FI: { taxRate: '25.50% (ALV)', timezone: 'Europe/Helsinki (EET/EEST)', timezoneCode: 'EET' },
  PL: { taxRate: '23.00% (VAT)', timezone: 'Europe/Warsaw (CET/CEST)', timezoneCode: 'CET' },
  HU: { taxRate: '27.00% (ÁFA)', timezone: 'Europe/Budapest (CET/CEST)', timezoneCode: 'CET' },
  CZ: { taxRate: '21.00% (DPH)', timezone: 'Europe/Prague (CET/CEST)', timezoneCode: 'CET' },
  SK: { taxRate: '23.00% (DPH)', timezone: 'Europe/Bratislava (CET/CEST)', timezoneCode: 'CET' },
  SI: { taxRate: '22.00% (DDV)', timezone: 'Europe/Ljubljana (CET/CEST)', timezoneCode: 'CET' },
  EE: { taxRate: '24.00% (KM)', timezone: 'Europe/Tallinn (EET/EEST)', timezoneCode: 'EET' },
  LV: { taxRate: '21.00% (PVN)', timezone: 'Europe/Riga (EET/EEST)', timezoneCode: 'EET' },
  LT: { taxRate: '21.00% (PVM)', timezone: 'Europe/Vilnius (EET/EEST)', timezoneCode: 'EET' },
  HR: { taxRate: '25.00% (PDV)', timezone: 'Europe/Zagreb (CET/CEST)', timezoneCode: 'CET' },
  RO: { taxRate: '21.00% (TVA)', timezone: 'Europe/Bucharest (EET/EEST)', timezoneCode: 'EET' },
  TR: { taxRate: '20.00% (KDV)', timezone: 'Europe/Istanbul (TRT, UTC+3)', timezoneCode: 'TRT' }
};

  const stInfo = countryInfo?.popularStates.find(s => s.code === a.state);
  const isTaxFree = Boolean(stInfo?.isTaxFree || countryInfo?.isTaxFreeZone);
  const meta = SOURCED_COUNTRY_META[countryCode];
  return {
    country,
    countryCode,
    stateFull: a.stateFull || stInfo?.nameEn || a.state,
    isTaxFree,
    taxRate: isTaxFree ? (meta?.taxFreeRate || '0.00% (No Sales Tax)') : (meta?.taxRate || 'Standard Tax'),
    timezone: meta?.timezone || 'UTC+0',
    timezoneCode: meta?.timezoneCode || 'UTC'
  };
}

export const OSM_APARTMENTS: RealAddress[] = (osmApartments as OsmApartment[]).map(a => {
  const meta = resolveOsmMeta(a);
  return {
    street: a.street,
    city: a.city,
    state: a.state,
    postcode: a.postcode,
    ...(a.postcodeStatus ? { postcodeStatus: a.postcodeStatus } : {}),
    lat: a.lat,
    lng: a.lng,
    stateFull: meta.stateFull,
    country: meta.country,
    countryCode: meta.countryCode,
    isTaxFree: meta.isTaxFree,
    taxRate: meta.taxRate,
    timezone: meta.timezone,
    timezoneCode: meta.timezoneCode,
    source: 'OpenStreetMap',
    sourceId: a.id,
    sourceBuildingType: a.building || 'apartments'
  };
});

export const OVERTURE_RESIDENTIAL: RealAddress[] = (overtureResidential as OvertureSnapshotEntry[]).map(a => {
  const meta = resolveOsmMeta(a);
  return {
    street: a.street,
    city: a.city,
    state: a.state,
    postcode: a.postcode,
    lat: a.lat,
    lng: a.lng,
    stateFull: meta.stateFull,
    country: meta.country,
    countryCode: meta.countryCode,
    isTaxFree: meta.isTaxFree,
    taxRate: meta.taxRate,
    timezone: meta.timezone,
    timezoneCode: meta.timezoneCode,
    source: 'OvertureMaps',
    sourceId: a.id,
    sourceBuildingType: a.building || 'residential',
    sourceDataset: a.dataset,
    sourceLicense: a.license,
    sourceRelease: a.release,
    sourceUrl: `https://stac.overturemaps.org/${a.release}/addresses/address/collection.json`
  };
});

export const SOURCED_ADDRESSES: RealAddress[] = [...OSM_APARTMENTS, ...OVERTURE_RESIDENTIAL];

function sourcedForCountry(code: CountryCode): RealAddress[] {
  return SOURCED_ADDRESSES.filter(a => a.countryCode === code);
}

function initResidentialSeedList(list: RealAddress[]): RealAddress[] {
  return list.map(addr => ({
    ...addr,
    buildingType: 'residential' as const
  }));
}

export const ADDRESS_MAP: Record<CountryCode, RealAddress[]> = {
  US: initResidentialSeedList([...US_ADDRESSES, ...sourcedForCountry('US')]),
  GB: initResidentialSeedList([...GB_ADDRESSES, ...sourcedForCountry('GB')]),
  JP: initResidentialSeedList([...JP_ADDRESSES, ...sourcedForCountry('JP')]),
  CA: initResidentialSeedList([...CA_ADDRESSES, ...sourcedForCountry('CA')]),
  AU: initResidentialSeedList([...AU_ADDRESSES, ...sourcedForCountry('AU')]),
  DE: initResidentialSeedList([...DE_ADDRESSES, ...sourcedForCountry('DE')]),
  FR: initResidentialSeedList([...FR_ADDRESSES, ...sourcedForCountry('FR')]),
  HK: initResidentialSeedList([...HK_ADDRESSES, ...sourcedForCountry('HK')]),
  TW: initResidentialSeedList([...TW_ADDRESSES, ...sourcedForCountry('TW')]),
  SG: initResidentialSeedList([...SG_ADDRESSES, ...sourcedForCountry('SG')]),
  KR: initResidentialSeedList([...(EXTENDED_ADDRESSES.KR || []), ...sourcedForCountry('KR')]),
  CH: initResidentialSeedList([...(EXTENDED_ADDRESSES.CH || []), ...sourcedForCountry('CH')]),
  LU: initResidentialSeedList([...(EXTENDED_ADDRESSES.LU || []), ...sourcedForCountry('LU')]),
  IE: initResidentialSeedList([...(EXTENDED_ADDRESSES.IE || []), ...sourcedForCountry('IE')]),
  IT: initResidentialSeedList([...(EXTENDED_ADDRESSES.IT || []), ...sourcedForCountry('IT')]),
  ES: initResidentialSeedList([...(EXTENDED_ADDRESSES.ES || []), ...sourcedForCountry('ES')]),
  NL: initResidentialSeedList([...(EXTENDED_ADDRESSES.NL || []), ...sourcedForCountry('NL')]),
  MY: initResidentialSeedList([...(EXTENDED_ADDRESSES.MY || []), ...sourcedForCountry('MY')]),
  TH: initResidentialSeedList([...(EXTENDED_ADDRESSES.TH || []), ...sourcedForCountry('TH')]),
  VN: initResidentialSeedList([...(EXTENDED_ADDRESSES.VN || []), ...sourcedForCountry('VN')]),
  PH: initResidentialSeedList([...(EXTENDED_ADDRESSES.PH || []), ...sourcedForCountry('PH')]),
  NZ: initResidentialSeedList(sourcedForCountry('NZ')),
  PT: initResidentialSeedList(sourcedForCountry('PT')),
  BE: initResidentialSeedList(sourcedForCountry('BE')),
  AT: initResidentialSeedList(sourcedForCountry('AT')),
  SE: initResidentialSeedList(sourcedForCountry('SE')),
  FI: initResidentialSeedList(sourcedForCountry('FI')),
  PL: initResidentialSeedList(sourcedForCountry('PL')),
  HU: initResidentialSeedList(sourcedForCountry('HU')),
  CZ: initResidentialSeedList(sourcedForCountry('CZ')),
  SK: initResidentialSeedList(sourcedForCountry('SK')),
  SI: initResidentialSeedList(sourcedForCountry('SI')),
  EE: initResidentialSeedList(sourcedForCountry('EE')),
  LV: initResidentialSeedList(sourcedForCountry('LV')),
  LT: initResidentialSeedList(sourcedForCountry('LT')),
  HR: initResidentialSeedList(sourcedForCountry('HR')),
  RO: initResidentialSeedList(sourcedForCountry('RO')),
  TR: initResidentialSeedList(sourcedForCountry('TR'))
};

export function getAddressCoverageStats() {
  const sourcedByCountry = new Map<CountryCode, number>();
  const sourcedRegions = new Set<string>();
  for (const a of SOURCED_ADDRESSES) {
    sourcedByCountry.set(a.countryCode, (sourcedByCountry.get(a.countryCode) || 0) + 1);
    sourcedRegions.add(`${a.countryCode}:${a.state}`);
  }
  const landmarkCount = Object.values(ADDRESS_MAP).reduce((sum, list) => sum + list.length, 0);
  const landmarkCountriesCount = COUNTRIES.filter(c => (ADDRESS_MAP[c.code] || []).length > 0).length;
  const derivationCountriesCount = new Set(STREET_DERIVATION_RULES.map(r => r.countryCode)).size;
  const residentialCountriesCount = new Set(RESIDENTIAL_ADDRESSES.map(a => a.countryCode)).size;
  const derivationCapacity = STREET_DERIVATION_RULES.reduce((sum, r) => sum + Math.abs(r.maxNumber - r.minNumber) + 1, 0);
  return {
    sourcedCount: SOURCED_ADDRESSES.length,
    osmCount: OSM_APARTMENTS.length,
    overtureCount: OVERTURE_RESIDENTIAL.length,
    sourcedCountries: [...sourcedByCountry.keys()],
    sourcedCountriesCount: sourcedByCountry.size,
    sourcedCountryCounts: Object.fromEntries(sourcedByCountry),
    sourcedRegionCount: sourcedRegions.size,
    landmarkCount,
    landmarkCountriesCount,
    derivationRulesCount: STREET_DERIVATION_RULES.length,
    derivationCountriesCount,
    derivationCapacity,
    residentialCount: RESIDENTIAL_ADDRESSES.length,
    residentialCountriesCount,
    totalCountries: COUNTRIES.length
  };
}

function enrichLandmarkAddress(raw: RealAddress): RealAddress {
  const fromSourced = isSourcedAddress(raw);
  const isOverture = raw.source === 'OvertureMaps';
  return {
    ...raw,
    addressMode: 'landmark',
    buildingType: 'residential',
    derivationMeta: {
      mode: 'landmark',
      modeLabelZh: isOverture ? '方案C·Overture 住宅建筑门牌' : fromSourced ? '方案C·OSM 住宅建筑门牌' : '方案C·都会公寓',
      modeLabelEn: isOverture ? 'Scheme C (Overture Residential Building)' : fromSourced ? 'Scheme C (OSM Residential Building)' : 'Scheme C (Residential Condos)',
      ruleSummary: fromSourced ? getAddressSourceRuleSummary(raw, 'zh') : '已有公寓地址样本，未验证住户或 AVS',
      ruleSummaryEn: fromSourced ? getAddressSourceRuleSummary(raw, 'en') : undefined,
      interpolated: false,
      buildingType: 'residential',
      avsTier: fromSourced ? 'Residential Building (AVS unverified)' : 'Residential Condominium / Apartment'
    }
  };
}

export const ADDRESS_MODE_PRIORITY: readonly AddressMode[] = ['landmark', 'sourced', 'residential', 'derivation'];

export function getSourcedCandidates(
  countryCode: CountryCode,
  stateCode?: string,
  city?: string,
  isTaxFreeOnly?: boolean
): RealAddress[] {
  let candidates = SOURCED_ADDRESSES.filter(a => a.countryCode === countryCode &&
    (!stateCode || matchesState(a.state, a.stateFull, stateCode)) &&
    (!city || a.city.toLowerCase() === city.trim().toLowerCase()));
  if (isTaxFreeOnly) {
    candidates = candidates.filter(a => a.isTaxFree);
  }
  return candidates;
}

export function getLandmarkCandidates(
  countryCode: CountryCode,
  stateCode?: string,
  isTaxFreeOnly?: boolean
): RealAddress[] {
  let candidates = ADDRESS_MAP[countryCode] || [];
  if (stateCode) {
    candidates = candidates.filter(a => matchesState(a.state, a.stateFull, stateCode));
  }
  if (isTaxFreeOnly) {
    candidates = candidates.filter(a => a.isTaxFree);
  }
  return candidates;
}

export function getAvailableAddressModes(
  countryCode: CountryCode,
  stateCode?: string,
  isTaxFreeOnly?: boolean
): Record<AddressMode, boolean> {
  return {
    landmark: getLandmarkCandidates(countryCode, stateCode, isTaxFreeOnly).length > 0,
    sourced: getSourcedCandidates(countryCode, stateCode, undefined, isTaxFreeOnly).length > 0,
    derivation: getDerivationCandidates(countryCode, stateCode, isTaxFreeOnly).length > 0,
    residential: getResidentialCandidates(countryCode, stateCode, isTaxFreeOnly).length > 0
  };
}

export function resolveCompatibleAddressMode(
  requestedMode: AddressMode,
  countryCode: CountryCode,
  stateCode?: string,
  isTaxFreeOnly?: boolean
): {
  availability: Record<AddressMode, boolean>;
  availableModes: AddressMode[];
  effectiveMode: AddressMode | null;
  switched: boolean;
} {
  const availability = getAvailableAddressModes(countryCode, stateCode, isTaxFreeOnly);
  const availableModes = ADDRESS_MODE_PRIORITY.filter(mode => availability[mode]);
  if (availability[requestedMode]) {
    return { availability, availableModes, effectiveMode: requestedMode, switched: false };
  }
  const effectiveMode = availableModes[0] ?? null;
  return {
    availability,
    availableModes,
    effectiveMode,
    switched: effectiveMode !== null
  };
}

export function getSourcedAddress(
  countryCode: CountryCode,
  stateCode?: string,
  city?: string,
  isTaxFreeOnly?: boolean
): RealAddress {
  const candidates = getSourcedCandidates(countryCode, stateCode, city, isTaxFreeOnly);
  if (candidates.length === 0) {
    throw new Error(`No sourced address for ${countryCode}${stateCode ? `/${stateCode}` : ''}${city ? `/${city}` : ''}${isTaxFreeOnly ? ' in a tax-free region' : ''}`);
  }
  const raw = candidates[Math.floor(Math.random() * candidates.length)];
  const isOverture = raw.source === 'OvertureMaps';
  return {
    ...raw,
    addressMode: 'sourced',
    buildingType: 'residential',
    derivationMeta: {
      mode: 'sourced',
      modeLabelZh: isOverture ? 'Overture Maps 可核对建筑门牌' : 'OpenStreetMap 可核对建筑门牌',
      modeLabelEn: isOverture ? 'Overture Maps Sourced Building Address' : 'OpenStreetMap Sourced Building Address',
      ruleSummary: getAddressSourceRuleSummary(raw, 'zh'),
      ruleSummaryEn: getAddressSourceRuleSummary(raw, 'en'),
      interpolated: false,
      buildingType: 'residential',
      avsTier: 'Residential Building (AVS unverified)'
    }
  };
}

export function getRandomAddress(
  countryCode: CountryCode,
  stateCode?: string,
  isTaxFreeOnly?: boolean,
  mode: AddressMode = 'residential'
): RealAddress {
  if (mode === 'sourced') {
    return getSourcedAddress(countryCode, stateCode, undefined, isTaxFreeOnly);
  }

  // Mode 2: 方案A (真实街道门牌合法区间衍生)
  if (mode === 'derivation') {
    const rule = getDerivationRule(countryCode, stateCode, isTaxFreeOnly);
    if (rule) {
      return deriveStreetAddress(rule);
    }
    throw new Error(`No matching address for ${countryCode}${stateCode ? `/${stateCode}` : ''} in ${mode} mode`);
  }

  // Mode 3: 方案B (全球真实住宅/居民独栋地址库)
  if (mode === 'residential') {
    const resAddr = getResidentialAddress(countryCode, stateCode, isTaxFreeOnly);
    if (resAddr) {
      return resAddr;
    }
    throw new Error(`No matching address for ${countryCode}${stateCode ? `/${stateCode}` : ''} in ${mode} mode`);
  }

  // Mode 1: 方案C (建筑地址样本)
  const candidates = getLandmarkCandidates(countryCode, stateCode, isTaxFreeOnly);

  if (candidates.length === 0) {
    throw new Error(`No matching address for ${countryCode}${stateCode ? `/${stateCode}` : ''} in ${mode} mode`);
  }

  const index = Math.floor(Math.random() * candidates.length);
  return enrichLandmarkAddress(candidates[index]);
}
