# FieldPulse AI

Surveyors record interviews on their phone, with or without signal. Recordings
upload to Supabase, where admins listen, check quality, transcribe and ask questions.

- **Web app** (`src/`): React and Vite, installable on a phone, hosted on Netlify
- **Database, logins, audio** (`supabase/migrations/`): Supabase
- **AI and duplicate checks** (`supabase/functions/`): Supabase Edge Functions and Google Gemini

## Set up

Needs Node.js 22 or newer. Run the commands one at a time in this folder.

1. **Fill in `.env`.** It is ignored by Git. `.env.example` says where each value comes from.
2. **Install and connect to your Supabase project.** The project ref is the first part of its URL.
   ```
   npm install
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   ```
3. **Create the tables and upload the functions.**
   ```
   npx supabase db push
   npx supabase functions deploy --use-api
   npx supabase secrets set --env-file .env
   ```
   > **Already have a FieldPulse database?** Do not run `db push` on it yet. Compare first with
   > `npx supabase db pull`: the script leaves existing tables and older access rules in place, so
   > the result may differ from what the tests check. Deploying also replaces functions of the same name.
4. **Start it** with `npm run dev`, then open the address it prints.
5. **Make yourself admin.** Create your user in Supabase under Authentication > Users, then run this
   in the SQL editor:
   ```sql
   update public.user_roles set role = 'admin'
   where user_id = (select id from auth.users where email = 'YOUR_EMAIL');
   ```
   After that, approve everyone else in the app under **People**.

For Google login, turn on the Google provider in Supabase and add the site's address under
Authentication > URL Configuration.

## What it does

**Surveyors:** English or Telugu screens, guided questions, sound level with a silence warning, pause,
remembered places, offline recording, crash recovery, and review results with reasons.

**Admins:** overview of issues and coverage, search, accept or reject, jump to an answer in the audio,
duplicate and quality warnings, question editor, transcripts, AI questions, CSV download.

## Try it without logging in

`npm run demo` opens the app at http://localhost:5174 with sample data and buttons to switch between
the surveyor and admin views. It never connects to Supabase or Gemini, and AI replies are canned.

## Put it online

`netlify.toml` has the build settings. In Netlify, add `VITE_SUPABASE_URL` and
`VITE_SUPABASE_PUBLISHABLE_KEY` as environment variables. Phones only allow the microphone on
`https://` addresses (or `localhost`), so test on a phone using the Netlify address.

## The database add-on

`supabase/migrations/20261229010000_questions_reviews_issues.sql` adds questions, reviews and issue
counts. It only adds fields and actions. Without it the app still records, uploads and plays
interviews, and hides those features. The `analyse-interview` and new `transcribe-audio` functions need it.

## Good to know

- **Have a native speaker check the Telugu** in `src/lib/i18n.js` before giving the app to surveyors.

- **AI is limited to practice interviews.** The privacy policy says real respondents' data is not
  sent to AI during testing. The database and the functions both enforce this through
  `is_test_record`. Change the policy before changing that.
- **Recordings leave the phone after upload.** Until then they stay in the browser's storage, so
  surveyors must not clear browser data while "To upload" is above zero.
- **Keep the app open while recording.** It keeps the screen on, because phones may cut the
  microphone when locked. If the app dies, all but the last few seconds is recovered on next open.
- **Transcription handles about an hour** per interview.

## Tests

`npm test` runs everything. It needs no credentials and never touches your real project.
The app tests use Microsoft Edge on Windows and Chrome elsewhere.
