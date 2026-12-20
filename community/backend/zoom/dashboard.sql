-- Operator-only aggregate. Review current stages and confirmed time preferences.
select * from kapukai_zoom.dashboard order by stage;
select public.kapukai_crm_health() as existing_worker;
select count(*) filter(where stage='confirmed_interest') as confirmed,
       count(*) filter(where stage in ('reconcile_mail','review_consent','reconcile_crm')) as needs_attention
from kapukai_zoom.lifecycle;
