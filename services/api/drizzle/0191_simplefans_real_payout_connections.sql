ALTER TABLE fans_creator_profiles
    ADD COLUMN IF NOT EXISTS mp_access_token text,
    ADD COLUMN IF NOT EXISTS mp_public_key varchar(120),
    ADD COLUMN IF NOT EXISTS mp_user_id varchar(80),
    ADD COLUMN IF NOT EXISTS mp_refresh_token text,
    ADD COLUMN IF NOT EXISTS mp_connected_at timestamp,
    ADD COLUMN IF NOT EXISTS usdc_wallet_address varchar(120),
    ADD COLUMN IF NOT EXISTS usdc_network varchar(30) NOT NULL DEFAULT 'base',
    ADD COLUMN IF NOT EXISTS usdc_connected_at timestamp;
-->statement-breakpoint
CREATE TABLE IF NOT EXISTS fans_checkout_orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    payer_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    creator_profile_id uuid REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    order_kind varchar(30) NOT NULL,
    provider varchar(30) NOT NULL,
    amount integer NOT NULL,
    currency varchar(10) NOT NULL DEFAULT 'CLP',
    status varchar(25) NOT NULL DEFAULT 'pending',
    provider_preference_id varchar(160),
    provider_payment_id varchar(160),
    tx_hash varchar(180),
    return_url varchar(500),
    metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    paid_at timestamp,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now()
);
-->statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_checkout_orders_payer_idx ON fans_checkout_orders(payer_user_id, created_at);
-->statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS fans_checkout_orders_tx_hash_idx ON fans_checkout_orders(tx_hash) WHERE tx_hash IS NOT NULL;
