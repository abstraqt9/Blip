// Google sign-in settings. The client id is a public identifier, not a secret:
// Google only honours it from the origins registered for it.
export const CLIENT_ID = '682191681720-gfvoclri9280fpg883iqhrqat1l8meg5.apps.googleusercontent.com';

// Lets the app see and edit only the files it creates itself.
export const SCOPE = 'https://www.googleapis.com/auth/drive.file';

// Name of the spreadsheet the app creates and later looks for in Drive.
export const SHEET_TITLE = 'Blip ledger';
