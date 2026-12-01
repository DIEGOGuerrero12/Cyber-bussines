-- Retira el envío al dispositivo y conserva los avisos de la app.
do $$
declare
  job_id bigint;
begin
  if to_regclass('cron.job') is not null then
    for job_id in select jobid from cron.job where jobname = 'yoltlalli-event-reminders'
    loop
      perform cron.unschedule(job_id);
    end loop;
  end if;
end;
$$;

revoke execute on function public.claim_push_reminders() from service_role;
revoke execute on function public.claim_push_community() from service_role;
