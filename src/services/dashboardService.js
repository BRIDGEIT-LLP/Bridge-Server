'use strict';

const { differenceInCalendarDays, parse } = require('date-fns');
const dashboardRepository = require('../repositories/dashboardRepository');
const matchingService = require('../matching/matchingService');
const matchingSuggestionService = require('./matchingSuggestionService');
const connectionService = require('./connectionService');
const dealRoomService = require('./dealRoomService');
const subscriptionService = require('./subscriptionService');
const { errorLogger } = require('../configs/logger');
const ServiceResponse = require('../utils/ServiceResponse');
const { SUGGESTION_SURFACES } = require('../models/MatchingSuggestion');
const { DASHBOARD_MESSAGES, CONNECTION_STATUS } = require('../utils/constant');

const TOP_INTRODUCTIONS_LIMIT = 3;
const REQUESTS_FOR_YOU_LIMIT = 5;
const DEAL_ROOMS_PANEL_LIMIT = 5;

// Real referral data (FRD §3.7, Phase 7) — subscriptionService.getReferralOverview
// is the single source of truth (also backs GET /subscriptions/referral on the
// Membership screen); this just reshapes it for the Home widget's dummy-data
// shape so VouchWidget.tsx didn't need to change.
const getVouchData = async (userId, companyId) => {
    const result = await subscriptionService.getReferralOverview({ userId, companyId });
    if (!result.success) {
        return { vouchCode: '', totalVouched: 0, pendingInvites: 0, freeMonthsEarned: 0, recentVouches: [] };
    }
    const { referral_code, referred } = result.data;
    return {
        vouchCode: referral_code,
        totalVouched: referred.length,
        pendingInvites: referred.filter((r) => r.status === 'pending').length,
        freeMonthsEarned: referred.filter((r) => r.status === 'applied').length,
        recentVouches: referred.slice(0, 2).map((r) => ({
            name: r.name,
            organizationName: r.organization_name,
            status: r.status === 'applied' ? 'Joined' : 'Invited',
        })),
    };
};

// ─── User Dashboard ───────────────────────────────────────────────────────────

const getUserDashboard = async ({ userId }) => {
    try {
        const [
            profile,
            connectionStats,
            activeDealRoomsCount,
            kycDocumentsCount,
            upcomingMeetingsCount,
        ] = await Promise.all([
            dashboardRepository.getUserDashboardProfile(userId)
                .catch((err) => { errorLogger.error(err); return null; }),
            dashboardRepository.getUserConnectionStats(userId)
                .catch((err) => { errorLogger.error(err); return {}; }),
            dashboardRepository.getUserActiveDealRoomsCount(userId)
                .catch((err) => { errorLogger.error(err); return 0; }),
            dashboardRepository.getUserKycDocumentsCount(userId)
                .catch((err) => { errorLogger.error(err); return 0; }),
            // Meeting table shape is assumed rather than verified — silent fallback
            // is intentional here so a schema mismatch doesn't fail the whole dashboard.
            dashboardRepository.getUserUpcomingMeetingsCount(userId)
                .catch(() => 0),
        ]);

        if (!profile) {
            return ServiceResponse.error({ message: DASHBOARD_MESSAGES.USER_NOT_FOUND, statusCode: 404 });
        }

        return ServiceResponse.success({
            message: DASHBOARD_MESSAGES.FETCH_SUCCESS,
            data: {
                profile: {
                    firstName:        profile.first_name,
                    lastName:         profile.last_name,
                    organizationName: profile.organization_name,
                    role:             profile.role_code,
                    isActive:         profile.is_active,
                    kycStatus:        profile.kyc_status,
                },
                stats: {
                    connectionsSent:        parseInt(connectionStats.sent        || 0),
                    connectionsReceived:    parseInt(connectionStats.received    || 0),
                    connectionsAccepted:    parseInt(connectionStats.accepted    || 0),
                    activeDealRooms:        activeDealRoomsCount,
                    kycDocumentsCount:      kycDocumentsCount,
                    upcomingMeetingsCount:  upcomingMeetingsCount,
                    // Placeholder stats — no backing table yet; will be non-zero once
                    // profile_view tracking and watchlist features are implemented.
                    profileViews:   0,
                    watchlistCount: 0,
                },
            },
            statusCode: 200,
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: DASHBOARD_MESSAGES.FETCH_FAILED, statusCode: 500 });
    }
};

