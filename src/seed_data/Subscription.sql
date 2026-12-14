INSERT INTO subscription_plan
    (plan_name, plan_code, plan_benefits, validity_days, is_active, created_at, created_by)
VALUES
(
    'Monthly Plan',
    'MONTHLY',
    ARRAY[
        'Named introductions with the reason we made each one',
        '50 introduction requests a month',
        'Private deal rooms with chat and offers',
        'Watermarked due diligence vault',
        'Verified badge on your profile'
    ],
    30,
    true,
    NOW(),
    (select id from "admin" a where email = 'admin@test.com')
),
(
    'Yearly Plan',
    'YEARLY',
    ARRAY[
        'Named introductions with the reason we made each one',
        '50 introduction requests a month',
        'Private deal rooms with chat and offers',
        'Watermarked due diligence vault',
        'Verified badge on your profile'
    ],
    365,
    true,
    NOW(),
   (select id from "admin" a where email = 'admin@test.com')
);