// Рейтинг посещаемости швей: считает, кто больше всех дней приходил на работу, и кладёт результат
// в hr_sew_rating/{ГГГГ-ММ}. Сам сотрудник не может читать чужие отметки, поэтому считает сервер.
// Запуск: node scripts/sew-rating.cjs   (GitHub Actions: .github/workflows/sew-rating.yml)
const admin = require('firebase-admin');
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = admin.firestore();
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit' });
const today = fmt.format(new Date()), mo = today.slice(0, 7);
const prevMo = m => { const [y, k] = m.split('-').map(Number), d = new Date(Date.UTC(y, k - 2, 1)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); };
const tsMs = t => (t && t.toMillis ? t.toMillis() : typeof t === 'number' ? t : 0);

async function build(m, profs) {
  const byId = {}, byStaff = {};
  for (const p of profs) { byId[p.id] = p; if (p.staffId) byStaff[p.staffId] = p; }
  const ev = (await db.collection('hr_qr_events').where('day', '>=', m + '-01').where('day', '<=', m + '-31').get()).docs.map(d => d.data());
  // Дни с отметкой «НБ» (не был на работе) не считаются приходом
  const nb = {};
  for (const d of (await db.collection('hr_sew_days').where('month', '==', m).get()).docs.map(x => x.data())) {
    for (const dd in (d.marks || {})) if (d.marks[dd] === 'НБ') (nb[d.uid] = nb[d.uid] || new Set()).add(dd);
  }
  const st = {};   // uid -> { days:Set, sum, cnt }
  for (const e of ev) {
    if (e.n !== 1) continue;                                      // считаем только приход (первая отметка дня)
    const p = byId[e.uid] || byStaff[e.staffId]; if (!p) continue;
    const dd = String(e.day).slice(8);
    if (nb[p.id] && nb[p.id].has(dd)) continue;
    const x = st[p.id] = st[p.id] || { days: new Set(), sum: 0, cnt: 0 };
    if (x.days.has(dd)) continue;
    x.days.add(dd);
    const ms = tsMs(e.ts); if (ms) { const t = new Date(ms + 5 * 3600e3); x.sum += t.getUTCHours() * 60 + t.getUTCMinutes(); x.cnt++; }
  }
  const items = profs.filter(p => st[p.id] && st[p.id].days.size && p.noRating !== true).map(p => {
    const x = st[p.id];
    return { uid: p.id, name: String(p.name || '').trim(), days: x.days.size, avg: x.cnt ? Math.round(x.sum / x.cnt) : 0 };
  }).sort((a, b) => b.days - a.days || (a.avg || 9999) - (b.avg || 9999) || a.name.localeCompare(b.name, 'ru')).slice(0, 80);
  // при равенстве дней выше тот, кто в среднем приходит раньше
  await db.collection('hr_sew_rating').doc(m).set({ mo: m, upd: Date.now(), total: profs.length, items });
  console.log(m, 'в рейтинге:', items.length, items.slice(0, 5).map(i => i.name + ' ' + i.days).join(' | '));
}

(async () => {
  const profs = (await db.collection('hr_sew_profiles').get()).docs.map(d => ({ ...d.data(), id: d.id })).filter(p => p.active !== false && !p.replacedBy);
  await build(mo, profs);
  await build(prevMo(mo), profs);
})().catch(e => { console.error(e); process.exit(1); });
