// 出發地、交通工具：表單、記住上次的選擇、攻略頁的查詢條件與導航連結
const { chromium, devices } = require('playwright');
const h = require('./helpers');
const S = h.OUT;
const ok = h.ok;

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
      const body = JSON.parse(r.request().postData());
      calls.push(body);
      if (!(body.areas || []).length) {
        const sg = JSON.parse(h.suggestBody());
        return r.fulfill({ status: 200, headers: hd, contentType: 'application/json', body: JSON.stringify({ ...sg, origin: body.origin, transport: body.transport }) });
      }
      return r.fulfill({ status: 500, headers: hd, contentType: 'application/json', body: JSON.stringify({ error: '測試用，不真的產生' }) });
    });
    const pg = await ctx.newPage();
    pg.setDefaultTimeout(8000);
    const errs = [];
    pg.on('pageerror', (e) => errs.push(e.message));
    await pg.goto(base);
    await pg.evaluate(() => { localStorage.setItem('tw-guide-install-dismissed', '1'); localStorage.removeItem('tw-guide-last-trip'); });
    await pg.reload();
    await pg.waitForSelector('#g-origin-select option', { state: 'attached' });

    // 欄位順序與預設值
    const labels = await pg.$$eval('#gen-form .field > label', (l) => l.map((x) => x.firstChild.textContent.trim()));
    ok(labels.slice(0, 5).join('、') === '出發地縣市、出發地地區、目的地縣市、目的地地區、交通工具', name + '：欄位依序是出發地縣市與地區、目的地縣市與地區、交通工具（' + labels.join('、') + '）');
    ok((await pg.$eval('#g-origin-select', (s) => s.value)) === '臺北市' && (await pg.inputValue('#g-origin')) === '臺北市', name + '：出發地縣市預設臺北市');
    ok((await pg.$eval('#g-origin-area-select', (s) => s.options[s.selectedIndex].text)) === '不指定' && (await pg.inputValue('#g-origin-area')) === '', name + '：出發地地區預設「不指定」');
    ok((await pg.$$eval('#g-origin-select optgroup option', (o) => o.length)) === 22, name + '：出發地列出 22 個縣市');
    const tpe = await pg.$$eval('#g-origin-area-select optgroup option', (o) => o.map((x) => x.value));
    ok(tpe.length === 12 && tpe[0] === '中正區' && tpe.includes('北投區'), name + '：臺北市列出 12 個行政區');
    const modes = await pg.$$eval('#g-transport option', (l) => l.map((x) => x.value));
    ok(modes.join('、') === '不指定、高鐵、台鐵、客運、自行開車、騎機車、飛機／船', name + '：交通工具 7 種（' + modes.join('、') + '）');
    ok((await pg.inputValue('#g-transport')) === '不指定', name + '：交通工具預設「不指定」');
    ok((await pg.$eval('#g-transport', (e) => e.tagName)) === 'SELECT' && !(await pg.$('#transport-picks')), name + '：交通工具是下拉選單，不是按鈕');
    const all = await pg.evaluate(() => Object.values(window.NEXTSTOP_DISTRICTS).reduce((n, a) => n + a.length, 0));
    ok(all === 368, name + '：全台鄉鎮市區共 368 個（' + all + '）');

    // 選出發地縣市、地區、交通工具 → 送出
    await pg.selectOption('#g-origin-select', '臺中市');
    const tc = await pg.$$eval('#g-origin-area-select optgroup option', (o) => o.map((x) => x.value));
    ok(tc.length === 29 && tc.includes('豐原區') && !tc.includes('北投區'), name + '：換成臺中市，地區換成臺中市的 29 區');
    await pg.selectOption('#g-origin-area-select', '豐原區');
    await pg.selectOption('#g-transport', '高鐵');
    await pg.selectOption('#g-country-select', '花蓮縣');
    await pg.locator('#gen-form').screenshot({ path: S + '/ot-form-' + name + '.png' });
    await pg.click('#gen-btn');
    await pg.waitForSelector('#suggest-card:not([hidden])');
    ok(calls[0] && calls[0].origin === '臺中市豐原區' && calls[0].transport === '高鐵' && calls[0].county === '花蓮縣', name + '：送出「臺中市豐原區」與交通工具 ' + JSON.stringify(calls[0]));
    ok((await pg.textContent('#suggest-sub')).startsWith('從臺中市豐原區出發（高鐵），'), name + '：推薦地區說明寫出發地與交通工具');

    // 按推薦卡片：出發地、交通工具跟著送出
    await pg.click('.suggest:nth-child(1) .suggest-btn');
    await pg.waitForFunction(() => document.querySelector('#gen-message').textContent.includes('失敗'));
    ok(calls[1].origin === '臺中市豐原區' && calls[1].transport === '高鐵' && calls[1].areas.length === 1, name + '：按推薦卡片，出發地與交通工具不變');

    // 換出發縣市 → 地區回到不指定
    await pg.selectOption('#g-origin-select', '新竹縣');
    ok((await pg.inputValue('#g-origin-area')) === '' && (await pg.$eval('#g-origin-area-select', (s) => s.value)) === '', name + '：換出發縣市時地區回到「不指定」');
    // 地區自己輸入（例如車站）
    await pg.selectOption('#g-origin-area-select', '__other__');
    ok(await pg.isVisible('#g-origin-area') && (await pg.evaluate(() => document.activeElement.id)) === 'g-origin-area', name + '：出發地區選「其他」出現輸入框並自動移過去');
    await pg.fill('#g-origin-area', '高鐵新竹站');
    await pg.selectOption('#g-city-select', '鯉魚潭');
    let n = calls.length;
    await pg.click('#gen-btn');
    await pg.waitForFunction(() => document.querySelector('#gen-message').textContent.includes('失敗') && !document.querySelector('#gen-btn').disabled);
    ok(calls.length === n + 1 && calls[n].origin === '新竹縣・高鐵新竹站', name + '：自己輸入的地點用「・」接在縣市後面：' + calls[n].origin);

    // 縣市自己輸入
    await pg.selectOption('#g-origin-select', '__other__');
    ok(await pg.isVisible('#g-origin') && (await pg.evaluate(() => document.activeElement.id)) === 'g-origin', name + '：出發縣市選「其他」出現輸入框並自動移過去');
    ok((await pg.$$eval('#g-origin-area-select option', (o) => o.length)) === 2, name + '：自訂縣市時地區只有「不指定」與「其他」');
    await pg.click('#gen-btn');
    ok((await pg.textContent('#gen-message')).includes('出發地縣市') && (await pg.getAttribute('#g-origin-select', 'aria-invalid')) === 'true', name + '：出發縣市空白時提醒並標紅框');
    n = calls.length;
    await pg.fill('#g-origin', '小琉球');
    await pg.selectOption('#g-transport', '自行開車');
    await pg.click('#gen-btn');
    await pg.waitForFunction((k) => document.querySelector('#gen-message').textContent.includes('失敗') && !document.querySelector('#gen-btn').disabled, n);
    ok(calls.length === n + 1 && calls[n].origin === '小琉球' && calls[n].transport === '自行開車', name + '：自己輸入的出發縣市與自行開車正確送出');

    // 下次打開記得上次的出發地與交通工具
    await pg.selectOption('#g-origin-select', '臺南市');
    await pg.selectOption('#g-origin-area-select', '永康區');
    await pg.click('#gen-btn');
    await pg.waitForFunction(() => document.querySelector('#gen-message').textContent.includes('失敗') && !document.querySelector('#gen-btn').disabled);
    await pg.reload();
    await pg.waitForSelector('#g-origin-select option', { state: 'attached' });
    ok((await pg.$eval('#g-origin-select', (s) => s.value)) === '臺南市' && (await pg.$eval('#g-origin-area-select', (s) => s.value)) === '永康區' &&
      (await pg.inputValue('#g-transport')) === '自行開車', name + '：重新打開記得上次的出發地（臺南市永康區）與交通工具（自行開車）');
    // 舊版存的格式（只有 origin）也讀得懂
    await pg.evaluate(() => localStorage.setItem('tw-guide-last-trip', '{"origin":"高雄市","transport":"台鐵"}'));
    await pg.reload();
    await pg.waitForSelector('#g-origin-select option', { state: 'attached' });
    ok((await pg.$eval('#g-origin-select', (s) => s.value)) === '高雄市' && (await pg.inputValue('#g-origin-area')) === '' && (await pg.inputValue('#g-transport')) === '台鐵', name + '：舊版存的出發地（高雄市）照樣帶入');
    await pg.evaluate(() => localStorage.setItem('tw-guide-last-trip', '{"originCounty":"<b>x</b>'.padEnd(80, 'x') + '","transport":"火箭"}'));
    await pg.reload();
    await pg.waitForSelector('#g-origin-select option', { state: 'attached' });
    ok((await pg.inputValue('#g-origin')) === '臺北市' && (await pg.inputValue('#g-transport')) === '不指定', name + '：儲存的資料不正確時回到預設');

    // 攻略頁：查詢條件與導航連結
    await pg.goto(base + '#/guide/' + h.IDS.HUALIEN);
    await pg.waitForSelector('#guide:not([hidden]) .route-nav');
    ok((await pg.textContent('#guide-meta')).includes('查詢條件：從臺北市出發到花蓮縣・太魯閣，台鐵，2 天'), name + '：攻略頁顯示出發地與交通工具');
    ok((await pg.getAttribute('.route-nav', 'href')).includes('travelmode=transit'), name + '：搭台鐵的攻略，導航用大眾運輸');
    await pg.goto(base + '#/guide/' + h.IDS.TAINAN);
    await pg.waitForFunction(() => document.querySelector('#guide-meta').textContent.includes('臺南市'));
    await pg.waitForSelector('#guide:not([hidden]) .route-nav');
    ok((await pg.textContent('#guide-meta')).includes('從高雄市出發到臺南市') && (await pg.getAttribute('.route-nav', 'href')).includes('travelmode=driving'), name + '：自行開車的攻略，導航改用開車路線');
    await pg.goto(base + '#/guide/' + h.IDS.YILAN);
    await pg.waitForFunction(() => document.querySelector('#guide-meta').textContent.includes('宜蘭縣'));
    const oldMeta = await pg.textContent('#guide-meta');
    ok(!oldMeta.includes('出發') && !oldMeta.includes('undefined') && !oldMeta.includes('null'), name + '：舊攻略沒有出發地，查詢條件照舊顯示');

    const overflow = await pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    ok(!overflow, name + '：沒有左右捲動');
    ok(errs.length === 0, name + '：沒有程式錯誤 ' + errs.join(' | '));
    await ctx.close();
  }
  await b.close();
  h.finish();
})().catch(h.crash);
