-- Email templates. template_key values match EMAIL_TEMPLATE_KEYS in src/utils/constant.js.
-- Placeholders are written as {{name}} and listed in each row's description; they are case-sensitive.
-- Never put a URL in a template: links are placeholders such as {{loginUrl}}, which the code builds
-- from FRONTEND_BASE_URL in the environment's .env file.
-- Safe to re-run: a key that already has an active row is skipped, so edited templates are not overwritten.

INSERT INTO email_template
(template_key, subject, html_body, text_body, description, is_deleted, created_at)
VALUES
('REGISTRATION_EMAIL_OTP',
 'Verify your email address for Bridge',
 E'<p>Dear {{userName}},</p>\r\n<p>Please verify your email address to complete this step of your Bridge registration.</p>\r\n<p>Your email verification OTP is <strong>{{OTP}}</strong>.</p>',
 E'Dear {{userName}},\r\n\r\nPlease verify your email address to complete this step of your Bridge registration.\r\nYour email verification OTP is {{OTP}}.',
 'Placeholders: {{userName}}, {{OTP}}', false, now()),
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
 'Placeholder: {{otp}}', false, now()),
('KYC_SUBMISSION_RECEIVED',
 'Your Bridge Verification Submission Has Been Received',
 '<p>Dear {{userName}},</p>
<p>We have received your verification submission on Bridge.</p>
<p>Our system will process your submitted information and documents. If any additional information is required, we will notify you.</p>
<p>You can check your verification status by logging in to your Bridge account.</p>
<p><a href="{{loginUrl}}">View Verification Status</a></p>
<p>Best regards,<br>Team Bridge</p>',
 'Dear {{userName}},

We have received your verification submission on Bridge.

Our system will process your submitted information and documents. If any additional information is required, we will notify you.

You can check your verification status by logging in to your Bridge account.

View Verification Status: {{loginUrl}}

Best regards,
Team Bridge',
 'Placeholders: {{userName}}, {{loginUrl}}. Sent when a user submits KYC documents for verification.', false, now()),
('KYC_APPROVED',
 'Your Bridge Verification Has Been Approved',
 '<p>Dear {{userName}},</p>
<p>Good news! Your verification on Bridge has been successfully approved.</p>
<p>Your profile is now verified, and your platform access has been activated. You can log in to explore Bridge and connect with relevant business partners.</p>
<p>Your {{trialDays}}-day Premium trial is also activated as per the platform''s subscription policy.</p>
<p><a href="{{loginUrl}}">Get Started</a></p>
<p>Best regards,<br>Team Bridge</p>',
 'Dear {{userName}},

Good news! Your verification on Bridge has been successfully approved.

Your profile is now verified, and your platform access has been activated. You can log in to explore Bridge and connect with relevant business partners.

Your {{trialDays}}-day Premium trial is also activated as per the platform''s subscription policy.

Get Started: {{loginUrl}}

Best regards,
Team Bridge',
 'Placeholders: {{userName}}, {{trialDays}}, {{loginUrl}}. Sent when an admin approves KYC.', false, now()),
('KYC_REJECTED',
 'Action Required – Bridge Verification Unsuccessful',
 '<p>Dear {{userName}},</p>
<p>We regret to inform you that your verification submission on Bridge could not be approved.</p>
<p>Reason: {{rejectionReason}}</p>
<p>Please review the reason, make the necessary corrections, and resubmit the required information or documents.</p>
<p><a href="{{resubmissionUrl}}">Review and Resubmit</a></p>
<p>If you need assistance, please contact <a href="mailto:{{supportEmail}}">{{supportEmail}}</a>.</p>
<p>Best regards,<br>Team Bridge</p>',
 'Dear {{userName}},

We regret to inform you that your verification submission on Bridge could not be approved.

Reason: {{rejectionReason}}

Please review the reason, make the necessary corrections, and resubmit the required information or documents.

Review and Resubmit: {{resubmissionUrl}}

If you need assistance, please contact {{supportEmail}}.

Best regards,
Team Bridge',
 'Placeholders: {{userName}}, {{rejectionReason}}, {{resubmissionUrl}}, {{supportEmail}}. Sent when an admin rejects KYC.', false, now()),
('CONNECTION_REQUEST_RECEIVED',
 'New Connection Request on Bridge',
 '<p>Dear {{userName}},</p>
<p>You have received a new connection request on Bridge from {{senderName}}.</p>
<p>Business Intent: {{businessIntent}}<br>Product / Service: {{productServiceDetails}}<br>Expected Deal Size: {{expectedDealSize}}</p>
<p>Please log in to review the proposal and accept, decline, or defer the request.</p>
<p><a href="{{requestUrl}}">Review Request</a></p>
<p>Best regards,<br>Team Bridge</p>',
 'Dear {{userName}},

You have received a new connection request on Bridge from {{senderName}}.

Business Intent: {{businessIntent}}
Product / Service: {{productServiceDetails}}
Expected Deal Size: {{expectedDealSize}}

Please log in to review the proposal and accept, decline, or defer the request.

Review Request: {{requestUrl}}

Best regards,
Team Bridge',
 'Placeholders: {{userName}}, {{senderName}}, {{businessIntent}}, {{productServiceDetails}}, {{expectedDealSize}}, {{requestUrl}}. Sent to the recipient of a connection request.', false, now()),
