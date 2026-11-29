import assert from 'node:assert/strict';
import {
  getAddressCoverageStats,
  getRandomAddress,
  getSourcedAddress,
  OSM_APARTMENTS,
  OVERTURE_RESIDENTIAL,
  SOURCED_ADDRESSES
} from '../src/data/addresses';
import { isValidCountryPostcode } from '../src/data/addresses/postcodeRules';
import { ALLOWED_OVERTURE_LICENSES } from './overtureAddressSync';
import { HK_ADDRESSES } from '../src/data/addresses/hk';
import { TW_ADDRESSES } from '../src/data/addresses/tw';
import { JP_ADDRESSES } from '../src/data/addresses/jp';
import { FR_ADDRESSES } from '../src/data/addresses/fr';
import { generateIdentity, generateIdentityFromAddress } from '../src/services/identityGenerator';
import { buildCSVContent } from '../src/services/exportService';
import { formatTaxRate } from '../src/services/taxRateDisplay';
import type { CountryCode } from '../src/types/identity';
import metadata from '../src/data/addresses/metadata.json';

assert(OSM_APARTMENTS.length > 0, 'the sourced address pool must not be empty');
const detached = OSM_APARTMENTS.find(a => a.sourceBuildingType === 'detached');
assert(detached?.sourceId, 'a mapped detached home must have an OSM object link');
assert.equal(detached.addressMode, undefined);
const detachedIdentity = generateIdentityFromAddress(getSourcedAddress('US', 'OR', 'Portland'));
assert.equal(detachedIdentity.address.source, 'OpenStreetMap');
assert.equal(detachedIdentity.address.addressLine2, undefined);
const mappedHomeIdentity = generateIdentityFromAddress(detached);
assert.equal(mappedHomeIdentity.address.sourceBuildingType, 'detached');
assert.equal(mappedHomeIdentity.address.addressLine2, undefined, 'a mapped house does not invent a unit');
assert.match(buildCSVContent([mappedHomeIdentity]), /OSM-sourced building/);
assert(buildCSVContent([mappedHomeIdentity]).includes(`https://www.openstreetmap.org/${detached.sourceId}`));
assert.equal(OSM_APARTMENTS.length, new Set(OSM_APARTMENTS.map(a => a.sourceId)).size, 'OSM objects are unique');
for (let i = 0; i < 100; i++) {
  const identity = generateIdentity('US', { addressMode: 'sourced', state: 'DE' });
  assert.equal(identity.address.countryCode, 'US');
  assert.equal(identity.address.state, 'DE');
  assert.equal(identity.address.source, 'OpenStreetMap');
  assert.match(identity.address.sourceId || '', /^(node|way|relation)\/\d+$/);
  assert.equal(identity.address.addressLine2, undefined, 'a building address has no proven unit');
}
assert(OSM_APARTMENTS.length >= 337, `expected >= 337 OSM sourced records across 20 countries, got ${OSM_APARTMENTS.length}`);
assert.equal(OSM_APARTMENTS.length, metadata.stats.totalOsmBuildings, 'published OSM count matches the actual pool');
assert(OVERTURE_RESIDENTIAL.length >= 90, `expected >= 90 Overture sourced records, got ${OVERTURE_RESIDENTIAL.length}`);
assert.equal(OVERTURE_RESIDENTIAL.length, metadata.stats.totalOvertureBuildings, 'published Overture count matches the actual pool');
assert.equal(SOURCED_ADDRESSES.length, OSM_APARTMENTS.length + OVERTURE_RESIDENTIAL.length, 'combined sourced pool equals OSM + Overture');
assert.equal(SOURCED_ADDRESSES.length, metadata.stats.totalSourcedBuildings, 'published combined sourced count matches the actual pool');
const coverageStats = getAddressCoverageStats();
assert.equal(coverageStats.totalCountries, 38, 'global country catalog covers 38 countries');
assert.equal(coverageStats.derivationCountriesCount, 21, 'Scheme A derivation remains accurately reported as 21 countries');
assert.equal(coverageStats.residentialCountriesCount, 21, 'Scheme B residential remains accurately reported as 21 countries');
assert.equal(coverageStats.landmarkCountriesCount, 38, 'Scheme C landmarks cover all 38 countries');
assert.equal(coverageStats.sourcedCountriesCount, 25, 'OSM + Overture sourced pool covers 25 countries');

