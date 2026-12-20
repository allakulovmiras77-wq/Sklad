/* sew-core.js — расчёт рабочего времени швей. Общий для sewing.html и index.html.
   Правила: работа 09:00–17:30, обед 13:00–13:30 (не считается), до 09:00 и после 17:30 не считается.
   Отметок в день сколько угодно: 1-я = приход, 2-я = уход, 3-я = приход, ... */
(function (g) {
  const OFF = 5 * 3600000, pad = n => String(n).padStart(2, '0');
  const AUTO_DEBT = true; // недоработка в рабочий день (если отработано ≥ половины дня) автоматически списывается из запаса, запас может уходить в минус
  const AUTO_DEBT_MAX = 180; // автосписание из запаса только если не хватает не больше 3 часов (иначе «ПД» / «НБ»)
  const CUTOVER = '2026-12-20'; // Tashkent business date; never use device install date
  const GRACE_IN = 5, GRACE_OUT = 5;
  const OLD_GRACE_OUT = 6; // приход до 09:05 считается 09:00; уход с 17:24 считается 17:30
  const SUN_CREDIT = true; // отработанные минуты в воскресенье идут в запас часов
  const minOf = ms => ((((ms + OFF) % 864e5) + 864e5) % 864e5) / 6e4;
  const dayOf = ms => new Date(ms + OFF).toISOString().slice(0, 10);
  const toMin = (s, d) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? +m[1] * 60 + +m[2] : d };
  const hm = m => pad(Math.floor(m / 60)) + ':' + pad(Math.floor(m % 60));
  const nm = c => (c === 'П' ? 'Б' : c === 'В' ? '' : (c || ''));

  function legacyTimes(cfg) {
    cfg = cfg || {};
    const T = {
      start: toMin(cfg.lateAfter, 540), end: toMin(cfg.earlyBefore, 1050),
      lunchA: toMin(cfg.lunchFrom, 780), lunchB: toMin(cfg.lunchTo, 810),
      open: Math.min(Number.isInteger(cfg.openMin) ? cfg.openMin : 420, 420),
      half: +cfg.halfMinutes > 0 ? +cfg.halfMinutes : 180,
      pd: +cfg.pdMinutes > 0 ? +cfg.pdMinutes : 240, // «ПД» засчитывает полдня = 4 ч; всё, что отработано сверх, идёт в запас часов
      pdMin: +cfg.pdMinMinutes > 0 ? +cfg.pdMinMinutes : 235 // с какого времени система сама предлагает «ПД» (допуск 5 минут)
    };
    T.req = (T.end - T.start) - (T.lunchB - T.lunchA);
    // С какой даты запас считается автоматически (недоработка → минус, «ПД» с лишним временем → плюс). Раньше — только ручные правки, перенос и воскресная работа.
    // Меняется полем reserveFrom (ГГГГ-ММ-ДД) в app_config/attendance.
    T.rf = /^\d{4}-\d{2}-\d{2}$/.test(String(cfg.reserveFrom || '')) ? cfg.reserveFrom : '2026-11-16';
    return T;
  }
  function modernTimes(T) { return { ...T, start:540, end:1050, lunchA:780, lunchB:810, req:480, pd:240, rf:'0000-01-01' }; }
  function times(cfg) { const old=legacyTimes(cfg); return {...modernTimes(old), rf:old.rf, legacy:old}; }
  const ov = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));

  // Пары приход/уход одного дня -> засчитанные минуты
  function legacyPairs(evs, T, nowMs, isToday) {
    const P = []; let W = 0; const nowMin = minOf(nowMs), raw = []; let cur = null;
    for (const x of evs) { // нечётная отметка = приход, чётная = уход (по номеру n)
      if ((x.n || 0) % 2 === 1) { if (cur) raw.push(cur); cur = { a: x, b: null } }
      else if (cur && !cur.b) { cur.b = x; raw.push(cur); cur = null }
    }
    if (cur) raw.push(cur);
    for (let i = 0; i < raw.length; i++) {
      const a = raw[i].a, b = raw[i].b; let s = minOf(a.tms);
      if (s > T.start && s <= T.start + GRACE_IN) s = T.start; // опоздание до 5 минут не считается
      let f = b ? minOf(b.tms) : null, live = false, noout = false;
      if (f != null && f >= T.end - OLD_GRACE_OUT && f < T.end) f = T.end; // уход за 6 минут до конца дня = конец дня
      if (!b) { if (isToday && nowMin < T.end) { f = nowMin; live = true } else noout = true }
      let m = 0, from = null, to = null;
      if (f != null) {
        from = Math.max(s, T.start); to = Math.min(f, T.end);
        if (to > from) m = (to - from) - ov(from, to, T.lunchA, T.lunchB); else { from = to = null }
      }
      W += m; P.push({ in: a.tms, out: b ? b.tms : null, m, from, to, live, noout });
    }
    return { P, W: Math.round(W) };
  }

  // Work in displayed clock minutes, not fractional seconds. Only the first arrival and
  // last departure have grace; no grace for interior work breaks.
  function modernPairs(evs, T, nowMs, isToday) {
    T=modernTimes(T);
    const raw=[]; let cur=null;
    const seen=new Set();
    for (const x of evs.slice().sort((a,b)=>(a.n-b.n)||(a.tms-b.tms))) {
      if (!Number.isFinite(x.tms)||x.tms<=0||!Number.isInteger(x.n)||x.n<=0||seen.has(x.n)) continue;
      seen.add(x.n);
      if (x.n%2===1) { if(cur)raw.push(cur); cur={a:x,b:null}; }
      else if(cur&&x.n===cur.a.n+1&&x.tms>=cur.a.tms){cur.b=x;raw.push(cur);cur=null;}
    }
    if(cur)raw.push(cur);
    const P=[], covered=[];
    for(let i=0;i<raw.length;i++){
      const {a,b}=raw[i]; let s=Math.floor(minOf(a.tms)), f=b?Math.floor(minOf(b.tms)):null, live=false,noout=false;
      if(i===0&&s>=T.start&&s<=T.start+GRACE_IN)s=T.start;
      if(b&&i===raw.length-1&&f>=T.end-GRACE_OUT&&f<T.end)f=T.end;
      if(!b){if(isToday&&i===raw.length-1&&minOf(nowMs)<T.end){f=Math.floor(minOf(nowMs));live=true;}else noout=true;}
      let from=null,to=null,m=0;
      if(f!==null){
        from=Math.max(s,T.start);to=Math.min(f,T.end);
        if(to>from){
          // Count each minute at most once, even when bad duplicate intervals overlap.
          const intervals=[[Math.max(from,T.start),Math.min(to,T.lunchA)],[Math.max(from,T.lunchB),Math.min(to,T.end)]];
          for(const [l,r] of intervals)for(let n=l;n<r;n++)if(!covered[n]){covered[n]=true;m++;}
        }else{from=to=null;}
      }
      P.push({in:a.tms,out:b?b.tms:null,m,from,to,live,noout});
    }
    return {P,W:covered.filter(Boolean).length};
  }
  function pairs(evs,T,nowMs,isToday,forceModern=false) {
    const day=evs[0]?.day||(evs[0]?.tms?dayOf(evs[0].tms):dayOf(nowMs));
    return forceModern||day>=CUTOVER?modernPairs(evs,T,nowMs,isToday):legacyPairs(evs,T.legacy||T,nowMs,isToday);
  }

  // Original-day state is saved only on an intentional edit; the untouched history
  // continues to use the old rules and cannot be changed by a different day's status.
  function historicalPatch(doc, mo, patch) {
    const out={...patch}, ed={...(patch.ed||{})}, keys=new Set([...Object.keys(patch.marks||{}),...Object.keys(patch.ed||{})]);
    for(const dd of keys){
      if(mo+'-'+dd>=CUTOVER)continue;
      const old=doc.ed?.[dd]||{};
      if(old.v2Old)continue;
      const oldEd={...old};delete oldEd.v2Old;delete oldEd.v2Adjust;delete oldEd.v2Reason;
      ed[dd]={...ed[dd],v2Old:{mark:doc.marks?.[dd]||'',ed:oldEd}};
    }
    if(Object.keys(ed).length)out.ed=ed;
    return out;
  }

  // Расчёт месяца для одной швеи
  // o: {mo, ev:[события швеи за месяц], doc:{marks,ed,open}, T, nowMs, from:'YYYY-MM-DD', open:число|undefined (перенос)}
  function monthImpl(o, modern) {
    const { mo, T, nowMs } = o, doc = o.doc || {}, ev = o.ev || [];
    const [Y, M] = mo.split('-').map(Number), nd = new Date(Y, M, 0).getDate();
    const today = dayOf(nowMs), nowMin = minOf(nowMs), by = {};
    ev.forEach(e => (by[e.day] = by[e.day] || []).push(e));
    const marks = doc.marks || {}, ed = doc.ed || {};
    const open = typeof doc.open === 'number' ? doc.open : (+o.open || 0);
    let bal = open; const days = [], S = { b: 0, pd: 0, nb: 0, w: 0, att: 0, plus: 0, minus: 0 };
    for (let d = 1; d <= nd; d++) {
      const dd = pad(d), day = mo + '-' + dd, wd = new Date(Y, M - 1, d).getDay(), R = wd === 0 ? 0 : T.req;
      const e = ed[dd] || {};
      const rawEvs = (by[day] || []).slice().sort((a, b) => (a.n - b.n) || (a.tms - b.tms)), cf = e.cf || {};
      let evs = rawEvs.slice();
      // Ручное время (старшая, бухгалтер, владелец): одна или несколько пар приход–уход, заменяют сканы дня.
      const okT = s => typeof s === 'string' && /^\d{1,2}:\d{2}$/.test(s), mk = (s, n) => ({ n, day, edited: true, tms: Date.UTC(Y, M - 1, d, 0, toMin(s, 0)) - OFF });
      const tmList = Array.isArray(e.tm) ? e.tm.filter(x => x && okT(x.a)) : (okT(e.tin) ? [{ a: e.tin, b: e.tout }] : []);
      let manualClosed = false;
      if (tmList.length) {
        evs = []; tmList.forEach((x, i) => { evs.push(mk(x.a, 2 * i + 1)); if (okT(x.b)) evs.push(mk(x.b, 2 * i + 2)) }); manualClosed = okT(tmList[tmList.length - 1].b);
        if (!manualClosed) { // приход поставлен вручную: присоединяем только сканы УХОДА (type out или asOut), скан «прихода» заменён ручным временем
          const lastMs = evs[evs.length - 1].tms, rj = n => cf[String(n)] === 'n'; let nn = evs.length;
          rawEvs.filter(x => x.tms > lastMs && !rj(x.n) && (x.type === 'out' || x.asOut)).forEach(x => evs.push(Object.assign({}, x, { n: ++nn })));
        }
      }
      else { const rej = n => cf[String(n)] === 'n'; evs = evs.filter(x => !(rej(x.n) || (x.n % 2 === 0 && rej(x.n - 1)))) } // отклонённые владельцем отметки не считаются
      const farList = tmList.length ? [] : rawEvs.filter(x => x.far).map(x => ({ n: x.n, dist: Math.round(+x.dist || 0), st: cf[String(x.n)] || '' }));
      const isToday = day === today, future = day > today;
      const pr = modern ? modernPairs(evs,T,nowMs,isToday) : legacyPairs(evs,T,nowMs,isToday), fix = typeof e.w === 'number';
      // дни до приёма швеи не считаются, НО если бухгалтер/старшая уже поставили отметку или правку — день учитывается
      const pre = !!o.from && day < o.from && !nm(marks[dd]) && !fix && !(+e.r);
      const W = fix ? (modern?Math.max(0,Math.min(1440,Math.round(e.w))):e.w) : pr.W, att = evs.length > 0 || fix;
      // День закрыт, когда есть уход (скан или время, заданное вручную) или часы исправлены вручную. Пока ухода нет — Б/ПД/НБ ставить нельзя.
      const lastP0 = pr.P[pr.P.length - 1], closed = att && (fix || (manualClosed || (!!lastP0 && lastP0.out != null)) && (!modern || !pr.P.some(p=>p.out==null)));
      const pend = isToday && nowMin < T.end && !closed;
      const mark = nm(marks[dd]), balBefore = bal;
      let prop = '';
      if (!future && !pre && wd !== 0) {
        if (!att) { if (!pend) prop = 'НБ' }
        else if (!pend && (closed || day < T.rf)) prop = (W >= R || (AUTO_DEBT && R - W <= AUTO_DEBT_MAX && W >= T.pdMin) || W + Math.max(0, balBefore) >= R) ? 'Б' : (W >= T.pdMin ? 'ПД' : 'НБ'); // от 3:55 — ПД, меньше — НБ
      }
      const status = mark || prop, src = mark ? 'mark' : (prop ? 'auto' : '');
      const r = +e.r || 0; let c = 0;
      if (!future && !pre) {
        if (wd === 0) { if (SUN_CREDIT && att && !pend) c = W }
        else if (day >= T.rf && att && closed && !pend) { // запас = отработано − засчитано: Б засчитывает весь день, ПД — 4 ч, НБ — ничего (всё отработанное идёт в запас)
          const chosen=modern?mark:status;
          const cr = chosen === 'Б' ? R : chosen === 'ПД' ? T.pd : chosen === 'НБ' ? 0 : null;
          if (cr !== null) c = W - cr;
        }
      }
      c += r; bal += c;
      const first = pr.P[0], lastP = pr.P[pr.P.length - 1];
      const flags = {
        late: !!first && (modern?Math.floor(minOf(first.in)):minOf(first.in)) > T.start + GRACE_IN, noout: pr.P.some(p => p.noout) && !pend,
        early: !!lastP && lastP.out != null && (modern?Math.floor(minOf(lastP.out)):minOf(lastP.out)) < T.end - (modern?GRACE_OUT:OLD_GRACE_OUT) && W < R,
        inside: pr.P.length > 0 && pr.P[pr.P.length - 1].out == null && !!(lastP && (lastP.live || lastP.noout))
      };
      // Что можно поставить: после T.rf — Б/ПД/НБ только после ухода; если прихода нет — только НБ. null = без ограничений (воскресенье, старые дни)
      let allow = null, lock = '';
      if (!future && wd !== 0 && day >= T.rf) {
        if (!att) { allow = { 'НБ': 1 }; lock = 'Прихода нет — можно поставить только НБ' }
        else if (closed) allow = { 'Б': 1, 'ПД': 1, 'НБ': 1 };
        else { allow = {}; lock = pend ? 'Ещё на работе — Б/ПД/НБ можно после ухода' : 'Нет ухода — нажмите «Изменить» и укажите время ухода' }
      }
      const eff = (allow && att && closed) ? { 'Б': W - R, 'ПД': W - T.pd, 'НБ': W } : null; // как изменится запас от каждой отметки
      const dayRec = { modern:!!modern, d, dd, day, wd, R, W, closed, allow, lock, eff, P: pr.P, evs, far: farList, edit: tmList.length ? (manualClosed ? 'closed' : 'open') : '', att, status, src, prop, mark, c, r, bal, balBefore, fix, note: e.n || '', pend, future, pre, flags,
        covered: (modern?mark:status) === 'Б' && att && !pend && wd !== 0 && W < R };
      days.push(dayRec);
      if (!future && !pre) {
        if (wd !== 0) { if (status === 'Б') S.b++; else if (status === 'ПД') S.pd++; else if (status === 'НБ') S.nb++ }
        if (att) S.att++; S.w += W; if (c > 0) S.plus += c; else S.minus += c;
      }
    }
    // Воскресенье, как в табеле бухгалтера: Б, если за пн–сб набрано ≥ 4.5 дня, иначе НБ (ручная отметка важнее)
    const val = c => c === 'Б' ? 1 : c === 'ПД' ? .5 : 0;
    days.forEach(x => {
      if (x.wd !== 0 || x.mark) return; // как в бухгалтерском табеле: считается КАЖДОЕ воскресенье месяца, без ограничений по дате приёма
      let t = 0, lost = 0;
      for (let b = 1; b <= 6; b++) { const dn = x.d - b, y = dn >= 1 ? days[dn - 1] : (o.prevM ? o.prevM.days[o.prevM.nd + dn - 1] : null); if (y) { t += val(y.mark); lost += y.mark === 'НБ' ? 1 : y.mark === 'ПД' ? .5 : 0 } }
      // Б — как только набрано 4,5 дня; НБ — только с субботы этой недели (заранее ничего не ставим)
      const sat = new Date(Date.UTC(Y, M - 1, x.d - 1)).toISOString().slice(0, 10);
      if (t >= 4.5) x.sun = 'Б'; else if (lost >= 2 || today >= sat) x.sun = 'НБ'; else return;
      x.status = x.sun; x.src = 'sun';
    });
    // воскресенья входят в итоги Б / ПД / НБ, как в табеле бухгалтера
    days.forEach(x => {
      if (x.wd !== 0) return;
      const c = x.mark || x.sun; if (c === 'Б') S.b++; else if (c === 'ПД') S.pd++; else if (c === 'НБ') S.nb++;
    });
    return { mo, nd, days, open, bal, S };
  }

  function month(o) {
    const doc=o.doc||{}, T=o.T, oldMarks={...(doc.marks||{})}, oldEd={...(doc.ed||{})};
    const touched=Object.keys(oldEd).filter(dd=>o.mo+'-'+dd<CUTOVER&&oldEd[dd]?.v2Old);
    for(const dd of touched){const snap=oldEd[dd].v2Old;oldMarks[dd]=snap.mark||'';oldEd[dd]=snap.ed||{};}
    const legacy=monthImpl({...o,T:T.legacy||T,doc:{...doc,marks:oldMarks,ed:oldEd}},false);
    const modern=monthImpl({...o,T:modernTimes(T)},true);
    const days=[], S={b:0,pd:0,nb:0,w:0,att:0,plus:0,minus:0};let bal=legacy.open;
    for(let i=0;i<legacy.days.length;i++){
      const a=legacy.days[i], use=a.day>=CUTOVER||touched.includes(a.dd), d={...(use?modern.days[i]:a)};
      // A deliberate reconciliation is an independent, fixed signed adjustment, not an absolute reset.
      const correction=use&&!d.future&&!d.pre&&Number.isSafeInteger(doc.ed?.[d.dd]?.v2Adjust)?doc.ed[d.dd].v2Adjust:0;
      d.balBefore=bal; d.adjust=correction; d.c+=correction; bal+=d.c; d.bal=bal;d.dayDelta=d.c-d.r-correction;
      // For old, unedited days, keep the original amounts/status. The corrected formula is a
      // preview only, used when the administrator explicitly confirms a status.
      if(!use&&d.closed&&d.att&&d.wd!==0&&!d.future){const w=modern.days[i].W;d.eff={Б:w-480,ПД:w-240,НБ:w};}
      days.push(d);
      if(d.wd!==0){if(!d.future&&!d.pre){if(d.status==='Б')S.b++;else if(d.status==='ПД')S.pd++;else if(d.status==='НБ')S.nb++;}}
      else {const c=d.mark||d.sun;if(c==='Б')S.b++;else if(c==='ПД')S.pd++;else if(c==='НБ')S.nb++;}
      if(!d.future&&!d.pre){if(d.att)S.att++;S.w+=d.W;if(d.c>0)S.plus+=d.c;else S.minus+=d.c;}
    }
    return {mo:o.mo,nd:legacy.nd,days,open:legacy.open,bal,S};
  }

  // Оценка зарплаты (повторяет логику бухгалтерии: воскресенье = Б, если за пн–сб набрано ≥ 4.5 дня)
  function pay(cur, prev, rate, nowMs) {
    if (!rate) return null;
    const today = dayOf(nowMs), val = c => c === 'Б' ? 1 : c === 'ПД' ? .5 : 0;
    const get = day => { const m = day.slice(0, 7); const src = m === cur.mo ? cur : (prev && m === prev.mo ? prev : null); return src ? src.days[+day.slice(8) - 1] : null };
    let P = 0, H = 0, A = 0, Sn = 0;
    cur.days.forEach(x => {
      if (x.future || x.pre || x.day >= today) return;
      if (x.wd === 0) {
        if (x.mark) { if (x.mark === 'Б') P++; else if (x.mark === 'ПД') H++; else if (x.mark === 'НБ') A++; return }
        let t = 0;
        for (let b = 1; b <= 6; b++) { const dt = new Date(Date.UTC(+x.day.slice(0, 4), +x.day.slice(5, 7) - 1, +x.day.slice(8) - b)).toISOString().slice(0, 10), y = get(dt); if (y) t += val(y.status) }
        if (t >= 4.5) P++; else Sn++;
      } else { if (x.status === 'Б') P++; else if (x.status === 'ПД') H++; else if (x.status === 'НБ') A++ }
    });
    const base = +rate.pay || 0, r = +rate.ded || (base > 0 ? base / 30 : 66000), adv = +rate.adv || 0, bonus = +rate.bonus || 0, fine = +rate.fine || 0;
    let gross, ded = 0;
    if (rate.type === 'day') gross = base * (P + H * .5); else { ded = r * (A + H * .5 + Sn); gross = Math.max(0, base - ded) }
    return { P, H, A, Sn, base, ded: Math.round(ded), gross: Math.round(gross), bonus, fine, adv, net: Math.round(gross + bonus - fine - adv), type: rate.type || 'month' };
  }

  // Подписи
  const U = { ru: { h: 'ч', m: 'мин' }, uz: { h: 'soat', m: 'daq' } };
  function dur(m, L) {
    const u = U[L] || U.ru; m = Math.round(Math.abs(m)); const h = Math.floor(m / 60), r = m % 60;
    return ((h ? h + ' ' + u.h + ' ' : '') + ((r || !h) ? r + ' ' + u.m : '')).trim();
  }
  const bal = (m, L) => { m = Math.round(m); return m === 0 ? '0' : (m > 0 ? '+' : '−') + dur(m, L) };

  g.SEW = { CUTOVER, historicalPatch, minOf, dayOf, toMin, hm, times, pairs, month, pay, dur, bal, nm, pad, SUN_CREDIT, AUTO_DEBT, GRACE_IN, GRACE_OUT };
})(typeof window !== 'undefined' ? window : globalThis);
