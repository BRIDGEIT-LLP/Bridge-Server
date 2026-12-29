# Phase 2 data dictionary for the ML phase

Built on 27 December 2026 from the migration, models and services, and checked against the tables, indexes and constraints of the throwaway test database.

**There is no real training data yet.** The test database holds made-up members and made-up answers. Real capture starts only when phase 2 is deployed, and the first 30-day outcomes exist 30 days after that.

"New" means added by phase 2. "Existing" means it was in develop before.

## 1. Database changes

### In order

| # | File | What it does |
|---|---|---|
| 1 | `scripts/apply-matching-suggestions-migration.js` (statements in `scripts/lib/matching-suggestions-schema.js`) | All tables, columns and indexes below, in one transaction. Can be run again, and must be run again if it was run before `factor_points` was added |
| 2 | `src/seed_data/2026-12-26_subscription_permissions.sql` | Nine subscription permissions the code already used but a fresh install lacked |
| 3 | `src/seed_data/2026-12-26_admin_introduction_permissions.sql` | `ADMIN_INTRODUCTION.LIST`, `ADMIN_INTRODUCTION.UPDATE_OUTCOME` |
| 4 | `src/seed_data/2026-12-27_matching_export_permission.sql` | `ADMIN_MATCHING.EXPORT` |

Seeds 3 and 4 give their permissions to ADMIN and SUPER_ADMIN. Undo: `scripts/rollback-matching-suggestions-migration.js --delete-suggestion-data`, which deletes the captured data. With `--delete-scoring-detail` instead, only `factor_points` and `matching_scorer_version` go. The migration is not listed in `SequelizeMeta`. No settings or matching weights were added or changed.

The nine in seed 2: `SUBSCRIPTION.VIEW_INVOICES`, `.CANCEL_SUBSCRIPTION`, `.VIEW_REFERRAL`, `.LOG_PAYWALL_PROMPT` (members); `ADMIN_SUBSCRIPTION.LIST`, `.VIEW_REVENUE`, `.ACTIVATE`, `.EXTEND_TRIAL`, `.MANAGE_REFERRAL_CREDIT` (admins).

### Tables, indexes and keys

| Table | Change | New indexes | New foreign keys |
|---|---|---|---|
| `matching_suggestion` | New table | `matching_suggestion_pkey` (id), `matching_suggestion_viewer_candidate_idx` (viewer_user_id, viewer_role_id, candidate_user_id, candidate_role_id, served_at), `matching_suggestion_pair_id_idx` (pair_id), `matching_suggestion_first_shown_idx` (first_shown_at, id) | viewer and candidate user, role and company, to `user`, `company_role_master`, `company` |
| `matching_scorer_version` | New table | `matching_scorer_version_pkey` (scorer_version) | none |
| `introduction_outcome` | New table | `introduction_outcome_pkey` (connection_id) | connection_id to `user_connection`, updated_by to `admin` |
| `matching_events` | Five new columns | `matching_events_suggestion_id_action_idx` (suggestion_id, action), `matching_events_connection_id_idx` (connection_id) | suggestion_id to `matching_suggestion` (set to null if deleted), connection_id to `user_connection` |
| `user_connection` | No new columns | `user_connection_pair_idx` (requester_user_id, recipient_user_id) | |
| `user_connection_status_log` | No new columns | `user_connection_status_log_connection_idx` (connection_id) | |

The primary keys are the only new unique rules. "One suggestion per viewer and candidate for 30 days" is kept by the code (one save at a time per viewer), not by a database rule.

## 2. Columns

### `matching_suggestion` (new): one card for one viewer

| Column | Type | Null | Default | Meaning and values |
|---|---|---|---|---|
| `id` | uuid | no | set by the server | The suggestion |
| `pair_id` | uuid | no | | Same value whichever of the two is the viewer |
| `viewer_user_id` | uuid | no | | Member who was shown the card |
| `viewer_role_id` | integer | no | | Their role |
| `viewer_company_id` | uuid | yes | | Their company |
| `candidate_user_id` | uuid | no | | Member on the card |
| `candidate_role_id` | integer | no | | Their role |
| `candidate_company_id` | uuid | yes | | Their company |
| `rank` | integer | no | | Place by score, from 1 |
| `displayed_position` | integer | no | | Place on screen at the first showing, from 1. Until then, the place it was sent in |
| `compatibility_score` | numeric(5,2) | no | | Total score, 0 to 100 |
| `algorithm_type` | varchar(50) | no | | `rule_based` today. `ml_model` is reserved |
| `scorer_version` | varchar(50) | no | | `rules-v1-` and a hash of the weights in use |
| `reason_shown` | text | yes | | The reason line on the card |
| `factor_points` | jsonb | yes | | Points per factor, see below. Empty on rows saved before this was added |
| `scope` | varchar(20) | no | | `flexible` (all states) or `strict` (own state) |
| `surface` | varchar(20) | no | | `home` or `introductions`: the screen that last loaded it before it was shown |
| `served_at` | timestamptz | no | | Last sent to the browser before the first showing |
| `first_shown_at` | timestamptz | yes | | First time really on screen. Empty: never seen. Starts the 30 days |
| `last_shown_at` | timestamptz | yes | | Latest showing |
| `shown_count` | integer | no | 0 | Number of showings. Another one within 10 seconds is not counted |
| `profile_snapshot` | jsonb | no | | `{ "viewer": {…}, "candidate": {…} }`, see below |
| `created_at` | timestamptz | no | now() | |
| `updated_at` | timestamptz | yes | | |