// ─── User Dashboard — Home screen (S10) ──────────────────────────────────────
//
// Aggregates data already computed by the matching/connection/deal-room
// services into one response for the Home screen, instead of the frontend
// firing three+ parallel requests and re-deriving business rules (billing
// window, request caps) itself.

const getUserDashboardHome = async ({ userId, roleId, role, companyId }) => {
    try {
        const [matchesResult, receivedResult, dealRoomsResult] = await Promise.all([
            matchingService.getMatchesWithContext(userId, role)
                .catch((err) => { errorLogger.error(err); return null; }),
            connectionService.getReceivedConnections(userId, roleId)
                .catch((err) => { errorLogger.error(err); return null; }),
            dealRoomService.getDealRooms(userId, roleId, { archived: false })
                .catch((err) => { errorLogger.error(err); return null; }),
        ]);

        const matches = matchesResult?.success ? matchesResult.data : null;
        const receivedConnections = receivedResult?.success ? receivedResult.data : [];
        const dealRooms = dealRoomsResult?.success ? dealRoomsResult.data : [];

        // "Waiting" = every candidate the matching engine currently returns for this
        // profile (already excludes anyone already connected/requested) — capped at
        // the engine's own MATCHES_LIMIT (10), so this is "up to 10", not a true total.
        const introductionsWaitingCount = (matches?.matches || []).length;
        // Only the introductions Home displays are recorded as suggestions.
        const topIntroductions = await matchingSuggestionService.recordSuggestions({
            matches: (matches?.matches || []).slice(0, TOP_INTRODUCTIONS_LIMIT),
            context: matchesResult?.context,
            viewer: { userId, roleId, companyId },
            scope: 'flexible',
            surface: SUGGESTION_SURFACES.HOME
        });
        const requestsForYou = (receivedConnections || [])
            // Viewed requests are still unanswered, so they stay until accepted, declined or deferred.
            .filter((connection) => [CONNECTION_STATUS.PENDING, CONNECTION_STATUS.VIEWED].includes(connection.connection_status))
            .slice(0, REQUESTS_FOR_YOU_LIMIT);

        // Status/grace details for the Home screen's payment-failure banner, and the
        // authoritative source for whether this user is an active *paying* member.
        // matches.hasActiveSubscription can't be reused here — it treats 'trial' as
        // active too (it drives the connection-request cap, where trial users get
        // the same limit as paid members), which made the "Become a member" banner
        // never show for a trial user. This checks the real subscription status
        // instead.
        const currentSubscriptionResult = await subscriptionService.getUserSubscription({ userId, companyId })
            .catch((err) => { errorLogger.error(err); return null; });
        const currentSubscription = currentSubscriptionResult?.success ? currentSubscriptionResult.data : null;

        // `null` means "unknown" (the lookup itself threw or errored) — distinct
        // from a confirmed `false` (no subscription, or a confirmed
        // trial/grace/suspended/expired status) — a failed lookup must never be
        // reported as "not subscribed", or a paying member would be shown the
        // trial upsell.
        const subscriptionLookupFailed = currentSubscriptionResult === null
            || (currentSubscriptionResult.success === false && currentSubscriptionResult.statusCode !== 404);
        const hasActiveSubscription = subscriptionLookupFailed
            ? null
            : currentSubscription?.status === 'active';

        // Derived from the trial subscription's own end_date — the same value the
        // Membership screen's own countdown uses (MembershipScreen.tsx's daysUntil)
        // — rather than recomputed from signup date + the *current* trial-length
        // config. Recomputing let the two screens drift apart (e.g. an admin
        // changing the trial length after this user's trial was already created),
        // showing two different "days left" numbers for the same trial.
        const trialDaysRemaining = currentSubscription?.status === 'trial'
            ? Math.max(differenceInCalendarDays(parse(currentSubscription.end_date, 'dd MMM yyyy', new Date()), new Date()), 0)
            : null;

        return ServiceResponse.success({
            message: DASHBOARD_MESSAGES.FETCH_SUCCESS,
            data: {
                introductionsWaitingCount,
                topIntroductions,
                requestsForYou,
                dealRooms: (dealRooms || []).slice(0, DEAL_ROOMS_PANEL_LIMIT),
                monthlyRequests: {
                    sent: matches?.requestsSentInWindow ?? 0,
                    limit: matches?.requestLimit ?? 0,
                    remaining: matches?.requestsRemaining ?? 0,
                },
                membership: {
                    hasActiveSubscription,
                    trialDaysRemaining,
                    status: currentSubscription?.status ?? null,
                    gracePeriodEndsAt: currentSubscription?.grace_period_ends_at ?? null,
                },
                vouch: await getVouchData(userId, companyId).catch((err) => {
                    errorLogger.error(err);
                    return { vouchCode: '', totalVouched: 0, pendingInvites: 0, freeMonthsEarned: 0, recentVouches: [] };
                }),
            },
            statusCode: 200,
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: DASHBOARD_MESSAGES.FETCH_FAILED, statusCode: 500 });
    }
};

