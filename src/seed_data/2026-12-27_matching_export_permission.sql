-- Permission for the matching export on the admin Matching Engine page.
-- Without it the export is hidden. Safe to run more than once. Restart the server afterwards: it caches permissions.
WITH wanted (permission_key, description) AS (VALUES
    ('ADMIN_MATCHING.EXPORT', 'Export matching data')
)
INSERT INTO public.permission_master (permission_key, description, created_by, created_at)
SELECT w.permission_key, w.description, (SELECT id FROM public."admin" WHERE email = 'admin@test.com'), now()
FROM wanted w
WHERE NOT EXISTS (SELECT 1 FROM public.permission_master p WHERE p.permission_key = w.permission_key);

INSERT INTO public.role_permission_map (user_type, permission_id, created_by, created_at, is_deleted)
SELECT g.user_type, p.id, (SELECT id FROM public."admin" WHERE email = 'admin@test.com'), now(), false
FROM public.permission_master p
CROSS JOIN (VALUES ('ADMIN'), ('SUPER_ADMIN')) AS g (user_type)
WHERE p.permission_key = 'ADMIN_MATCHING.EXPORT'
  AND NOT EXISTS (
    SELECT 1 FROM public.role_permission_map m
    WHERE m.permission_id = p.id AND m.user_type = g.user_type AND m.is_deleted IS NOT TRUE
);
