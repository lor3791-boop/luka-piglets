// 사료 주문 서버 (1단계): 농장주 주문 접수 · 구글 시트 장부 · 텔레그램 승인/알림 · 마감 관리
// 비밀값은 스크립트 속성에만 둔다: TG_TOKEN, TG_CHAT_ID, ADMIN_KEY (코드·커밋에 적지 않음)
// 처음 한 번: 설정_처음() 실행 → 텔레그램 봇에 아무 말 보내기 → 텔레그램_연결() 실행

const BASE_ID_DEFAULT = '1Vb0bArT0fvQFsuFGId7y_v54rEuSds4Vj-6ewLv14sE'; // 사료주문_기초자료
const ORDER_HEAD = ['주문ID', '접수시각', '농장', '비육장코드', '비육장명', '동', '품목', '제품코드', '수량kg',
  '사료혼합', '빈이동', '입고희망일', '마감시각', '상태', '승인시각', '승인방법', 'SFA입력시각', '비고',
  '접수경로', '평소와다름', '마지막알림'];
const FARM_HEAD = ['농장', '비육장코드', '비육장명', '동목록', '토큰', '사용'];
const C = Object.fromEntries(ORDER_HEAD.map((h, i) => [h, i]));

// ───────── 속성 · 시트 ─────────
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function setProp_(k, v) { PropertiesService.getScriptProperties().setProperty(k, String(v)); }
function base_() { return SpreadsheetApp.openById(prop_('BASE_ID') || BASE_ID_DEFAULT); }
function ledger_() { return SpreadsheetApp.openById(prop_('LEDGER_ID')); }
function tab_(ss, name, head) {
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(head); sh.setFrozenRows(1); }
  return sh;
}
function rows_(sh) {
  const v = sh.getDataRange().getValues();
  const head = v.shift();
  return v.map((r, i) => ({ r: i + 2, v: r, o: Object.fromEntries(head.map((h, j) => [h, r[j]])) }));
}
function fmt_(d, p) { return d ? Utilities.formatDate(new Date(d), 'Asia/Seoul', p || 'yyyy-MM-dd HH:mm') : ''; }
function md_(d) { if (!d) return ''; d = new Date(d); return fmt_(d, 'M/d') + '(' + '일월화수목금토'[Number(fmt_(d, 'u')) % 7] + ') ' + fmt_(d, 'HH:mm'); }
function day_(d) { return d instanceof Date ? fmt_(d, 'yyyy-MM-dd') : String(d || '').slice(0, 10); }
function rand_(n) { const a = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = ''; for (let i = 0; i < n; i++) s += a[Math.floor(Math.random() * a.length)]; return s; }

// 장부 '로그' 탭에 남김 (최근 500줄 유지)
function log_(what, detail) {
  try {
    const sh = tab_(ledger_(), '로그', ['시각', '구분', '내용']);
    sh.appendRow([new Date(), what, String(detail).slice(0, 500)]);
    if (sh.getLastRow() > 600) sh.deleteRows(2, 100);
  } catch (e) {}
}

// ───────── 처음 설정 ─────────
function 설정_처음() {
  if (!prop_('BASE_ID')) setProp_('BASE_ID', BASE_ID_DEFAULT);
  if (!prop_('LEDGER_ID')) {
    const ss = SpreadsheetApp.create('사료주문_장부');
    setProp_('LEDGER_ID', ss.getId());
    ss.getSheets()[0].setName('주문').appendRow(ORDER_HEAD);
    ss.getSheetByName('주문').setFrozenRows(1);
  }
  if (!prop_('ADMIN_KEY')) setProp_('ADMIN_KEY', rand_(24));
  농장목록_갱신();
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('텔레그램_확인').timeBased().everyMinutes(1).create();
  ScriptApp.newTrigger('마감_점검').timeBased().everyMinutes(5).create();
  Logger.log('장부: https://docs.google.com/spreadsheets/d/' + prop_('LEDGER_ID'));
}

// 기초자료 '비육장' 탭(주문사용 Y)으로 장부 '농장' 탭을 맞춤. 토큰은 한 번 만들면 유지.
function 농장목록_갱신() {
  const src = rows_(base_().getSheetByName('비육장')).map(x => x.o)
    .filter(o => String(o['주문사용']).trim().toUpperCase().startsWith('Y') && o['앱 농장명']);
  const sh = tab_(ledger_(), '농장', FARM_HEAD);
  const have = Object.fromEntries(rows_(sh).map(x => [x.o['농장'], x]));
  src.forEach(o => {
    const name = String(o['앱 농장명']).trim();
    const row = [name, o['비육장코드'], o['비육장명'], o['동 목록(최근 주문메모 기준)'] || ''];
    if (have[name]) sh.getRange(have[name].r, 1, 1, 4).setValues([row]);
    else sh.appendRow(row.concat([rand_(10), 'Y']));
  });
}

