-- Internal exception history. Monitor the affected request only. Never replay mail.
create table kapukai_zoom.exceptions(
  id bigint generated always as identity primary key,
  intent_id uuid not null references kapukai_zoom.preferences(intent_id) on delete cascade,
  cause text not null check(cause in ('reconcile_crm','review_consent','reconcile_mail')),
  detected_at timestamptz not null default now(), last_observed_at timestamptz not null default now(),
  ended_at timestamptz, disposition text, resulting_stage text
);
alter table kapukai_zoom.exceptions enable row level security;
revoke all on kapukai_zoom.exceptions from public,anon,authenticated,service_role;
create unique index kapukai_zoom_open_issue on kapukai_zoom.exceptions(intent_id,cause) where ended_at is null;
create function kapukai_zoom.observe() returns void language plpgsql security invoker set search_path='' as $$
begin
 if not pg_try_advisory_xact_lock(hashtextextended('kapukai_zoom.observe',0)) then return; end if;
 insert into kapukai_zoom.exceptions(intent_id,cause)
 select intent_id,stage from kapukai_zoom.lifecycle
 where stage in ('reconcile_mail','review_consent','reconcile_crm')
 on conflict(intent_id,cause) where ended_at is null do update set last_observed_at=now();
 update kapukai_zoom.exceptions x
 set ended_at=now(),last_observed_at=now(),resulting_stage=l.stage,
 disposition=case when x.cause='reconcile_crm' and l.stage='confirmed_interest' then 'sync_verified'
 when l.stage in ('withdrawn','superseded','expired','suppressed') then 'stopped_without_outreach'
 when x.cause='reconcile_mail' and l.confirmed_at is not null then 'confirmation_observed'
 else 'changed_review_required' end
 from kapukai_zoom.lifecycle l
 where x.intent_id=l.intent_id and x.ended_at is null and x.cause<>l.stage;
end $$;
revoke execute on function kapukai_zoom.observe() from public,anon,authenticated,service_role;
select kapukai_zoom.observe();
select cron.schedule('kapukai-zoom-observe-hourly','17 * * * *','select kapukai_zoom.observe();');

