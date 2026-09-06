// The email Worker (workers/herbible-email) — the only URL the app knows
// about it: Settings → "Email preferences" opens `/email/prefs/open` with a
// Firebase ID token and the Worker bounces to her tokenised page.
export const EMAIL_WORKER_BASE = 'https://email.everlandapps.com';