for (const prevNewCountry of ['NZ', 'PT', 'BE', 'AT', 'SE', 'FI', 'PL', 'HU'] as CountryCode[]) {
  const list = OSM_APARTMENTS.filter(a => a.countryCode === prevNewCountry);
  assert.equal(list.length, 8, `${prevNewCountry} retains 8 sourced OSM entries`);
  assert.equal(new Set(list.map(a => a.state)).size, 2, `${prevNewCountry} sourced entries cover 2 regions`);
  for (const addr of list) {
    assert(isValidCountryPostcode(prevNewCountry, addr.postcode, { source: 'OpenStreetMap', postcodeStatus: addr.postcodeStatus }),
      `${prevNewCountry} ${addr.sourceId} postcode "${addr.postcode}" satisfies country validation`);
    assert(addr.timezone && addr.timezone !== 'UTC+0', `${prevNewCountry} ${addr.sourceId} has local IANA timezone`);
  }
}
for (const expansionCountry of ['CZ', 'SK', 'SI', 'EE', 'LV', 'LT', 'HR', 'RO'] as CountryCode[]) {
  const list = OSM_APARTMENTS.filter(a => a.countryCode === expansionCountry);
  assert.equal(list.length, 10, `${expansionCountry} has 10 sourced OSM entries across 2 regions`);
  assert.equal(new Set(list.map(a => a.state)).size, 2, `${expansionCountry} sourced entries cover 2 regions`);
  for (const addr of list) {
    assert(addr.postcode.length > 0, `${expansionCountry} ${addr.sourceId} preserves non-empty original postcode`);
    assert(isValidCountryPostcode(expansionCountry, addr.postcode, { source: 'OpenStreetMap' }),
      `${expansionCountry} ${addr.sourceId} postcode "${addr.postcode}" satisfies country validation`);
    assert(addr.timezone && addr.timezone !== 'UTC+0', `${expansionCountry} ${addr.sourceId} has local IANA timezone`);
  }
}
assert.equal(
  OSM_APARTMENTS.find(a => a.sourceId === 'way/101164947')?.street,
  'Dobropolská 1247/26',
  'Czech dual house number preserves slash and street-before-number order'
);
assert.equal(
  OSM_APARTMENTS.find(a => a.sourceId === 'way/47702262')?.street,
  'Hviezdoslavova 61/4A',
  'Slovak dual house number with suffix letter stays intact'
);
assert.equal(
  OSM_APARTMENTS.find(a => a.sourceId === 'way/107667224')?.postcode,
  'LV-1001',
  'Latvian LV-prefix postcode is preserved'
);
assert.equal(OSM_APARTMENTS.find(a => a.countryCode === 'EE')?.taxRate, '24.00% (KM)', 'EE VAT 24% remains intact');
assert.equal(OSM_APARTMENTS.find(a => a.countryCode === 'RO')?.taxRate, '21.00% (TVA)', 'RO VAT 21% remains intact');

