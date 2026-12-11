// 目的地地區複選：最多 5 個、移除、自己輸入、送出的資料、攻略頁顯示多個地區
const { chromium, devices } = require('playwright');
const h = require('./helpers');
const S = h.OUT;
const ok = h.ok;

// 這個測試裡把高雄的範例攻略改成 2 個地區（只影響這個測試）
const kh = h.GUIDES.find((g) => g.id === h.IDS.KAOHSIUNG);
kh.req_area = '駁二・鹽埕、旗津';
kh.area = '駁二・鹽埕、旗津';

(async () => {
  const b = await chromium.launch();
  const base = h.base();
  for (const [name, dev] of [['phone', devices['iPhone 13']], ['desk', { viewport: { width: 1280, height: 900 } }]]) {
    const ctx = await b.newContext({ ...dev, serviceWorkers: 'block' });
    await h.routeExternal(ctx);
    const calls = [];
    await ctx.route('**/functions/v1/generate-tw-guide', (r) => {
      const hd = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: hd, body: 'ok' });
      calls.push(JSON.parse(r.request().postData()));
      return r.fulfill({ status: 500, headers: hd, contentType: 'application/json', body: JSON.stringify({ error: '測試用，不真的產生' }) });
    });
    const pg = await ctx.newPage();
    pg.setDefaultTimeout(8000);
    const errs = [];
    pg.on('pageerror', (e) => errs.push(e.message));
    await pg.goto(base);
    await pg.evaluate(() => localStorage.setItem('tw-guide-install-dismissed', '1'));
    await pg.reload();
    await pg.waitForSelector('#g-country-select option', { state: 'attached' });
    const chips = () => pg.$$eval('#area-chips li span', (l) => l.map((x) => x.textContent));
    const sendAndWait = async () => {
      const n = calls.length;
      await pg.click('#gen-btn');
      await pg.waitForFunction((k) => document.querySelector('#gen-message').textContent.includes('失敗') && !document.querySelector('#gen-btn').disabled, n);
      return calls[calls.length - 1];
    };

    ok((await pg.textContent('label[for="g-city-select"]')).includes('最多 5 個'), name + '：地區欄位說明「可複選，最多 5 個」');
    ok(await pg.isHidden('#area-chips') && (await pg.textContent('#area-count')) === '', name + '：一開始沒有已選地區');

    // 依序選 3 個地區
    await pg.selectOption('#g-country-select', '花蓮縣');
    for (const a of ['太魯閣', '七星潭・花蓮市區', '鯉魚潭']) await pg.selectOption('#g-city-select', a);
    ok((await chips()).join('、') === '太魯閣、七星潭・花蓮市區、鯉魚潭', name + '：選了 3 個地區，依選的順序排列');
    ok((await pg.$eval('#g-city-select', (s) => s.value)) === '' && (await pg.$eval('#g-city-select', (s) => s.options[0].text)) === '＋ 再加一個地區', name + '：選完下拉選單回到「＋ 再加一個地區」');
    ok(await pg.$eval('#g-city-select', (s) => [...s.options].find((o) => o.value === '太魯閣').disabled), name + '：已選的地區在選單裡變成不能再選');
    ok((await pg.textContent('#area-count')).startsWith('已選 3／5 個地區，會統整成一份攻略'), name + '：顯示「已選 3／5 個地區，會統整成一份攻略」');
    ok((await pg.textContent('#area-count')).includes('行程會比較趕') === false, name + '：3 個地區、2 天，不提醒行程太趕');

    // 自己輸入：按 Enter 加入，「、」改成「・」
    await pg.selectOption('#g-city-select', '__other__');
    ok(await pg.isVisible('#g-city') && await pg.isVisible('#g-city-add'), name + '：選「其他地區」出現輸入框與「加入」按鈕');
    await pg.fill('#g-city', '壽豐、豐田');
    await pg.press('#g-city', 'Enter');
    ok((await chips())[3] === '壽豐・豐田' && await pg.isHidden('#g-city-other'), name + '：按 Enter 加入，「、」改成「・」，輸入框收起');
    ok(calls.length === 0, name + '：在輸入框按 Enter 不會送出表單');

    // 第 5 個 → 選滿
    await pg.selectOption('#g-city-select', '瑞穗・玉里');
    ok((await chips()).length === 5, name + '：選到 5 個');
    ok(await pg.$eval('#g-city-select', (s) => s.disabled && s.options[0].text === '已選滿 5 個地區'), name + '：選滿 5 個後下拉選單停用，顯示「已選滿 5 個地區」');
    await pg.fill('#g-days', '2');
    await pg.dispatchEvent('#g-days', 'input');
    ok((await pg.textContent('#area-count')).includes('行程會比較趕'), name + '：5 個地區只有 2 天，提醒行程會比較趕');
    if (name === 'phone') await pg.locator('#gen-form .row').nth(1).screenshot({ path: S + '/ma-full-' + name + '.png' });

    // 送出：5 個地區
    let last = await sendAndWait();
    ok(JSON.stringify(last.areas) === JSON.stringify(['太魯閣', '七星潭・花蓮市區', '鯉魚潭', '壽豐・豐田', '瑞穗・玉里']) && last.county === '花蓮縣' && !('area' in last), name + '：送出 5 個地區（areas）');
    ok((await pg.textContent('#gen-btn')).includes('搜尋'), name + '：失敗後按鈕恢復');

    // 移除 → 又可以選
    await pg.click('#area-chips li:nth-child(2) button');
    ok((await chips()).join('、') === '太魯閣、鯉魚潭、壽豐・豐田、瑞穗・玉里' && !(await pg.$eval('#g-city-select', (s) => s.disabled)), name + '：按 × 移除一個，下拉選單恢復可選');
    ok(!(await pg.$eval('#g-city-select', (s) => [...s.options].find((o) => o.value === '七星潭・花蓮市區').disabled)), name + '：移除的地區在選單裡可以再選');

    // 打了字沒按「加入」就送出：一併送出；重複的不加
    await pg.selectOption('#g-city-select', '__other__');
    await pg.fill('#g-city', '太魯閣');
    await pg.click('#g-city-add');
    ok((await chips()).length === 4, name + '：重複的地區不會再加一次');
    await pg.selectOption('#g-city-select', '__other__');
    await pg.fill('#g-city', '光復糖廠');
    last = await sendAndWait();
    ok(last.areas.length === 5 && last.areas[4] === '光復糖廠', name + '：輸入框打了字沒按「加入」，送出時一併加入');

    // 換縣市 → 全部清掉；只選 1 個時不寫「統整」
    await pg.selectOption('#g-country-select', '臺東縣');
    ok((await chips()).length === 0 && (await pg.textContent('#area-count')) === '' && (await pg.$eval('#g-city-select', (s) => s.options[0].text)) === '不指定，推薦 5 個地區', name + '：換縣市時已選的地區全部清掉');
    await pg.selectOption('#g-city-select', '綠島');
    ok((await pg.textContent('#area-count')) === '已選 1／5 個地區', name + '：只選 1 個時顯示「已選 1／5 個地區」');

    // 攻略頁：多個地區的攻略
    await pg.goto(base + '#/guide/' + h.IDS.KAOHSIUNG);
    await pg.waitForFunction(() => document.querySelector('#guide-meta').textContent.includes('高雄市'));
    ok((await pg.textContent('#guide-title')) === '高雄市・駁二・鹽埕、旗津', name + '：攻略標題列出多個地區');
    ok((await pg.textContent('#guide-meta')).includes('查詢條件：高雄市・駁二・鹽埕、旗津'), name + '：查詢條件列出多個地區');

    const overflow = await pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    ok(!overflow, name + '：沒有左右捲動');
    ok(errs.length === 0, name + '：沒有程式錯誤 ' + errs.join(' | '));
    await ctx.close();
  }
  await b.close();
  h.finish();
})().catch(async (e) => { h.crash(e); process.exit(1); });
