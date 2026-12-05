# Proposal: optional "Why are you leaving?" on account deletion

Status: proposal only. No code, no migration, nothing to deploy.

## Audit: every path that can delete a user

| Path | Where | Trigger | Can it fire by accident? |
|---|---|---|---|
| Delete account | `AccountScreen` row -> `auth.deleteAccount` -> `deleteAccount` op -> `opDeleteAccount` -> `auth.admin.deleteUser` | The player taps the row and confirms a destructive dialog | Only by a deliberate tap plus confirm. The row is shown to guests too. |
| Guest sweep | `sweep.ts` (`sweepGuests`), cron | 90 days idle, marked twice 7 days apart, re-confirmed in SQL, needs `SWEEP_SECRET` | Not live: `guest_sweep_runs` is empty and the URL/secret are unset. |
| Bot cleanup | `bots.ts` | Deletes a bot user whose setup failed | Bots only, never a player. |
| Dashboard / admin API | outside the repo | Manual | Not reachable from the app. |

Not deleting: `signOutToGuest` (only calls `auth.signOut`; the button is shown only for saved accounts, so a guest has no sign-out at all), reinstall, app update, link/merge, token refresh failure, signing in anonymously again. None of them call a delete.

## The coolguy account

Edge logs for 4 Dec 20:13:50-51 UTC show, in order: `DELETE games?host_user_id=<id>&status=waiting&is_quick=false`, `GET auth/v1/admin/users/<id>`, `DELETE auth/v1/admin/users/<id>` (200). That sequence is exactly `opDeleteAccount`: close the caller's waiting rooms, then `deleteUser`. The sweep does not do this, and it would also have purged the ledger, but the `wallet_txns` rows are still there. `wallet_txns` has no foreign key to `auth.users`, so a cascade leaves them orphaned.

The client then signs in anonymously (`deleteAccount` in `auth.ts`), which matches the new guest 6 seconds later from the same IP.

Most likely: the account was removed through the in-app Delete account flow, by someone who tapped it and confirmed. A second user was deleted by the same op 6 seconds later; worth a look.

## Risk worth fixing

A guest holds coins that cannot be recovered, yet the Delete row is the only visible "leave" control on the screen and its text is "Removes your coins, gems, cosmetics and friends for good". Suggested: for guests, show the balance in the confirm dialog and require a second tap. That is a user-visible change and is left to the owner.

## Proposal: leave reason

Fixed choices plus Skip, shown once inside the delete confirm (also offered when a saved account signs out):

`too_many_ads`, `not_fun`, `too_hard`, `bugs`, `other_game`, `taking_a_break`, `other`, `skip`.

Server side:
- New table `leave_reasons(id, reason text check in (...), context text check in ('delete','sign_out'), is_guest bool, games_played int, balance int, app_version text, created_at)`. No user id, no email, so deletion stays complete.
- New op `leaveReason` (rate-limited, JWT-authed) inserts the row. `deleteAccount` takes an optional `reason` and inserts before `deleteUser`; a failed insert never blocks the delete.
- RLS on, no client policies; only the service role writes and the owner reads.

Client side: a row of chips in the existing confirm, default none, Skip equals current behaviour. New strings in all 7 locales.

Rollout: migration (next number), edge function deploy, then OTA. All need the owner's OK. Nothing here is gameplay or economy.
