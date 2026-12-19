-- 自動喚醒用的「心跳」：讓 Supabase 看到真正的資料庫寫入，避免免費專案被判定為不活躍而暫停。
--
-- Supabase 判斷活躍與否看的是資料庫的實際活動（查詢、寫入），只讀資料可能不夠
-- （2026-12 曾收到「活動不足、即將暫停」的警告信）。
-- GitHub 排程（.github/workflows/supabase-keepalive.yml）每天呼叫 tw_keepalive()，
-- 它只會更新下面這張表唯一的一列（時間與次數），不會動到攻略、留言、回報。
--
-- 使用方式：到 Supabase 後台 → SQL Editor，貼上整段執行一次即可（重複執行也沒關係）。

create table if not exists public.tw_keepalive (
  id         smallint    primary key default 1 check (id = 1),  -- 只允許一列
  last_ping  timestamptz not null default now(),                -- 最近一次喚醒時間
  pings      bigint      not null default 0                     -- 累計喚醒次數
);

-- 開啟 RLS 且不建立任何 policy：網頁和訪客都不能直接讀寫這張表
alter table public.tw_keepalive enable row level security;
revoke all on public.tw_keepalive from anon, authenticated;

insert into public.tw_keepalive (id) values (1) on conflict (id) do nothing;

-- 只能透過這個函式更新心跳；security definer 讓它以擁有者身分寫入這一列
create or replace function public.tw_keepalive()
returns timestamptz
language sql
security definer
set search_path = public
as $$
  update public.tw_keepalive
     set last_ping = now(), pings = pings + 1
   where id = 1
  returning last_ping;
$$;

revoke all on function public.tw_keepalive() from public;
grant execute on function public.tw_keepalive() to anon;
