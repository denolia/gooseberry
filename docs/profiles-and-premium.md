# Profiles and manually granted Premium access

Implemented 13 September 2026. Signed-in users can open `/profile` to view
their Google account information, save default languages, see their Free or
Premium tier, and request Premium access with an optional message. Google name,
email, and avatar data remain read-only.

Premium requests are stored before an email notification is attempted. A mail
failure therefore cannot lose the request: it remains visible in the protected
`/admin` queue. Only one pending request is allowed per user. Admin approval
atomically resolves the request and changes the account tier.

The admin user table also provides explicit Grant Premium and Revoke Premium
controls. A direct grant records the administrator and grant time and resolves
any pending request for that user. Revocation clears the active grant metadata
but preserves resolved request history for auditing.

## Deployment

Apply `migrations/0003_profiles_and_premium.sql` to the target PostgreSQL
database before deploying this application version. The migration is additive:
it adds account-tier columns, language preferences, the request queue, and the
generated-speech cache.

Configure these server-only environment variables:

- `ADMIN_EMAILS`: comma-separated Google accounts allowed to use `/admin`.
- `RESEND_API_KEY`: API key used to send request notifications.
- `PREMIUM_REQUEST_EMAIL_FROM`: verified sender, for example
  `Learn.words <premium@example.com>`.
- `PREMIUM_REQUEST_EMAIL_TO`: one address or a comma-separated list of
  recipients.
- `APP_URL`: public application origin used for the `/admin` link in email,
  for example `https://learn.example.com`.

If any email variable is absent, requests still work and a server warning is
logged. No email is sent to the requesting user in this version.

## Premium enforcement

Audio-enabled Anki deck export is a Premium capability. Its checkbox is
chosen for each export rather than stored as a preference. Free users retain
CSV, text-only APKG, and individual pronunciation playback.

The export endpoint checks the current database entitlement before generating
audio, so changing a browser request cannot bypass the tier. Administration is
a separate role and does not grant Premium access: an admin whose stored tier is
Free sees Free and has the same feature restrictions as any other Free account.
An audio export supports up to 50 included cards and reuses MP3 data from
`speech_audio_cache`; the cache prevents repeat exports of the same source text
and language from repeatedly consuming speech-generation credits.

Full-text reading in the text analyzer is also Premium-only. The player sits
above the reader on desktop and mobile, with voice settings always visible,
reads in the selected source language, and supports pause, resume, and
five playback speeds on a slider (0.3, 0.5, 0.7, 1, and 1.5 times normal speed).
Audio is generated sentence by sentence at normal speed. The browser applies
the selected multiplier through native audio playback, so changing speed takes
effect immediately without regenerating audio or losing the playback position.
The player highlights the current
sentence in blue when playback actually starts. Pausing keeps that sentence
marked; completion, errors, and the wait for another sentence clear it.
The 0.7 setting uses the `Slower` ID and label and adds no extra pause. Oversized sentences
are split within the per-request limit while retaining one sentence
highlight. One following sentence is prepared during playback to reduce gaps;
pausing cancels pending preparation. Voice settings are saved in this browser.
Downloaded sentence MP3s remain in a browser-memory Blob cache, bounded to
32 MiB and 256 entries. Changing the text, source language, or voice resets
playback URLs and chunks while keeping those cached Blobs. Returning to the same
sentence and audio settings reuses its Blob without another network request
while the player remains mounted. The cache clears when the account or Premium
tier changes, or the player unmounts. A speed change reuses downloaded audio and
any sentence already being prepared.
The server also stores base-speed reader MP3s in the existing
`speech_audio_cache` table. A versioned reader-specific SHA-256 key includes
trimmed sentence text, source language, voice, model, and generation instructions;
playback speed does not affect it. Repeating
the same sentence and audio settings reuses the stored MP3 across page reloads
and reading sessions without another provider generation. After a reload the
browser downloads that stored audio again. Current Premium access is checked
before any cache lookup.
Cache storage failures fall back to generation or return audio already produced
without repeating synthesis.

The player always shows Previous, Listen/Pause, Repeat, and Next in one control
row. Listen plays continuously and resumes paused audio; Repeat restarts the
current sentence, while Previous/Next restart the neighbouring sentence. Each
of these sentence actions stops after that whole sentence so the learner can
pronounce it, continuing through every chunk of an oversized sentence before
stopping. Next also works before the first Listen. All actions use the same
Premium source-language reader, selected voice, playback speed, and audio caches.
Clicking a word, selecting a phrase, or activating a word with the keyboard first
shows two floating icon buttons, Listen and Translate, without a shared card
background or close button. Clicking blank space or outside the actions dismisses
them. Selection itself sends no analysis request. Listen closes those actions,
starts at the sentence containing the
selected text, and continues through the remaining text without requesting a
translation. It requires Premium and ready audio settings. Translate explicitly
requests analysis and shows loading, errors, or results in the same anchored
popover; Retry analysis also requires a click. Reselecting text returns to the
action buttons and cancels pending analysis. Previously successful analysis is
reused only after Translate is selected again. Translation results keep Open in
Translation in the “…” menu immediately after the Save card control. That menu
opens as a floating dropdown without expanding the translation card.

All four controls float at the bottom of the screen when the original row has
scrolled above it, including before playback and after completion. The main
button reads Listen when inactive and Pause while loading or playing.
Reading follows the highlighted
sentence when it approaches a screen edge, leaving room for the next lines and
the floating control. Manual scrolling takes priority and
following resumes after roughly 2.5 seconds of inactivity. Paused playback,
text editing, and an open translation popover suspend automatic scrolling.

`/api/speech/reader` checks the current database entitlement for every audio
chunk, including short ones. Generation always uses speed 1; playback speed is
handled entirely by the browser.
Texts up to the analyzer's 20,000-character limit
are split into chunks of at most 1,000 characters. `/api/speech` remains the
authenticated individual-pronunciation endpoint. The reader offers built-in
voices in a single selector. The model configured by `OPENAI_TTS_MODEL` must
support these voices and speech instructions. `OPENAI_TTS_VOICE` sets the
default voice when it matches one of the reader's choices.

## Manual verification

1. Sign in as a normal account. Open Profile from the account menu and verify
   that Google identity data and the Free badge appear.
2. Change both default languages, save, then reload. The saved pair should be
   selected. Sign in on another device and confirm the same defaults load.
3. Submit a Premium request with a message. The profile should immediately show
   a pending state, a second request should be prevented, and the configured
   recipient should receive one email with an `/admin` link.
4. Temporarily misconfigure the email API key and submit with another account.
   The UI should still show a pending request and `/admin` should contain it.
5. Sign in as an admin. Verify the request queue shows the user, message, and
   date. Decline one test request and approve another; both should disappear
   from the pending queue and only the approved account should become Premium.
6. As a Free user, open an Anki set's export dialog. Audio should be disabled
   with a Profile link, while CSV and text-only APKG downloads still work.
7. As a Premium user, include audio in an APKG export and import it into Anki.
   The source pronunciation should play from the packaged media. Export the
   same set again and verify the server does not make another speech request
   for cached entries.
