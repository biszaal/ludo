# Store privacy forms — answers for 1.3.5

Matches the privacy policy live on biszaaltech.com since 12 Dec 2026 and what the
code actually does (checked 12 Dec). Neither form needs a new build: both are
edited in the console and take effect on their own (App Store: next review that
goes through; Play: when you press Save, then "Send for review").

## App Store Connect → App Privacy

The live label is missing several types and has one wrong answer. What changes:

| Data type | Live label | Should be |
| --- | --- | --- |
| Usage Data → Product Interaction | Not linked | **Linked** (opt-in events are stored against the player id, 0079) |
| Diagnostics → Crash Data | missing | **add** (Sentry, stored against the player id) |
| Location → Coarse Location | missing | **add** (country flag on the profile; AdMob estimates it from IP) |
| User Content → Gameplay Content | missing | **add** (games, results, stats) |
| User Content → Other User Content | missing | **add** (username, table chat, player reports) |
| User Content → Customer Support | missing | **add** (Settings → Feedback) |
| Usage Data → Advertising Data | missing | **add** (AdMob ad impressions and clicks) |
| Identifiers → Device ID | Not linked, ads only | **Linked**, add App Functionality (the first-game reward phone marker is stored with the account) |

Full answer set to enter, type by type. "Tracking" is Yes only where AdMob uses
it with the ATT permission.

| Data type | Linked to user | Used for tracking | Purposes |
| --- | --- | --- | --- |
| Contact Info → Email Address | Yes | No | App Functionality |
| Identifiers → User ID | Yes | No | App Functionality, Analytics |
| Identifiers → Device ID | Yes | **Yes** | Third-Party Advertising, App Functionality |
| Purchases → Purchase History | Yes | No | App Functionality |
| Location → Coarse Location | Yes | **Yes** | App Functionality, Third-Party Advertising |
| User Content → Gameplay Content | Yes | No | App Functionality |
| User Content → Other User Content | Yes | No | App Functionality |
| User Content → Customer Support | Yes | No | App Functionality |
| Usage Data → Product Interaction | Yes | **Yes** | Analytics, Third-Party Advertising |
| Usage Data → Advertising Data | No | **Yes** | Third-Party Advertising |
| Diagnostics → Crash Data | Yes | No | App Functionality |
| Diagnostics → Performance Data | No | No | Third-Party Advertising (AdMob SDK) |
| Diagnostics → Other Diagnostic Data | No | No | Third-Party Advertising (AdMob SDK) |

Not collected — leave unticked: Name, Phone, Physical Address, Other Contact
Info, Health & Fitness, Financial Info (payment goes through Apple), Precise
Location, Sensitive Info, Contacts, Emails or Text Messages, Photos or Videos,
Audio, Browsing History, Search History, Other Data.

Notes for the answers above:
- Customer Support covers the feedback form. On deletion it is kept without the
  account or email (0097), which the policy already says.
- Crash Data is "linked" because Sentry gets the anonymous player id. No IP, no
  default PII.
- Google's own AdMob list is the authority for the AdMob rows; if their current
  "App Store data disclosure" page lists something extra, add it.

## Play Console → App content → Data safety

Overview questions:
- Does your app collect or share any of the required user data types? **Yes**
- Is all of the user data collected by your app encrypted in transit? **Yes**
- Which ways can users request that their data is deleted? **In-app** and the
  **web link** `https://www.biszaaltech.com/games/ludo/delete-account`
- Account creation: **"My app allows users to create an account"** with
  username and password / OAuth (Google, Apple) / other (guest). The deletion URL
  is the same link.

"Shared" means sent to a third party that is not just processing for you. AdMob
counts as shared; Supabase, Sentry and Resend are service providers, so their
data is collected, not shared.

| Category → type | Collected | Shared | Optional | Purposes |
| --- | --- | --- | --- | --- |
| Location → Approximate location | Yes | Yes (AdMob) | No | App functionality; Advertising or marketing |
| Personal info → Email address | Yes | No | **Yes** (only when the player links Google/Apple or leaves an email in feedback) | App functionality; Account management; Developer communications |
| Personal info → User IDs | Yes | No | No | App functionality; Account management; Analytics; Fraud prevention, security, and compliance |
| Financial info → Purchase history | Yes | No | No | App functionality |
| Messages → Other in-app messages | Yes | No | **Yes** | App functionality; Fraud prevention, security, and compliance (reports, moderation) |
| App activity → App interactions | Yes | Yes (AdMob) | No | Analytics; Advertising or marketing |
| App activity → Other user-generated content | Yes | No | **Yes** | App functionality (feedback) |
| App info and performance → Crash logs | Yes | No | No | App functionality; Analytics |
| App info and performance → Diagnostics | Yes | Yes (AdMob) | No | Analytics; Advertising or marketing |
| Device or other IDs | Yes | Yes (AdMob advertising ID) | No | App functionality; Advertising or marketing; Fraud prevention, security, and compliance |

Not collected: Name, Address, Phone, Race/ethnicity, Political or religious
beliefs, Sexual orientation, Other personal info, Payment info, Credit score,
Other financial info, Health, Fitness, Emails, SMS, Photos, Videos, Audio,
Files and docs, Calendar, Contacts, Installed apps, Web browsing history, In-app
search history, Precise location.

Notes:
- App interactions is not "optional" because AdMob collects ad interactions
  for everyone. Our own opt-in events alone would be optional.
- Device or other IDs includes the hashed phone marker used to give the
  first-game reward once per phone (0094).