**Inside `profile_snapshot`**, for each of the two members:

| Who | Fields |
|---|---|
| Everyone | `role`, `country`, `continent`, `state`, `primary_sector` (list), `profile_completeness` (0 to 1) |
| Startup | `funding_stage`, `funding_currency`, `funding_ask_amt_min`, `funding_ask_amt_max`, `startup_intent` |
| Investor | `prefrerred_investment_stage` (list, spelled this way), `ticket_currency`, `ticket_size_amt_min`, `ticket_size_amt_max`, `geographic_investment_preference` (list), `investor_intent` |
| B2B | `b2b_sub_sector`, `revenue_band`, `min_order_quantity`, `export_rediness` (spelled this way), `b2b_geography_country` (list), `b2b_intent` |

Names, contact details, addresses, KYC, tax and identity numbers, documents and free text are left out on purpose.

**Inside `factor_points`**, for a startup and an investor:

```json
{ "sector": {"points": 13, "max": 25}, "intent": {"points": 20, "max": 20}, "stage": {"points": 20, "max": 20},
  "geo": {"points": 6, "max": 10}, "revenue": {"points": 20, "max": 20}, "moq": {"points": 0, "max": 0},
  "completeness": {"points": 5, "max": 5}, "exportReady": {"points": 0, "max": 0} }
```

- All eight factors are always there. `max` is the factor's weight. A `max` of 0 means the factor does not count for this pair.
- `points` are the scorer's own whole numbers, rounded per factor. They add up to `compatibility_score` (84 here). If they come to more than 100, the score is 100.
- They are saved, and then fixed, together with the score and the snapshot.

### `matching_scorer_version` (new): the weights behind each version

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `scorer_version` | varchar(50) | no | | The version, as in `matching_suggestion.scorer_version` |
| `scoring_config` | jsonb | no | | All scoring values in use: `STARTUP_INVESTOR_WEIGHTS`, `B2B_B2B_WEIGHTS`, `REGION_SCORES`, `GEO_SCORES`, `GENERAL` |
| `created_at` | timestamptz | no | now() | First time this version was used |

One row per version, written with the first suggestions that use it and never changed. The join has no foreign key, because older suggestions can have a version that was never saved here.

### `matching_events`: one row per event

| Column | Type | Null | Default | New? | Meaning and values |
|---|---|---|---|---|---|
| `id` | uuid | no | set by the server | existing | Fixed for server-recorded outcomes, so they cannot be stored twice |
| `user_id` | uuid | no | | existing | The viewer. For request events, the member who sent the request |
| `user_company_id`, `user_role_id` | uuid, integer | yes | | existing | Their company and role |
| `match_profile_id` | uuid | no | | existing | The other member |
| `match_company_id`, `match_role_id` | uuid, integer | yes | | existing | Their company and role |
| `algorithm_type` | varchar(50) | no | `rule_based` | existing | Copied from the suggestion |
| `compatibility_score` | numeric(5,2) | yes | | existing | Copied from the suggestion |
| `match_sector` | varchar(100) | yes | | existing | First sector of the suggested member |
| `action` | varchar(50) | no | `shown` | existing | The event, see section 3 |
| `action_at` | timestamptz | yes | | existing | **When it happened. Use this one** |
| `created_at` | timestamptz | no | | existing | When the row was saved. For `no_reply` this is later |
| `updated_at`, `updated_by`, `deleted_at`, `deleted_by` | timestamptz, uuid | yes | | existing | Not used by these events |
| `is_deleted` | boolean | yes | false | existing | |
| `created_by` | uuid | yes | | existing | Who acted. Empty for `no_reply` |
| `suggestion_id` | uuid | yes | | **new** | The card it belongs to |
| `connection_id` | integer | yes | | **new** | The request, for request, Deal Room and document events |
| `displayed_position` | integer | yes | | **new** | Place on screen, 1 to 1000, as the browser reported it |
| `actor_type` | varchar(20) | yes | | **new** | `viewer`, `candidate`, or empty for `no_reply` |
| `irrelevant_reason` | varchar(50) | yes | | **new** | `sector`, `location`, `size_or_stage`, `already_know`, `other` |

