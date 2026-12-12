This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Agent read API

Read-only HTTP API for an external assistant. These routes never insert, update, or delete data and never start a Wahoo sync. They are excluded from the NextAuth middleware redirect (`src/middleware.ts`); a session cookie is not accepted.

Every request must send:

```http
Authorization: Bearer <AGENT_READ_TOKEN>
```

The token is compared in constant time to the `AGENT_READ_TOKEN` environment variable. A missing variable, a missing header, or a mismatch all return `401` with `{ "success": false, "error": "Unauthorized" }`.

Rides are always scoped to one user:

| Variable | Role |
| --- | --- |
| `AGENT_READ_TOKEN` | Required shared secret. If unset, the API returns 401. |
| `AGENT_USER_ID` | `users._id` hex string. Used when set. |
| `AGENT_USER_EMAIL` | Used only when `AGENT_USER_ID` is unset. Looked up in `users.email`. |

If neither `AGENT_USER_ID` nor `AGENT_USER_EMAIL` is set, the API uses the only document in `users` when that collection has exactly one user. Zero users or more than one user returns `500` with a message naming the missing configuration. An email that matches nobody also returns `500`.

All of these routes set `export const dynamic = "force-dynamic"`.

### `GET /api/agent/rides?from=&to=&limit=`

Summary list, newest `activityDate` first. Default `limit` is 20. A non-numeric or non-positive `limit` falls back to 20. Values above 100 are capped at 100. `from` and `to` are optional ISO-8601 instants compared to `activityDate` (`$gte` / `$lte`); a date-only value is UTC midnight. Invalid dates return `400`.

`meta.total` is the number of matching rides. `meta.count` is how many this response includes. `powerCurve` is omitted here (it is large); it is present on the detail route and summarized by the power-curve route.

Each item includes `id` (same value as `_id`) plus the stored summary fields, including whatever else is on the activity document:

| Field | Meaning |
| --- | --- |
| `activityDate` | Start time |
| `name`, `sport` | Ride name and sport |
| `duration`, `movingTime` | Seconds |
| `distance` | Meters |
| `elevationGain` | Meters |
| `avgPower`, `maxPower`, `normalizedPower` | Watts |
| `intensityFactor`, `tss` | IF and TSS |
| `avgHR`, `maxHR` | bpm |
| `avgCadence` | rpm |
| `avgSpeed` | Meters per second (`distance / movingTime`) |
| `maxSpeed` | km/h (max of the speed stream) |
| `calories` | kcal |
| `source`, `workoutId`, `wahooWorkoutId`, `createdAt` | Present when stored |

### `GET /api/agent/rides/[id]`

Same body as `GET /api/activities/[id]`:

```json
{ "success": true, "data": { "activity": {}, "streams": {} } }
```

`activity` is the full activity document, including `powerCurve`. `streams` is the `activity_streams` document (5-second samples): `timestamp` (unix seconds), `power`, `heartRate`, `cadence`, `speed` (km/h), `altitude` (meters), `distance` (meters), `lat`, `lng`, `laps` (elapsed seconds), and `samplingRate` (5). `streams` is `null` when no stream was stored. An unknown or malformed id returns `404`. Another user's id returns `404`.

### `GET /api/agent/analytics/power-curve`

Same calculation as `GET /api/analytics/power-curve`. Optional `scope=ytd` uses year-to-date bests at 1, 3, 5, 10, 15, 20, and 60 minutes. Without it, the last 90 days are used at 1, 5, 10, 30, 60, 120, 300, 600, 1200, 1800, and 3600 seconds. Each point is `{ "duration": <seconds>, "recent": <watts> }`.

### `GET /api/agent/analytics/cp-estimate`

Same calculation as `GET /api/analytics/cp-estimate`: mean-maximal power from the last 90 days, durations about 2–20 minutes, fitted to `work = CP·t + W′`. This does not write the athlete profile and does not change FTP.

### `GET /api/agent/analytics/pmc?days=90`

Same calculation as `GET /api/analytics/pmc`. `days` defaults to 90 and is capped at 3650. Each point is `{ date, ctl, atl, tsb, tss, hasTSS }`. The CTL/ATL warm-up (126 days before the window) is included in the math and omitted from the response, matching the session route.

```bash
curl -s -H "Authorization: Bearer $AGENT_READ_TOKEN" \
  "https://<host>/api/agent/rides?limit=20"
```

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