const trList = OSM_APARTMENTS.filter(a => a.countryCode === 'TR');
assert.equal(trList.length, 15, 'TR has 15 sourced OSM entries across 3 provinces');
assert.deepEqual([...new Set(trList.map(a => a.state))].sort(), ['06', '34', '35'], 'TR covers 06 Ankara, 34 İstanbul, 35 İzmir with leading zero kept');
for (const addr of trList) {
  assert(isValidCountryPostcode('TR', addr.postcode, { source: 'OpenStreetMap' }), `TR ${addr.sourceId} 5-digit postcode "${addr.postcode}"`);
  assert.equal(addr.timezone, 'Europe/Istanbul (TRT, UTC+3)');
  assert.equal(addr.taxRate, '20.00% (KDV)');
  assert.equal(addr.addressLine2, undefined);
}
assert.equal(OSM_APARTMENTS.find(a => a.sourceId === 'way/808018842')?.street, 'Zincirli Köşk Sokağı 3-5', 'TR hyphenated house number stays intact');
assert.equal(OSM_APARTMENTS.find(a => a.sourceId === 'way/222605994')?.street, 'Mehmet Rifat Börekçi Cd. 1/B', 'TR Ankara house number with slash letter stays intact');
assert.equal(
  OSM_APARTMENTS.filter(a => a.postcodeStatus === 'missing-original-tag').length,
  22,
  'all 22 verified missing-postcode OSM buildings preserve empty string with explicit evidence'
);
assert.equal(
  OSM_APARTMENTS.find(a => a.sourceId === 'way/135082963')?.postcode,
  '414 57',
  'Swedish postcode keeps original spacing'
);
assert.equal(
  OSM_APARTMENTS.find(a => a.sourceId === 'way/512528656')?.city,
  'Berchem',
  'Belgian Antwerpen-area building preserves original addr:city "Berchem"'
);
assert.equal(OSM_APARTMENTS.filter(a => a.countryCode === 'US').length, 137, 'US retains all 137 OSM records');
const hkSourced = OSM_APARTMENTS.filter(a => a.countryCode === 'HK');
assert.equal(hkSourced.length, 19, `HK sourced addresses retain 19 entries, got ${hkSourced.length}`);
assert(new Set(hkSourced.map(a => a.state)).size >= 3, 'HK sourced addresses cover >= 3 districts');
assert(hkSourced.every(a => a.postcode === ''), 'HK sourced addresses keep empty postcode');
const twSourced = OSM_APARTMENTS.filter(a => a.countryCode === 'TW');
assert.equal(twSourced.length, 22, `TW sourced addresses retain 22 entries, got ${twSourced.length}`);
assert(new Set(twSourced.map(a => a.state)).size >= 3, 'TW sourced addresses cover >= 3 cities');
assert(twSourced.every(a => /^\d{3}(\d{2,3})?$/.test(a.postcode)), 'TW sourced addresses have valid Taiwan postcodes');
assert(HK_ADDRESSES.every(a => a.timezone?.startsWith('Asia/Hong_Kong')), 'HK landmarks carry a usable IANA timezone');
assert(TW_ADDRESSES.every(a => a.timezone?.startsWith('Asia/Taipei')), 'TW landmarks carry a usable IANA timezone');
assert(JP_ADDRESSES.every(a => a.timezone?.startsWith('Asia/Tokyo')), 'JP landmarks carry a usable IANA timezone');
assert(FR_ADDRESSES.every(a => a.timezone?.startsWith('Europe/Paris')), 'FR landmarks carry a usable IANA timezone');

// Sourced tax-free filter must filter valid candidates before sampling (never random-fail on US when DE/OR/NH exist)
for (let i = 0; i < 100; i++) {
  const tfUs = generateIdentity('US', { addressMode: 'sourced', isTaxFreeOnly: true });
  assert.equal(tfUs.address.countryCode, 'US');
  assert.equal(tfUs.address.isTaxFree, true);
  assert(['DE', 'OR', 'NH', 'MT', 'AK'].includes(tfUs.address.state), `Unexpected non-tax-free US state ${tfUs.address.state}`);
  const hkId = generateIdentity('HK', { addressMode: 'sourced', isTaxFreeOnly: true });
  assert.equal(hkId.address.countryCode, 'HK');
  assert.equal(hkId.address.postcode, '');
  assert.equal(hkId.address.addressLine2, undefined);
}
assert.throws(() => getRandomAddress('TW', undefined, true, 'sourced'), /no sourced address/i);
assert.throws(() => getRandomAddress('US', 'WA', true, 'sourced'), /no sourced address/i);
assert.throws(() => getRandomAddress('US', 'WY', false, 'sourced'), /no sourced address/i);
assert.throws(() => getRandomAddress('GB', undefined, false, 'sourced'), /no sourced address/i);
for (const mode of ['derivation', 'residential', 'landmark'] as const) {
  assert.throws(
    () => getRandomAddress('CH', 'BE', true, mode),
    /no matching address/i,
    `CH/BE tax-free filtering is consistent in ${mode} mode`
  );
}
assert.equal(formatTaxRate('5.00% GST (No Provincial Sales Tax)', true, 'zh'), '5.00% GST (No Provincial Sales Tax)');
assert.equal(formatTaxRate('0.00% (No Sales Tax)', true, 'en'), '0.00% (No Sales Tax)');
assert.equal(formatTaxRate('Tax Favored Zone', true, 'en'), 'Tax Favored Zone');
assert.throws(() => getSourcedAddress('US', 'DE', 'Denver'), /no sourced address/i);
assert.equal(getSourcedAddress('US', 'Oregon', 'Portland').state, 'OR');
assert(OSM_APARTMENTS.every(a => !!a.sourceId && !!a.sourceBuildingType && Number.isFinite(a.lat) && Number.isFinite(a.lng)));
assert.throws(() => generateIdentity('US', { addressMode: 'sourced', state: 'MT' }), /no sourced address/i);