### `introduction_outcome` (new): what staff recorded for an accepted request

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `connection_id` | integer | no | | The request |
| `meeting_held` | boolean | yes | | true, false, or empty: not recorded |
| `progressed` | boolean | yes | | Same |
| `created_at` | timestamptz | no | now() | |
| `updated_at` | timestamptz | yes | | |
| `updated_by` | uuid | yes | | The admin who saved last |

Each change is also written to the existing `admin_activity_log`, together with the answer or not at all:

| Column | Value |
|---|---|
| `action` | `INTRODUCTION_OUTCOME_UPDATED` |
| `admin_id`, `performed_by` | The admin who made the change |
| `metadata` | `connection_id`, and for each changed answer (`meeting_held`, `progressed`) its `from` and `to`. Empty means not recorded |
| `created_at` | When |

Saving the same answer again writes nothing here. Changes made before 28 December 2026 have no history.

### Existing tables the outcome is read from

- `user_connection`: `id`, `requester_user_id`, `requester_role_id`, `recipient_user_id`, `recipient_role_id`, `status`, `created_at` (request sent). `message` is private text: do not use it.
- `user_connection_status_log`: `connection_id`, `status`, `changed_by`, `created_at`. Statuses are `Pending`, `Viewed`, `Deferred`, `Accepted`, `Declined`, `Withdrawn`. `Expired` is defined, but I found no code that sets it.

## 3. Events

All events are rows in `matching_events`. All three roles (Startup, Investor, B2B) produce them in the same way.

### Reported by the browser

`POST /api/v1/matching/events`, written by `logMatchEvent` in `src/controllers/matchingEventController.js`. The web app sends them from `ExploreView.tsx` and `TopIntroductionsPanel.tsx`, through `explore.service.ts`.

| `action` | New? | Trigger | Repeats |
|---|---|---|---|
| `shown` | Newly captured. The name existed | Half of a card on Home or Introductions visible for one second | Once per card per visit, and not again within 10 seconds of the last counted one: moving straight from Home to Introductions is one look. The server decides this, so a repeated call cannot raise the count. Also updates the suggestion's shown columns |
| `skipped` | existing | Skip on Introductions | Every time |
| `unskipped` | existing | Undo skip | Every time |
| `interested_flag` | existing | Like on Introductions | Once per visit |
| `irrelevant_flag` | existing, reason is new | "Not relevant" confirmed | Normally once: the member is not suggested again |
| `profile_viewed` | existing | Profile opened from an Introductions card | Every time |

The server checks that the suggestion belongs to this viewer and candidate. Without a suggestion id it links the open suggestion, if there is one. Score, algorithm and sector come from the suggestion, not the browser.

### Recorded by the server

Written by `src/services/matchingOutcomeEvents.js`. The browser cannot report these.

| `action` | New? | Trigger and endpoint | Function | Who acted | Repeats |
|---|---|---|---|---|---|
| `connection_sent` | existing, now linked | Request sent, `POST /api/v1/connections` | `connectionSent` | viewer | Once per request |
| `connection_accepted` | **new** | Request accepted, `PUT /api/v1/connections/change-status` | `connectionAccepted` | candidate | Once per request |
| `connection_declined` | **new** | Request declined, same endpoint | `connectionDeclined` | candidate | Once per request |
| `first_response` | **new** | Written with accepted or declined | same | candidate | Once per request |
| `no_reply` | **new** | Still open 7 days after sending. Daily job at 02:30, `src/jobs/matchingJobs.js` | `logNoReplies` | nobody | Once per request. Dated when the 7 days ran out |
| `deal_room_opened` | Newly captured. The name existed | Deal Room opened, `GET /api/v1/deal-rooms/:dealRoomId/messages` | `dealRoomOpened` | whoever opened it | Once per member per room. Accepting a request opens the room by itself, so for `candidate` this always follows `connection_accepted`. For `viewer` it is their own choice |
| `document_opened` | **new** | Vault document opened or downloaded, `GET /api/v1/file/file-preview` or `GET /api/v1/deal-rooms/:dealRoomId/documents/:documentId/download` | `documentOpened` | whoever opened it, not the uploader | Once per member per document. No name or contents |

