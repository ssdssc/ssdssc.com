-- Opens the public leaderboard scores every minute, day and night. The website itself starts
-- a new read of the WhatsApp votes when the numbers are more than about 2 minutes old.
-- Touches no tables. Safe to run again.
-- To stop it: select cron.unschedule('esper-leaderboard-votes');
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('esper-leaderboard-votes', '* * * * *', $$
  select net.http_get(
    url := 'https://ssdssc.com/api/esper/mpsu/leaderboard',
    timeout_milliseconds := 20000
  )
$$);
