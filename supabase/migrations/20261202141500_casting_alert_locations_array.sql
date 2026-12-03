-- Support multi-state & Remote location selections on casting alert subscriptions

ALTER TABLE public.casting_alert_subscriptions
  ADD COLUMN IF NOT EXISTS locations TEXT[] NOT NULL DEFAULT '{}'::TEXT[];

UPDATE public.casting_alert_subscriptions
SET locations = ARRAY[btrim(location_filter)]::TEXT[]
WHERE cardinality(locations) = 0
  AND location_filter IS NOT NULL
  AND btrim(location_filter) <> '';

CREATE INDEX IF NOT EXISTS idx_casting_alert_subs_locations
  ON public.casting_alert_subscriptions USING GIN (locations);
