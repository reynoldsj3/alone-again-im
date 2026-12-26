// Things that are safe to change any time.

// The first person into an empty room gets one of these at random.
export const ROOMS = [
  "The Basement", "The Lunchroom", "Cameron Avenue", "Stale Chips", "Side B",
  "Mom's On The Phone", "Band Practice", "The Back Alley of Napster", "Y2K Bunker",
  "56k Lounge", "Be Kind, Rewind", "Away Message Support Group",
  "The Fritos Memorial", "Hold Music", "Scranton After Dark",
];

// How long messages are kept and shown at sign on. 0 days = clean slate, and nothing is stored.
export const HISTORY_DAYS = 7;
export const HISTORY_MAX = 500;

// Names only Jim and Adam can use (with their own passwords).
// Any other name they sign on with becomes protected too.
export const RESERVED = ["jim", "adam", "jimreynolds", "adamfarley", "admin", "webmaster", "smarterchip"];

// How long someone stays in the Offline list after they were last on.
export const OFFLINE_DAYS = 30;

export const MAX_PEOPLE = 40;
// Screen names: one change every 30 days, and no more than 3 different unlocked names from one device in that time. Jim and Adam are exempt.
export const RENAME_DAYS = 30, DEVICE_NAMES = 3;
