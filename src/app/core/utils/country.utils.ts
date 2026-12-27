const ISO_COUNTRY_CODE_RE = /^[A-Z]{2}$/;

const COUNTRY_NAME_TO_ISO: Record<string, string> = {
  uk: 'GB',
  'united kingdom': 'GB',
  'great britain': 'GB',
  英国: 'GB',
  france: 'FR',
  法国: 'FR',
  italy: 'IT',
  意大利: 'IT',
  japan: 'JP',
  日本: 'JP',
  china: 'CN',
  中国: 'CN',
  usa: 'US',
  'united states': 'US',
  us: 'US',
  美国: 'US',
  spain: 'ES',
  西班牙: 'ES',
  germany: 'DE',
  德国: 'DE',
  switzerland: 'CH',
  瑞士: 'CH',
  norway: 'NO',
  挪威: 'NO',
  iceland: 'IS',
  冰岛: 'IS',
  portugal: 'PT',
  葡萄牙: 'PT',
  greece: 'GR',
  希腊: 'GR',
  peru: 'PE',
  秘鲁: 'PE',
  australia: 'AU',
  澳大利亚: 'AU',
  canada: 'CA',
  加拿大: 'CA',
  'south korea': 'KR',
  korea: 'KR',
  韩国: 'KR',
  thailand: 'TH',
  泰国: 'TH',
  singapore: 'SG',
  新加坡: 'SG',
};

export function resolveCountryIsoCode(loc: {
  name: string;
  countryCode?: string;
  countryName?: string;
}): string | null {
  const direct = loc.countryCode?.trim().toUpperCase();
  if (direct && ISO_COUNTRY_CODE_RE.test(direct)) {
    return direct;
  }

  const countryName = loc.countryName?.trim().toLowerCase();
  if (countryName && COUNTRY_NAME_TO_ISO[countryName]) {
    return COUNTRY_NAME_TO_ISO[countryName];
  }

  const trailing = extractTrailingCountrySegment(loc.name)?.toLowerCase();
  if (trailing && COUNTRY_NAME_TO_ISO[trailing]) {
    return COUNTRY_NAME_TO_ISO[trailing];
  }

  return null;
}

export function extractTrailingCountrySegment(locationName: string): string | null {
  const parts = locationName
    .split(/[,，]/)
    .map(part => part.trim())
    .filter(Boolean);
  return parts.at(-1) ?? null;
}
