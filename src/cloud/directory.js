// Every company in the open directory (config/ats-directory.csv, 9,935 companies on Greenhouse, Lever and Ashby,
// from LastRound AI under CC BY 4.0), for the hosted site's "Every company" choice (step 4b of the showcase plan).
// The starter companies are fetched by the daily fetch already, so they are left out here, by board and by name.
// The rest are split into DIRECTORY_SLICES slices, one fetched each hour (api/refresh-directory.js), so each run
// stays small and every company is fetched once a day.
import fs from "node:fs";
import { parseDirectory, explorePool } from "../explore.js";
import { hostedStarter, refreshPostings } from "./postings.js";

export const DIRECTORY_SLICES = 24;
let whole = null;
let cached = null;

// Every line of the directory, starters included (a company someone adds by its link takes its name from here).
export function fullDirectory() {
  if (!whole) whole = parseDirectory(fs.readFileSync(new URL("../../config/ats-directory.csv", import.meta.url), "utf8"));
  return whole;
}

export function directoryBoards() {
  if (!cached) cached = explorePool(fullDirectory(), hostedStarter());
  return cached;
}

// Each board's slice comes from its own name (FNV-1a), so adding or removing a line never moves the others.
export function sliceOf(entry, slices = DIRECTORY_SLICES) {
  let h = 0x811c9dc5;
  for (const ch of `${entry.ats}:${entry.board}`.toLowerCase()) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % slices;
}

export const directorySlice = (slice, boards = directoryBoards()) => boards.filter((b) => sliceOf(b) === slice);

// One slice into the shared postings, the same way as the starter companies (src/cloud/postings.js).
export const refreshDirectory = (slice, opts = {}) => refreshPostings(directorySlice(slice), opts);

// What "Every company" covers: the starter companies and the directory's.
export const everyCompanyCount = () => hostedStarter().length + directoryBoards().length;
