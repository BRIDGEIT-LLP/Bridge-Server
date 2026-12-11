-- Registration asks for one amount ("Raising", stored in funding_ask_amt_max), so the minimum is not required.
-- Fresh installs get this from UserProfileFieldMaster.sql; run this once on existing databases. Safe to re-run.
UPDATE public.user_profile_field_master m
SET is_required = false,
    updated_at = now()
FROM public.company_role_master crm
WHERE m.role_id = crm.id
  AND crm.role_code = 'STARTUP'
  AND m.source_table = 'user'
  AND m.field_name = 'funding_ask_amt_min'
  AND m.is_deleted = false;
