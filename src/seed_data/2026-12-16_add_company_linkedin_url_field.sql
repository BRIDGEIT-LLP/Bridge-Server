-- Incremental seed for the company LinkedIn page URL
-- (migrations/20261216110000_add_company_linkedin_url_to_user.js). Run ONCE after the migration.
-- Safe to run twice: every insert is guarded by NOT EXISTS.
-- Optional, editable registration field, not KYC, for STARTUP, INVESTOR and B2B.
-- user_profile_field_master is also what lets build-profile write the column, so these rows are required.

INSERT INTO public.user_profile_field_master
    (role_id, source_table, field_name, display_name, is_editable, is_required, type,
     is_registration_field, is_kyc_field, max_length, created_at)
SELECT r.id, 'user', 'company_linkedin_url', 'Company LinkedIn URL', true, false, 'string',
       true, false, 255, now()
FROM public.company_role_master r
WHERE r.role_code IN ('STARTUP', 'INVESTOR', 'B2B')
  AND NOT EXISTS (
    SELECT 1 FROM public.user_profile_field_master m
    WHERE m.role_id = r.id AND m.source_table = 'user' AND m.field_name = 'company_linkedin_url'
);

-- Business description for every role (STARTUP already has the row).
-- No max_length: the limit is 500 words, enforced in userService.
INSERT INTO public.user_profile_field_master
    (role_id, source_table, field_name, display_name, is_editable, is_required, type,
     is_registration_field, is_kyc_field, created_at)
SELECT r.id, 'user', 'business_description', 'Business Description', true, false, 'string',
       true, false, now()
FROM public.company_role_master r
WHERE r.role_code IN ('STARTUP', 'INVESTOR', 'B2B')
  AND NOT EXISTS (
    SELECT 1 FROM public.user_profile_field_master m
    WHERE m.role_id = r.id AND m.source_table = 'user' AND m.field_name = 'business_description'
);
