# Administration and AI usage

> **Active** · [Documentation](../README.md)

## Access and requests

Set `ADMIN_EMAILS` to a comma-separated list of Google account emails on the
server. Matching ignores case and surrounding whitespace. An empty list grants
no access. The session and saved Google account must both qualify to open
`/admin`. Other visitors see a missing page.

Admins can approve or decline [Premium requests](profiles-and-premium.md#request-access)
and grant or revoke Premium directly. Approval or a direct grant resolves the
pending request. Revoking access keeps the decision history. Admin access
alone gives no Premium benefits.

Configure `RESEND_API_KEY`, `PREMIUM_REQUEST_EMAIL_FROM` (verified sender) and
`PREMIUM_REQUEST_EMAIL_TO` (comma-separated recipients) to notify reviewers.
`APP_URL` supplies the public origin for the admin link, falling back to the
request origin. Missing mail settings leave requests in the queue without
sending a notification.

## Read the statistics

Search by name, email or account ID. Results include inactive accounts and
show 25 per page. Dates use UTC.

| Metric             | What it counts                                                                                                                          |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Saved translations | History entries, including repeats. Unique entries ignore case and outer spaces and distinguish language pairs.                         |
| Vocabulary         | Current notes, sets and sets exported at least once. Deleting content reduces these counts.                                             |
| AI requests        | Translation, word chat, Reader analysis and missing-content attempts since tracking began, including pending and failed calls.          |
| Tokens             | Reported input and output. Cached input and reasoning tokens are already included in their respective totals. Missing usage is unknown. |

A failed or pending call can still incur a charge. Usage tracking starts before
the provider call and can remain pending if the final update fails. The page
shows no cost estimates. Importing a deck adds no AI usage or translation history.

## Missing content limits

[Generate missing content](../vocabulary/study-sets.md#fill-missing-fields)
allows one pending request per note. Translation, word chat and Reader
analysis have no per-user quotas and consume none of this allowance.

| Limit                       | Default                      |
| --------------------------- | ---------------------------- |
| Requests per account        | 5 per minute and 20 per hour |
| Reserved tokens per account | 100,000 per UTC day          |
| Provider output             | 2,000 tokens per request     |

`ENRICHMENT_DAILY_TOKEN_LIMIT` changes the daily ceiling. Zero disables new
generation. Invalid values fall back to the default. `OPENAI_ENRICHMENT_MODEL`
overrides the [default text model](../../src/lib/openai/config.ts).

The reservation includes the prompt, output allowance and overhead. Actual
usage can be lower. Failed or uncertain attempts keep their reservation.
Recovering the same request retrieves its status or proposal without another
paid call. Pending requests older than ten minutes are marked failed on
recovery or a later request. Starting another paid attempt requires an
explicit action.
