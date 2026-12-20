import type { Environment, Flow } from '../../../contracts/browsing.js';
import { en } from '../../i18n/en.js';
import { ja } from '../../i18n/ja.js';
import { th } from '../../i18n/th.js';

const environmentTypes = [
  'Production',
  'Default',
  'Sandbox',
  'Trial',
  'Developer',
  'Teams',
] as const;
const geographies = {
  nam: 'NorthAmerica',
  northamerica: 'NorthAmerica',
  southamerica: 'SouthAmerica',
  uae: 'UnitedArabEmirates',
  unitedarabemirates: 'UnitedArabEmirates',
  unitedkingdom: 'UnitedKingdom',
  unitedstates: 'UnitedStates',
  japan: 'Japan',
  asia: 'Asia',
  europe: 'Europe',
  australia: 'Australia',
  canada: 'Canada',
  france: 'France',
  germany: 'Germany',
  india: 'India',
  switzerland: 'Switzerland',
  southafrica: 'SouthAfrica',
  southkorea: 'SouthKorea',
  norway: 'Norway',
  singapore: 'Singapore',
  sweden: 'Sweden',
  brazil: 'Brazil',
} as const;
const teamsAliases = [
  'microsoftteamspoweractions',
  'microsoftdataverseforteams',
  'dataverseforteams',
];
const catalogs = { ja, th, en };
type Geography = keyof typeof geographies;

function catalog(locale: string) {
  return locale === 'ja' || locale === 'th' ? catalogs[locale] : en;
}

function token(raw: string) {
  return raw
    .trim()
    .toLowerCase()
    .replaceAll(/[\s_-]+/g, '');
}

export function environmentType(raw: string, locale: string) {
  const normalized = token(raw);
  const key = teamsAliases.includes(normalized)
    ? 'Teams'
    : environmentTypes.find((type) => type.toLowerCase() === normalized);
  const message = key ? (`browse.environmentType.${key}` as const) : undefined;
  return {
    value: `type:${key ?? raw.trim()}`,
    label: message ? catalog(locale)[message] : raw.trim(),
    english: message ? en[message] : '',
    alias: key === 'Teams' ? 'Microsoft Dataverse for Teams' : '',
  };
}

export function environmentRegion(raw: string, locale: string) {
  const normalized = token(raw);
  const key = Object.hasOwn(geographies, normalized)
    ? geographies[normalized as Geography]
    : undefined;
  const message = key ? (`browse.geography.${key}` as const) : undefined;
  const expanded = raw
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replaceAll(/[_-]+/g, ' ');
  return {
    value: `region:${key ?? raw.trim()}`,
    label: message ? catalog(locale)[message] : expanded,
    english: message ? en[message] : '',
  };
}

export function environmentPresentation(environment: Environment, locale: string) {
  const type = environmentType(environment.type, locale);
  const region = environmentRegion(environment.geo ?? '', locale);
  return {
    type,
    region,
    searchText: [
      environment.name,
      environment.url,
      environment.type,
      type.label,
      type.english,
      type.alias,
      environment.geo,
      environment.azureRegion,
      region.label,
      region.english,
    ].join(' '),
  };
}

export function flowStatePresentation(flow: Flow, locale: string) {
  const key =
    flow.state === 'inactive' && flow.provider === 'dataverse'
      ? 'browse.suspended'
      : (`browse.${flow.state}` as const);
  return { label: catalog(locale)[key], english: en[key] };
}