// ─── Admin Dashboard ──────────────────────────────────────────────────────────

const getAdminDashboard = async ({ adminId }) => {
    try {
        const [adminProfile, userCounts, kycCounts] = await Promise.all([
            dashboardRepository.getAdminProfile(adminId)
                .catch((err) => { errorLogger.error(err); return null; }),
            dashboardRepository.getUserCounts()
                .catch((err) => { errorLogger.error(err); return {}; }),
            dashboardRepository.getKycStatusCounts()
                .catch((err) => { errorLogger.error(err); return {}; }),
        ]);

        return ServiceResponse.success({
            message: DASHBOARD_MESSAGES.FETCH_SUCCESS,
            data: {
                adminProfile: {
                    name: adminProfile?.name || '',
                    role: adminProfile?.role || '',
                },
                stats: {
                    totalUsers:                parseInt(userCounts.total           || 0),
                    suspendedUsers:            parseInt(userCounts.suspended       || 0),
                    newRegistrationsLast7Days: parseInt(userCounts.new_last_7_days || 0),
                    kycPending:                parseInt(kycCounts.pending          || 0),
                    kycApproved:               parseInt(kycCounts.approved         || 0),
                    kycRejected:               parseInt(kycCounts.rejected         || 0),
                },
            },
            statusCode: 200,
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: DASHBOARD_MESSAGES.FETCH_FAILED, statusCode: 500 });
    }
};

// ─── Super Admin Dashboard ────────────────────────────────────────────────────

const getSuperAdminDashboard = async ({ adminId }) => {
    try {
        const [
            adminProfile,
            userCounts,
            kycCounts,
            totalOrganizations,
            activeToday,
            adminAccountCounts,
        ] = await Promise.all([
            dashboardRepository.getAdminProfile(adminId)
                .catch((err) => { errorLogger.error(err); return null; }),
            dashboardRepository.getUserCounts()
                .catch((err) => { errorLogger.error(err); return {}; }),
            dashboardRepository.getKycStatusCounts()
                .catch((err) => { errorLogger.error(err); return {}; }),
            dashboardRepository.getTotalOrganizationsCount()
                .catch((err) => { errorLogger.error(err); return 0; }),
            // activeToday is derived from user_session.last_activity_at, which is
            // only written when SESSION_LIMIT_ENABLED=true (env default: false).
            // Silent fallback to 0 is intentional — this is a best-effort KPI,
            // not a hard dependency. Ensure SESSION_LIMIT_ENABLED=true in every
            // environment where this stat is expected to be non-zero.
            dashboardRepository.getActiveTodayCount()
                .catch(() => 0),
            dashboardRepository.getAdminAccountCounts()
                .catch((err) => { errorLogger.error(err); return {}; }),
        ]);

        return ServiceResponse.success({
            message: DASHBOARD_MESSAGES.FETCH_SUCCESS,
            data: {
                adminProfile: {
                    name: adminProfile?.name || '',
                    role: adminProfile?.role || '',
                },
                stats: {
                    totalUsers:                parseInt(userCounts.total              || 0),
                    totalOrganizations:        totalOrganizations,
                    kycPending:                parseInt(kycCounts.pending             || 0),
                    activeToday:               activeToday,
                    kycApproved:               parseInt(kycCounts.approved            || 0),
                    kycRejected:               parseInt(kycCounts.rejected            || 0),
                    suspendedUsers:            parseInt(userCounts.suspended          || 0),
                    newRegistrationsLast7Days: parseInt(userCounts.new_last_7_days    || 0),
                    totalAdmins:               parseInt(adminAccountCounts.total      || 0),
                    activeAdmins:              parseInt(adminAccountCounts.active     || 0),
                    suspendedAdmins:           parseInt(adminAccountCounts.suspended  || 0),
                },
            },
            statusCode: 200,
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: DASHBOARD_MESSAGES.FETCH_FAILED, statusCode: 500 });
    }
};

module.exports = { getUserDashboard, getUserDashboardHome, getAdminDashboard, getSuperAdminDashboard };