function 텔레그램_연결() {
  const res = tg_('getUpdates', { limit: 20 });
  const chat = (res.result || []).map(u => (u.message || {}).chat).filter(c => c && c.type === 'private').pop();
  if (!chat) throw new Error('봇에 아무 말이나 먼저 보내고 다시 실행하세요');
  setProp_('TG_CHAT_ID', chat.id);
  const last = (res.result || []).pop();
  if (last) setProp_('TG_OFFSET', last.update_id + 1);
  tgSend_('✅ 사료주문 알림 연결 완료');
}

// 농장별 주문 링크를 로그로 출력 (링크에 토큰이 들어 있으니 각 사장님께만 전달)
function 농장링크_보기() {
  const page = 'https://lor3791-boop.github.io/luka-piglets/saryo/';
  rows_(ledger_().getSheetByName('농장')).forEach(x => Logger.log(x.o['농장'] + '  ' + page + '#f=' + x.o['토큰']));
  Logger.log('승인 화면: ' + page + 'admin.html#k=' + prop_('ADMIN_KEY'));
}

// ───────── 기초자료 읽기 ─────────
function farms_() {
  return rows_(ledger_().getSheetByName('농장')).map(x => x.o).filter(o => String(o['사용']).toUpperCase() !== 'N');
}
function history_(farmName) {
  const all = rows_(base_().getSheetByName('입고이력')).map(x => x.o);
  const items = {};
  const dongs = {};
  all.filter(o => !farmName || String(o['앱 농장명']).trim() === farmName).forEach(o => {
    const f = String(o['앱 농장명']).trim();
    const key = f + '|' + o['제품코드'];
    const q = Number(o['수량(kg)']) || 0;
    const d = day_(o['입고일']);
    const it = items[key] || (items[key] = { farm: f, name: o['품목명'], code: String(o['제품코드']), n: 0, min: q, max: q, last: '', lastQty: q });
    it.n++; it.min = Math.min(it.min, q); it.max = Math.max(it.max, q);
    if (d >= it.last) { it.last = d; it.lastQty = q; }
    String(o['메모(동)'] || '').split(/[,\s]+/).filter(s => /동$/.test(s)).forEach(s => { (dongs[f] = dongs[f] || {})[s] = 1; });
  });
  const list = Object.values(items).sort((a, b) => b.last.localeCompare(a.last) || b.n - a.n);
  return { items: list, dongs: Object.fromEntries(Object.entries(dongs).map(([f, s]) => [f, Object.keys(s).sort()])) };
}
function allItems_() {
  return rows_(base_().getSheetByName('전체품목')).map(x => x.o)
    .filter(o => String(o['단위']).toUpperCase() === 'KG')
    .map(o => ({ name: o['품목명'], code: String(o['제품코드']) }));
}

// ───────── 마감 계산 ─────────
// 평일 입고: 전날 17:30 / 일·월 입고: 토요일 12:00 (공휴일은 반영 안 함)
function deadline_(dateStr) {
  const d = new Date(dateStr + 'T00:00:00+09:00');
  const dow = Number(Utilities.formatDate(d, 'Asia/Seoul', 'u')) % 7; // 0=일
  const back = dow === 0 ? 1 : dow === 1 ? 2 : 1;
  const t = new Date(d.getTime() - back * 86400000);
  const hm = (dow === 0 || dow === 1) ? 'T12:00:00+09:00' : 'T17:30:00+09:00';
  return new Date(Utilities.formatDate(t, 'Asia/Seoul', 'yyyy-MM-dd') + hm);
}

// ───────── 웹 요청 ─────────
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function farmByToken_(t) { return t ? farms_().find(o => String(o['토큰']) === String(t)) : null; }
function isAdmin_(k) { return k && k === prop_('ADMIN_KEY'); }

