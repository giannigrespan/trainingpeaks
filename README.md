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

## Agent API

HTTP API for an external assistant. Read routes never insert, update, or delete data and never start a Wahoo sync. `PUT` and `DELETE /api/agent/rides/[id]/analysis` are the only writes, and they change only `coachAnalysis`. Agent routes are excluded from the NextAuth middleware redirect (`src/middleware.ts`); a session cookie is not accepted.

Read requests must send:

```http
Authorization: Bearer <AGENT_READ_TOKEN>
```

The read token is compared in constant time to `AGENT_READ_TOKEN`. A missing variable, a missing header, or a mismatch all return `401` with `{ "success": false, "error": "Unauthorized" }`.

Write requests must send `Authorization: Bearer <AGENT_WRITE_TOKEN>`. That secret is separate and is compared the same way. If `AGENT_WRITE_TOKEN` is unset, write routes return `503` and do not modify anything. A missing or wrong write token returns `401`.

Rides are always scoped to one user:

| Variable | Role |
| --- | --- |
| `AGENT_READ_TOKEN` | Required shared secret for `GET` routes. If unset, those routes return 401. |
| `AGENT_WRITE_TOKEN` | Separate shared secret for `PUT` and `DELETE /api/agent/rides/[id]/analysis`. If unset, those routes return 503. The read token cannot write. |
| `AGENT_USER_ID` | `users._id` hex string. Used when set. |
| `AGENT_USER_EMAIL` | Used only when `AGENT_USER_ID` is unset. Looked up in `users.email`. |

If neither `AGENT_USER_ID` nor `AGENT_USER_EMAIL` is set, the API uses the only document in `users` when that collection has exactly one user. Zero users or more than one user returns `500` with a message naming the missing configuration. An email that matches nobody also returns `500`.

All of these routes set `export const dynamic = "force-dynamic"`.

### `GET /api/agent/rides?from=&to=&limit=`

Summary list, newest `activityDate` first. Default `limit` is 20. A non-numeric or non-positive `limit` falls back to 20. Values above 100 are capped at 100. `from` and `to` are optional ISO-8601 instants compared to `activityDate` (`$gte` / `$lte`); a date-only value is UTC midnight. Invalid dates return `400`.

`meta.total` is the number of matching rides. `meta.count` is how many this response includes. `powerCurve` is omitted here (it is large); it is present on the detail route and summarized by the power-curve route.

Each item includes `id` (same value as `_id`), `hasCoachAnalysis` (boolean), and the stored summary fields, including whatever else is on the activity document. The `coachAnalysis` markdown body is omitted from this list; read it from the detail route.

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
| `hasCoachAnalysis` | `true` when `coachAnalysis.text` is a non-empty string |

### `GET /api/agent/rides/[id]`

Same body as `GET /api/activities/[id]`:

```json
{ "success": true, "data": { "activity": {}, "streams": {} } }
```

`activity` is the full activity document, including `powerCurve`. When a coach note is stored, `activity.coachAnalysis` is `{ "text": "<markdown>", "updatedAt": "<ISO-8601>", "source": "agent" }`. The field is absent when no note is stored. `streams` is the `activity_streams` document (5-second samples): `timestamp` (unix seconds), `power`, `heartRate`, `cadence`, `speed` (km/h), `altitude` (meters), `distance` (meters), `lat`, `lng`, `laps` (elapsed seconds), and `samplingRate` (5). `streams` is `null` when no stream was stored. An unknown or malformed id returns `404`. Another user's id returns `404`.

### `PUT /api/agent/rides/[id]/analysis`

Stores a coach note on one ride. Requires `Authorization: Bearer <AGENT_WRITE_TOKEN>` and `Content-Type: application/json`.

```json
{ "text": "**Soglia** ben gestita.\n- Tenuta in Z4 per 20 minuti" }
```

`text` must be a string of at most 20000 characters (JavaScript string length, counted before trimming). The stored value is trimmed, and that trimmed value must be non-empty. Any other body field, including `source`, is ignored. The server sets `source` to `"agent"` and `updatedAt` to the current time. Only `coachAnalysis` is written.

| Status | When |
| --- | --- |
| 200 | `{ "success": true, "data": { "coachAnalysis": { "text", "updatedAt", "source": "agent" } } }` |
| 400 | Invalid JSON, or `text` missing, not a string, empty, or longer than 20000 characters |
| 401 | Missing or wrong bearer token. `{ "success": false, "error": "Unauthorized" }` |
| 404 | Unknown id, malformed id, or a ride that belongs to someone else. `{ "success": false, "error": "Ride not found" }` |
| 503 | `AGENT_WRITE_TOKEN` is unset. `{ "success": false, "error": "Agent write is not configured" }` |
| 500 | The owner cannot be resolved, or the update failed |

### `DELETE /api/agent/rides/[id]/analysis`

Removes `coachAnalysis` from that ride. Same bearer token as `PUT`. No body. Other activity fields stay as they are. A ride that exists but has no note still returns 200.

| Status | When |
| --- | --- |
| 200 | `{ "success": true, "data": { "coachAnalysis": null } }` |
| 401 | Missing or wrong bearer token |
| 404 | Unknown id, malformed id, or another user's ride |
| 503 | `AGENT_WRITE_TOKEN` is unset |
| 500 | The owner cannot be resolved, or the update failed |

```bash
curl -s -X PUT \
  -H "Authorization: Bearer YOUR_AGENT_WRITE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"text":"**Soglia** ben gestita.\n- Tenuta in Z4 per 20 minuti"}' \
  "https://<host>/api/agent/rides/<rideId>/analysis"
```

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
