-- Synthetic. Run as one transaction, never commit. CRM intentionally excludes example.invalid.
begin;
set local role service_role;
do $check$
declare req uuid:=gen_random_uuid(); email_test text:='zoom-'||req::text||'@example.invalid'; h text:=encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'); answer jsonb; id1 uuid;
begin
 answer:=public.kapukai_zoom_request_v1(email_test,array['free_classes'],h,req,'kapukai-scoped-v2-2026-10-08','monthly','{}',array['weekly','popup']);
 if answer->>'result' is distinct from 'created' then raise exception 'request failed';end if;
 id1:=(answer->>'intent_id')::uuid;
 answer:=public.kapukai_zoom_request_v1(email_test,array['free_classes'],encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'),req,'kapukai-scoped-v2-2026-10-08','monthly','{}',array['weekly','popup']);
 if answer->>'result' is distinct from 'duplicate' then raise exception 'retry duplicated';end if;
 perform public.kapukai_scoped_mail_result(id1,'unknown',null);
 if public.kapukai_scoped_token(h,'inspect',null)->>'can_confirm' is distinct from 'true' then raise exception 'inspect failed';end if;
 if public.kapukai_scoped_token(h,'confirm',null)->>'result' is distinct from 'confirmed' then raise exception 'confirm failed';end if;
 if public.kapukai_scoped_token(h,'revoke',array['free_classes'])->>'result' is distinct from 'unsubscribed' then raise exception 'withdrawal failed';end if;
 perform set_config('zoom.acceptance',id1::text,true);
end $check$;
reset role;
select stage,slots, exists(select 1 from public.kapukai_crm_outbox o join public.kapukai_interest_registry r on r.email=o.email where r.id=l.registry_id) as enqueued from kapukai_zoom.lifecycle l where intent_id=current_setting('zoom.acceptance')::uuid;
rollback;
