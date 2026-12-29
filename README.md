<img src="public/favicon.svg" width="72" alt="">

# FieldPulse AI

**Record what people say in the villages, even where there is no signal.**

Surveyors record interviews on their phone in English or Telugu. The recordings upload when the
connection returns, and admins listen, check and search them from any computer.

![The FieldPulse login page](docs/login.png)

[Try it with sample data](#try-it-in-two-minutes) · [Set it up](#set-up) · [Put it online](#put-it-online-with-cloudflare) · [Install it as an app](#install-it-as-an-app)

## In the field

| Say where you are | Ask and record | Or do it in Telugu |
| --- | --- | --- |
| <img src="docs/new-interview.png" width="260" alt="Form for constituency, mandal, village and consent"> | <img src="docs/recording.png" width="260" alt="Recording screen with the current question, timer and voice wave"> | <img src="docs/telugu.png" width="260" alt="The same form in Telugu"> |

- **Works without signal.** Recordings are kept on the phone and upload by themselves later.
- **Survives a crash.** If the phone dies mid-interview, all but the last few seconds comes back.
- **Notices silence.** A live wave shows the voice, with a warning if the microphone hears nothing.
- **Asks for consent first.** Recording cannot start without it, and AI needs separate consent.

## At the office

![Admin overview with sample data](docs/admin.png)

- **See what people raised,** and where, then open the interviews behind each number.
- **Jump to an answer.** Every question asked is marked in the recording.
- **Spot problems.** Short recordings, weak GPS and repeated audio are labelled, never hidden or removed.
- **Transcribe and ask questions** with Google Gemini, on practice interviews only for now.
- **Take the data with you** as a CSV file.

The screenshots use made-up sample data.

## Try it in two minutes

Needs Node.js 22 or newer. No account or keys required.

```
npm install
npm run demo
```

Open http://localhost:5174 and switch between the surveyor and admin views. The demo never connects to
Supabase or Gemini, and its AI replies are canned. The real app always asks people to log in.

## How it works

```mermaid
flowchart LR
  phone["Surveyor's phone<br>keeps recordings offline"] -->|uploads when online| supabase[("Supabase<br>logins, interviews, audio")]
  supabase --> admin["Admin's browser"]
  supabase <-->|practice interviews only| gemini["Google Gemini<br>transcripts and answers"]
```

| Folder | What is in it |
| --- | --- |
| `src/` | The app: React and Vite |
| `supabase/migrations/` | Database tables and access rules |
| `supabase/functions/` | AI and duplicate checks, which keep the Gemini key off people's devices |
| `demo/` | Sample data for the demo |
| `tests/` | Tests for the app, database and functions |

Surveyors can only read their own interviews. New accounts can do nothing until an admin approves them.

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

## Put it online with Cloudflare

1. In Cloudflare, open Workers & Pages, choose Create application and import this repository.
   Use build command `npm run build` and deploy command `npx wrangler deploy`. `wrangler.jsonc` holds
   the rest, and its `name` must match the project's name in Cloudflare.
2. Under Settings > Build > Build variables and secrets, add `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_PUBLISHABLE_KEY`. The other Variables and Secrets section does not reach the build.
   Without them the build stops, so a working site is never replaced by a broken one.
   Do not add `GEMINI_API_KEY` there: it belongs in Supabase.
3. In Supabase, under Authentication > URL Configuration, set the Site URL to the new address and add
   it to the redirect URLs. Google login and password reset need this.

Netlify works too: `netlify.toml` holds its build settings. Both hosts read the security rules in `public/_headers`.

## Install it as an app

One address works everywhere, and phones only allow the microphone on `https://` addresses.

- **Windows, Mac:** open it in Edge or Chrome and choose **Install app** in FieldPulse
- **Android:** open it in Chrome and choose **Install app**
- **iPhone, iPad:** open it in Safari, tap Share, then **Add to Home Screen**

Installed apps offer updates themselves, and never while a recording is running.

## The database add-on

`supabase/migrations/20261229010000_questions_issues.sql` adds questions and issue
counts. It only adds fields and actions. Without it the app still records, uploads and plays
interviews, and hides those features. The `analyse-interview` and new `transcribe-audio` functions need it.

## Good to know

- **`district` holds the assembly constituency.** The database kept its old field name so existing
  installs keep working. Interviews from before the change still show their district there.
- **Have a native speaker check the Telugu** in `src/lib/i18n.js` before giving the app to surveyors.
- **AI is limited to practice interviews.** The privacy policy says real respondents' data is not
  sent to AI during testing. The database and the functions both enforce this through
  `is_test_record`. Change the policy before changing that.
- **Recordings leave the phone after upload.** Until then they stay in the browser's storage, so
  surveyors must not clear browser data while any interview is waiting to upload.
- **Keep the app open while recording.** It keeps the screen on, because phones may cut the
  microphone when locked. If the app dies, all but the last few seconds is recovered on next open.
- **Transcription handles about an hour** per interview.

## Tests

`npm test` runs everything. It needs no credentials and never touches your real project.
The app tests use Microsoft Edge on Windows and Chrome elsewhere.
