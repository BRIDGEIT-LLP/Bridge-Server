# Training file

For training a model that predicts whether an introduction is accepted. Built and tested on 28 December 2026, on made-up data only. The model is not connected to Bridge.

## Make the training file

Run in the server folder. It only reads the database. It needs `MATCHING_EXPORT_KEY`, the same one as the server, so its codes match the admin CSV: see [full-flow.md](full-flow.md#the-export-key).

```powershell
npx cross-env APP_ENV=local node scripts/export-matching-training-file.js --out ../training.csv
```

`--from 2027-01-01` and `--to 2027-07-01` limit it to cards first shown from and before those dates. An existing file is never overwritten.

It writes two files: the training file, and `training-columns.csv`, which says what each column may be used for. Both get their name only when they are complete and the number of rows matches the database. A run that fails leaves no file behind.

**A row** is one suggestion that was shown and whose 30 days are over.

**Treat the file as personal data.** It has no names, contact details or user ids, but the member codes and profile values can still point to someone. The export is run by hand and is not in the admin activity log.

## The rules

- **Outcome:** comes from the same code as the admin CSV (`src/matching/exportRow.js`). An acceptance on day 8 to 30 counts as accepted, also when `no_reply` was logged on day 7.
- **Nothing that gives the answer away:** no answers, answer dates, later showings, Deal Room, document or meeting data.
- **Currencies:** the data has no exchange rates. Ask and ticket are compared only when both currencies are known and the same. Amounts are filled in only when they are in INR, and the currency has its own column. The score of today's rules treats a missing currency as INR; this file leaves it empty.
- **No points per factor:** rows from before these were saved stay, with the `points_` columns empty.
- **Text typed by members:** emails, phone numbers and links are removed.

## Columns

78 columns. Only `feature` columns may be given to a model as they are. `position_only` is for correcting the effect of the place on screen, `split_only` for dividing the rows.

| Column | Use | Meaning |
|---|---|---|
| `suggestion_id` | split_only | Finds the row again in matching_suggestion |
| `pair_id` | split_only | The same two members, whoever saw the card. Keep a pair on one side of the split |
| `member_a` | split_only | Code of the member who saw the card |
| `member_b` | split_only | Code of the suggested member |
| `shown_at` | split_only | First showing. Train on earlier rows, test on later ones |
| `algorithm_type` | split_only | What ranked the card |
| `scorer_version` | split_only | Scoring values in use, see matching_scorer_version |
| `position` | position_only | Place on screen at the first showing |
| `rank` | position_only | Place in the ranking of the engine |
| `surface` | position_only | Screen it was loaded for |
| `compatibility_score` | feature | Score of today's rules, 0 to 100 |
| `scope` | feature | Location search: strict or flexible |
| `points_sector` | feature | Points of this factor in the score. Empty on rows saved before points were recorded |
| `points_intent` | feature | Points of this factor in the score. Empty on rows saved before points were recorded |
| `points_stage` | feature | Points of this factor in the score. Empty on rows saved before points were recorded |
| `points_geo` | feature | Points of this factor in the score. Empty on rows saved before points were recorded |
| `points_revenue` | feature | Points of this factor in the score. Empty on rows saved before points were recorded |
| `points_moq` | feature | Points of this factor in the score. Empty on rows saved before points were recorded |
| `points_completeness` | feature | Points of this factor in the score. Empty on rows saved before points were recorded |
| `points_exportReady` | feature | Points of this factor in the score. Empty on rows saved before points were recorded |
| `shared_sectors` | feature | Number of sectors both members have |
| `same_state` | feature | 1 or 0. Empty when one is missing |
| `same_country` | feature | 1 or 0. Empty when one is missing |
| `stage_backed` | feature | Startup and investor only: 1 when the investor backs the startup's stage, else 0 |
| `same_currency` | feature | Startup and investor only: 1 or 0. Empty when a currency is missing |
| `ask_in_ticket_range` | feature | Funding ask within the ticket size: 1 or 0. Empty unless both are in the same currency |
| `ask_to_ticket_max` | feature | Funding ask divided by the largest ticket. Empty unless both are in the same currency |
| `same_revenue_band` | feature | B2B only: 1 or 0 |
| `min_order_ratio` | feature | B2B only: smaller minimum order divided by the larger |
| `viewer_role` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_profile_completeness` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_country` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_continent` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_state` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_primary_sector` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_funding_stage` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_funding_currency` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_funding_ask_amt_min_inr` | feature | Of the member who saw the card, when it was loaded. Only filled when the amount is in INR |
| `viewer_funding_ask_amt_max_inr` | feature | Of the member who saw the card, when it was loaded. Only filled when the amount is in INR |
| `viewer_startup_intent` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_prefrerred_investment_stage` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_ticket_currency` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_ticket_size_amt_min_inr` | feature | Of the member who saw the card, when it was loaded. Only filled when the amount is in INR |
| `viewer_ticket_size_amt_max_inr` | feature | Of the member who saw the card, when it was loaded. Only filled when the amount is in INR |
| `viewer_geographic_investment_preference` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_investor_intent` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_b2b_sub_sector` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_revenue_band` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_min_order_quantity` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_export_rediness` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_b2b_geography_country` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `viewer_b2b_intent` | feature | Of the member who saw the card, when it was loaded. Several values are separated by \| |
| `label_accepted` | label | 1 when a request between the two was accepted within 30 days of the first showing, else 0 |
| `label_requested` | label | 1 when the member who saw the card sent a request within those 30 days, else 0 |
| `outcome_day_30` | label | The same outcome as in the admin export |
| `candidate_...` | feature | The same profile columns, of the suggested member |
