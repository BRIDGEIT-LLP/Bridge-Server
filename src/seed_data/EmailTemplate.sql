-- Email templates for OTP mails. template_key values match EMAIL_TEMPLATE_KEYS in src/utils/constant.js.
-- Write the placeholder exactly as {{otp}} in both html_body and text_body.
-- Safe to re-run: a key that already has an active row is skipped, so edited templates are not overwritten.

INSERT INTO email_template
(template_key, subject, html_body, text_body, description, is_deleted, created_at)
VALUES
('REGISTRATION_EMAIL_OTP',
 'Verify your email for Bridge',
 '<p>Your email verification OTP is <strong>{{otp}}</strong></p>',
 'Your email verification OTP is {{otp}}',
 'Placeholder: {{otp}}', false, now()),
('LOGIN_EMAIL_OTP',
 'Your Bridge login OTP',
 '<p>Your login OTP is <strong>{{otp}}</strong></p>',
 'Your login OTP is {{otp}}',
 'Placeholder: {{otp}}', false, now()),
('FORGET_PASSWORD_EMAIL_OTP',
 'Reset your Bridge password',
 '<p>Your password reset OTP is <strong>{{otp}}</strong></p>',
 'Your password reset OTP is {{otp}}',
 'Placeholder: {{otp}}', false, now()),
('ADMIN_LOGIN_OTP',
 'Your Bridge admin login OTP',
 '<p>Your admin login OTP is <strong>{{otp}}</strong></p>',
 'Your admin login OTP is {{otp}}',
 'Placeholder: {{otp}}', false, now())
ON CONFLICT (template_key) WHERE is_deleted = false DO NOTHING;
