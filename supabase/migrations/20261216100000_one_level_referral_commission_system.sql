-- =============================================================================
-- GGD AD NETWORK — ONE-LEVEL TRANSACTION-BASED REFERRAL COMMISSION SYSTEM
-- =============================================================================
-- 1. Removes legacy trigger awarding referral credits whenever profiles.credits increases.
-- 2. Preserves existing referral_percentage, referral relationships, codes, & history.
-- 3. Adds dedicated, auditable referral_accounts balance table (separate from wallets/tasks).
-- 4. Extends referral_earnings with full transaction, gateway fee, net receipt & reversal audit columns.
-- 5. Enforces strict 1-level direct referrer commissions on verified paid transactions.
-- 6. Supports idempotent commission awarding & auditable refund/reversal adjustments.
-- =============================================================================

-- 1. Remove legacy credit-increase referral trigger & function
DROP TRIGGER IF EXISTS trg_award_referral_credits ON public.profiles;
DROP FUNCTION IF EXISTS public.award_referral_on_credit_increase();

-- 2. Seed new referral settings WITHOUT modifying any existing referral_percentage
INSERT INTO public.app_settings (key, value)
VALUES
  ('referral_commissions_enabled', 'true'),
  (
    'referral_qualifying_categories',
    '{"naira_wallet_funding":true,"advertising_purchases":true,"account_activation":true,"subscriptions_plans":true,"other_paid_services":false}'
  )
ON CONFLICT (key) DO NOTHING;

