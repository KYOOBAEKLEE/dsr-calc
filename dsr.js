// DSR 계산기 — 기준 확인일 2026-12-08 (금융위 3단계 스트레스 DSR 2025-05-20, 10·15 대책 FAQ 2025-10-15)
// DSR = 모든 가계대출의 연간 원리금 상환액 ÷ 연소득. 은행 40%, 2금융 50%.
function pmt(ratePct, n) { var r = ratePct / 1200; return r ? r / (1 - Math.pow(1 + r, -n)) : 1 / n; }

// 대출 1건의 DSR용 연간 원리금. kind: mort(주담대) credit(신용) minus(마통, P=한도) jeonse(전세, 이자만) other(비주택담보) none(DSR 제외)
// method: annuity(원리금균등) equal(원금균등) bullet(만기일시), months: 남은 만기
function annualPay(kind, P, ratePct, months, method) {
  var r = ratePct / 100;
  if (!(P > 0) || kind === 'none') return 0;
  if (kind === 'jeonse') return P * r;                        // 원금 제외, 이자만(10·15 대책)
  if (kind === 'minus') return P / 5 + P * r;                 // 약정 한도를 5년에 나눠 갚는다고 간주
  if (kind === 'other') return P / 8 + P * r;                 // 비주택담보 8년 간주
  if (kind === 'credit') {
    if (method === 'bullet') return P / 5 + P * r;            // 일시상환 신용대출 5년 간주
    months = Math.min(months, 120);                           // 분할상환은 실제 만기, 최장 10년
  }
  if (method === 'annuity') return 12 * P * pmt(ratePct, months);
  var years = months / 12;
  if (method === 'equal') {                                   // 첫 1년 원금 + 이자(줄어드는 잔액 기준) — shortcut: 첫해 기준, 은행마다 평균값을 쓸 수 있음
    var m = Math.min(12, months), prin = P / months, s = 0;
    for (var i = 0; i < m; i++) s += (P - prin * i) * ratePct / 1200;
    return prin * m + s;
  }
  return P / years + P * r;                                   // 만기일시 주담대: 원금 ÷ 만기
}

// 주담대 스트레스 금리 적용비율. type: var mixed periodic, fixYears: 고정기간(혼합형) 또는 변동주기(주기형), stage: 3 또는 2(지방 유예)
function mortRatio(type, fixYears, termYears, stage) {
  if (type === 'var' || fixYears < 5) return 1;
  var s = fixYears / termYears, k = s < 0.3 ? 0 : s < 0.5 ? 1 : s < 0.7 ? 2 : 3;
  var T = { mixed: { 3: [0.8, 0.6, 0.4, 0], 2: [0.6, 0.4, 0.2, 0] }, periodic: { 3: [0.4, 0.3, 0.2, 0], 2: [0.3, 0.2, 0.1, 0] } };
  return T[type][stage][k];
}
// 신용대출 적용비율: 잔액 1억 이하 미적용, 변동·3년 미만 고정 100%, 3~5년 고정 60%, 5년 이상 고정 미적용
function creditRatio(type, termYears, totalCredit) {
  if (totalCredit <= 1e8) return 0;
  if (type === 'var' || termYears < 3) return 1;
  return termYears < 5 ? 0.6 : 0;
}

// 수도권·규제지역 주택구입 주담대 한도(10·15 대책): 15억 이하 6억, 25억 이하 4억, 초과 2억
function priceCap(price) { return price <= 15e8 ? 6e8 : price <= 25e8 ? 4e8 : 2e8; }

// DSR 기준 최대 대출: 연간 원리금이 원금에 비례하므로 남은 여력 ÷ 1원당 연간 원리금
function maxByDsr(income, limitPct, existingAnnual, kind, ratePct, months, method) {
  var room = income * limitPct / 100 - existingAnnual;
  return room > 0 ? room / annualPay(kind, 1, ratePct, months, method) : 0;
}

if (typeof module !== 'undefined') module.exports = { pmt: pmt, annualPay: annualPay, mortRatio: mortRatio, creditRatio: creditRatio, priceCap: priceCap, maxByDsr: maxByDsr };

