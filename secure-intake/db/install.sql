-- Isolated Evidence Core intake v1. Runs with submissions CLOSED. No existing tables changed.
create schema kapukai_intake_v1;
revoke all on schema kapukai_intake_v1 from public,anon,authenticated;
create table kapukai_intake_v1.control (
 singleton boolean primary key check(singleton), mode text not null check(mode in ('closed','synthetic','real'))
);
insert into kapukai_intake_v1.control values(true,'closed');
create table kapukai_intake_v1.members (
 uid uuid primary key, enabled boolean not null default false, synthetic boolean not null default true
);
create table kapukai_intake_v1.fixtures (sha256 text primary key check(sha256 ~ '^[0-9a-f]{64}$'));
create table kapukai_intake_v1.consents (
 uid uuid primary key, terms text not null check(terms='intake-private-v1'), accepted_at timestamptz not null default clock_timestamp(),
 withdrawn_at timestamptz
);
create table kapukai_intake_v1.originals (
 id uuid primary key default gen_random_uuid(), uid uuid not null, request_id uuid not null,
 name text not null check(length(name) between 1 and 180), mime text not null,
 content bytea not null check(octet_length(content) between 1 and 8388608),
 sha256 text generated always as (encode(sha256(content),'hex')) stored,
 received_at timestamptz not null default clock_timestamp(), unique(uid,request_id), unique(uid,id)
);
create table kapukai_intake_v1.leads (
 id uuid primary key default gen_random_uuid(), uid uuid not null, evidence_id uuid not null,
 category text not null check(category in ('Duplicate','Date','Conflict','Outcome','Handoff','Record origin','Authority','Classification','Notice','Explanation','Contestability','Human review','Correction','Enforcement','Procurement','Safety')),
 locator text not null check(length(locator) between 1 and 300),
 note text not null check(length(note) between 1 and 2000),
 status text not null default 'unverified' check(status='unverified'),
 created_at timestamptz not null default clock_timestamp(),
 foreign key(uid,evidence_id) references kapukai_intake_v1.originals(uid,id)
);
create table kapukai_intake_v1.audit (
 event_id bigint generated always as identity primary key, uid uuid not null,
 event text not null check(event in ('consent','withdrawal','received','retrieved','lead')), item uuid,
 at timestamptz not null default clock_timestamp()
);
create index intake_audit_actor_event_at on kapukai_intake_v1.audit(uid,event,at);
alter table kapukai_intake_v1.control enable row level security;
alter table kapukai_intake_v1.members enable row level security;
alter table kapukai_intake_v1.fixtures enable row level security;
alter table kapukai_intake_v1.consents enable row level security;
alter table kapukai_intake_v1.originals enable row level security;
alter table kapukai_intake_v1.leads enable row level security;
alter table kapukai_intake_v1.audit enable row level security;
revoke all on all tables in schema kapukai_intake_v1 from public,anon,authenticated;
revoke all on all sequences in schema kapukai_intake_v1 from public,anon,authenticated;
-- Privileged routines use fixed schema and explicit current session, confirmed
-- identity, membership, release gate and ownership checks. No direct table API.
create function kapukai_intake_v1.actor(require_consent boolean default true) returns uuid
language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=auth.uid(); m text;
begin
 -- Shared gate lock makes an operator's close wait for an in-flight transaction.
 select mode into m from kapukai_intake_v1.control where singleton for share;
 if u is null or m is null or m='closed' or coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
 or not exists(select 1 from auth.users a join auth.sessions s on s.user_id=a.id
   where a.id=u and a.email_confirmed_at is not null and not coalesce(a.is_anonymous,false)
   and s.id::text=auth.jwt()->>'session_id' and (s.not_after is null or s.not_after>clock_timestamp()))
 or not exists(select 1 from kapukai_intake_v1.members x where x.uid=u and x.enabled and x.synthetic=(m='synthetic') for share)
 then raise exception 'Intake unavailable or access denied' using errcode='42501'; end if;
 -- Serialize consent and all account operations, including retries and revocation.
 perform pg_advisory_xact_lock(hashtextextended(u::text,217));
 if require_consent and not exists(select 1 from kapukai_intake_v1.consents c where c.uid=u and c.withdrawn_at is null)
 then raise exception 'Consent required' using errcode='42501'; end if;
 return u;
end $$;
create function kapukai_intake_v1.status() returns text language sql security definer set search_path=pg_catalog as $$
 select mode from kapukai_intake_v1.control where singleton $$;
