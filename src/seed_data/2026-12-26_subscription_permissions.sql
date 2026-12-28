-- Permissions the subscription routes check (src/utils/constant.js PERMISSIONS) that PermissionMaster.sql and
-- RolePermissionMap.sql do not contain. Without them the Membership page cannot load payment history or the
-- vouch code, and the admin Subscriptions page gets 403 on every call.
-- Same grants as seed_data2/05 and 06. Safe to run more than once. Restart the server afterwards: it caches permissions.
WITH wanted (permission_key, description) AS (VALUES
    ('SUBSCRIPTION.VIEW_INVOICES', 'View own invoices and payment history'),
    ('SUBSCRIPTION.CANCEL_SUBSCRIPTION', 'Cancel or reactivate own subscription'),
    ('SUBSCRIPTION.VIEW_REFERRAL', 'View own vouch code'),
    ('SUBSCRIPTION.LOG_PAYWALL_PROMPT', 'Log that a paywall prompt was shown'),
    ('ADMIN_SUBSCRIPTION.LIST', 'List subscriptions and plans'),
    ('ADMIN_SUBSCRIPTION.VIEW_REVENUE', 'View the revenue summary'),
    ('ADMIN_SUBSCRIPTION.ACTIVATE', 'Activate a subscription'),
    ('ADMIN_SUBSCRIPTION.EXTEND_TRIAL', 'Extend a trial'),
    ('ADMIN_SUBSCRIPTION.MANAGE_REFERRAL_CREDIT', 'View and apply referral credits')
)
INSERT INTO public.permission_master (permission_key, description, created_by, created_at)
SELECT w.permission_key, w.description, (SELECT id FROM public."admin" WHERE email = 'admin@test.com'), now()
FROM wanted w
WHERE NOT EXISTS (SELECT 1 FROM public.permission_master p WHERE p.permission_key = w.permission_key);

INSERT INTO public.role_permission_map (user_type, permission_id, created_by, created_at, is_deleted)
SELECT g.user_type, p.id, (SELECT id FROM public."admin" WHERE email = 'admin@test.com'), now(), false
FROM public.permission_master p
JOIN (VALUES ('USER', 'SUBSCRIPTION.%'), ('ADMIN', 'ADMIN_SUBSCRIPTION.%'), ('SUPER_ADMIN', 'ADMIN_SUBSCRIPTION.%'))
    AS g (user_type, key_pattern) ON p.permission_key LIKE g.key_pattern
WHERE p.permission_key IN (
        'SUBSCRIPTION.VIEW_INVOICES', 'SUBSCRIPTION.CANCEL_SUBSCRIPTION', 'SUBSCRIPTION.VIEW_REFERRAL',
        'SUBSCRIPTION.LOG_PAYWALL_PROMPT', 'ADMIN_SUBSCRIPTION.LIST', 'ADMIN_SUBSCRIPTION.VIEW_REVENUE',
        'ADMIN_SUBSCRIPTION.ACTIVATE', 'ADMIN_SUBSCRIPTION.EXTEND_TRIAL', 'ADMIN_SUBSCRIPTION.MANAGE_REFERRAL_CREDIT')
  AND NOT EXISTS (
    SELECT 1 FROM public.role_permission_map m
    WHERE m.permission_id = p.id AND m.user_type = g.user_type AND m.is_deleted IS NOT TRUE
);