// 검증: node dsr.js
if (typeof require !== 'undefined' && require.main === module) {
  var a = require('assert');
  var near = function (v, e, tol) { a.ok(Math.abs(v - e) <= tol, v + ' != ' + e); };
  var mort = function (inc, st, type, stage) { return maxByDsr(inc, 40, 0, 'mort', 4.2 + st * mortRatio(type, 5, 30, stage), 360, 'annuity') / 1e8; };
  // 금융위 3단계 안건 PDF 예시(소득 1억, 30년 원리금균등, 4.2%, 수도권 1.5%): 변동 5.7억, 혼합(5년) 5.9억, 주기(5년) 6.4억
  near(mort(1e8, 1.5, 'var', 3), 5.7, 0.05); near(mort(1e8, 1.5, 'mixed', 3), 5.9, 0.05); near(mort(1e8, 1.5, 'periodic', 3), 6.4, 0.05);
  // 지방(0.75%, 2단계 비율): 혼합 6.5억, 주기 6.6억
  near(mort(1e8, 0.75, 'mixed', 2), 6.5, 0.05); near(mort(1e8, 0.75, 'periodic', 2), 6.6, 0.05);
  // 소득 5천만: 2.9억 / 3.0억 / 3.2억
  near(mort(5e7, 1.5, 'var', 3), 2.9, 0.05); near(mort(5e7, 1.5, 'mixed', 3), 3.0, 0.05); near(mort(5e7, 1.5, 'periodic', 3), 3.2, 0.05);
  // 신용대출(소득 1억, 5년 만기일시, 5.5%): 변동 1.48억, 3~5년 고정(60%) 1.51억 — 문서는 억 단위 둘째 자리
  near(maxByDsr(1e8, 40, 0, 'credit', 5.5 + 1.5 * creditRatio('var', 5, 2e8), 60, 'bullet') / 1e8, 1.48, 0.01);
  near(maxByDsr(1e8, 40, 0, 'credit', 5.5 + 1.5 * creditRatio('fixed', 4, 2e8), 60, 'bullet') / 1e8, 1.51, 0.01);
  // 10·15 FAQ: 소득 5천만, 전세대출 1억 → DSR 약 7.4%p (금리 3.7% 가정), 2억 → 약 14%p
  near(annualPay('jeonse', 1e8, 3.7, 24) / 5e7 * 100, 7.4, 0.05); near(annualPay('jeonse', 2e8, 3.5, 24) / 5e7 * 100, 14, 0.05);
  // 비율 경계: 고정 5년 미만은 100%, 21/30=70% 이상은 미적용, 9/30=30% 경계는 다음 칸
  a.strictEqual(mortRatio('mixed', 3, 30, 3), 1); a.strictEqual(mortRatio('periodic', 21, 30, 3), 0); a.strictEqual(mortRatio('mixed', 9, 30, 3), 0.6);
  a.strictEqual(creditRatio('var', 5, 1e8), 0);
  // 주택가격별 한도
  a.deepStrictEqual([priceCap(15e8), priceCap(15e8 + 1), priceCap(25e8), priceCap(26e8)], [6e8, 4e8, 4e8, 2e8]);
  // 상환방식: 마통 1천만 5% → 200만+50만, 원금균등 1.2억 10년 6%: 원금 1,200만 + 첫해 이자
  a.strictEqual(annualPay('minus', 1e7, 5, 0), 2.5e6);
  near(annualPay('mort', 1.2e8, 6, 120, 'equal'), 1.2e7 + 6.87e6, 1);
  a.strictEqual(annualPay('none', 1e8, 5, 60, 'bullet'), 0);
  // 분할 신용대출 만기 상한 10년: 15년 넣어도 10년과 같다
  a.strictEqual(annualPay('credit', 1e8, 5, 180, 'annuity'), annualPay('credit', 1e8, 5, 120, 'annuity'));
  // 여력 없으면 0
  a.strictEqual(maxByDsr(5e7, 40, 3e7, 'mort', 5, 360, 'annuity'), 0);
  console.log('ok DSR 검증 통과');
}
