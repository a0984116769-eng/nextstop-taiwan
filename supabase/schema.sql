-- =====================================================================
-- 台灣旅遊攻略（下一站・台灣）：資料表與存取規則
-- 依據：需求筆記.txt
--
-- 放在獨立的 Supabase 專案「下一站，台灣」，和國外版完全分開。
--
-- 規則摘要：
-- - 不需要登入，網頁一律用 anon（publishable key）連線。
-- - 任何人都可以讀攻略和留言。
-- - 攻略只能由伺服器端函式（generate-tw-guide，使用 service_role）新增，網頁不能直接新增。
-- - 任何人都可以新增留言和「資訊過時／錯誤」回報。
-- - 網頁上沒有人能修改或刪除任何資料；管理員在 Supabase 後台處理。
-- - 收藏只存在瀏覽器裡，不需要資料表。
--
-- 請在 Supabase 的 SQL Editor 確認內容後執行。可以重複執行。
-- =====================================================================


-- ---------------------------------------------------------------------
-- 攻略
-- ---------------------------------------------------------------------
create table if not exists public.tw_guides (
  -- 編號與建立時間：自動產生
  id               uuid        primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),

  -- 旅遊者請 AI 產生時輸入的條件
  req_county       text        not null check (char_length(btrim(req_county)) between 1 and 50),  -- 縣市
  req_area         text                 check (req_area is null or char_length(req_area) <= 300), -- 地區（鄉鎮、景區），複選時用「、」分隔，最多 5 個
  req_days         integer     not null check (req_days between 1 and 14),
  req_budget_twd   integer     not null check (req_budget_twd between 0 and 1000000),
  -- 出發地與交通工具（後來新增；舊攻略是空值，表示當時寫的是從台北、台中、高雄出發）
  req_origin       text                 check (req_origin is null or char_length(btrim(req_origin)) between 1 and 50),
  req_transport    text                 check (req_transport is null or req_transport in
                                          ('不指定', '高鐵', '台鐵', '客運', '自行開車', '騎機車', '飛機／船')),

  -- 攻略內容（AI 整理）
  county           text        not null check (char_length(btrim(county)) between 1 and 50),
  area             text        not null check (char_length(area) <= 300),
  days             integer     not null check (days between 1 and 14),        -- 建議天數
  season           text        not null check (char_length(season) <= 500),   -- 適合季節
  budget           text        not null check (char_length(budget) <= 1000),  -- 預算範圍
  getting_there    text        not null check (char_length(getting_there) <= 3000), -- 怎麼到這裡（從台北、台中、高雄）
  itinerary        jsonb       not null default '[]'::jsonb                   -- 每日行程與推薦路線、餐廳
                                check (jsonb_typeof(itinerary) = 'array'),
  transport        text        not null check (char_length(transport) <= 3000),   -- 當地交通
  lodging          text        not null check (char_length(lodging) <= 2000),     -- 住宿區域建議
  hotels           jsonb       not null default '[]'::jsonb                       -- 推薦住宿
                                check (jsonb_typeof(hotels) = 'array'),
  food             jsonb       not null default '[]'::jsonb                       -- 必吃美食：["…"]
                                check (jsonb_typeof(food) = 'array'),
  attractions      jsonb       not null default '[]'::jsonb                       -- 必去景點（含維基百科照片）
                                check (jsonb_typeof(attractions) = 'array'),
  souvenirs        jsonb       not null default '[]'::jsonb                       -- 必買伴手禮
                                check (jsonb_typeof(souvenirs) = 'array'),
  booking          text        not null check (char_length(booking) <= 3000),     -- 交通與預約須知
  notes            text        not null check (char_length(notes) <= 3000),       -- 注意事項
  sources          jsonb       not null default '[]'::jsonb                       -- 資料來源：[{ "title": "…", "url": "https://…" }]
                                check (jsonb_typeof(sources) = 'array'),
  compiled_on      date        not null default current_date,                     -- AI 整理的日期
  web_verified     boolean     not null default false,                            -- 是否有上網搜尋查證
  model            text        not null check (char_length(model) <= 100)         -- 使用的 AI 模型
);

create index if not exists tw_guides_created_at_idx
  on public.tw_guides (created_at desc);


