-- Additive. Reuse the Join registry, confirmation token, consent audit and CRM outbox.
create schema kapukai_zoom;
revoke all on schema kapukai_zoom from public,anon,authenticated,service_role;
create table kapukai_zoom.preferences (
  intent_id uuid primary key references public.kapukai_scoped_intents(id) on delete cascade,
  slots text[] not null check (slots <@ array['weekly','weekend','popup']::text[] and cardinality(slots)<=3 and array_position(slots,null) is null),
  preference_version text not null default 'zoom-v1-2026-12-20',
  source_path text not null default '/join/zoom',
  recorded_at timestamptz not null default now()
);
alter table kapukai_zoom.preferences enable row level security;
revoke all on kapukai_zoom.preferences from public,anon,authenticated,service_role;
-- This RPC has a single server-side caller. No user-supplied delivery/confirmation state.
create function public.kapukai_zoom_request_v1(
 p_email text,p_topics text[],p_token_hash text,p_request_id uuid,p_consent_version text,
 p_newsletter_cadence text,p_tool_interests text[],p_slots text[])
returns jsonb language plpgsql security invoker set search_path='' as $$
declare res jsonb;
begin
 if p_slots is null or array_position(p_slots,null) is not null or
    cardinality(p_slots)<>(select count(distinct s) from unnest(p_slots) s)
    or not p_slots <@ array['weekly','weekend','popup']::text[]
    or (cardinality(p_slots)>0) is distinct from ('free_classes'=any(p_topics))
    or p_consent_version is distinct from 'kapukai-scoped-v2-2026-10-08'
 then raise exception 'INVALID_ZOOM_CHOICES'; end if;
 if public.kapukai_scoped_is_open() is not true then raise exception 'SIGNUP_PAUSED'; end if;
 res:=public.kapukai_scoped_request(p_email,p_topics,p_token_hash,p_request_id,p_consent_version,'/join',p_newsletter_cadence,p_tool_interests);
 if res->>'result'='created' then
   insert into kapukai_zoom.preferences(intent_id,slots) values((res->>'intent_id')::uuid,p_slots);
 end if;
 return res;
end $$;
grant usage on schema kapukai_zoom to service_role;
grant insert(intent_id,slots) on kapukai_zoom.preferences to service_role;
revoke execute on function public.kapukai_zoom_request_v1(text,text[],text,uuid,text,text,text[],text[]) from public,anon,authenticated;
grant execute on function public.kapukai_zoom_request_v1(text,text[],text,uuid,text,text,text[],text[]) to service_role;
-- Internal review only. Derive status from the current source every time. No second mailing list.
create view kapukai_zoom.lifecycle with (security_invoker=true) as
select z.intent_id,i.registry_id,z.slots,i.requested_at,i.confirmed_at,i.delivery_state,
 case
 when r.status in ('suppressed','unsubscribed') or co.hubspot_email_optout is true
 or exists(select 1 from public.kapukai_crm_exclusions e where e.email_hash=private.kapukai_crm_email_hash(r.email)) then 'suppressed'
 when i.state in ('canceled','unsubscribed') then 'withdrawn'
 when i.state='pending' and i.expires_at<=now() then 'expired'
 when i.state='pending' and (i.delivery_state in ('unknown','failed') or (i.delivery_state='pending' and i.requested_at<now()-interval '15 minutes')) then 'reconcile_mail'
 when i.state='pending' then 'awaiting_confirmation'
 when cardinality(z.slots)=0 then 'other_interests_only'
 when s.state='unsubscribed' then 'withdrawn'
 when s.last_intent_id is distinct from z.intent_id then 'superseded'
 when i.state is distinct from 'confirmed' or s.state is distinct from 'confirmed'
 or s.confirmed_at is null or i.confirmed_at is null or s.revoked_at is not null then 'review_consent'
 when co.state is distinct from 'synced' or co.synced_generation is distinct from co.generation
 or co.hubspot_email_optout is null then 'reconcile_crm'
 else 'confirmed_interest' end as stage
from kapukai_zoom.preferences z join public.kapukai_scoped_intents i on i.id=z.intent_id
join public.kapukai_interest_registry r on r.id=i.registry_id
left join public.kapukai_scoped_subscriptions s on s.registry_id=i.registry_id and s.topic='free_classes'
left join public.kapukai_crm_outbox co on co.email=r.email;
revoke all on kapukai_zoom.lifecycle from public,anon,authenticated,service_role;
create view kapukai_zoom.dashboard with (security_invoker=true) as
select stage,count(*) as requests,
 count(*) filter(where 'weekly'=any(slots)) as weekly,
 count(*) filter(where 'weekend'=any(slots)) as weekend,
 count(*) filter(where 'popup'=any(slots)) as popup,
 min(requested_at) as oldest_request,
 case stage when 'reconcile_mail' then 'Check the Postmark receipt by intent before any resend'
 when 'reconcile_crm' then 'Check worker heartbeat, generation and opt-out sync'
 when 'review_consent' then 'Operator must reconcile the consent events'
 when 'confirmed_interest' then 'Review lab capacity and permissions before outreach'
 else 'No outreach' end as next_action
 from kapukai_zoom.lifecycle group by stage;
revoke all on kapukai_zoom.dashboard from public,anon,authenticated,service_role;
