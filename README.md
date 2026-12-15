# Vanie and JM Wedding Planner

A private wedding planner for guests, seating, suppliers, payments, crew meals, calendar, tasks and the wedding day. Plain HTML, CSS and JavaScript, with no build step.

## Where it runs

| Where | What works |
| --- | --- |
| Claude (published page) | Everything below, with shared saving for the people you invite |
| GitHub Pages or any static host | Sample data only. **Nothing is saved**, because a static host has no database or sign-in |

## Publish on GitHub Pages

1. Upload these files to the root of a repository.
2. Open Settings, then Pages. Choose "Deploy from a branch", then `main` and `/ (root)`.

Never commit real guest lists, contracts, receipts or backup files. A Pages site is public.

## Not built yet

Mood boards, Google Drive, PDF reports and place cards, live wedding-day mode, email or push reminders, public RSVP form, email and password accounts.

## Files

- `js/core.js`: storage, merging of simultaneous edits, activity log. A new backend needs one adapter with the same methods as `dbAdapter`
- `js/calc.js`: every total, balance, alert and calendar item
- `js/schema.js`: fields of each record type
- `js/ui.js`: forms, dialogs, lists
- `js/views1.js`, `views2.js`, `views3.js`: screens
- `js/seating.js`: seating designer
- `js/sample.js`: invented sample records
- `js/main.js`: menu, search, startup
