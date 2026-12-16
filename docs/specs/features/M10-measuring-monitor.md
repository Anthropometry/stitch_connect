# M10: Measuring monitor (admin)

**Status:** proposed (owner asked for it on 2026-12-16: "begin work on the admin dashboard"). Decision AD-57.
**Branch:** `measuring-monitor`

## Goal (one sentence)

The admin can see, without anyone complaining, when measuring from photos starts failing for real people, and is told when it does.

## 1. Who sees it

- Only accounts in the `admins` table (M6). Admins are added by the database owner; no sign-up choice and no app screen makes an admin.
- It is a new **Measuring** tab on the existing admin page (`/admin`). Clients and tailors never see a link to it.
- Every number comes from a database function that checks `is_admin()` again. The page holds counts only: no photos, no names, no measurements.

## 2. What is recorded

One row per measuring attempt, sent by the app when the attempt ends:

| Outcome | When |
| --- | --- |
| `measured` | Body M gave a result and it was shown |
| `retake` | A result was shown, with "new photos advised" |
| `refused` | Body M refused the photos (reason kept as a short code, such as `bm.r.noPerson`) |
| `failed` | The model could not run or its result was unreadable (`download`, `memory`, `run`, `result`) |

Kept with each row: the time, the model version, and who sent it (only to limit how many a person can send: 60 an hour). Rows are deleted after 90 days. Photos, heights, weights and measurements are never sent.

Saved camera sets already record which values were changed by hand before saving (`capture.edited`); the page counts these as the tailors' and clients' corrections.

## 3. What the page shows (last 7 days)

1. Attempts, and how many were measured, retake advised, refused and failed.
2. The most common refusal reasons.
3. Refusals and failures among the last 20 attempts, against the alert line (30%).
4. Saved camera sets, how many had a value corrected by hand, and the most corrected measurements.
5. The last alerts.

## 4. The alert

- After each attempt, the server looks at the last 20 attempts of the past 24 hours (at least 10). If refusals and failures are 30% or more, it raises an alert, at most once every 6 hours.
- The Worker then sends a push notification to every admin device: "Measuring alert: 7 of the last 20 attempts were refused or failed." Tapping it opens the Measuring tab.
- Why 30%: in Body M's own test set, about 1 person in 3 gets "new photos advised" but almost nobody is refused outright, so a third of attempts being refused is far outside normal use.
- What the admin does: open the tab, read the top reason, and check the model files and a test measurement. If the model is at fault, `BODYM_ALLOWED` can be turned off, which sends everyone to typed measurements.

## 5. Tests

- Database: only admins can read the numbers; the event function refuses bad outcomes, long reasons and the 61st event in an hour; the alert fires at 30% and not again within 6 hours.
- Worker: signed-out callers are refused; bad bodies are refused; an alert sends a push to admins.
- App: the camera sends one event per attempt with the right outcome; the tab shows the numbers.
