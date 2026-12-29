# Phase 2: the whole flow

What phase 2 records, from the first introduction to the export. The tables, columns and events are in the [data dictionary](data-dictionary.md).

## Flow

It is the same for all three roles. Startups are shown investors, investors are shown startups, and B2B members are shown other B2B members.

| Step | What is recorded |
|---|---|
| 1. Home or Introductions opens | A `matching_suggestion` per card: score, points per factor, rules version, reason, rank, and a profile snapshot without personal details |
| 2. The card has been on screen for a second | `shown`, with its position. The first one starts the 30 days |
| 3. The viewer acts on the card | `skipped`, `unskipped`, `interested_flag`, `profile_viewed`, or `irrelevant_flag` with an optional reason |
| 4. The viewer sends a request | `connection_sent`, linked to the card and the request |
| 5. The other member answers | `connection_accepted` or `connection_declined`, and `first_response` |
| 6. Nobody answers for 7 days | `no_reply`, by the 02:30 job |
| 7. Deal Room and vault are opened | `deal_room_opened` and `document_opened`, once per member. The opening only, no names or contents |
| 8. Staff record what came of it | `introduction_outcome`: meeting held, progressed |
| 9. Day 30 | The export shows the outcome |

Rules that were agreed:

- Showing the same card again within 30 days is the same introduction. Later it is a new one with the same `pair_id`.
- Viewed and deferred are not answers.
- A request withdrawn within 7 days is not "no reply" (confirmed 27 December 2026).
- The browser can only report steps 2 and 3. The server records the rest itself.
- A failed save never stops the member, except "not relevant", which shows its existing error message.

## Database changes

| Table | Change |
|---|---|
| `matching_suggestion` | New |
| `introduction_outcome` | New |
| `matching_scorer_version` | New: the weights behind each rules version |
| `matching_events` | New columns `suggestion_id`, `connection_id`, `displayed_position`, `actor_type`, `irrelevant_reason`, and two indexes |
| `user_connection`, `user_connection_status_log` | One new index each |
| `permission_master`, `role_permission_map` | New permission rows, from three seed files |

No existing column or row is changed or removed.

## Installing

The order matters: **database, then server, then web app**. Each step works with the one after it still old, but not the other way round.

1. Back up the database.
2. In the server folder: `npx cross-env APP_ENV=local node scripts/apply-matching-suggestions-migration.js` (or `APP_ENV=uat`). It prints the database it is working on. It runs as one transaction and can be run again. On large tables, do it at a quiet time: adding the indexes briefly blocks writes.
3. Run these files from `src/seed_data`. They can be run again:
   - `2026-12-26_subscription_permissions.sql`
   - `2026-12-26_admin_introduction_permissions.sql`
   - `2026-12-27_matching_export_permission.sql`
4. Set `MATCHING_EXPORT_KEY` for the server, see [below](#the-export-key).
5. Start the new server, and check that it runs.
6. Put the new web app online.

There are no new packages.

| Combination | Tested on 29 December 2026: Home, Introductions, skip, like, and a request from a card and from a profile page |
|---|---|
| New server, old web app | Works. Requests are linked to their introduction |
| New server, database without the migration | Members can work, but no events or introductions are saved. "Not relevant" shows an error |
| Old server, new web app | **Members cannot send a request from an introduction card or its profile page**: `"displayedPosition" is not allowed`. Showings are refused too, unseen by the member |
| Old server, old web app, database with the migration | Works |

### The export key

The admin export and the training file replace member and pair ids with codes. The codes are made with a secret, `MATCHING_EXPORT_KEY`, so nobody can work them out from the user ids. To make one:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

- Put it in the settings file of that server, never in the code. It needs at least 32 characters.
- Keep it the same and keep a safe copy. With another key, new files no longer match earlier ones.
- Use the same key for the server and for the training file script.
- Without it the server starts and members notice nothing. Only the export, its checks and the training file refuse, and say why.

## Undoing

The other way round: **web app, then server, then database**.

1. Put the old web app back first. If the server goes first, members cannot send requests from an introduction card.
2. Then put the old server back. It works with the new columns in place, so you can stop here.
3. To remove the data as well, only when the old server is running: `node scripts/rollback-matching-suggestions-migration.js --delete-suggestion-data`. This permanently deletes all introductions and recorded outcomes, and the added event columns. Members, requests and Deal Rooms stay.
4. To remove only the points per factor and the weights: stop the server, run the same script with `--delete-scoring-detail` instead, go back to the version before that commit, and start the server. The introductions stay.
5. The permission rows can stay. They do nothing without the new code.