function doGet(e) {
  try {
    const p = e.parameter || {};
    if (p.a === 'farm') {
      const f = farmByToken_(p.f);
      if (!f) return out_({ ok: false, err: '링크를 다시 확인해 주세요' });
      const h = history_(f['농장']);
      const dongs = String(f['동목록'] || '').split(/[,\s]+/).filter(Boolean);
      return out_({ ok: true, farm: f['농장'], dongs: dongs.length ? dongs : (h.dongs[f['농장']] || []),
        items: h.items.slice(0, 12), orders: orders_(f['농장'], 10) });
    }
    if (p.a === 'admin') {
      if (!isAdmin_(p.k)) return out_({ ok: false, err: '키가 맞지 않습니다' });
      const h = history_();
      const farms = farms_().map(f => ({ name: f['농장'],
        dongs: String(f['동목록'] || '').split(/[,\s]+/).filter(Boolean).concat(h.dongs[f['농장']] || []).filter((v, i, a) => a.indexOf(v) === i),
        items: h.items.filter(it => it.farm === f['농장']).slice(0, 12) }));
      return out_({ ok: true, farms: farms, all: allItems_(), orders: orders_(null, 40) });
    }
    return out_({ ok: true, ping: fmt_(new Date()) });
  } catch (err) { return out_({ ok: false, err: String(err.message || err) }); }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const b = JSON.parse(e.postData.contents || '{}');
    if (b.a === 'order') return out_(newOrder_(b));
    if (b.a === 'act') {
      if (!isAdmin_(b.k)) return out_({ ok: false, err: '키가 맞지 않습니다' });
      return out_(act_(b.id, b.act, '승인화면'));
    }
    return out_({ ok: false, err: '알 수 없는 요청' });
  } catch (err) { return out_({ ok: false, err: String(err.message || err) }); }
  finally { lock.releaseLock(); }
}

function orders_(farmName, n) {
  const sh = ledger_().getSheetByName('주문');
  return rows_(sh).map(x => x.o).filter(o => !farmName || o['농장'] === farmName)
    .sort((a, b) => new Date(b['접수시각']) - new Date(a['접수시각'])).slice(0, n)
    .map(o => ({ id: o['주문ID'], at: fmt_(o['접수시각']), farm: o['농장'], dong: o['동'], item: o['품목'], qty: o['수량kg'],
      mix: o['사료혼합'] === 'Y', bin: o['빈이동'] === 'Y', date: day_(o['입고희망일']), due: fmt_(o['마감시각']),
      st: o['상태'], odd: o['평소와다름'], memo: o['비고'], via: o['접수경로'] }));
}

