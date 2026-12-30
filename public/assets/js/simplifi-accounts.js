/** Interpreta la lista de cuentas copiada del panel de Simplifi (nombre + saldo, con secciones). */
const SECTIONS = { 'cash & checking': 'checking', checking: 'checking', credit: 'credit', 'credit cards': 'credit', savings: 'savings', brokerage: 'investment', investments: 'investment', retirement: 'retirement', 'real estate': 'asset', vehicle: 'asset', vehicles: 'asset', assets: 'asset', 'other assets': 'asset', 'home loan': 'mortgage', mortgage: 'mortgage', 'auto loan': 'loan', 'student loan': 'loan', 'personal loan': 'loan', loans: 'loan', 'other liabilities': 'liability', liabilities: 'liability' };
const HEADERS = new Set([...Object.keys(SECTIONS), 'banking', 'all accounts', 'accounts', 'new', 'cash', 'other']);
const AMT = /(-?\s*\$\s*[\d,]+(?:\.\d{1,2})?|\$\s*-\s*[\d,]+(?:\.\d{1,2})?)\s*$/;
export const toCents = (t) => { const neg = /-/.test(t); const v = parseFloat(t.replace(/[^\d.]/g, '')); return Math.round((neg ? -v : v) * 100); };
export function parseSimplifiAccounts(text) {
  const lines = text.replace(/\u00a0/g, ' ').split(/\r?\n|\t/).map((l) => l.trim()).filter(Boolean), out = []; let section = 'checking', pending = null;
  const clean = (n) => n.replace(/\s+New$/i, '').trim();
  for (const raw of lines) {
    const m = raw.match(AMT), name = clean(m ? raw.slice(0, m.index) : raw), key = name.toLowerCase();
    if (!m) { if (HEADERS.has(key)) { if (SECTIONS[key]) section = SECTIONS[key]; pending = null; } else pending = name; continue; }
    if (name === '') { if (pending) { out.push({ name: pending, balance: toCents(m[1]), type: section }); pending = null; } continue; }
    if (HEADERS.has(key)) { if (SECTIONS[key]) section = SECTIONS[key]; pending = null; continue; }
    out.push({ name, balance: toCents(m[1]), type: section }); pending = null;
  }
  return out;
}
