import { useSyncExternalStore } from 'react'

// English text and its Telugu version for the surveyor's screens.
// Ask a native speaker to check the Telugu before giving it to surveyors.
const TEXT = {
  tagline: ['Record field interviews, even without signal.', 'సిగ్నల్ లేకపోయినా ఇంటర్వ్యూలు రికార్డ్ చేయండి.'],
  email: ['Email', 'ఈమెయిల్'],
  password: ['Password', 'పాస్‌వర్డ్'],
  login: ['Log in', 'లాగిన్'],
  loggingIn: ['Logging in…', 'లాగిన్ అవుతోంది…'],
  google: ['Continue with Google', 'Google తో కొనసాగండి'],
  offlineLogin: ['You are offline. Connect to log in.', 'ఇంటర్నెట్ లేదు. లాగిన్ కోసం కనెక్ట్ అవ్వండి.'],
  needApproval: ["New surveyors need an administrator's approval.", 'కొత్త సర్వేయర్లకు అడ్మిన్ అనుమతి కావాలి.'],
  forgot: ['Forgot password?', 'పాస్‌వర్డ్ మర్చిపోయారా?'],
  resetNeedsEmail: ['Enter your email first.', 'ముందు మీ ఈమెయిల్ రాయండి.'],
  resetSent: ['If that email has an account, a reset link is on its way.', 'ఆ ఈమెయిల్‌కు ఖాతా ఉంటే, రీసెట్ లింక్ పంపించాం.'],
  newPassword: ['New password', 'కొత్త పాస్‌వర్డ్'],
  savePassword: ['Save password', 'పాస్‌వర్డ్ సేవ్ చేయండి'],
  show: ['Show', 'చూపించు'],
  hide: ['Hide', 'దాచు'],
  install: ['Install app', 'యాప్ ఇన్‌స్టాల్ చేయండి'],
  installApple: ['In Safari, tap Share, then Add to Home Screen.', 'Safari లో Share నొక్కి, Add to Home Screen ఎంచుకోండి.'],
  updateReady: ['A new version is ready.', 'కొత్త వెర్షన్ సిద్ధంగా ఉంది.'],
  update: ['Update', 'అప్‌డేట్ చేయండి'],
  privacy: ['Privacy', 'గోప్యత'],
  terms: ['Terms', 'నిబంధనలు'],
  logout: ['Log out', 'లాగౌట్'],
  tally: ['{today} today, {total} in total', 'ఈరోజు {today}, మొత్తం {total}'],
  toUpload: ['{n} waiting to upload', '{n} అప్‌లోడ్ కావాలి'],
  offline: ['No signal. Recordings are saved on this phone.', 'సిగ్నల్ లేదు. రికార్డింగ్‌లు ఈ ఫోన్‌లో సేవ్ అవుతాయి.'],
  where: ['Where are you?', 'మీరు ఎక్కడ ఉన్నారు?'],
  permission: ['Permission', 'అనుమతి'],
  newInterview: ['New interview', 'కొత్త ఇంటర్వ్యూ'],
  history: ['My interviews', 'నా ఇంటర్వ్యూలు'],
  constituency: ['Assembly constituency', 'అసెంబ్లీ నియోజకవర్గం'],
  mandal: ['Mandal', 'మండలం'],
  village: ['Village', 'గ్రామం'],
  consent: ['The person agreed to be recorded', 'రికార్డ్ చేయడానికి వ్యక్తి ఒప్పుకున్నారు'],
  aiConsent: ['The person agreed to AI transcription (optional)', 'AI ద్వారా రాతలోకి మార్చడానికి ఒప్పుకున్నారు (ఐచ్ఛికం)'],
  practice: ['This is a made-up practice interview', 'ఇది ప్రాక్టీస్ ఇంటర్వ్యూ (నిజమైనది కాదు)'],
  start: ['Start recording', 'రికార్డింగ్ మొదలుపెట్టండి'],
  starting: ['Starting…', 'మొదలవుతోంది…'],
  saving: ['Saving…', 'సేవ్ అవుతోంది…'],
  stop: ['Stop and save', 'ఆపి సేవ్ చేయండి'],
  pause: ['Pause', 'కాసేపు ఆపండి'],
  resume: ['Resume', 'కొనసాగించండి'],
  paused: ['Paused. Nothing is being recorded.', 'ఆపబడింది. ఇప్పుడు రికార్డ్ కావడం లేదు.'],
  retrySave: ['Retry save', 'మళ్ళీ సేవ్ చేయండి'],
  fillFirst: ['Fill in the place and confirm consent to record.', 'ప్రాంతం వివరాలు నింపి, అనుమతిని నిర్ధారించండి.'],
  locating: ['Finding location…', 'లొకేషన్ వెతుకుతోంది…'],
  located: ['Location found (within {m} m)', 'లొకేషన్ దొరికింది ({m} మీ. లోపు)'],
  noLocation: ['Location unavailable. Recording without it.', 'లొకేషన్ దొరకలేదు. అది లేకుండా రికార్డ్ అవుతోంది.'],
  sound: ['Sound level', 'శబ్దం స్థాయి'],
  silent: ["We can't hear anything. Move the phone closer or check the microphone.", 'ఏ శబ్దమూ వినిపించడం లేదు. ఫోన్‌ను దగ్గరగా పెట్టండి లేదా మైక్ చూడండి.'],
  question: ['Question {n} of {total}', 'ప్రశ్న {n} / {total}'],
  back: ['Back', 'వెనక్కి'],
  nextQuestion: ['Next question', 'తర్వాతి ప్రశ్న'],
  uploaded: ['{n} interview(s) uploaded.', '{n} ఇంటర్వ్యూ(లు) అప్‌లోడ్ అయ్యాయి.'],
  waiting: ['{n} interview(s) still waiting to upload: {error}', '{n} ఇంటర్వ్యూ(లు) ఇంకా అప్‌లోడ్ కాలేదు: {error}'],
  loginAgain: ['Log in again to upload.', 'అప్‌లోడ్ చేయడానికి మళ్ళీ లాగిన్ అవ్వండి.'],
  recovered: ['Recovered {n} interrupted recording(s).', 'మధ్యలో ఆగిన {n} రికార్డింగ్(లు) తిరిగి దొరికాయి.'],
  tooShort: ['That recording was too short, so it was not saved.', 'రికార్డింగ్ చాలా చిన్నది, అందుకే సేవ్ కాలేదు.'],
  notSaved: ['Not saved: the phone may be out of storage. Free some space and retry before closing this page.', 'సేవ్ కాలేదు: ఫోన్‌లో చోటు లేకపోవచ్చు. కొంత చోటు ఖాళీ చేసి, ఈ పేజీ మూసే ముందు మళ్ళీ ప్రయత్నించండి.'],
  lowSpace: ['This phone is low on storage. Upload waiting interviews and free some space.', 'ఫోన్‌లో చోటు తక్కువగా ఉంది. ఇంటర్వ్యూలు అప్‌లోడ్ చేసి, కొంత చోటు ఖాళీ చేయండి.'],
  uploading: ['Saved. Uploading…', 'సేవ్ అయింది. అప్‌లోడ్ అవుతోంది…'],
  savedLocal: ['Saved on this phone. It will upload when you are online.', 'ఈ ఫోన్‌లో సేవ్ అయింది. ఇంటర్నెట్ వచ్చాక అప్‌లోడ్ అవుతుంది.'],
  micBlocked: ['Microphone blocked. Allow it in your browser settings, then try again.', 'మైక్ బ్లాక్ అయింది. బ్రౌజర్ సెట్టింగ్స్‌లో అనుమతించి మళ్ళీ ప్రయత్నించండి.'],
  micFailed: ['Could not start recording. Check that a microphone is available.', 'రికార్డింగ్ మొదలవలేదు. మైక్ ఉందో లేదో చూడండి.'],
  audioFailed: ['Could not load the audio. Check your connection.', 'ఆడియో రాలేదు. ఇంటర్నెట్ చూడండి.'],
  uploadNow: ['Upload now', 'ఇప్పుడే అప్‌లోడ్ చేయండి'],
  none: ['No interviews yet.', 'ఇంకా ఇంటర్వ్యూలు లేవు.'],
  isUploaded: ['Uploaded', 'అప్‌లోడ్ అయింది'],
  onPhone: ['On this phone', 'ఈ ఫోన్‌లో ఉంది'],
  isPractice: ['Practice', 'ప్రాక్టీస్'],
  gpsSaved: ['GPS saved', 'GPS ఉంది'],
  noGps: ['No GPS', 'GPS లేదు'],
  loadAudio: ['Load audio', 'ఆడియో వినండి'],
}

const KEY = 'fieldpulse_language'
const listeners = new Set()
let lang = localStorage.getItem(KEY) ?? (navigator.language?.startsWith('te') ? 'te' : 'en')
document.documentElement.lang = lang

export function setLanguage(next) {
  lang = next
  localStorage.setItem(KEY, next)
  document.documentElement.lang = next
  listeners.forEach((l) => l())
}

export function t(key, values = {}) {
  return TEXT[key][lang === 'te' ? 1 : 0].replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '')
}

/** Re-renders when the language changes. */
export function useLanguage() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => lang)
}