// ───────── 주문 접수 ─────────
function newOrder_(b) {
  let farmName, via, status = '접수대기';
  if (isAdmin_(b.k)) { farmName = b.farm; via = b.voice ? '음성' : '부장님'; if (b.approve) status = '승인'; }
  else { const f = farmByToken_(b.f); if (!f) return { ok: false, err: '링크를 다시 확인해 주세요' }; farmName = f['농장']; via = '농장'; }
  const f = farms_().find(o => o['농장'] === farmName);
  if (!f) return { ok: false, err: '농장을 찾을 수 없습니다' };
  const qty = Math.round(Number(b.qty));
  if (!b.item || !(qty > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) return { ok: false, err: '품목·수량·입고희망일을 확인해 주세요' };

  const h = history_(farmName).items;
  const known = h.find(it => it.code === String(b.code) || it.name === b.item);
  const odd = !known ? '처음 보는 품목' : (qty < known.min * 0.9 || qty > known.max * 1.1) ? '평소 수량 범위 밖(' + known.min + '~' + known.max + 'kg)' : '';
  const due = deadline_(b.date);
  const now = new Date();
  const id = fmt_(now, 'yyMMdd-HHmmss') + '-' + rand_(3);
  const row = {
    '주문ID': id, '접수시각': now, '농장': farmName, '비육장코드': f['비육장코드'], '비육장명': f['비육장명'],
    '동': b.dong || '', '품목': b.item, '제품코드': b.code || (known && known.code) || '', '수량kg': qty,
    '사료혼합': b.mix ? 'Y' : 'N', '빈이동': b.bin ? 'Y' : 'N', '입고희망일': b.date, '마감시각': due,
    '상태': status, '승인시각': status === '승인' ? now : '', '승인방법': status === '승인' ? via : '', 'SFA입력시각': '',
    '비고': (now > due ? '마감 지남 ' : '') + (b.memo || ''), '접수경로': via, '평소와다름': odd, '마지막알림': now
  };
  ledger_().getSheetByName('주문').appendRow(ORDER_HEAD.map(k => row[k]));

  if (status === '승인') tgSend_('🎤 ' + via + ' 주문 승인\n' + sfaText_(row), [[btn_('✅ SFA 입력완료', 'dn:' + id)]]);
  else tgSend_('📥 새 주문 (' + farmName + ')\n' + line_(row) + (odd ? '\n⚠️ ' + odd : '') + (now > due ? '\n⛔ 마감 지남' : ''),
    [[btn_('✅ 승인', 'ap:' + id), btn_('⏸ 보류', 'ho:' + id)]]);
  return { ok: true, id: id, due: fmt_(due), odd: odd };
}

// ───────── 상태 바꾸기 (승인화면·텔레그램 공용) ─────────
function act_(id, act, how) {
  const sh = ledger_().getSheetByName('주문');
  const x = rows_(sh).find(x => x.o['주문ID'] === id);
  if (!x) return { ok: false, err: '주문을 찾을 수 없습니다' };
  const set = (k, v) => sh.getRange(x.r, C[k] + 1).setValue(v);
  const st = x.o['상태'];
  if (act === 'approve') {
    if (st !== '접수대기' && st !== '보류') return { ok: false, err: '이미 ' + st };
    set('상태', '승인'); set('승인시각', new Date()); set('승인방법', how);
    x.o['상태'] = '승인';
    tgSend_('📋 SFA 입력용\n' + sfaText_(x.o), [[btn_('✅ SFA 입력완료', 'dn:' + id)]]);
  } else if (act === 'hold') {
    if (st !== '접수대기') return { ok: false, err: '이미 ' + st };
    set('상태', '보류');
  } else if (act === 'done') {
    if (st !== '승인') return { ok: false, err: '승인된 주문만 입력완료 처리됩니다 (지금: ' + st + ')' };
    set('상태', 'SFA입력'); set('SFA입력시각', new Date());
  } else if (act === 'checked') {
    if (st !== 'SFA입력') return { ok: false, err: 'SFA 입력된 주문만 확인 처리됩니다' };
    set('상태', '현황확인완료');
  } else if (act === 'cancel') {
    if (st === 'SFA입력' || st === '현황확인완료') return { ok: false, err: 'SFA에 들어간 주문은 SFA에서 취소해 주세요' };
    set('상태', '취소');
  } else return { ok: false, err: '알 수 없는 동작' };
  return { ok: true };
}

// ───────── 텔레그램 ─────────
function tg_(method, payload) {
  const token = prop_('TG_TOKEN');
  if (!token) return { ok: false };
  const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(payload || {}), muteHttpExceptions: true });
  return JSON.parse(r.getContentText() || '{}');
}
function btn_(text, data) { return { text: text, callback_data: data }; }
function tgSend_(text, kb) {
  const chat = prop_('TG_CHAT_ID');
  if (!chat) return;
  tg_('sendMessage', Object.assign({ chat_id: chat, text: text }, kb ? { reply_markup: { inline_keyboard: kb } } : {}));
}
function line_(o) {
  return o['농장'] + (o['동'] ? ' ' + o['동'] : '') + ' · ' + o['품목'] + ' ' + Number(o['수량kg']).toLocaleString() + 'kg'
    + (o['사료혼합'] === 'Y' ? ' · 혼합' : '') + (o['빈이동'] === 'Y' ? ' · 빈이동' : '')
    + '\n입고 ' + day_(o['입고희망일']) + ' · 마감 ' + md_(o['마감시각']);
}
// SFA 화면 순서대로: 비육장 → 입고희망일 → 제품·수량·혼합·메모(동) → 스크류
function sfaText_(o) {
  return '비육장: ' + o['비육장코드'] + ' ' + o['비육장명']
    + '\n입고희망일: ' + day_(o['입고희망일'])
    + '\n제품: ' + o['품목'] + (o['제품코드'] ? ' (' + o['제품코드'] + ')' : '')
    + '\n수량: ' + o['수량kg'] + ' kg'
    + '\n사료혼합: ' + (o['사료혼합'] === 'Y' ? '체크' : '안 함')
    + '\n메모(동): ' + (o['동'] || '-')
    + '\n스크류: ' + (o['빈이동'] === 'Y' ? '스크류 사료이동(배송 간 스크류장비 지참 요청)' : '추가 요구사항 없음')
    + '\n마감: ' + md_(o['마감시각']);
}