They link to the suggestion the request was sent from. If it was sent from elsewhere, they link to the sender's open suggestion of that member, or to none.

### Recorded elsewhere

- **Served:** loading Home (`GET /api/v1/users/dashboard/home`) or Introductions (`GET /api/v1/matching/profiles`) saves the suggestion rows, through `recordSuggestions` in `matchingSuggestionService.js`. It writes no event.
- **Meeting held, progressed:** `PUT /api/v1/admin/introductions/:connectionId/outcome` writes `introduction_outcome`, and the change to `admin_activity_log`. No event.
- **Withdrawn, viewed, deferred:** only in `user_connection_status_log`. No event.

### Not recorded

- `connection_rejected` and `deal_room_closed` are defined but nothing writes them.
- Chat messages, meetings booked, offers, filters and sorting used, searches, time spent on a card, and profiles opened from other screens.

## 4. Export columns

From the admin Matching Engine page, or `GET /api/v1/admin/matching-engine/export?from=&to=`. One row per suggestion with `first_shown_at`.

| CSV column | Source |
|---|---|
| `suggestion_id` | `matching_suggestion.id` |
| `pair_id` | Code calculated from `.pair_id` with `MATCHING_EXPORT_KEY` |
| `member_a`, `member_b` | Codes calculated from `viewer_user_id` and `candidate_user_id` with `MATCHING_EXPORT_KEY` |
| `a_answer`, `a_answer_at` | yes: the viewer sent a request (`user_connection.created_at`) or accepted one (status log). no: declined one, or skipped (not undone) or marked not relevant (`action_at`) |
| `b_answer`, `b_answer_at` | yes: the candidate sent or accepted a request. no: declined |
| `shown_at` | `first_shown_at` |
| `position` | `displayed_position` |
| `match_score` | `compatibility_score` |
| `algorithm_type`, `scorer_version` | The same columns |
| `reason_shown` | `reason_shown`, with emails, phone numbers and links removed |
| `outcome_day_30` | Calculated. Empty until 30 days after `first_shown_at` |

**Outcome**, from what had happened by day 30. The first line that fits counts:

1. `accepted`: a request between the two was accepted.
2. `declined`, then `withdrawn`: that is where the latest request ended.
3. `no_reply`: the latest request was still open, even if it was sent less than 7 days before day 30.
4. `irrelevant`: no request, and marked not relevant.
5. `skipped`: no request, and the last skip was not undone.
6. `no_action`: none of these.

A request counts for a suggestion if it was sent from it, or if either member sent it between `served_at` and day 30. A request the viewer sent from another of their own suggestions does not count.

The export has no profile fields, points per factor or weights. For training, use the [training file](training-file.md), which has them.

## 5. Joining the tables

```
matching_suggestion.id   = matching_events.suggestion_id
matching_suggestion.scorer_version = matching_scorer_version.scorer_version
user_connection.id       = matching_events.connection_id
user_connection.id       = user_connection_status_log.connection_id
user_connection.id       = introduction_outcome.connection_id
matching_suggestion.pair_id = the same two members, the other way round or at a later time
```

These read-only queries were run on the test database.

**Events by type**

```sql
SELECT action, actor_type, COUNT(*) AS events, COUNT(suggestion_id) AS linked,
       MIN(action_at) AS first, MAX(action_at) AS last
FROM matching_events
GROUP BY action, actor_type
ORDER BY events DESC;
```

**Suggestions with features and what followed**

```sql
SELECT s.id, s.compatibility_score, s.displayed_position, s.surface, s.scorer_version,
       s.profile_snapshot->'viewer'->>'role' AS viewer_role,
       s.profile_snapshot->'viewer'->'primary_sector' AS viewer_sectors,
       s.profile_snapshot->'candidate'->'primary_sector' AS candidate_sectors,
       BOOL_OR(e.action = 'connection_sent') AS requested,
       BOOL_OR(e.action = 'connection_accepted') AS accepted
FROM matching_suggestion s
LEFT JOIN matching_events e ON e.suggestion_id = s.id
WHERE s.first_shown_at IS NOT NULL
GROUP BY s.id
ORDER BY s.first_shown_at;
```

This one is for exploring. It has no 30-day limit and misses requests sent by the candidate.

**Label balance**, with the export's outcome rules. On a copy of the test data moved 40 days back it gave the same counts as the export for all 39 suggestions. None of them ended as skipped.

