-- =============================================================================
-- PAYSTACK ATOMIC, IDEMPOTENT SETTLEMENT & VERIFIED BUSINESS WALLET GUARD
-- =============================================================================
-- 1. Ensures processed_payments supports verified_at + amount/type audit fields.
-- 2. Adds is_user_verified_business(uuid) matching frontend verification rules.
-- 3. Adds service_role-only settle_paystack_payment(...) RPC for strictly atomic,
--    idempotent settlement across both /verify and charge.success webhook paths.
-- 4. Restricts authenticated task_wallets creation to verified businesses only.
-- =============================================================================

ALTER TABLE public.processed_payments
  ADD COLUMN IF NOT EXISTS verified_at timestamptz DEFAULT now();

CREATE OR REPLACE FUNCTION public.is_user_verified_business(p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_verified boolean := false;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.user_id = p_user_id
      AND (p.is_verified = true OR upper(COALESCE(p.verification_status, '')) = 'VERIFIED')
  )
  OR EXISTS (
    SELECT 1
    FROM public.business_profiles bp
    WHERE bp.user_id = p_user_id
      AND (bp.is_verified = true OR upper(COALESCE(bp.verification_status, '')) = 'VERIFIED')
  )
  OR EXISTS (
    SELECT 1
    FROM public.business_verifications bv
    WHERE bv.user_id = p_user_id
      AND (bv.verified_badge_granted = true OR upper(COALESCE(bv.status, '')) = 'VERIFIED')
  )
  INTO v_verified;

  RETURN COALESCE(v_verified, false);
EXCEPTION
  WHEN undefined_table OR undefined_column THEN
    -- Fallback if one of the verification tables/columns is not present
    SELECT EXISTS (
      SELECT 1
      FROM public.business_profiles bp
      WHERE bp.user_id = p_user_id
        AND COALESCE(bp.is_verified, false) = true
    )
    INTO v_verified;
    RETURN COALESCE(v_verified, false);
END;
$$;

REVOKE ALL ON FUNCTION public.is_user_verified_business(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_user_verified_business(uuid) TO authenticated, service_role;

-- Harden task_wallets RLS so unverified users cannot create a Naira wallet row
DROP POLICY IF EXISTS "Users can create own wallet" ON public.task_wallets;
CREATE POLICY "Users can create own wallet" ON public.task_wallets
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_user_verified_business(auth.uid())
  );

-- Atomic, idempotent settlement RPC (strictly service_role only)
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

  -- Check verified business eligibility
  v_is_verified := public.is_user_verified_business(p_user_id);

  -- Lock profile row first so we always know the user exists and serialize updates per user
  SELECT user_id, COALESCE(credits, 0) AS credits, COALESCE(is_activated, false) AS is_activated
  INTO v_profile
  FROM public.profiles
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'User profile not found for payment');
  END IF;

  v_new_credits := COALESCE(v_profile.credits, 0);

  -- Claim reference atomically inside transaction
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

  -- Idempotent replay path: return authoritative current balances without crediting twice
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

  -- Authoritative exchange rate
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
    -- Unverified accounts NEVER receive or expose a Naira Wallet; safely convert to GGG Credits if fallback ever occurs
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

  ELSIF v_type = 'ad_extension' THEN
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
      'Your Paystack payment of ₦' || round(p_amount_naira, 2) || ' extended your advert campaign by ' || v_days || ' days.',
      'ad',
      'campaigns'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'already_processed', false,
    'reference', v_ref,
    'payment_type', v_effective_type,
    'amount_naira', p_amount_naira,
    'credits_added', v_credits_added,
    'new_credits', v_new_credits,
    'wallet_balance', v_wallet_balance,
    'is_activated', (v_profile.is_activated OR v_type = 'user_activation'),
    'is_verified_business', v_is_verified
  );
END;
$$;

REVOKE ALL ON FUNCTION public.settle_paystack_payment(text, uuid, numeric, text, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_paystack_payment(text, uuid, numeric, text, jsonb, text) TO service_role;
