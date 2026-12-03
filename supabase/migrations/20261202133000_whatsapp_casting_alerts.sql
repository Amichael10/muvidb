-- Casting Call Follow Subscriptions, Queue, and Deduplicated WhatsApp Alert Log

-- 1. User Casting Alert Subscriptions ("Follow Casting Calls" by category & preference)
CREATE TABLE IF NOT EXISTS public.casting_alert_subscriptions (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT true,
  categories TEXT[] NOT NULL DEFAULT ARRAY['casting_call', 'commercial', 'voice_over', 'theatre']::TEXT[],
  location_filter TEXT,
  paid_only BOOLEAN NOT NULL DEFAULT false,
  max_per_day INTEGER NOT NULL DEFAULT 3 CHECK (max_per_day >= 1 AND max_per_day <= 10),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_casting_alert_subs_enabled
  ON public.casting_alert_subscriptions (enabled)
  WHERE enabled = true;

CREATE INDEX IF NOT EXISTS idx_casting_alert_subs_categories
  ON public.casting_alert_subscriptions USING GIN (categories);

ALTER TABLE public.casting_alert_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own casting alert subscriptions" ON public.casting_alert_subscriptions;
CREATE POLICY "Users can manage own casting alert subscriptions"
  ON public.casting_alert_subscriptions FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

GRANT ALL ON TABLE public.casting_alert_subscriptions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.casting_alert_subscriptions TO authenticated;

-- 2. Deduplicated Casting Alert Delivery Log (idempotent per user + opportunity)
CREATE TABLE IF NOT EXISTS public.whatsapp_casting_alert_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  opportunity_id UUID NOT NULL REFERENCES public.marketplace_opportunities(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  matched_category TEXT NOT NULL,
  message_id TEXT,
  status TEXT NOT NULL DEFAULT 'sent',
  error_message TEXT,
  error_code INTEGER,
  attempts INTEGER NOT NULL DEFAULT 1,
  last_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  next_retry_at TIMESTAMPTZ,
  issue_notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_whatsapp_casting_alert_log_user_opp UNIQUE (user_id, opportunity_id)
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_casting_alert_log_user_opp
  ON public.whatsapp_casting_alert_log (user_id, opportunity_id);

CREATE INDEX IF NOT EXISTS idx_whatsapp_casting_alert_log_user_recent
  ON public.whatsapp_casting_alert_log (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_whatsapp_casting_alert_log_msg
  ON public.whatsapp_casting_alert_log (message_id)
  WHERE message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS whatsapp_casting_alert_retry_idx
  ON public.whatsapp_casting_alert_log (next_retry_at)
  WHERE status = 'failed';

CREATE INDEX IF NOT EXISTS whatsapp_casting_alert_unconfirmed_idx
  ON public.whatsapp_casting_alert_log (last_attempt_at)
  WHERE status = 'sent';

ALTER TABLE public.whatsapp_casting_alert_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own casting whatsapp alerts" ON public.whatsapp_casting_alert_log;
CREATE POLICY "Users can read own casting whatsapp alerts"
  ON public.whatsapp_casting_alert_log FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

GRANT ALL ON TABLE public.whatsapp_casting_alert_log TO service_role;
GRANT SELECT ON TABLE public.whatsapp_casting_alert_log TO authenticated;

-- 3. Casting Alert Queue (mirrors whatsapp_movie_alert_queue)
CREATE TABLE IF NOT EXISTS public.whatsapp_casting_alert_queue (
  opportunity_id UUID PRIMARY KEY REFERENCES public.marketplace_opportunities(id) ON DELETE CASCADE,
  queued_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_until TIMESTAMPTZ,
  last_error TEXT,
  issue_notified_at TIMESTAMPTZ
);

ALTER TABLE public.whatsapp_casting_alert_queue ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.whatsapp_casting_alert_queue TO service_role;

-- Auto-enqueue newly published & approved opportunities when matching subscribers exist
CREATE OR REPLACE FUNCTION public.enqueue_whatsapp_published_casting()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'published' AND NEW.moderation_status = 'approved' AND EXISTS (
    SELECT 1
    FROM public.casting_alert_subscriptions s
    JOIN public.users u ON u.id = s.user_id
    WHERE s.enabled = true
      AND u.whatsapp_enabled = true
      AND u.whatsapp_phone IS NOT NULL
      AND (cardinality(s.categories) = 0 OR NEW.category = ANY(s.categories))
      AND (NOT s.paid_only OR NEW.compensation_type = 'paid')
  ) THEN
    INSERT INTO public.whatsapp_casting_alert_queue (opportunity_id)
    VALUES (NEW.id)
    ON CONFLICT (opportunity_id) DO UPDATE
      SET queued_at = clock_timestamp(),
          available_at = now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enqueue_whatsapp_published_casting ON public.marketplace_opportunities;
CREATE TRIGGER enqueue_whatsapp_published_casting
AFTER INSERT OR UPDATE OF status, moderation_status, category, compensation_type
ON public.marketplace_opportunities
FOR EACH ROW EXECUTE FUNCTION public.enqueue_whatsapp_published_casting();

-- Claim one opportunity at a time so concurrent cron runs cannot double-send
CREATE OR REPLACE FUNCTION public.claim_whatsapp_casting_alert()
RETURNS SETOF public.whatsapp_casting_alert_queue
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.whatsapp_casting_alert_queue q
  SET locked_until = now() + interval '10 minutes'
  WHERE q.opportunity_id = (
    SELECT opportunity_id FROM public.whatsapp_casting_alert_queue
    WHERE available_at <= now() AND (locked_until IS NULL OR locked_until < now())
    ORDER BY available_at LIMIT 1 FOR UPDATE SKIP LOCKED
  ) RETURNING q.*;
$$;

REVOKE ALL ON FUNCTION public.claim_whatsapp_casting_alert() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_casting_alert() TO service_role;