('CONNECTION_REQUEST_ACCEPTED',
 'Your Bridge Connection Request Has Been Accepted',
 '<p>Dear {{userName}},</p>
<p>Good news! Your connection request to {{recipientName}} has been accepted.</p>
<p>A Deal Room has been created for both parties to communicate, share relevant documents, and discuss the next steps.</p>
<p><a href="{{dealRoomUrl}}">Open Deal Room</a></p>
<p>Best wishes for a successful business connection.</p>
<p>Best regards,<br>Team Bridge</p>',
 'Dear {{userName}},

Good news! Your connection request to {{recipientName}} has been accepted.

A Deal Room has been created for both parties to communicate, share relevant documents, and discuss the next steps.

Open Deal Room: {{dealRoomUrl}}

Best wishes for a successful business connection.

Best regards,
Team Bridge',
 'Placeholders: {{userName}}, {{recipientName}}, {{dealRoomUrl}}. Sent to the sender when a connection request is accepted.', false, now()),
('CONNECTION_REQUEST_DECLINED',
 'Update on Your Bridge Connection Request',
 '<p>Dear {{userName}},</p>
<p>Your connection request to {{recipientName}} has been declined.</p>
<p>You can continue exploring other verified business profiles on Bridge to find suitable connections.</p>
<p><a href="{{exploreUrl}}">Explore Connections</a></p>
<p>Thank you for using Bridge.</p>
<p>Best regards,<br>Team Bridge</p>',
 'Dear {{userName}},

Your connection request to {{recipientName}} has been declined.

You can continue exploring other verified business profiles on Bridge to find suitable connections.

Explore Connections: {{exploreUrl}}

Thank you for using Bridge.

Best regards,
Team Bridge',
 'Placeholders: {{userName}}, {{recipientName}}, {{exploreUrl}}. Sent to the sender when a connection request is declined.', false, now()),
('DEAL_ROOM_UPDATED',
 'Update to Your Bridge Deal Room',
 '<p>Dear {{userName}},</p>
<p>There has been an update to your Deal Room with {{otherPartyName}}.</p>
<p>Update Type: {{updateType}}<br>Details: {{updateDetails}}<br>Current Stage: {{dealRoomStage}}</p>
<p>Please log in to review the latest update and take any required action.</p>
<p><a href="{{dealRoomUrl}}">View Deal Room</a></p>
<p>Best regards,<br>Team Bridge</p>',
 'Dear {{userName}},

There has been an update to your Deal Room with {{otherPartyName}}.

Update Type: {{updateType}}
Details: {{updateDetails}}
Current Stage: {{dealRoomStage}}

Please log in to review the latest update and take any required action.

View Deal Room: {{dealRoomUrl}}

Best regards,
Team Bridge',
 'Placeholders: {{userName}}, {{otherPartyName}}, {{updateType}}, {{updateDetails}}, {{dealRoomStage}}, {{dealRoomUrl}}. Sent when a Deal Room is updated.', false, now()),
('DEAL_ROOM_CLOSED_OR_ARCHIVED',
 'Your Bridge Deal Room Has Been {{action}}',
 '<p>Dear {{userName}},</p>
<p>The Deal Room with {{otherPartyName}} has been {{action}}.</p>
<p>Reason: {{reason}}</p>
<p>You can log in to Bridge to review the Deal Room status and access any available records.</p>
<p><a href="{{dealRoomUrl}}">View Deal Room</a></p>
<p>Best regards,<br>Team Bridge</p>',
 'Dear {{userName}},

The Deal Room with {{otherPartyName}} has been {{action}}.

Reason: {{reason}}

You can log in to Bridge to review the Deal Room status and access any available records.

View Deal Room: {{dealRoomUrl}}

Best regards,
Team Bridge',
 'Placeholders: {{userName}}, {{otherPartyName}}, {{action}} (Closed or Archived), {{reason}}, {{dealRoomUrl}}. Sent to the other party when a Deal Room is closed or archived.', false, now()),
