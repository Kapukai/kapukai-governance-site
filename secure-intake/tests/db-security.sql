-- Run in one transaction after installing. Roll back every test user, session, grant and file.
insert into auth.users(id,aud,role,email,email_confirmed_at,is_anonymous) values
 ('09000000-0000-4000-8000-000000000001','authenticated','authenticated','intake-test-a@example.invalid',now(),false),
 ('09000000-0000-4000-8000-000000000002','authenticated','authenticated','intake-test-b@example.invalid',now(),false),
 ('09000000-0000-4000-8000-000000000003','authenticated','authenticated','intake-test-c@example.invalid',null,false);
insert into auth.sessions(id,user_id,not_after) values
 ('09000000-0000-4000-9000-000000000001','09000000-0000-4000-8000-000000000001',now()+interval '30 minutes'),
 ('09000000-0000-4000-9000-000000000002','09000000-0000-4000-8000-000000000002',now()+interval '30 minutes'),
 ('09000000-0000-4000-9000-000000000003','09000000-0000-4000-8000-000000000003',now()+interval '30 minutes');
insert into kapukai_intake_v1.members values
 ('09000000-0000-4000-8000-000000000001',true,true),
 ('09000000-0000-4000-8000-000000000002',true,true),
 ('09000000-0000-4000-8000-000000000003',true,true);
insert into kapukai_intake_v1.fixtures select encode(sha256(convert_to('%PDF-1.4 synthetic test fixture','UTF8')),'hex');
set local role anon;
do $$begin
 if public.kg_intake_status_v1()<>'closed' then raise exception 'Expected closed';end if;
 begin perform public.kg_intake_list_v1(); raise exception 'anonymous read';exception when insufficient_privilege then null;end;
end$$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"09000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"09000000-0000-4000-9000-000000000001"}',true);
do $$begin begin perform public.kg_intake_consent_v1(true);raise exception 'closed accepted consent';exception when insufficient_privilege then null;end;end$$;
reset role;
update kapukai_intake_v1.control set mode='synthetic';
set local role authenticated;
do $$declare h text:=encode(sha256(convert_to('%PDF-1.4 synthetic test fixture','UTF8')),'hex'); p text:=encode(convert_to('%PDF-1.4 synthetic test fixture','UTF8'),'base64'); req uuid:='09000000-0000-4000-a000-000000000001'; a jsonb; b jsonb; eid uuid;
begin
 begin perform public.kg_intake_receive_v1(req,'synthetic.pdf','application/pdf',p,h);raise exception 'no consent upload';exception when insufficient_privilege then null;end;
 perform public.kg_intake_consent_v1(true);
 perform public.kg_intake_consent_v1(true);
 if (select count(*) from jsonb_array_elements(public.kg_intake_history_v1()->'audit') as ev(value) where ev.value->>'event'='consent')<>1 then raise exception 'consent replay created duplicate audit';end if;
 begin perform public.kg_intake_receive_v1(req,'personal.pdf','application/pdf',p,h);raise exception 'private filename accepted';exception when insufficient_privilege then null;end;
 begin perform public.kg_intake_receive_v1(req,'synthetic.pdf','application/pdf',p,repeat('0',64));raise exception 'hash mismatch accepted';exception when others then if sqlerrm='hash mismatch accepted' then raise;end if;end;
 begin perform public.kg_intake_receive_v1(req,'synthetic.pdf','application/pdf',encode(convert_to('%PDF-1.4 other','UTF8'),'base64'),encode(sha256(convert_to('%PDF-1.4 other','UTF8')),'hex'));raise exception 'nonfixture accepted';exception when insufficient_privilege then null;end;
 a:=public.kg_intake_receive_v1(req,'synthetic.pdf','application/pdf',p,h);
 b:=public.kg_intake_receive_v1(req,'synthetic.pdf','application/pdf',p,h);
 if a is distinct from b or a->>'sha256'<>h then raise exception 'receipt mismatch';end if;
 eid:=(a->>'id')::uuid;
 perform set_config('intake.test.eid',eid::text,true);
 if decode((public.kg_intake_original_v1(eid)->>'payload'),'base64')<>decode(p,'base64') then raise exception 'original changed';end if;
 perform public.kg_intake_lead_v1(eid,'Conflict','Entire file','Synthetic review lead');
 if jsonb_array_length(public.kg_intake_list_v1())<>1 or jsonb_array_length(public.kg_intake_history_v1()->'leads')<>1 then raise exception 'record mismatch';end if;
 begin update kapukai_intake_v1.originals set name='changed';raise exception 'direct update allowed';exception when insufficient_privilege then null;end;
 begin delete from kapukai_intake_v1.audit;raise exception 'direct audit delete allowed';exception when insufficient_privilege then null;end;
 perform public.kg_intake_consent_v1(false);
 perform public.kg_intake_consent_v1(false);
 if (select count(*) from jsonb_array_elements(public.kg_intake_history_v1()->'audit') as ev(value) where ev.value->>'event'='withdrawal')<>1 then raise exception 'withdrawal replay created duplicate audit';end if;
 begin perform public.kg_intake_receive_v1(req,'synthetic.pdf','application/pdf',p,h);raise exception 'withdrawn upload allowed';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"09000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"09000000-0000-4000-9000-000000000002"}',true);
