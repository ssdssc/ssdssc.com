-- Calls the leaderboard's live server on Render every 10 minutes, so the free plan does not
-- put it to sleep. The server saves its own address in mpsu_state under the key 'server';
-- until it has done that, the job does nothing. Safe to run again.
-- To stop it: select cron.unschedule('keep-esper-server-awake');
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('keep-esper-server-awake', '*/10 * * * *', $$
  select net.http_get(url := value->>'url', timeout_milliseconds := 10000)
  from public.mpsu_state
  where key = 'server' and value->>'url' like 'https://%.onrender.com'
$$);