('PROFILE_ACTIVATED',
 'Your Bridge Profile Is Active',
 '<p>Dear {{userName}},</p>
<p>Your Bridge profile has been activated successfully following verification.</p>
<p>Your {{trialDays}}-day Premium trial has started, giving you access to Premium features during the trial period.</p>
<p>You can log in to explore the platform and discover relevant business connections.</p>
<p><a href="{{loginUrl}}">Get Started</a></p>
<p>Best regards,<br>Team Bridge</p>',
 'Dear {{userName}},

Your Bridge profile has been activated successfully following verification.

Your {{trialDays}}-day Premium trial has started, giving you access to Premium features during the trial period.

You can log in to explore the platform and discover relevant business connections.

Get Started: {{loginUrl}}

Best regards,
Team Bridge',
 'Placeholders: {{userName}}, {{trialDays}}, {{loginUrl}}. Sent when a profile is activated after KYC verification.', false, now()),
('ACCOUNT_SUSPENDED',
 'Important Update Regarding Your Bridge Account',
 '<p>Dear {{userName}},</p>
<p>We would like to inform you that your Bridge account has been suspended by the platform administrator.</p>
<p>Reason: {{suspensionReason}}</p>
<p>During the suspension period, access to the platform may be restricted. If you believe this action requires clarification, please contact our support team at <a href="mailto:{{supportEmail}}">{{supportEmail}}</a>.</p>
<p>Best regards,<br>Team Bridge</p>',
 'Dear {{userName}},

We would like to inform you that your Bridge account has been suspended by the platform administrator.

Reason: {{suspensionReason}}

During the suspension period, access to the platform may be restricted. If you believe this action requires clarification, please contact our support team at {{supportEmail}}.

Best regards,
Team Bridge',
 'Placeholders: {{userName}}, {{suspensionReason}}, {{supportEmail}}. Sent when an admin suspends a user account.', false, now()),
('DEAL_ROOM_DOCUMENT_UPLOADED',
 'New Document Shared in Your Bridge Deal Room',
 '<p>Dear {{userName}},</p>
<p>{{uploaderName}} has uploaded a new document to your Bridge Deal Room.</p>
<p>Document Name: {{documentName}}</p>
<p>Please log in to view or download the document, subject to the access permissions set for it.</p>
<p><a href="{{dealRoomUrl}}">Open Deal Room</a></p>
<p>Best regards,<br>Team Bridge</p>',
 'Dear {{userName}},

{{uploaderName}} has uploaded a new document to your Bridge Deal Room.

Document Name: {{documentName}}

Please log in to view or download the document, subject to the access permissions set for it.

Open Deal Room: {{dealRoomUrl}}

Best regards,
Team Bridge',
 'Placeholders: {{userName}}, {{uploaderName}}, {{documentName}}, {{dealRoomUrl}}. Sent to the other party when a document is uploaded to the Deal Room vault.', false, now()),
('REGISTRATION_WELCOME',
 'Welcome to Bridge – Complete Your Profile',
 '<p>Dear {{userName}},</p>
<p>Welcome to Bridge!</p>
<p>Thank you for registering on the Bridge platform. To get started, please complete your profile and submit the required information and documents for verification.</p>
<p>You can continue your onboarding using the link below.</p>
<p><a href="{{profileUrl}}">Complete Your Profile</a></p>
<p>If you need any assistance, please contact our support team.</p>
<p>Best regards,<br>Team Bridge</p>',
 'Dear {{userName}},

Welcome to Bridge!

Thank you for registering on the Bridge platform. To get started, please complete your profile and submit the required information and documents for verification.

You can continue your onboarding using the link below.

Complete Your Profile: {{profileUrl}}

If you need any assistance, please contact our support team.

Best regards,
Team Bridge',
 'Placeholders: {{userName}}, {{profileUrl}}. Sent once when both email and mobile OTPs are verified during registration.', false, now()),
('SUBSCRIPTION_PAYMENT_FAILED',
 'Payment Unsuccessful – Bridge Subscription',
 '<p>Dear {{userName}},</p>
<p>We were unable to process your payment for your Bridge subscription.</p>
<p>Payment Amount: {{amount}}<br>Transaction Reference: {{transactionId}}<br>Reason: {{failureReason}}</p>
<p>Please check your payment details and try again. If the amount has already been deducted, please contact our support team for assistance.</p>
<p><a href="{{paymentUrl}}">Retry Payment</a></p>
<p>Best regards,<br>Team Bridge</p>',
 'Dear {{userName}},

We were unable to process your payment for your Bridge subscription.

Payment Amount: {{amount}}
Transaction Reference: {{transactionId}}
Reason: {{failureReason}}

Please check your payment details and try again. If the amount has already been deducted, please contact our support team for assistance.

Retry Payment: {{paymentUrl}}

Best regards,
Team Bridge',
 'Placeholders: {{userName}}, {{amount}}, {{transactionId}}, {{failureReason}}, {{paymentUrl}}. Sent when a subscription payment fails.', false, now())
ON CONFLICT (template_key) WHERE is_deleted = false DO NOTHING;