do $$declare eid uuid:=current_setting('intake.test.eid')::uuid;
begin
 perform public.kg_intake_consent_v1(true);
 if public.kg_intake_list_v1()<>'[]'::jsonb then raise exception 'cross account list';end if;
 begin perform public.kg_intake_original_v1(eid);raise exception 'cross account download';exception when insufficient_privilege then null;end;
 begin perform public.kg_intake_lead_v1(eid,'Conflict','Entire file','Synthetic review lead');raise exception 'cross account lead';exception when insufficient_privilege then null;end;
 if jsonb_array_length(public.kg_intake_history_v1()->'leads')<>0 then raise exception 'cross account leads';end if;
end$$;
select set_config('request.jwt.claims','{"sub":"09000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"09000000-0000-4000-9000-000000000003"}',true);
do $$begin begin perform public.kg_intake_consent_v1(true);raise exception 'unconfirmed account allowed';exception when insufficient_privilege then null;end;end$$;
select set_config('request.jwt.claims','{"sub":"09000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"09000000-0000-4000-9000-000000000001"}',true);
do $$begin begin perform public.kg_intake_list_v1();raise exception 'wrong session accepted';exception when insufficient_privilege then null;end;end$$;
reset role;
update kapukai_intake_v1.members set enabled=false where uid='09000000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"09000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"09000000-0000-4000-9000-000000000002"}',true);
do $$begin begin perform public.kg_intake_list_v1();raise exception 'disabled member accepted';exception when insufficient_privilege then null;end;end$$;
reset role;
update kapukai_intake_v1.members set enabled=true where uid='09000000-0000-4000-8000-000000000002';
update auth.sessions set not_after=clock_timestamp()-interval '1 second' where id='09000000-0000-4000-9000-000000000002';
set local role authenticated;
do $$begin begin perform public.kg_intake_list_v1();raise exception 'expired session accepted';exception when insufficient_privilege then null;end;end$$;
reset role;
update auth.sessions set not_after=clock_timestamp()+interval '1 minute' where id='09000000-0000-4000-9000-000000000002';
-- Only admin inserts fixture records; test rate threshold without making 100 downloads.
insert into kapukai_intake_v1.audit(uid,event,item) select '09000000-0000-4000-8000-000000000001','retrieved',current_setting('intake.test.eid')::uuid from generate_series(1,100);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"09000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"09000000-0000-4000-9000-000000000001"}',true);
do $$begin begin perform public.kg_intake_original_v1(current_setting('intake.test.eid')::uuid); raise exception 'download limit ignored';exception when others then if sqlerrm<>'Download rate limit reached' then raise;end if;end;end$$;
reset role;
update kapukai_intake_v1.control set mode='closed';
set local role authenticated;
do $$begin begin perform public.kg_intake_list_v1();raise exception 'reclosed gate accepted';exception when insufficient_privilege then null;end;end$$;
reset role;
select 'PASS: closed, anonymous, consent, hash, fixture, idempotency, exact bytes, classification, immutability, withdrawal, separate accounts, confirmation, wrong session, revoked membership, expired session, consent replay, download cap, reclosed gate' as test_result;