// Overture Maps first-party open-license residential pool checks
assert.equal(OVERTURE_RESIDENTIAL.length, new Set(OVERTURE_RESIDENTIAL.map(a => a.sourceId)).size, 'Overture GERS IDs are unique');
for (const addr of OVERTURE_RESIDENTIAL) {
  assert.equal(addr.source, 'OvertureMaps');
  assert(addr.sourceId && addr.sourceId.length >= 8, `Overture record has sourceId`);
  assert(addr.sourceLicense && ALLOWED_OVERTURE_LICENSES.has(addr.sourceLicense), `Overture ${addr.sourceId} uses verified open license (${addr.sourceLicense})`);
  assert.notEqual(addr.sourceLicense, 'LicenseRef-Proprietary', 'proprietary licenses are never published');
  assert(addr.sourceDataset && addr.sourceDataset.length > 0, `Overture ${addr.sourceId} preserves upstream dataset`);
  assert(addr.sourceUrl?.startsWith('https://stac.overturemaps.org/'), `Overture ${addr.sourceId} links to official STAC collection`);
  assert(isValidCountryPostcode(addr.countryCode, addr.postcode, { source: 'OvertureMaps' }),
    `Overture ${addr.countryCode} ${addr.sourceId} postcode "${addr.postcode}" satisfies country validation`);
  assert(addr.timezone && addr.timezone !== 'UTC+0', `Overture ${addr.countryCode} ${addr.sourceId} has local IANA timezone`);
  assert(Number.isFinite(addr.lat) && Number.isFinite(addr.lng));
}
for (const country of ['FR', 'DE', 'ES', 'NL', 'LU'] as CountryCode[]) {
  const id = generateIdentity(country, { addressMode: 'sourced' });
  assert.equal(id.address.countryCode, country);
  assert.equal(id.address.source, 'OvertureMaps');
  assert.equal(id.address.addressLine2, undefined, `Overture ${country} building does not invent a unit`);
  const csv = buildCSVContent([id]);
  assert(csv.includes('Overture-sourced building'), `CSV labels ${country} as Overture-sourced building`);
  assert(csv.includes('Overture Maps Foundation'), `CSV includes Overture Maps attribution`);
  assert(csv.includes('https://stac.overturemaps.org/'), `CSV includes Overture STAC collection URL`);
}
const luTaxFree = generateIdentity('LU', { addressMode: 'sourced', isTaxFreeOnly: true });
assert.equal(luTaxFree.address.countryCode, 'LU');
assert.equal(luTaxFree.address.state, 'LU-LU');
assert.equal(luTaxFree.address.isTaxFree, true);
assert.equal(luTaxFree.address.source, 'OvertureMaps');

const txSourced = generateIdentity('US', { addressMode: 'sourced', state: 'TX' });
assert.equal(txSourced.address.countryCode, 'US');
assert.equal(txSourced.address.state, 'TX');
assert.equal(txSourced.address.source, 'OvertureMaps');
assert.equal(txSourced.address.addressLine2, undefined);

console.log('Sourced addresses (OSM + Overture Maps) never fall back, enforce open licenses, and pass all assertions cleanly');
