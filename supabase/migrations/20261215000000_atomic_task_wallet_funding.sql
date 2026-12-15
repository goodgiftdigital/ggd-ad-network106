-- Atomically record and credit Paystack task-wallet funding.
-- The ledger insert and wallet upsert share one PostgreSQL transaction.
CREATE OR REPLACE FUNCTION public.process_task_wallet_funding(
  p_reference text,
  p_user_id uuid,
  p_amount numeric,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment_id uuid;
BEGIN
  IF p_reference IS NULL OR length(trim(p_reference)) = 0 THEN
    RAISE EXCEPTION 'Payment reference is required';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'User ID is required';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Funding amount must be greater than zero';
  END IF;

  INSERT INTO public.processed_payments (
    reference,
    user_id,
    amount,
    payment_type,
    metadata
  )
  VALUES (
    p_reference,
    p_user_id,
    p_amount,
    'task_wallet_funding',
    COALESCE(p_metadata, '{}'::jsonb)
  )
  ON CONFLICT (reference) DO NOTHING
  RETURNING id INTO v_payment_id;

  IF v_payment_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_processed', true,
      'message', 'Transaction already processed'
    );
  END IF;

  INSERT INTO public.task_wallets (user_id, balance, total_funded)
  VALUES (p_user_id, p_amount, p_amount)
  ON CONFLICT (user_id) DO UPDATE
  SET balance = COALESCE(public.task_wallets.balance, 0) + EXCLUDED.balance,
      total_funded = COALESCE(public.task_wallets.total_funded, 0) + EXCLUDED.total_funded;

  RETURN jsonb_build_object(
    'success', true,
    'already_processed', false,
    'credited_amount', p_amount
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_task_wallet_funding(text, uuid, numeric, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.process_task_wallet_funding(text, uuid, numeric, jsonb) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_task_wallet_funding(text, uuid, numeric, jsonb) TO service_role;