// 1분마다: 텔레그램 버튼 누른 것 처리 (웹훅 대신 가져오기 방식)
function 텔레그램_확인() {
  if (!prop_('TG_TOKEN') || !prop_('TG_CHAT_ID')) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    const off = Number(prop_('TG_OFFSET') || 0);
    const res = tg_('getUpdates', { offset: off, timeout: 0, allowed_updates: ['callback_query', 'message'] });
    if (!res.ok) log_('텔레그램 오류', JSON.stringify(res).slice(0, 300));
    setProp_('LAST_POLL', fmt_(new Date(), 'yyyy-MM-dd HH:mm:ss'));
    (res.result || []).forEach(u => {
      setProp_('TG_OFFSET', u.update_id + 1);
      const q = u.callback_query;
      if (!q || String(q.message && q.message.chat.id) !== prop_('TG_CHAT_ID')) return;
      const [k, id] = String(q.data || '').split(':');
      const act = { ap: 'approve', ho: 'hold', dn: 'done' }[k];
      let r;
      try { r = act ? act_(id, act, '텔레그램') : { ok: false, err: '알 수 없는 버튼' }; }
      catch (e) { r = { ok: false, err: String(e.message || e) }; }
      log_('버튼', q.data + ' → ' + (r.ok ? '완료' : r.err));
      const label = { approve: '✅ 승인됨', hold: '⏸ 보류됨', done: '✅ SFA 입력완료' }[act];
      tg_('answerCallbackQuery', { callback_query_id: q.id, text: r.ok ? label : r.err });
      if (r.ok) tg_('editMessageText', { chat_id: q.message.chat.id, message_id: q.message.message_id,
        text: q.message.text + '\n\n' + label + ' ' + fmt_(new Date(), 'HH:mm') });
    });
  } catch (e) { log_('텔레그램_확인 오류', e.stack || e); }
  finally { lock.releaseLock(); }
}

// ───────── 5분마다: 반복 알림 · 자동 접수 · 아침/저녁 요약 ─────────
function 마감_점검() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    const sh = ledger_().getSheetByName('주문');
    const now = new Date();
    rows_(sh).forEach(x => {
      const o = x.o;
      if (o['상태'] !== '접수대기' && o['상태'] !== '승인') return;
      const due = new Date(o['마감시각']);
      const left = (due - now) / 60000;
      if (left < -60 * 24) return; // 하루 넘게 지난 건 요약에서만
      const gap = (now - new Date(o['마지막알림'] || 0)) / 60000;

      if (o['상태'] === '접수대기') {
        if (left <= 30 && left > 0 && !o['평소와다름']) {
          act_(o['주문ID'], 'approve', '자동(마감 30분 전)');
          tgSend_('🤖 마감 30분 전이라 자동 승인했습니다\n' + line_(o));
          sh.getRange(x.r, C['마지막알림'] + 1).setValue(now);
          return;
        }
        const every = left <= 120 ? 15 : 30;
        if (gap >= every) {
          tgSend_((left <= 120 ? '⏰ 마감 ' + Math.max(0, Math.round(left)) + '분 전 · 승인 필요\n' : '🔔 승인 대기\n') + line_(o)
            + (o['평소와다름'] ? '\n⚠️ ' + o['평소와다름'] + ' → 자동 접수 안 함' : ''),
            [[btn_('✅ 승인', 'ap:' + o['주문ID']), btn_('⏸ 보류', 'ho:' + o['주문ID'])]]);
          sh.getRange(x.r, C['마지막알림'] + 1).setValue(now);
        }
      } else if (o['상태'] === '승인' && left <= 120 && gap >= 15) {
        tgSend_('⏰ 승인됐지만 SFA 입력 전 · 마감 ' + Math.max(0, Math.round(left)) + '분 전\n' + sfaText_(o),
          [[btn_('✅ SFA 입력완료', 'dn:' + o['주문ID'])]]);
        sh.getRange(x.r, C['마지막알림'] + 1).setValue(now);
      }
    });

    const h = Number(fmt_(now, 'H'));
    const slot = fmt_(now, 'yyyyMMdd') + '-' + h;
    if ((h === 7 || h === 18) && prop_('SUM_LAST') !== slot) {
      setProp_('SUM_LAST', slot);
      const open = rows_(sh).map(x => x.o).filter(o => ['접수대기', '보류', '승인'].indexOf(o['상태']) >= 0);
      tgSend_((h === 7 ? '🌅 아침' : '🌆 저녁') + ' 미처리 ' + open.length + '건'
        + open.map(o => '\n· [' + o['상태'] + '] ' + o['농장'] + ' ' + o['품목'] + ' ' + o['수량kg'] + 'kg / 마감 ' + fmt_(o['마감시각'], 'M/d HH:mm')).join(''));
    }
  } catch (e) { log_('마감_점검 오류', e.stack || e); }
  finally { lock.releaseLock(); }
}