```sql
WITH s AS (
    SELECT id, viewer_user_id v, viewer_role_id vr, candidate_user_id c, candidate_role_id cr,
           served_at, first_shown_at, first_shown_at + INTERVAL '30 days' AS cutoff
    FROM matching_suggestion
    WHERE first_shown_at <= NOW() - INTERVAL '30 days'
), request AS (
    SELECT DISTINCT ON (s.id) s.id, a.accepted_at, d.declined_at, w.withdrawn_at
    FROM s
    JOIN user_connection u ON u.created_at <= s.cutoff AND (
        (u.requester_user_id, u.requester_role_id, u.recipient_user_id, u.recipient_role_id) = (s.v, s.vr, s.c, s.cr)
        OR (u.requester_user_id, u.requester_role_id, u.recipient_user_id, u.recipient_role_id) = (s.c, s.cr, s.v, s.vr))
    LEFT JOIN LATERAL (SELECT MIN(created_at) accepted_at FROM user_connection_status_log WHERE connection_id = u.id AND status = 'Accepted' AND created_at <= s.cutoff) a ON TRUE
    LEFT JOIN LATERAL (SELECT MIN(created_at) declined_at FROM user_connection_status_log WHERE connection_id = u.id AND status = 'Declined' AND created_at <= s.cutoff) d ON TRUE
    LEFT JOIN LATERAL (SELECT MIN(created_at) withdrawn_at FROM user_connection_status_log WHERE connection_id = u.id AND status = 'Withdrawn' AND created_at <= s.cutoff) w ON TRUE
    LEFT JOIN LATERAL (
        SELECT e.suggestion_id, o.viewer_user_id FROM matching_events e JOIN matching_suggestion o ON o.id = e.suggestion_id
        WHERE e.connection_id = u.id AND e.action = 'connection_sent') link ON TRUE
    WHERE link.suggestion_id = s.id
       OR (u.created_at >= s.served_at AND (link.suggestion_id IS NULL OR link.viewer_user_id <> s.v))
    ORDER BY s.id, (a.accepted_at IS NOT NULL) DESC, u.created_at DESC
), card AS (
    SELECT s.id, BOOL_OR(e.action = 'irrelevant_flag') AS irrelevant,
           (ARRAY_AGG(e.action ORDER BY e.created_at DESC) FILTER (WHERE e.action IN ('skipped', 'unskipped')))[1] AS last_skip
    FROM s JOIN matching_events e ON e.suggestion_id = s.id AND e.action_at <= s.cutoff
    GROUP BY s.id
)
SELECT CASE WHEN r.accepted_at IS NOT NULL THEN 'accepted'
            WHEN r.declined_at IS NOT NULL THEN 'declined'
            WHEN r.withdrawn_at IS NOT NULL THEN 'withdrawn'
            WHEN r.id IS NOT NULL THEN 'no_reply'
            WHEN card.irrelevant THEN 'irrelevant'
            WHEN card.last_skip = 'skipped' THEN 'skipped'
            ELSE 'no_action' END AS outcome_day_30,
       COUNT(*) AS suggestions,
       ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 1) AS percent
FROM s LEFT JOIN request r ON r.id = s.id LEFT JOIN card ON card.id = s.id
GROUP BY 1 ORDER BY 2 DESC;
```

## 6. Ready for ML?

**Label.** `outcome_day_30 = 'accepted'` (both said yes) as 1, everything else as 0. Use only suggestions whose 30 days are over. A softer second label is "the viewer sent a request".

| Use | Columns |
|---|---|
| Features | `profile_snapshot` (both members), `compatibility_score`, the points in `factor_points`, `scope`, viewer and candidate role, differences calculated from the snapshot, such as shared sectors or ask against ticket size |
| Only to correct for position | `displayed_position`, `rank`, `surface` |
| To split or group, not as features | `scorer_version`, `algorithm_type`, `first_shown_at` (train on earlier, test on later), `pair_id` and member ids (keep a pair on one side of the split) |
| **Would give the answer away** | every event after the showing, `shown_count`, `last_shown_at`, `updated_at`, all `a_answer` and `b_answer` columns, `user_connection.*`, `introduction_outcome.*`, Deal Room and document events |

**Good to know**

- **Profiles are saved as they were.** The snapshot is from the last loading before the first showing and does not change afterwards. Profile fields that are not in it can only be read as they are today.
- **Position matters.** People act more on the top cards, and the order comes from the current score. No random order is recorded, so a model can only partly correct for this.
- **Served but never seen** is stored, with an empty `first_shown_at`. Do not count these as a no.
- **Scored but not served is not stored.** Introductions keeps the top 10 by default, Home the top 3. Members filtered out by role, state, an existing connection, skip or "not relevant" leave no row, so the data only covers what the rules already liked.
