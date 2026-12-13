const admin = require('firebase-admin');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const WIDTH = 1536;
const HEADER_HEIGHT = 142;
const FOOTER_HEIGHT = 104;
const TABLE_HEADER_HEIGHT = 42;
const ROW_HEIGHT = 27;
const LEFT_WIDTH = 332;
const REFERENCE_PATH = path.join(__dirname, '..', 'attendance-reference.png');

function escapeXml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'
  })[ch]);
}

const STATUSES = ['Б', 'НБ', 'ПД'];
const pad2 = n => String(n).padStart(2, '0');
const ymdUTC = d => `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;

// Как в приложении (hrN): старое «П» = «Б», «В» = пусто. Берём только Б / ПД / НБ.
function normMark(value) {
  let x = typeof value === 'string' ? value
    : value && typeof value === 'object' ? (value.status ?? value.mark ?? value.value ?? '') : '';
  x = String(x).trim().toUpperCase();
  if (x === 'П') x = 'Б';
  return STATUSES.includes(x) ? x : '';
}

// hr_att.marks хранит «сотрудник -> день»; на всякий случай понимаем и «день -> сотрудник».
function attMark(marks, personId, day) {
  const k2 = pad2(day), k1 = String(day);
  for (const c of [marks?.[personId]?.[k2], marks?.[personId]?.[k1], marks?.[k2]?.[personId], marks?.[k1]?.[personId]]) {
    const v = normMark(c);
    if (v) return v;
  }
  return '';
}

// Данные месяца: бухгалтерский табель (hr_att) + отметки старшей швеи (hr_sew_days).
// Отметка из hr_sew_days главнее, даже пустая (так её «сняли») — ровно как в приложении.
function makeMonth(att, sewDocs) {
  const sew = {};
  for (const d of sewDocs || []) {
    if (!d || !d.staffId || !d.marks) continue;
    sew[d.staffId] = { ...(sew[d.staffId] || {}), ...d.marks };
  }
  return { marks: att?.marks || {}, sew };
}

function markOf(month, personId, day) {
  const s = month?.sew?.[personId];
  if (s) for (const key of [pad2(day), String(day)]) if (key in s) return normMark(s[key]);
  return attMark(month?.marks, personId, day);
}

// Воскресенье без отметки: «Б», если за пн–сб набрано 4,5 дня; «НБ» — если 2 дня пропуска и больше
// или уже наступила суббота. Дни до 1-го числа берём из прошлого месяца. (Копия hrSunStatuses из приложения.)
function sundayAuto(year, monthIndex, personId, cur, prev, todayKey) {
  const out = {};
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  for (let d = 1; d <= daysInMonth; d++) {
    if (new Date(Date.UTC(year, monthIndex, d)).getUTCDay() !== 0) continue;
    if (markOf(cur, personId, d)) continue; // отметка вручную главнее
    let total = 0, lost = 0;
    for (let back = 6; back >= 1; back--) {
      const dt = new Date(Date.UTC(year, monthIndex, d - back));
      const v = markOf(dt.getUTCMonth() === monthIndex ? cur : prev, personId, dt.getUTCDate());
      if (v === 'Б') total += 1;
      else if (v === 'ПД') { total += 0.5; lost += 0.5; }
      else if (v === 'НБ') lost += 1;
    }
    const saturday = ymdUTC(new Date(Date.UTC(year, monthIndex, d - 1)));
    if (total >= 4.5) out[pad2(d)] = 'Б';
    else if (lost >= 2 || todayKey >= saturday) out[pad2(d)] = 'НБ';
  }
  return out;
}

// В табель попадают сотрудники цеха/склада. Офис (grp: 'office') и архивные — нет.
// Порядок — как в приложении: по полю ord, затем по имени.
function pickStaff(docs) {
  return docs
    .map(doc => ({ id: doc.id, ...doc.data() }))
    .filter(person => person.active !== false && person.name && (person.grp || 'wh') !== 'office')
    .sort((a, b) => ((a.ord ?? 1e9) - (b.ord ?? 1e9)) || String(a.name).localeCompare(String(b.name), 'ru'));
}

async function main() {
  const serviceAccountText = process.env.FIREBASE_SERVICE_ACCOUNT;
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  const dryRun = process.env.ATTENDANCE_DRY_RUN === '1';

  if (!serviceAccountText) throw new Error('Не задан FIREBASE_SERVICE_ACCOUNT');
  if (!dryRun && (!botToken || !chatId)) {
    throw new Error('Не заданы TELEGRAM_BOT_TOKEN или TELEGRAM_CHAT_ID');
  }
  if (!fs.existsSync(REFERENCE_PATH)) {
    throw new Error(`Не найден референсный рисунок: ${REFERENCE_PATH}. Проверьте, что attendance-reference.png находится в корне репозитория.`);
  }

  const serviceAccount = JSON.parse(serviceAccountText);
  if (serviceAccount.private_key) serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
  if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
  const db = admin.firestore();

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const part = Object.fromEntries(parts.map(item => [item.type, item.value]));
  const year = Number(part.year), month = Number(part.month);
  const monthId = `${part.year}-${part.month}`;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const now = new Date();
  const timestamp = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(now);
  const monthName = new Intl.DateTimeFormat('ru-RU', {
    month: 'long', year: 'numeric', timeZone: 'Asia/Tashkent'
  }).format(new Date(Date.UTC(year, month - 1, 15)));
  const monthTitle = monthName.charAt(0).toLocaleUpperCase('ru-RU') + monthName.slice(1);
  const period = `01.${part.month}.${part.year} – ${String(daysInMonth).padStart(2, '0')}.${part.month}.${part.year}`;

  const prevDate = new Date(Date.UTC(year, month - 2, 15));
  const prevId = `${prevDate.getUTCFullYear()}-${pad2(prevDate.getUTCMonth() + 1)}`;
  const todayKey = `${part.year}-${part.month}-${part.day}`;
  const [staffSnapshot, attSnap, prevAttSnap, sewSnap, prevSewSnap] = await Promise.all([
    db.collection('hr_staff').get(),
    db.collection('hr_att').doc(monthId).get(),
    db.collection('hr_att').doc(prevId).get(),
    db.collection('hr_sew_days').where('month', '==', monthId).get(),
    db.collection('hr_sew_days').where('month', '==', prevId).get()
  ]);
  const staff = pickStaff(staffSnapshot.docs);
  if (!staff.length) throw new Error('В hr_staff не найдены активные сотрудники цеха/склада с именами');

  const cur = makeMonth(attSnap.exists ? attSnap.data() : {}, sewSnap.docs.map(d => d.data()));
  const prev = makeMonth(prevAttSnap.exists ? prevAttSnap.data() : {}, prevSewSnap.docs.map(d => d.data()));
  const rowHeight = staff.length > 32 ? Math.max(22, Math.min(ROW_HEIGHT, Math.floor(760 / staff.length))) : ROW_HEIGHT;
  const tableY = HEADER_HEIGHT;
  const bodyY = tableY + TABLE_HEADER_HEIGHT;
  const bodyHeight = staff.length * rowHeight;
  const height = bodyY + bodyHeight + FOOTER_HEIGHT;
  const dayWidth = (WIDTH - LEFT_WIDTH) / daysInMonth;
  const colors = { 'Б': '#28b463', 'НБ': '#ed1c24', 'ПД': '#f5a623' };
  const textColors = { 'Б': '#063d1b', 'НБ': '#ffffff', 'ПД': '#ffffff' };

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}">
    <rect x="0" y="${tableY}" width="${WIDTH}" height="${height-tableY}" fill="#f8fbff"/>
    <rect x="0" y="${tableY}" width="${WIDTH}" height="${TABLE_HEADER_HEIGHT}" fill="#082f5b"/>
    <rect x="0" y="${tableY}" width="64" height="${TABLE_HEADER_HEIGHT}" fill="#bd1428"/>
    <rect x="64" y="${tableY}" width="${LEFT_WIDTH-64}" height="${TABLE_HEADER_HEIGHT}" fill="#082f5b"/>
    <text x="32" y="${tableY+27}" text-anchor="middle" fill="#fff" font-size="20" font-weight="bold" font-family="DejaVu Sans, sans-serif">№</text>
    <text x="${(64+LEFT_WIDTH)/2}" y="${tableY+27}" text-anchor="middle" fill="#fff" font-size="18" font-weight="bold" font-family="DejaVu Sans, sans-serif">ФИО СОТРУДНИКА</text>
    <text x="${WIDTH/2}" y="${bodyY+bodyHeight/2}" text-anchor="middle" dominant-baseline="middle" transform="rotate(-20 ${WIDTH/2} ${bodyY+bodyHeight/2})" fill="#d71935" fill-opacity="0.10" font-size="130" font-weight="bold" font-family="DejaVu Sans, sans-serif">Склад LT</text>`;

  for (let day = 1; day <= daysInMonth; day++) {
    const x = LEFT_WIDTH + (day - 1) * dayWidth;
    const date = new Date(Date.UTC(year, month - 1, day));
    const isSunday = date.getUTCDay() === 0;
    if (isSunday) svg += `<rect x="${x}" y="${tableY}" width="${dayWidth}" height="${TABLE_HEADER_HEIGHT}" fill="#bd1428"/>`;
    svg += `<text x="${x+dayWidth/2}" y="${tableY+27}" text-anchor="middle" fill="#fff" font-size="${dayWidth<34?13:16}" font-weight="bold" font-family="DejaVu Sans, sans-serif">${day}</text>`;
  }

  staff.forEach((person, index) => {
    const sundays = person.type === 'day' ? {} : sundayAuto(year, month - 1, person.id, cur, prev, todayKey);
    const y = bodyY + index * rowHeight;
    const bg = index % 2 === 0 ? '#fdfefe' : '#edf4fa';
    svg += `<rect x="0" y="${y}" width="${WIDTH}" height="${rowHeight}" fill="${bg}" fill-opacity="0.91"/>`;
    svg += `<text x="32" y="${y+rowHeight*0.69}" text-anchor="middle" fill="#082f5b" font-size="${Math.min(17,rowHeight*0.62)}" font-family="DejaVu Sans, sans-serif">${index+1}</text>`;
    // Keep full names. Use a smaller font only for unusually long names rather than truncating.
    const name = String(person.name).replace(/^[\s.,…⋯]+/, '').trim();
    const nameFont = name.length > 26 ? 14 : name.length > 20 ? 16 : 18;
    svg += `<text x="78" y="${y+rowHeight*0.69}" fill="#082f5b" font-size="${Math.min(nameFont,rowHeight*0.65)}" font-weight="bold" font-family="DejaVu Sans, sans-serif">${escapeXml(name)}</text>`;
    for (let day = 1; day <= daysInMonth; day++) {
      const x = LEFT_WIDTH + (day - 1) * dayWidth;
      const dayKey = String(day).padStart(2, '0');
      const status = markOf(cur, person.id, day) || sundays[dayKey] || '';
      if (status) {
        const cellW = Math.max(10, dayWidth - 5);
        const cellH = Math.max(15, rowHeight - 4);
        svg += `<rect x="${x+2.5}" y="${y+2}" width="${cellW}" height="${cellH}" rx="4" fill="${colors[status]}"/>`;
        svg += `<text x="${x+dayWidth/2}" y="${y+rowHeight*0.69}" text-anchor="middle" fill="${textColors[status]}" font-size="${Math.min(17,rowHeight*0.58)}" font-weight="bold" font-family="DejaVu Sans, sans-serif">${status}</text>`;
      }
    }
  });
  // Thin table grid lines.
  for (let i = 0; i <= staff.length; i++) {
    const y = bodyY + i * rowHeight;
    svg += `<line x1="0" y1="${y}" x2="${WIDTH}" y2="${y}" stroke="#9eafbf" stroke-width="0.8"/>`;
  }
  svg += `<line x1="0" y1="${tableY}" x2="${WIDTH}" y2="${tableY}" stroke="#fff" stroke-width="1"/>`;
  for (let x = 0; x <= daysInMonth; x++) {
    const xx = LEFT_WIDTH + x * dayWidth;
    svg += `<line x1="${xx}" y1="${tableY}" x2="${xx}" y2="${bodyY+bodyHeight}" stroke="#b4c2cf" stroke-width="0.7"/>`;
  }
  [64, LEFT_WIDTH].forEach(x => { svg += `<line x1="${x}" y1="${tableY}" x2="${x}" y2="${bodyY+bodyHeight}" stroke="#8ca0b4" stroke-width="1"/>`; });
  svg += `</svg>`;

  const reference = sharp(REFERENCE_PATH);
  const meta = await reference.metadata();
  if (meta.width !== WIDTH || meta.height < HEADER_HEIGHT + FOOTER_HEIGHT) {
    throw new Error(`Размер attendance-reference.png неожиданный: ${meta.width}x${meta.height}; ожидается ширина ${WIDTH}px.`);
  }
  const header = await sharp(REFERENCE_PATH).extract({ left: 0, top: 0, width: WIDTH, height: HEADER_HEIGHT }).png().toBuffer();
  const footer = await sharp(REFERENCE_PATH).extract({ left: 0, top: meta.height - FOOTER_HEIGHT, width: WIDTH, height: FOOTER_HEIGHT }).png().toBuffer();
  const body = await sharp(Buffer.from(svg)).png().toBuffer();

  // Place the original reference header/footer around the live table. Cover only the static month/date fields.
  const monthOverlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="470" height="126"><rect x="0" y="0" width="470" height="126" rx="24" fill="#f8fbff" stroke="#d9e2ec" stroke-width="1.5"/><text x="235" y="59" text-anchor="middle" fill="#a50e21" font-size="43" font-weight="bold" font-family="DejaVu Sans, sans-serif">${escapeXml(monthTitle)}</text><text x="235" y="91" text-anchor="middle" fill="#315477" font-size="20" font-family="DejaVu Sans, sans-serif">Период: ${escapeXml(period)}</text></svg>`);
  // В эталоне уже стоят: календарь, «Сформировано: …», значок Telegram и «Автоматическая отправка в Telegram».
  // Закрашиваем ТОЛЬКО старую дату (x 106–430) и пишем новую на том же месте — значок и надпись правее не трогаем.
  const footerDate = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="324" height="30"><defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#012a5a"/><stop offset="1" stop-color="#012c5f"/></linearGradient></defs><rect x="0" y="0" width="324" height="30" fill="url(#g)"/><text x="4" y="22" fill="#fff" font-size="16" font-family="DejaVu Sans, sans-serif">Сформировано: ${escapeXml(timestamp)}</text></svg>`);
  const image = await sharp({ create: { width: WIDTH, height, channels: 4, background: '#ffffff' } })
    .composite([
      { input: header, top: 0, left: 0 },
      { input: body, top: 0, left: 0 },
      { input: monthOverlay, top: 7, left: 555 },
      { input: footer, top: height - FOOTER_HEIGHT, left: 0 },
      { input: footerDate, top: height - FOOTER_HEIGHT + 41, left: 106 }
    ])
    .png()
    .toBuffer();

  if (dryRun) {
    const out = process.env.ATTENDANCE_PREVIEW_PATH || '/tmp/attendance-preview.png';
    fs.writeFileSync(out, image);
    console.log(`ТЕСТОВОЕ изображение создано: ${out}`);
    console.log(`Сотрудников: ${staff.length}; дней: ${daysInMonth}; месяц: ${monthId}`);
    console.log('Telegram не вызывался: ATTENDANCE_DRY_RUN=1.');
    return;
  }

  const form = new FormData();
  form.append('chat_id', chatId);
  form.append('caption', `Табель учёта швей «Склад LT» — ${monthTitle}`);
  form.append('photo', new Blob([image], { type: 'image/png' }), 'attendance.png');
  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, { method: 'POST', body: form });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(`Telegram не отправил изображение: ${JSON.stringify(result)}`);
  console.log(`Табель за ${monthId} отправлен в Telegram. Сотрудников: ${staff.length}; дней: ${daysInMonth}.`);
}

module.exports = { normMark, makeMonth, markOf, sundayAuto, pickStaff };
if (require.main === module) main().catch(error => { console.error(error); process.exit(1); });
