// Proyección a 36 meses del modelo de negocio de Nua (anexos/modelo-negocio.md). Montos en UF, netos de IVA.
// Uso: node anexos/modelo-negocio-proyeccion.mjs
const UF = 41300, USD = 970;
const PLANS = { indep: 0.6, indepPlus: 1.2, corredora: 1.6, pro: 2.4, empresa: 4.2 };
const MIX = { indep: 0.25, indepPlus: 0.20, corredora: 0.30, pro: 0.18, empresa: 0.07 };
const ANNUAL_SHARE = 0.25, ANNUAL_DISCOUNT = 2 / 12;
const arpaList = Object.keys(PLANS).reduce((s, k) => s + PLANS[k] * MIX[k], 0);
const arpa = arpaList * (1 - ANNUAL_SHARE * ANNUAL_DISCOUNT);

const scenario = (factor, priceF = 1, churnAdd = 0) => {
  const adds = (m) => factor * (m <= 6 ? 2 : m <= 12 ? 3 : m <= 24 ? 5 : 7);
  const churn = (m) => churnAdd + (m <= 12 ? 0.03 : m <= 24 ? 0.025 : 0.02);
  // Infraestructura mensual en USD según cantidad de corredoras.
  const infraUsd = (n) => (n <= 25 ? 50 : n <= 150 ? 180 : 540);
  let customers = 4; // 4 de 5 corredoras piloto pasan a pagar al lanzar
  let founders = 4, foundersAdded = 4; // primeras 20: -25% durante sus primeros 12 meses
  const cohorts = [{ m: 0, n: 4 }];
  let cum = -17; // legal (términos, privacidad, encargo de tratamiento) + constitución
  const rows = [];
  let breakEvenOps = null, breakEvenFull = null;
  for (let m = 1; m <= 36; m++) {
    const add = adds(m);
    customers = customers * (1 - churn(m)) + add;
    const fAdd = Math.max(0, Math.min(add, 20 - foundersAdded));
    foundersAdded += fAdd;
    cohorts.push({ m, n: fAdd });
    founders = cohorts.filter((c) => m - c.m < 12).reduce((s, c) => s + c.n * Math.pow(1 - churn(m), m - c.m), 0);
    const mrrUf = priceF * (customers * arpa - founders * arpa * 0.25);
    const infra = infraUsd(customers) * USD / UF;
    const email = customers > 100 ? 20 * USD / UF : 0;
    const users = m <= 12 ? 1 : m <= 24 ? 2 : 3;
    const tools = (users * 7 + (customers > 150 ? 26 : 0)) * USD / UF + 10000 / 12 / UF;
    const contador = 2;
    const marketing = m <= 12 ? 4 : m <= 24 ? 8 : 12;
    const payments = mrrUf * 0.4 * 0.0351;
    const ops = (infra + email + tools + contador + marketing + payments) * 1.10; // 10% contingencia
    const salaries = m <= 12 ? 0 : m <= 24 ? 35 : 40 + 20;
    const cost = ops + salaries;
    cum += mrrUf - cost;
    if (breakEvenOps == null && mrrUf >= ops) breakEvenOps = m;
    if (breakEvenFull == null && m > 12 && mrrUf >= cost) breakEvenFull = m;
    rows.push({ m, customers, add, mrrUf, infra, email, tools, contador, marketing, payments, ops, salaries, cost, cum });
  }
  return { rows, breakEvenOps, breakEvenFull };
};

const fmt = (x, d = 1) => x.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
const clp = (uf) => '$' + Math.round(uf * UF).toLocaleString('es-CL');
console.log(`ARPA lista ${fmt(arpaList, 3)} UF; efectiva ${fmt(arpa, 3)} UF = ${clp(arpa)}`);
for (const [name, f] of [['conservador', 0.5], ['base', 1], ['optimista', 1.6]]) {
  const { rows, breakEvenOps, breakEvenFull } = scenario(f);
  console.log(`\n== ${name}: equilibrio operativo mes ${breakEvenOps}, con sueldos mes ${breakEvenFull}`);
  for (const y of [1, 2, 3]) {
    const yr = rows.filter((r) => Math.ceil(r.m / 12) === y);
    const sum = (k) => yr.reduce((s, r) => s + r[k], 0);
    const last = yr[yr.length - 1];
    const gross = sum('add');
    console.log(`Año ${y}: corredoras fin ${fmt(last.customers, 0)} (altas ${fmt(gross, 0)}), MRR fin ${fmt(last.mrrUf)} UF ${clp(last.mrrUf)}, ingresos ${fmt(sum('mrrUf'))} UF ${clp(sum('mrrUf'))}`);
    console.log(`   infra ${fmt(sum('infra'))} email ${fmt(sum('email'))} herramientas ${fmt(sum('tools'))} contador ${fmt(sum('contador'))} marketing ${fmt(sum('marketing'))} pagos ${fmt(sum('payments'))} | operativos ${fmt(sum('ops'))} sueldos ${fmt(sum('salaries'))} total ${fmt(sum('cost'))} UF ${clp(sum('cost'))}`);
    console.log(`   resultado ${fmt(sum('mrrUf') - sum('cost'))} UF ${clp(sum('mrrUf') - sum('cost'))}; acumulado ${fmt(last.cum)} UF ${clp(last.cum)}; infra/corredora ${fmt(last.infra / last.customers, 3)} UF; CAC ${fmt(sum('marketing') / gross, 2)} UF`);
  }
}

console.log('\n== Sensibilidad (escenario base, año 3)');
for (const [name, pf, ca] of [['precio -20%', 0.8, 0], ['churn +1,5 pp', 1, 0.015], ['ambos', 0.8, 0.015]]) {
  const { rows, breakEvenFull } = scenario(1, pf, ca);
  const yr = rows.filter((r) => r.m > 24);
  const rev = yr.reduce((s, r) => s + r.mrrUf, 0), cost = yr.reduce((s, r) => s + r.cost, 0);
  console.log(`${name}: corredoras fin ${fmt(yr[11].customers, 0)}, ingresos ${fmt(rev)} UF, resultado ${fmt(rev - cost)} UF ${clp(rev - cost)}, acumulado ${fmt(yr[11].cum)} UF, equilibrio con sueldos mes ${breakEvenFull}`);
}
const { rows } = scenario(1);
console.log('\nMes a mes base (corredoras, MRR UF, costo UF):', [1, 6, 12, 13, 18, 24, 30, 36].map((m) => `${m}:${fmt(rows[m - 1].customers, 0)}/${fmt(rows[m - 1].mrrUf)}/${fmt(rows[m - 1].cost)}`).join('  '));
