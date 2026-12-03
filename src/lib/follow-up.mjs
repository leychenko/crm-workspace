export const DEFAULT_FOLLOW_UP_DAYS = 4;
const DAY = 86_400_000;
const INACTIVE = new Set(['won', 'closed', 'lost', 'spam']);
export const isFollowUpClosed = status => INACTIVE.has(status);
export function defaultFollowUpAt(now = Date.now(), days = DEFAULT_FOLLOW_UP_DAYS) {
  return new Date(now + days * DAY).toISOString();
}
export function followUpDue(lead, now = Date.now()) {
  return !isFollowUpClosed(lead.status) && Boolean(lead.followUpAt) && Date.parse(lead.followUpAt) <= now;
}
export function prioritizeFollowUps(items, now = Date.now()) {
  return items.map((lead, index) => ({lead, index, due: followUpDue(lead, now)}))
    .sort((a,b) => Number(b.due) - Number(a.due) || (a.due && b.due ? Date.parse(a.lead.followUpAt) - Date.parse(b.lead.followUpAt) : 0) || a.index - b.index)
    .map(({lead}) => lead);
}
// Server-side state transition. Dates are never inferred from an unrelated updated_at.
export function followUpPatch(row, statusField, {status, action, at}, now = Date.now()) {
  const current = row[statusField] || 'new';
  const values = {};
  if (status !== undefined) {
    values[statusField] = status;
    if (status === 'contacted' && current !== 'contacted') {
      values.last_contact_at = new Date(now).toISOString();
      values.follow_up_at = defaultFollowUpAt(now);
    } else if (isFollowUpClosed(status) || ['new','prospect'].includes(status)) {
      values.follow_up_at = null;
    }
  } else if (action === 'sent') {
    if (isFollowUpClosed(current)) throw new Error('Спочатку відкрийте роботу з клієнтом.');
    if (['new','prospect'].includes(current)) values[statusField] = 'contacted';
    values.last_contact_at = new Date(now).toISOString();
    values.follow_up_at = defaultFollowUpAt(now);
  } else if (action === 'schedule') {
    if (isFollowUpClosed(current)) throw new Error('Спочатку відкрийте роботу з клієнтом.');
    if (typeof at !== 'string' || !Number.isFinite(Date.parse(at)) || Date.parse(at) <= now) throw new Error('Оберіть майбутню дату та час.');
    values.follow_up_at = new Date(at).toISOString();
  } else if (action === 'clear') {
    values.follow_up_at = null;
  } else throw new Error('Невідома дія follow-up.');
  return values;
}
