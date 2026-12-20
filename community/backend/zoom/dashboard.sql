-- Operator-only aggregate. Review current stages and confirmed time preferences.
select * from kapukai_zoom.dashboard order by stage;
select public.kapukai_crm_health() as existing_worker;
select count(*) filter(where stage='confirmed_interest') as confirmed,
       count(*) filter(where stage in ('reconcile_mail','review_consent','reconcile_crm')) as needs_attention
from kapukai_zoom.lifecycle;
select cause, coalesce(disposition,'open') as outcome, count(*) as incidents,
       min(detected_at) as earliest, max(last_observed_at) as latest
from kapukai_zoom.exceptions group by 1,2 order by 1,2;
