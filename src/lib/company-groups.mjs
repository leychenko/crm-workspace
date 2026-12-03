/**
 * Small, curated groups shared by the CRM table, counters and Kanban.
 * Classify the sales direction, not a company's narrow original CSV niche.
 * No stored lead fields are rewritten.
 */
export const COMPANY_GROUPS = Object.freeze([
  { key: 'solar', label: 'Сонячна енергетика', short: 'Сонце' },
  { key: 'brokers', label: 'Митні брокери', short: 'Брокери' },
  { key: 'other', label: 'Інші компанії', short: 'Інші' },
]);
function safeObject(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try { const o = JSON.parse(value); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; }
    catch { return {}; }
  }
  return {};
}
function normalize(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/[’‘ʼ]/g, "'").replace(/[_\u2010-\u2015-]/g, ' ').replace(/\s+/g, ' ').trim();
}
export function rawCompanyType(lead) {
  const details = safeObject(lead?.details);
  const result = lead?.industry || details.company_type || details.business_type || details.industry || details.category || '';
  return String(result || '').replace(/\s+/g,' ').trim();
}
// Unicode boundaries are intentional: JS \b and \W do not treat Cyrillic as letters.
const solarCore = /соняч|сонеч|солнеч|solar|фотовольт|фотогальван|фотоелектр|фотоэлектр|photovolta|fotowolta|(?:^|[^\p{L}\p{N}])(?:сес|сэс|pv|фес|фэс)(?=$|[^\p{L}\p{N}])/iu;
const solarEquipment = /інвертор|инвертор|inverter|(?:^|[^\p{L}\p{N}])(?:bess|ess|mppt|ups|дбж|ибп|дбп|іпб|іbp|ibp|lifepo4|li\s?fe\s?po4|deye|victron|growatt|goodwe|solis|sofar|pylontech|sungrow|ecoflow|bluetti|must\s+energy)(?=$|[^\p{L}\p{N}])|(?:резервн|автономн|безперебійн|бесперебойн)[\p{L}\s-]{0,35}(?:живлен|питан|енерг|энерг|електропостач|электроснаб)|(?:накопич|накопител|зберіган|хранени)[\p{L}\s-]{0,30}(?:енерг|энерг|електр|электр)|(?:акумулятор|аккумулятор)[\p{L}\s-]{0,30}(?:систем|станц|енерг|энерг|живлен|питан)|(?:альтернативн|відновлюван|возобновляем)[\p{L}\s-]{0,22}(?:енерг|энерг)|(?:energy\s+storage|battery\s+storage|backup\s+power|uninterruptible\s+power|off\s+grid|hybrid\s+inverter|portable\s+power\s+station)|(?:портативн[\p{L}]*\s+зарядн[\p{L}]*\s+станці|портативн[\p{L}]*\s+зарядн[\p{L}]*\s+станци)/iu;
const broker = /митн(?:ий|і|ого|их|а|е|ими|ою)|митне|тамож|customs?|брокер|brokerag|(?:^|[^\p{L}\p{N}])broker(?=$|[^\p{L}\p{N}])|розмитнен|растамож/iu;
// Do not count ordinary automotive starter batteries or vehicle electronics as solar.
const automotive = /автозапчаст|авто\s*запчаст|автоаксессуар|автоаксесуар|автомобіл|автомобил|стартерн|(?:^|[^\p{L}\p{N}])(?:automotive|car\s+batter(?:y|ies))(?=$|[^\p{L}\p{N}])/iu;
// Confirmed direction from the user's CRM examples, including generic company names.
const knownSolar = /^(?:deye\s+solar\s+ukraine|must\s*ukraine|ntt\s+energy|atmosfera|атмосфера|solarity\s+ukraine|dolya\s+solar\s+energy)(?:\s+(?:llc|ltd|тов|тзов))?$/iu;
const solarImport = /solar|соняч|солнеч|фотовольт|photovolta|(?:backup\s+power|energy\s+storage)/iu;
const brokerImport = /митн|тамож|customs|(?:^|[^\p{L}\p{N}])brokers?(?=$|[^\p{L}\p{N}])|брокер/iu;
export function companyGroupKey(lead) {
  const details = safeObject(lead?.details);
  const industry = normalize(rawCompanyType(lead));
  const names = [lead?.company, lead?.name].filter(Boolean).map(normalize);
  const nameText = names.join(' ');
  const factualText = normalize([details.public_fact, details.description, lead?.description].filter(v => typeof v === 'string').join(' '));
  const importName = normalize(details.import_filename);
  // The source campaign is reliable when it names exactly one business direction.
  // A generic CRM/export filename or one mentioning both directions is not a signal.
  if (solarImport.test(importName) && !brokerImport.test(importName)) return 'solar';
  if (brokerImport.test(importName) && !solarImport.test(importName)) return 'brokers';
  if (names.some(name => knownSolar.test(name))) return 'solar';
  if (solarCore.test(industry)) return 'solar';
  if (broker.test(industry)) return 'brokers';
  if (solarCore.test(nameText)) return 'solar';
  if (broker.test(nameText)) return 'brokers';
  if (!automotive.test(industry) && (solarEquipment.test(industry) || solarEquipment.test(nameText))) return 'solar';
  if (broker.test(factualText) && !solarCore.test(factualText)) return 'brokers';
  if (solarCore.test(factualText) || (!automotive.test(`${industry} ${factualText}`) && solarEquipment.test(factualText))) return 'solar';
  return 'other';
}
export function companyGroupCounts(items = [], sourceTable = 'leads') {
  const counts = { solar: 0, brokers: 0, other: 0 };
  for (const lead of items) {
    if (sourceTable && lead.sourceTable !== sourceTable) continue;
    counts[companyGroupKey(lead)] += 1;
  }
  return COMPANY_GROUPS.map(group => ({ ...group, count: counts[group.key] })).filter(group => group.count > 0);
}