-- ---------------------------------------------------------------------
-- 留言
-- ---------------------------------------------------------------------
create table if not exists public.tw_comments (
  id          uuid        primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  -- 攻略被刪除時，留言一起刪除
  guide_id    uuid        not null references public.tw_guides (id) on delete cascade,
  -- 暱稱可不填，最多 20 字；不要填真實姓名
  nickname    text        check (nickname is null or char_length(btrim(nickname)) between 1 and 20),
  body        text        not null check (char_length(btrim(body)) between 1 and 500)
);

create index if not exists tw_comments_guide_idx
  on public.tw_comments (guide_id, created_at);


-- ---------------------------------------------------------------------
-- 「資訊過時／錯誤」回報
-- ---------------------------------------------------------------------
create table if not exists public.tw_reports (
  id          uuid        primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  guide_id    uuid        not null references public.tw_guides (id) on delete cascade,
  kind        text        not null check (kind in ('資訊過時', '資訊錯誤')),
  detail      text        not null check (char_length(btrim(detail)) between 1 and 500)
);

create index if not exists tw_reports_guide_idx
  on public.tw_reports (guide_id);


-- ---------------------------------------------------------------------
-- 資料表權限（GRANT）
-- 這個專案不會自動開放新資料表，所以要明確給權限。
-- ---------------------------------------------------------------------
revoke all on table public.tw_guides, public.tw_comments, public.tw_reports
  from public, anon, authenticated;

grant usage on schema public to anon, service_role;

-- 攻略：anon 只能讀
grant select on table public.tw_guides to anon;

-- 留言：anon 可以讀，以及新增表單上的欄位（不能指定 id、created_at）
grant select on table public.tw_comments to anon;
grant insert (guide_id, nickname, body) on table public.tw_comments to anon;

-- 回報：anon 只能新增，不能讀（回報內容給管理員在後台看）
grant insert (guide_id, kind, detail) on table public.tw_reports to anon;

-- 伺服器端函式用 service_role 寫入攻略；管理員也可能透過它管理資料
grant select, insert, update, delete
  on table public.tw_guides, public.tw_comments, public.tw_reports
  to service_role;

-- 不給 anon 任何 update、delete：網頁上沒有人能修改或刪除資料。


-- ---------------------------------------------------------------------
-- 資料列安全（RLS）
-- service_role 不受 RLS 限制，所以下面只需要寫 anon 的規則。
-- ---------------------------------------------------------------------
alter table public.tw_guides   enable row level security;
alter table public.tw_comments enable row level security;
alter table public.tw_reports  enable row level security;

drop policy if exists "任何人可以讀台灣攻略" on public.tw_guides;
create policy "任何人可以讀台灣攻略"
  on public.tw_guides for select to anon
  using (true);

drop policy if exists "任何人可以讀台灣攻略留言" on public.tw_comments;
create policy "任何人可以讀台灣攻略留言"
  on public.tw_comments for select to anon
  using (true);

drop policy if exists "任何人可以新增台灣攻略留言" on public.tw_comments;
create policy "任何人可以新增台灣攻略留言"
  on public.tw_comments for insert to anon
  with check (true);

drop policy if exists "任何人可以新增台灣攻略回報" on public.tw_reports;
create policy "任何人可以新增台灣攻略回報"
  on public.tw_reports for insert to anon
  with check (true);

-- ---------------------------------------------------------------------
-- 已經建立過資料表的專案：補上後來新增的欄位（重複執行沒有影響）
-- ---------------------------------------------------------------------
alter table public.tw_guides
  add column if not exists req_origin text
    check (req_origin is null or char_length(btrim(req_origin)) between 1 and 50),
  add column if not exists req_transport text
    check (req_transport is null or req_transport in ('不指定', '高鐵', '台鐵', '客運', '自行開車', '騎機車', '飛機／船'));

-- 目的地地區改成複選（最多 5 個，用「、」分隔）：放寬地區欄位的長度
alter table public.tw_guides
  drop constraint if exists tw_guides_req_area_check,
  add constraint tw_guides_req_area_check check (req_area is null or char_length(req_area) <= 300),
  drop constraint if exists tw_guides_area_check,
  add constraint tw_guides_area_check check (char_length(area) <= 300);

-- 攻略沒有 anon 的新增規則：網頁不能直接新增攻略。
-- 三張表都沒有 update、delete 規則：網頁上不能修改或刪除。
