// Event details -> text on the design. Shared by the browser and the server.
const HEB = /[\u0590-\u05ff]/;
export const COUPLE = ['wedding', 'henna']; // two names, both required
export const TWO = [...COUPLE, 'other']; // two name fields; for "other" the second may stay empty
export const TYPES = { wedding: 'חתונה', henna: 'חינה', bar: 'בר מצווה', bat: 'בת מצווה', brit: 'ברית / בריתה', birthday: 'יום הולדת', business: 'אירוע חברה', other: 'אחר' };
export function joinNames(a, b) { return !b ? a : HEB.test(a + b) ? `${a} ו${b}` : `${a} & ${b}`; }
const first = (s) => [...s.trim()][0]?.toUpperCase() || '';
export function toInitials(names) {
  const t = names.trim();
  let p = t.split(/\s*(?:&|\+|\/|\band\b)\s*/i).filter(Boolean);
  if (p.length < 2) { const m = t.match(/^(.+?)\s+ו-?(\S.*)$/); if (m) p = [m[1], m[2]]; }
  return p.length >= 2 ? `${first(p[0])} & ${first(p[1])}` : first(t);
}
/** Text as it is drawn. Capitals are a display choice, so turning them off restores what was typed. */
export const shown = (d, s) => (d.caps ? s.toUpperCase() : s);
export const formatDate = (iso) => (iso ? iso.split('-').reverse().join('.') : '');
/** Language of the names as the customer wrote them in the details. */
export const langOf = (ev) => (HEB.test(`${ev.name1}${ev.name2}`) || !/[a-z]/i.test(ev.name1) ? 'he' : 'en');
/** Names and initials per language. A language without its own wording uses the event details. */
export function wording(ev, state) {
  const lang = state.lang || langOf(ev), a = autoText(ev);
  return state.words?.[lang] || { names: a.names, initials: a.initials };
}
/** The wording a design starts with, before the customer edits it. */
export function autoText(ev) {
  const names = joinNames(ev.name1, ev.name2);
  return { names, initials: ev.name2 ? `${first(ev.name1)} & ${first(ev.name2)}` : ev.type === 'business' ? first(names) : toInitials(names), date: formatDate(ev.date) };
}
/** After details were corrected: follow them, except for wording the customer typed by hand. */
export function syncText(text, before, after) {
  const a = autoText(before), b = autoText(after), out = { ...text }, kept = [];
  const handInitials = ![a.initials, toInitials(a.names)].includes(text.initials);
  if (a.names !== b.names) { if (text.names === a.names) out.names = b.names; else kept.push('names'); if (!handInitials) out.initials = b.initials; }
  if (a.date !== b.date) { if (text.date === a.date) out.date = b.date; else kept.push('date'); }
  return { text: out, kept };
}