-- 3. Dedicated, auditable referral earnings account per user
--    Kept completely separate from profiles.credits (task/promo), task_wallets (business Naira),
--    and syndicate_profiles balances.
CREATE TABLE IF NOT EXISTS public.referral_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  available_balance numeric(14,2) NOT NULL DEFAULT 0,
  pending_balance numeric(14,2) NOT NULL DEFAULT 0,
  total_earned numeric(14,2) NOT NULL DEFAULT 0,
  total_reversed numeric(14,2) NOT NULL DEFAULT 0,
  total_withdrawn numeric(14,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_referral_accounts_user_id ON public.referral_accounts(user_id);

ALTER TABLE public.referral_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view own referral account" ON public.referral_accounts;
CREATE POLICY "Users view own referral account" ON public.referral_accounts
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Admin view all referral accounts" ON public.referral_accounts;
CREATE POLICY "Admin view all referral accounts" ON public.referral_accounts
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- 4. Adapt public.referral_earnings to store complete, auditable transaction & reversal records
--    All existing rows remain intact and untouched.
ALTER TABLE public.referral_earnings
  ADD COLUMN IF NOT EXISTS payment_reference text,
  ADD COLUMN IF NOT EXISTS payment_category text,
  ADD COLUMN IF NOT EXISTS payment_type text,
  ADD COLUMN IF NOT EXISTS gross_amount numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gateway_fee numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS net_amount numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS commission_percentage numeric(6,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS commission_amount numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'legacy',
  ADD COLUMN IF NOT EXISTS entry_type text NOT NULL DEFAULT 'legacy',
  ADD COLUMN IF NOT EXISTS parent_earning_id uuid REFERENCES public.referral_earnings(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reversal_reason text,
  ADD COLUMN IF NOT EXISTS reversed_at timestamptz,
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Ensure at most one commission row per qualifying payment_reference, and at most one reversal adjustment
CREATE UNIQUE INDEX IF NOT EXISTS uniq_referral_earnings_commission_ref
  ON public.referral_earnings(payment_reference)
  WHERE payment_reference IS NOT NULL AND entry_type = 'commission';

CREATE UNIQUE INDEX IF NOT EXISTS uniq_referral_earnings_reversal_ref
  ON public.referral_earnings(payment_reference)
  WHERE payment_reference IS NOT NULL AND entry_type = 'reversal_adjustment';

CREATE INDEX IF NOT EXISTS idx_referral_earnings_referrer_created
  ON public.referral_earnings(referrer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_referral_earnings_category_status
  ON public.referral_earnings(payment_category, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_referral_earnings_payment_ref
  ON public.referral_earnings(payment_reference);

-- 5. Helper: Map payment_type to qualifying referral category (NULL = non-qualifying)
CREATE OR REPLACE FUNCTION public.map_payment_type_to_referral_category(p_payment_type text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_type text := lower(trim(COALESCE(p_payment_type, '')));
BEGIN
  IF v_type IN ('task_wallet_funding', 'naira_wallet_funding') THEN
    RETURN 'naira_wallet_funding';
  ELSIF v_type IN (
    'ad_extension',
    'ad_purchase',
    'advertising_purchase',
    'banner_ad',
    'banner_ad_purchase',
    'campaign_funding',
    'campaign_payment'
  ) THEN
    RETURN 'advertising_purchases';
  ELSIF v_type IN ('user_activation', 'account_activation') THEN
    RETURN 'account_activation';
  ELSIF v_type IN (
    'premium_upgrade',
    'vendor_upgrade',
    'co_owner_upgrade',
    'subscription',
    'paid_plan'
  ) THEN
    RETURN 'subscriptions_plans';
  ELSIF v_type IN ('credit_purchase', 'digital_product', 'jingle_purchase', 'other_paid_service') THEN
    RETURN 'other_paid_services';
  ELSE
    -- Disqualified / non-qualifying (daily_task, signup_bonus, login_bonus, promo_credit,
    -- referral_commission, internal_transfer, manual_credit, refund, etc.)
    RETURN NULL;
  END IF;
END;
$$;

-- 6. Idempotent One-Level Commission Award RPC (service_role only)
CREATE OR REPLACE FUNCTION public.process_referral_commission(
  p_payment_reference text,
  p_paying_user_id uuid,
  p_payment_type text,
  p_gross_amount_naira numeric,
  p_gateway_fee_naira numeric DEFAULT 0,
  p_metadata jsonb DEFAULT '{}'::jsonb,
  p_source text DEFAULT 'paystack'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref text := NULLIF(trim(COALESCE(p_payment_reference, '')), '');
  v_type text := lower(trim(COALESCE(p_payment_type, '')));
  v_category text;
  v_enabled_raw text;
  v_enabled boolean := true;
  v_pct_raw text;
  v_pct numeric := 0;
  v_cats_raw text;
  v_cats jsonb := '{"naira_wallet_funding":true,"advertising_purchases":true,"account_activation":true,"subscriptions_plans":true,"other_paid_services":false}'::jsonb;
  v_category_enabled boolean := false;
  v_payer_profile record;
  v_referrer_id uuid;
  v_fee numeric := GREATEST(0, ROUND(COALESCE(p_gateway_fee_naira, 0)::numeric, 2));
  v_gross numeric := ROUND(COALESCE(p_gross_amount_naira, 0)::numeric, 2);
  v_net numeric;
  v_commission numeric;
  v_existing record;
  v_inserted_id uuid;
BEGIN
  IF v_ref IS NULL OR p_paying_user_id IS NULL OR v_gross <= 0 THEN
    RETURN jsonb_build_object(
      'awarded', false,
      'reason', 'invalid_parameters'
    );
  END IF;

  -- Idempotency check first: never award twice for the same payment reference
  SELECT id, referrer_id, commission_amount, status, payment_category
  INTO v_existing
  FROM public.referral_earnings
  WHERE payment_reference = v_ref
    AND entry_type = 'commission'
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'awarded', false,
      'already_processed', true,
      'earning_id', v_existing.id,
      'referrer_id', v_existing.referrer_id,
      'commission_amount', v_existing.commission_amount,
      'status', v_existing.status,
      'payment_category', v_existing.payment_category
    );
  END IF;

  -- Check qualifying category
  v_category := public.map_payment_type_to_referral_category(v_type);
  IF v_category IS NULL THEN
    RETURN jsonb_build_object(
      'awarded', false,
      'reason', 'non_qualifying_transaction',
      'payment_type', v_type
    );
  END IF;

  -- Check global referral enable toggle
  SELECT value INTO v_enabled_raw
  FROM public.app_settings
  WHERE key = 'referral_commissions_enabled';

  IF v_enabled_raw IS NOT NULL AND lower(trim(v_enabled_raw)) IN ('false', '0', 'no', 'off') THEN
    v_enabled := false;
  END IF;

  IF NOT v_enabled THEN
    RETURN jsonb_build_object(
      'awarded', false,
      'reason', 'referral_commissions_disabled'
    );
  END IF;

  -- Check admin-enabled category toggle
  SELECT value INTO v_cats_raw
  FROM public.app_settings
  WHERE key = 'referral_qualifying_categories';

  IF v_cats_raw IS NOT NULL AND trim(v_cats_raw) <> '' THEN
    BEGIN
      v_cats := v_cats_raw::jsonb;
    EXCEPTION WHEN OTHERS THEN
      -- keep defaults if malformed
      NULL;
    END;
  END IF;

  v_category_enabled := COALESCE((v_cats->>v_category)::boolean, false);
  IF NOT v_category_enabled THEN
    RETURN jsonb_build_object(
      'awarded', false,
      'reason', 'category_disabled',
      'payment_category', v_category
    );
  END IF;

  -- Read admin-configured referral percentage (never hardcoded)
  SELECT value INTO v_pct_raw
  FROM public.app_settings
  WHERE key = 'referral_percentage';

  IF v_pct_raw IS NOT NULL AND trim(v_pct_raw) ~ '^[0-9]+(\.[0-9]+)?$' THEN
    v_pct := GREATEST(0, LEAST(100, trim(v_pct_raw)::numeric));
  END IF;

  IF v_pct <= 0 THEN
    RETURN jsonb_build_object(
      'awarded', false,
      'reason', 'zero_referral_percentage'
    );
  END IF;

  -- Strict ONE-LEVEL referral lookup: ONLY the direct referrer on paying user's profile
  SELECT user_id, referred_by_user_id, referred_by
  INTO v_payer_profile
  FROM public.profiles
  WHERE user_id = p_paying_user_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('awarded', false, 'reason', 'payer_profile_not_found');
  END IF;

  v_referrer_id := v_payer_profile.referred_by_user_id;

  IF v_referrer_id IS NULL AND NULLIF(trim(COALESCE(v_payer_profile.referred_by, '')), '') IS NOT NULL THEN
    SELECT user_id INTO v_referrer_id
    FROM public.profiles
    WHERE lower(referral_code) = lower(trim(v_payer_profile.referred_by))
      AND user_id <> p_paying_user_id
    LIMIT 1;
  END IF;

  IF v_referrer_id IS NULL OR v_referrer_id = p_paying_user_id THEN
    RETURN jsonb_build_object(
      'awarded', false,
      'reason', 'no_direct_referrer'
    );
  END IF;

  -- Ensure referrer exists in profiles
  PERFORM 1 FROM public.profiles WHERE user_id = v_referrer_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('awarded', false, 'reason', 'referrer_profile_not_found');
  END IF;

  -- Compute Net Receipt & Commission
  v_net := GREATEST(0, ROUND((v_gross - v_fee)::numeric, 2));
  v_commission := ROUND(((v_net * v_pct) / 100.0)::numeric, 2);

  IF v_net <= 0 OR v_commission <= 0 THEN
    RETURN jsonb_build_object(
      'awarded', false,
      'reason', 'zero_net_or_commission',
      'gross_amount', v_gross,
      'gateway_fee', v_fee,
      'net_amount', v_net
    );
  END IF;

  -- Lock/ensure referrer's dedicated referral account
  INSERT INTO public.referral_accounts (user_id, available_balance, pending_balance, total_earned, total_reversed)
  VALUES (v_referrer_id, 0, 0, 0, 0)
  ON CONFLICT (user_id) DO NOTHING;

  PERFORM 1 FROM public.referral_accounts WHERE user_id = v_referrer_id FOR UPDATE;

  -- Atomic insert guarded by uniq_referral_earnings_commission_ref
  INSERT INTO public.referral_earnings (
    referrer_id,
    referred_user_id,
    source,
    source_amount,
    credits_earned,
    payment_reference,
    payment_category,
    payment_type,
    gross_amount,
    gateway_fee,
    net_amount,
    commission_percentage,
    commission_amount,
    status,
    entry_type,
    metadata
  )
  VALUES (
    v_referrer_id,
    p_paying_user_id,
    v_category,
    v_net,
    0,
    v_ref,
    v_category,
    v_type,
    v_gross,
    v_fee,
    v_net,
    v_pct,
    v_commission,
    'completed',
    'commission',
    COALESCE(p_metadata, '{}'::jsonb) || jsonb_build_object('commission_source', COALESCE(NULLIF(trim(p_source), ''), 'paystack'))
  )
  ON CONFLICT (payment_reference) WHERE (payment_reference IS NOT NULL AND entry_type = 'commission') DO NOTHING
  RETURNING id INTO v_inserted_id;

  IF v_inserted_id IS NULL THEN
    SELECT id, commission_amount
    INTO v_existing
    FROM public.referral_earnings
    WHERE payment_reference = v_ref AND entry_type = 'commission'
    LIMIT 1;

    RETURN jsonb_build_object(
      'awarded', false,
      'already_processed', true,
      'earning_id', v_existing.id,
      'referrer_id', v_referrer_id,
      'commission_amount', COALESCE(v_existing.commission_amount, v_commission)
    );
  END IF;

  -- Credit ONLY the direct referrer's dedicated referral earnings balance
  UPDATE public.referral_accounts
  SET
    available_balance = available_balance + v_commission,
    total_earned = total_earned + v_commission,
    updated_at = now()
  WHERE user_id = v_referrer_id;

  INSERT INTO public.notifications (user_id, title, message, type, nav_target)
  VALUES (
    v_referrer_id,
    '🤝 Referral Commission Earned!',
    'You earned ₦' || trim(to_char(v_commission, 'FM999,999,990.00')) || ' (' || v_pct || '% of ₦' || trim(to_char(v_net, 'FM999,999,990.00')) || ' net) from a direct referral payment.',
    'referral',
    'referrals'
  );

  RETURN jsonb_build_object(
    'awarded', true,
    'already_processed', false,
    'earning_id', v_inserted_id,
    'referrer_id', v_referrer_id,
    'referred_user_id', p_paying_user_id,
    'payment_reference', v_ref,
    'payment_category', v_category,
    'payment_type', v_type,
    'gross_amount', v_gross,
    'gateway_fee', v_fee,
    'net_amount', v_net,
    'commission_percentage', v_pct,
    'commission_amount', v_commission,
    'status', 'completed'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_referral_commission(text, uuid, text, numeric, numeric, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_referral_commission(text, uuid, text, numeric, numeric, jsonb, text) TO service_role;

-- 7. Auditable Idempotent Refund / Commission Reversal RPC (service_role or admin)
CREATE OR REPLACE FUNCTION public.reverse_referral_commission(
  p_payment_reference text,
  p_reason text DEFAULT 'Original payment refunded or reversed',
  p_source text DEFAULT 'paystack_refund'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref text := NULLIF(trim(COALESCE(p_payment_reference, '')), '');
  v_reason text := COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'Original payment refunded or reversed');
  v_caller_role text := COALESCE(auth.role(), '');
  v_caller_id uuid := auth.uid();
  v_is_admin boolean := false;
  v_orig record;
  v_adj_id uuid;
  v_deduct numeric := 0;
BEGIN
  -- Authorize strictly service_role or authenticated admin
  IF v_caller_role <> 'service_role' THEN
    IF v_caller_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
    END IF;
    SELECT public.has_role(v_caller_id, 'admin') INTO v_is_admin;
    IF NOT COALESCE(v_is_admin, false) THEN
      RETURN jsonb_build_object('success', false, 'error', 'Admin privileges required');
    END IF;
  END IF;

  IF v_ref IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Payment reference is required');
  END IF;

  -- Lock original commission row
  SELECT *
  INTO v_orig
  FROM public.referral_earnings
  WHERE payment_reference = v_ref
    AND entry_type = 'commission'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', true,
      'reversed', false,
      'reason', 'no_commission_for_reference',
      'payment_reference', v_ref
    );
  END IF;

  IF v_orig.status = 'reversed' THEN
    RETURN jsonb_build_object(
      'success', true,
      'reversed', false,
      'already_reversed', true,
      'earning_id', v_orig.id,
      'payment_reference', v_ref
    );
  END IF;

  -- Lock dedicated referral account
  INSERT INTO public.referral_accounts (user_id, available_balance, pending_balance, total_earned, total_reversed)
  VALUES (v_orig.referrer_id, 0, 0, 0, 0)
  ON CONFLICT (user_id) DO NOTHING;

  PERFORM 1 FROM public.referral_accounts WHERE user_id = v_orig.referrer_id FOR UPDATE;

  -- Insert auditable reversal adjustment record (unique index guarantees idempotency)
  INSERT INTO public.referral_earnings (
    referrer_id,
    referred_user_id,
    source,
    source_amount,
    credits_earned,
    payment_reference,
    payment_category,
    payment_type,
    gross_amount,
    gateway_fee,
    net_amount,
    commission_percentage,
    commission_amount,
    status,
    entry_type,
    parent_earning_id,
    reversal_reason,
    reversed_at,
    metadata
  )
  VALUES (
    v_orig.referrer_id,
    v_orig.referred_user_id,
    v_orig.source,
    v_orig.source_amount,
    0,
    v_ref,
    v_orig.payment_category,
    v_orig.payment_type,
    v_orig.gross_amount,
    v_orig.gateway_fee,
    v_orig.net_amount,
    v_orig.commission_percentage,
    -v_orig.commission_amount,
    'reversed',
    'reversal_adjustment',
    v_orig.id,
    v_reason,
    now(),
    jsonb_build_object('reversal_source', COALESCE(NULLIF(trim(p_source), ''), 'paystack_refund'))
  )
  ON CONFLICT (payment_reference) WHERE (payment_reference IS NOT NULL AND entry_type = 'reversal_adjustment') DO NOTHING
  RETURNING id INTO v_adj_id;

  IF v_adj_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', true,
      'reversed', false,
      'already_reversed', true,
      'earning_id', v_orig.id,
      'payment_reference', v_ref
    );
  END IF;

  -- Mark original commission record reversed while keeping its financial numbers intact
  UPDATE public.referral_earnings
  SET
    status = 'reversed',
    reversal_reason = v_reason,
    reversed_at = now()
  WHERE id = v_orig.id;

  -- Deduct from referrer's dedicated referral account
  v_deduct := GREATEST(0, COALESCE(v_orig.commission_amount, 0));
  UPDATE public.referral_accounts
  SET
    available_balance = GREATEST(0, available_balance - v_deduct),
    total_reversed = total_reversed + v_deduct,
    updated_at = now()
  WHERE user_id = v_orig.referrer_id;

  INSERT INTO public.notifications (user_id, title, message, type, nav_target)
  VALUES (
    v_orig.referrer_id,
    '↩️ Referral Commission Reversed',
    '₦' || trim(to_char(v_deduct, 'FM999,999,990.00')) || ' referral commission for payment ' || v_ref || ' was reversed (' || v_reason || ').',
    'referral',
    'referrals'
  );

  RETURN jsonb_build_object(
    'success', true,
    'reversed', true,
    'already_reversed', false,
    'original_earning_id', v_orig.id,
    'adjustment_id', v_adj_id,
    'referrer_id', v_orig.referrer_id,
    'reversed_amount', v_deduct,
    'payment_reference', v_ref,
    'reason', v_reason
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reverse_referral_commission(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reverse_referral_commission(text, text, text) TO authenticated, service_role;

-- 8. Update settle_paystack_payment to award 1-level referral commission atomically on net receipt
CREATE OR REPLACE FUNCTION public.settle_paystack_payment(
  p_reference text,
  p_user_id uuid,
  p_amount_naira numeric,
  p_payment_type text DEFAULT 'credit_purchase',
  p_metadata jsonb DEFAULT '{}'::jsonb,
  p_source text DEFAULT 'paystack'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref text := NULLIF(trim(COALESCE(p_reference, '')), '');
  v_type text := COALESCE(NULLIF(trim(COALESCE(p_payment_type, '')), ''), 'credit_purchase');
  v_meta jsonb := COALESCE(p_metadata, '{}'::jsonb);
  v_inserted_id uuid;
  v_existing_payment record;
  v_profile record;
  v_is_verified boolean := false;
  v_rate_setting text;
  v_rate numeric := 0.48;
  v_bonus_setting text;
  v_bonus integer := 200;
  v_credits_added integer := 0;
  v_new_credits integer := 0;
  v_wallet_balance numeric := NULL;
  v_effective_type text := v_type;
  v_tier integer := 1;
  v_expires_at timestamptz;
  v_ad_id uuid;
  v_days integer := 7;
  v_pct_setting text;
  v_co_owner_pct numeric := 5;
  v_activation_res jsonb;
  v_gateway_fee numeric := 0;
  v_referral_res jsonb := '{}'::jsonb;
BEGIN
  IF v_ref IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Transaction reference is required');
  END IF;

  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'User ID is required');
  END IF;

  IF p_amount_naira IS NULL OR p_amount_naira <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Verified Naira amount must be positive');
  END IF;

  -- Authoritative server-supplied Paystack gateway fee (kobo -> Naira stored in metadata by server)
  BEGIN
    v_gateway_fee := GREATEST(0, COALESCE((v_meta->>'paystack_fee_naira')::numeric, 0));
  EXCEPTION WHEN OTHERS THEN
    v_gateway_fee := 0;
  END;

  v_is_verified := public.is_user_verified_business(p_user_id);

  SELECT user_id, COALESCE(credits, 0) AS credits, COALESCE(is_activated, false) AS is_activated
  INTO v_profile
  FROM public.profiles
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'User profile not found for payment');
  END IF;

  v_new_credits := COALESCE(v_profile.credits, 0);

  INSERT INTO public.processed_payments (
    reference,
    user_id,
    amount,
    payment_type,
    metadata,
    verified_at
  )
  VALUES (
    v_ref,
    p_user_id,
    p_amount_naira,
    v_type,
    v_meta || jsonb_build_object('settlement_source', COALESCE(NULLIF(trim(p_source), ''), 'paystack')),
    now()
  )
  ON CONFLICT (reference) DO NOTHING
  RETURNING id INTO v_inserted_id;

  IF v_inserted_id IS NULL THEN
    SELECT payment_type, amount
    INTO v_existing_payment
    FROM public.processed_payments
    WHERE reference = v_ref;

    IF v_is_verified THEN
      SELECT COALESCE(balance, 0)
      INTO v_wallet_balance
      FROM public.task_wallets
      WHERE user_id = p_user_id;
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'already_processed', true,
      'reference', v_ref,
      'payment_type', COALESCE(v_existing_payment.payment_type, v_type),
      'amount_naira', COALESCE(v_existing_payment.amount, p_amount_naira),
      'new_credits', v_new_credits,
      'credits_added', 0,
      'wallet_balance', v_wallet_balance,
      'is_activated', COALESCE(v_profile.is_activated, false),
      'is_verified_business', v_is_verified
    );
  END IF;

  SELECT value INTO v_rate_setting
  FROM public.app_settings
  WHERE key = 'credit_exchange_rate';

  IF v_rate_setting IS NOT NULL AND v_rate_setting ~ '^[0-9]+(\.[0-9]+)?$' THEN
    IF v_rate_setting::numeric > 0 THEN
      v_rate := v_rate_setting::numeric;
    END IF;
  END IF;

  IF v_type = 'user_activation' THEN
    SELECT value INTO v_bonus_setting
    FROM public.app_settings
    WHERE key = 'activation_bonus_credits';

    IF v_bonus_setting IS NOT NULL AND v_bonus_setting ~ '^\d+$' THEN
      v_bonus := GREATEST(0, v_bonus_setting::integer);
    END IF;

    SELECT public.activate_user_account(p_user_id, v_bonus, COALESCE(p_source, 'paystack'), v_ref)
    INTO v_activation_res;

    v_new_credits := COALESCE((v_activation_res->>'new_credits')::integer, v_new_credits + v_bonus);
    v_credits_added := COALESCE((v_activation_res->>'bonus_credited')::integer, v_bonus);

    INSERT INTO public.notifications (user_id, title, message, type, nav_target)
    VALUES (
      p_user_id,
      '🎉 Account Activated! Starter Pack Unlocked',
      'Welcome! Your account is now activated and +' || v_credits_added || ' GGG Starter Credits have been added from your ₦' || round(p_amount_naira, 2) || ' payment.',
      'activation',
      'tasks'
    );

  ELSIF v_type = 'task_wallet_funding' AND v_is_verified THEN
    INSERT INTO public.task_wallets (user_id, balance, total_funded)
    VALUES (p_user_id, p_amount_naira, p_amount_naira)
    ON CONFLICT (user_id) DO UPDATE
    SET
      balance = COALESCE(public.task_wallets.balance, 0) + EXCLUDED.balance,
      total_funded = COALESCE(public.task_wallets.total_funded, 0) + EXCLUDED.total_funded
    RETURNING balance INTO v_wallet_balance;

    INSERT INTO public.notifications (user_id, title, message, type, nav_target)
    VALUES (
      p_user_id,
      '💼 Syndicate Naira Wallet Credited!',
      '₦' || round(p_amount_naira, 2) || ' has been verified and added to your Syndicate Business Naira Wallet.',
      'payment',
      'wallet'
    );

  ELSIF v_type = 'credit_purchase' OR (v_type = 'task_wallet_funding' AND NOT v_is_verified) THEN
    v_effective_type := 'credit_purchase';
    v_credits_added := GREATEST(1, floor(p_amount_naira / v_rate)::integer);

    UPDATE public.profiles
    SET credits = COALESCE(credits, 0) + v_credits_added
    WHERE user_id = p_user_id
    RETURNING credits INTO v_new_credits;

    IF v_type = 'task_wallet_funding' AND NOT v_is_verified THEN
      UPDATE public.processed_payments
      SET
        payment_type = 'credit_purchase',
        metadata = metadata || jsonb_build_object('original_type', 'task_wallet_funding', 'fallback_reason', 'unverified_business_converted_to_credits')
      WHERE id = v_inserted_id;
    END IF;

    INSERT INTO public.notifications (user_id, title, message, type, nav_target)
    VALUES (
      p_user_id,
      '💰 GGG Credits Added!',
      v_credits_added || ' GGG credits added from your ₦' || round(p_amount_naira, 2) || ' payment.',
      'payment',
      'wallet'
    );

  ELSIF v_type IN ('premium_upgrade', 'vendor_upgrade') THEN
    BEGIN
      v_tier := LEAST(3, GREATEST(1, COALESCE((v_meta->>'tier')::integer, 1)));
    EXCEPTION WHEN OTHERS THEN
      v_tier := 1;
    END;

    SELECT
      CASE
        WHEN premium_expires_at IS NOT NULL AND premium_expires_at > now()
          THEN premium_expires_at + interval '30 days'
        ELSE now() + interval '30 days'
      END
    INTO v_expires_at
    FROM public.user_roles
    WHERE user_id = p_user_id AND role = 'premium';

    v_expires_at := COALESCE(v_expires_at, now() + interval '30 days');

    INSERT INTO public.user_roles (user_id, role, premium_tier, premium_expires_at)
    VALUES (p_user_id, 'premium', v_tier, v_expires_at)
    ON CONFLICT (user_id, role) DO UPDATE
    SET
      premium_tier = GREATEST(COALESCE(public.user_roles.premium_tier, 0), EXCLUDED.premium_tier),
      premium_expires_at = EXCLUDED.premium_expires_at;

    INSERT INTO public.notifications (user_id, title, message, type, nav_target)
    VALUES (
      p_user_id,
      '👑 Premium Tier Activated!',
      'Your Premium Tier ' || v_tier || ' plan is now active for 30 days.',
      'upgrade',
      'premium'
    );

  ELSIF v_type = 'co_owner_upgrade' THEN
    SELECT value INTO v_pct_setting FROM public.app_settings WHERE key = 'co_owner_percentage';
    IF v_pct_setting IS NOT NULL AND v_pct_setting ~ '^[0-9]+(\.[0-9]+)?$' THEN
      v_co_owner_pct := GREATEST(0, v_pct_setting::numeric);
    END IF;

    INSERT INTO public.co_owner_applications (
      user_id,
      bank_name,
      account_number,
      account_name,
      earning_percentage,
      status
    )
    VALUES (
      p_user_id,
      COALESCE(NULLIF(trim(v_meta->>'bank_name'), ''), 'Provided via Checkout'),
      COALESCE(NULLIF(trim(v_meta->>'account_number'), ''), '0000000000'),
      COALESCE(NULLIF(trim(v_meta->>'account_name'), ''), 'GGD Co-Owner Applicant'),
      v_co_owner_pct,
      'pending'
    )
    ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO public.notifications (user_id, title, message, type, nav_target)
    VALUES (
      p_user_id,
      '👑 Co-Owner Application Received!',
      'Your Paystack payment of ₦' || round(p_amount_naira, 2) || ' has been verified and your Co-Owner application is pending review.',
      'co_owner',
      'upgrade'
    );

  ELSIF v_type IN ('ad_extension', 'ad_purchase', 'banner_ad_purchase', 'campaign_funding') THEN
    BEGIN
      v_ad_id := NULLIF(trim(COALESCE(v_meta->>'ad_id', '')), '')::uuid;
    EXCEPTION WHEN OTHERS THEN
      v_ad_id := NULL;
    END;

    BEGIN
      v_days := LEAST(90, GREATEST(1, COALESCE((v_meta->>'days')::integer, 7)));
    EXCEPTION WHEN OTHERS THEN
      v_days := 7;
    END;

    IF v_ad_id IS NOT NULL THEN
      UPDATE public.ads
      SET
        expires_at = GREATEST(COALESCE(expires_at, now()), now()) + make_interval(days => v_days),
        is_active = true
      WHERE id = v_ad_id
        AND user_id = p_user_id;
    END IF;

    INSERT INTO public.notifications (user_id, title, message, type, nav_target)
    VALUES (
      p_user_id,
      '📣 Campaign Extended!',
      'Your Paystack payment of ₦' || round(p_amount_naira, 2) || ' confirmed your advertising campaign.',
      'ad',
      'campaigns'
    );
  END IF;

  -- Award One-Level Referral Commission strictly inside this atomic settlement
  SELECT public.process_referral_commission(
    v_ref,
    p_user_id,
    v_effective_type,
    p_amount_naira,
    v_gateway_fee,
    v_meta,
    p_source
  ) INTO v_referral_res;

  RETURN jsonb_build_object(
    'success', true,
    'already_processed', false,
    'reference', v_ref,
    'payment_type', v_effective_type,
    'amount_naira', p_amount_naira,
    'gateway_fee_naira', v_gateway_fee,
    'net_amount_naira', GREATEST(0, ROUND((p_amount_naira - v_gateway_fee)::numeric, 2)),
    'credits_added', v_credits_added,
    'new_credits', v_new_credits,
    'wallet_balance', v_wallet_balance,
    'is_activated', (v_profile.is_activated OR v_type = 'user_activation'),
    'is_verified_business', v_is_verified,
    'referral_commission', COALESCE(v_referral_res, '{}'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.settle_paystack_payment(text, uuid, numeric, text, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_paystack_payment(text, uuid, numeric, text, jsonb, text) TO service_role;