create function kapukai_intake_v1.consent(accept boolean) returns void language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=kapukai_intake_v1.actor(false);
begin
 if accept is true then
 -- Never block withdrawal; prevent repetitive re-consent from growing the audit without bound.
 if (select count(*) from kapukai_intake_v1.audit where uid=u and event='consent' and at>clock_timestamp()-interval '24 hours')>=20
 and not exists(select 1 from kapukai_intake_v1.consents where uid=u and withdrawn_at is null)
 then raise exception 'Consent rate limit reached'; end if;
 insert into kapukai_intake_v1.consents values(u,'intake-private-v1',clock_timestamp(),null)
 on conflict(uid) do update set accepted_at=excluded.accepted_at,withdrawn_at=null
 where kapukai_intake_v1.consents.withdrawn_at is not null;
 if found then insert into kapukai_intake_v1.audit(uid,event) values(u,'consent'); end if;
 elsif accept is false then
 update kapukai_intake_v1.consents set withdrawn_at=clock_timestamp() where uid=u and withdrawn_at is null;
 if found then insert into kapukai_intake_v1.audit(uid,event) values(u,'withdrawal'); end if;
 else raise exception 'Explicit consent decision required'; end if;
end $$;
create function kapukai_intake_v1.receipt(o kapukai_intake_v1.originals) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select jsonb_build_object('id',o.id,'name',o.name,'mime',o.mime,'sha256',o.sha256,'bytes',octet_length(o.content),'received_at',o.received_at,'request_id',o.request_id) $$;
create function kapukai_intake_v1.receive(req uuid,filename text,media text,payload text,client_hash text) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=kapukai_intake_v1.actor(); b bytea; h text; o kapukai_intake_v1.originals; m text;
begin
 if req is null or payload is null or length(payload)>11184812 or filename is null or filename ~ '[[:cntrl:]/\\]' or length(filename) not between 1 and 180 then raise exception 'Invalid upload'; end if;
 b:=decode(payload,'base64'); h:=encode(sha256(b),'hex');
 if h is distinct from client_hash or octet_length(b) not between 1 and 8388608 then raise exception 'Digest or size mismatch'; end if;
 if (case media when 'application/pdf' then substring(b from 1 for 5)=decode('255044462d','hex')
 when 'image/png' then substring(b from 1 for 8)=decode('89504e470d0a1a0a','hex')
 when 'image/jpeg' then substring(b from 1 for 3)=decode('ffd8ff','hex')
 when 'audio/wav' then substring(b from 1 for 4)=decode('52494646','hex') and substring(b from 9 for 4)=decode('57415645','hex')
 when 'audio/mpeg' then substring(b from 1 for 3)=decode('494433','hex') or substring(b from 1 for 2) in (decode('fffb','hex'),decode('fff3','hex'),decode('fff2','hex'))
 else false end) is distinct from true then raise exception 'Unsupported file signature'; end if;
 select mode into m from kapukai_intake_v1.control where singleton;
 if m='synthetic' and (filename !~ '^synthetic[.](pdf|png|jpg|wav|mp3)$' or not exists(select 1 from kapukai_intake_v1.fixtures where sha256=h)) then raise exception 'Synthetic fixtures only' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,217));
 select * into o from kapukai_intake_v1.originals where uid=u and request_id=req;
 if found then
 if o.sha256<>h or o.name<>filename or o.mime<>media then raise exception 'Request id conflict'; end if;
 return kapukai_intake_v1.receipt(o); end if;
 if (select count(*) from kapukai_intake_v1.originals where uid=u)>=20
 or (select coalesce(sum(octet_length(content)),0) from kapukai_intake_v1.originals where uid=u)+octet_length(b)>41943040
 then raise exception 'Account quota reached'; end if;
 insert into kapukai_intake_v1.originals(uid,request_id,name,mime,content) values(u,req,filename,media,b) returning * into o;
 insert into kapukai_intake_v1.audit(uid,event,item) values(u,'received',o.id);
 return kapukai_intake_v1.receipt(o);
end $$;
create function kapukai_intake_v1.list_receipts() returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=kapukai_intake_v1.actor(false);
begin return (select coalesce(jsonb_agg(kapukai_intake_v1.receipt(o) order by o.received_at),'[]'::jsonb) from kapukai_intake_v1.originals o where o.uid=u); end $$;
create function kapukai_intake_v1.get_original(eid uuid) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=kapukai_intake_v1.actor(false); o kapukai_intake_v1.originals;
begin select * into o from kapukai_intake_v1.originals where uid=u and id=eid;
if not found then raise exception 'Evidence unavailable' using errcode='42501'; end if;
if (select count(*) from kapukai_intake_v1.audit where uid=u and event='retrieved' and at>clock_timestamp()-interval '24 hours')>=100
then raise exception 'Download rate limit reached'; end if;
if encode(sha256(o.content),'hex') is distinct from o.sha256 then raise exception 'Original integrity mismatch'; end if;
insert into kapukai_intake_v1.audit(uid,event,item) values(u,'retrieved',eid);
return kapukai_intake_v1.receipt(o)||jsonb_build_object('payload',encode(o.content,'base64')); end $$;
create function kapukai_intake_v1.add_lead(eid uuid,kind text,location text,description text) returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=kapukai_intake_v1.actor(); lid uuid;
begin
perform pg_advisory_xact_lock(hashtextextended(u::text,217));
if (select count(*) from kapukai_intake_v1.leads where uid=u)>=200 then raise exception 'Lead quota reached'; end if;
if not exists(select 1 from kapukai_intake_v1.originals where uid=u and id=eid) then raise exception 'Evidence unavailable' using errcode='42501'; end if;
-- During synthetic mode, arbitrary free text cannot become real evidence.
if kapukai_intake_v1.status()='synthetic' and (location<>'Entire file' or description<>'Synthetic review lead') then raise exception 'Synthetic fixtures only'; end if;
insert into kapukai_intake_v1.leads(uid,evidence_id,category,locator,note) values(u,eid,kind,location,description) returning id into lid;
insert into kapukai_intake_v1.audit(uid,event,item) values(u,'lead',lid); return lid;
end $$;
create function kapukai_intake_v1.history() returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=kapukai_intake_v1.actor(false);
begin return jsonb_build_object('consent',(select to_jsonb(c)-'uid' from kapukai_intake_v1.consents c where c.uid=u),
'leads',(select coalesce(jsonb_agg(to_jsonb(l)-'uid' order by created_at),'[]'::jsonb) from kapukai_intake_v1.leads l where l.uid=u),
'audit',(select coalesce(jsonb_agg(to_jsonb(a)-'uid' order by event_id),'[]'::jsonb) from kapukai_intake_v1.audit a where a.uid=u)); end $$;
revoke execute on all functions in schema kapukai_intake_v1 from public,anon,authenticated;
grant usage on schema kapukai_intake_v1 to authenticated,anon;
grant execute on function kapukai_intake_v1.status() to anon,authenticated;
grant execute on function kapukai_intake_v1.consent(boolean),kapukai_intake_v1.receive(uuid,text,text,text,text),kapukai_intake_v1.list_receipts(),kapukai_intake_v1.get_original(uuid),kapukai_intake_v1.add_lead(uuid,text,text,text),kapukai_intake_v1.history() to authenticated;
-- Public API uses invoker wrappers, delegating only to explicitly authorized routines.
create function public.kg_intake_status_v1() returns text language sql security invoker set search_path='' as $$select kapukai_intake_v1.status()$$;
create function public.kg_intake_consent_v1(accept boolean) returns void language sql security invoker set search_path='' as $$select kapukai_intake_v1.consent(accept)$$;
create function public.kg_intake_receive_v1(req uuid,filename text,media text,payload text,client_hash text) returns jsonb language sql security invoker set search_path='' as $$select kapukai_intake_v1.receive(req,filename,media,payload,client_hash)$$;
create function public.kg_intake_list_v1() returns jsonb language sql security invoker set search_path='' as $$select kapukai_intake_v1.list_receipts()$$;
create function public.kg_intake_original_v1(eid uuid) returns jsonb language sql security invoker set search_path='' as $$select kapukai_intake_v1.get_original(eid)$$;
create function public.kg_intake_lead_v1(eid uuid,kind text,location text,description text) returns uuid language sql security invoker set search_path='' as $$select kapukai_intake_v1.add_lead(eid,kind,location,description)$$;
create function public.kg_intake_history_v1() returns jsonb language sql security invoker set search_path='' as $$select kapukai_intake_v1.history()$$;
revoke execute on function public.kg_intake_status_v1(),public.kg_intake_consent_v1(boolean),public.kg_intake_receive_v1(uuid,text,text,text,text),public.kg_intake_list_v1(),public.kg_intake_original_v1(uuid),public.kg_intake_lead_v1(uuid,text,text,text),public.kg_intake_history_v1() from public,anon,authenticated;
grant execute on function public.kg_intake_status_v1() to anon,authenticated;
grant execute on function public.kg_intake_consent_v1(boolean),public.kg_intake_receive_v1(uuid,text,text,text,text),public.kg_intake_list_v1(),public.kg_intake_original_v1(uuid),public.kg_intake_lead_v1(uuid,text,text,text),public.kg_intake_history_v1() to authenticated;
