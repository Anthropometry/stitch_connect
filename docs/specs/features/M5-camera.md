# M5: Camera measurement (estimate-v0)

**Status:** draft, waiting for the owner's answers in §8
**Milestone:** M5 (`docs/IMPLEMENTATION_ROADMAP.md`)
**Branch:** `m5-spec` (spec), then the build branch(es) in Q1
**Implements:** F25–F29b · AD-21 (engine slot), AD-22 (capture flow), AD-23 (model delivery), AD-27, AD-28 (contract), AD-31 (three photos), AD-32 (no added warning), AD-35, AD-36 (face-hidden photos), AD-39, AD-42, AD-43 · SEC-70, SEC-100…107 · T-BM-01, 03, 04, 05, 07, 07b, 07c, 08, 10 · inventory §6 camera items and §7 "Measure choice: camera"

## Goal (one sentence)

A client (or a tailor, for a client standing in front of them) takes three photos with the phone, and the app works out a set of measurements on the phone, shows clearly that they are estimates to confirm at the fitting, and saves them like any other set.

---

## 1. Screens and flows

### 1.1 Where the camera starts

- **Client:** the "Live measurement" tile on the Measurements tab (today "Coming soon", M4 Q8).
- **Tailor:** "Camera" in the Measure choice of a client file, for walk-ins and in-app clients (today "Coming soon", M4 Q8). See Q7.
- **Under 18:** the camera is refused (AD-28, SEC-105). The tile says so and offers "Type them in". Minor walk-ins (M4 Q10) get the same.

### 1.2 Camera intro (inventory §6)

Prototype: "Three photos, one minute", checklist (fitted clothes, two metres of space, phone at waist height), height 100–230 cm required, voice guide toggle with language, enter-by-hand fallback.

Changes from approved decisions:

- **Height kind** (tape-measured or stated) next to the height (AD-22).
- **Weight (optional, kg)** with its kind (scale or stated). Range 20–250 (T-BM-05).
- **Age range** (`18-24` … `65+`), asked once and kept on the profile (§2.1); for walk-ins the tailor picks it.
- **Sex** comes from the set kind (women's / men's), as today.
- **Keep my photos** box (AD-36): "Keep my photos, with my face hidden, to improve measurements?" Off unless ticked. Only in the build part that has face hiding (Q1).
- **First use:** the camera files download once (size shown, "use Wi-Fi if you can", progress, resume). After that it works offline (T-BM-08).

### 1.3 Live camera (inventory §6)

Prototype: close, three-step indicator, voice on/off, outline guide, countdown, spoken and written instructions, loading text, camera-problem messages with "open in its own tab" and enter-by-hand.

Changes from approved decisions:

- **Views:** front, side, back (AD-31), in the **BodyM pose** (front: arms a little away from the body, feet apart; side: arms hanging by the sides, feet together), with anthro-collect's drawings (AD-22).
- **Automatic shutter** as in the prototype: the pose check (whole body, centred, close enough, right way round) must pass and the person holds still, then "3, 2, 1".
- **Level:** the phone's motion sensor; above 5° the shutter waits and says "Hold the phone straight" (AD-22, SEC-103). See Q3 for phones without the sensor.
- **Photos stay in memory only.** Nothing is written to the gallery, IndexedDB or cache (SEC-101).

### 1.4 Working it out

- Loading state of several seconds (contract rule 5).
- `estimate-v0` runs on the phone: the prototype's method (MediaPipe pose + body outline + geometry), self-hosted (no CDN, audit S-13), wrapped to return `anthro-output/1` (AD-28). Every value: `quality: rough`, `source: geometry`.
- The app checks `schema === "anthro-output/1"`; anything else is a clear error (T-BM-01).

### 1.5 Results (inventory §6)

Prototype: photo thumbnails, values with "estimated" flags, text to check against the tape, "Save as", "Save as PDF", retake.

Changes from approved decisions (contract screen rules, AD-28, AD-32):

- **Four states:**
  - success;
  - success with retake recommended (offer the retake first);
  - partial (`not_available` rows say "Not available, measure by hand"; never hidden);
  - refused (back to the failing photo, every reason shown at once).
- Each value shows its **quality** ("estimate"). `rough` never looks like a measured value. `± x cm` when the result has it; a small marker for `definition_match` = `differs` / `presumed`.
- The model's `warnings` are shown as written, to client and tailor. **The app adds no warning of its own** (AD-32). The fixed label "Estimate, confirm at fitting" stays (architecture §9.1).
- **Save as** a set (name), like the other sources: `source = camera`, `engine_id`, `engine_version`, height, weight, and the full result kept with the values (§2.1). The usual Edit keeps the original and marks "edited".
- **Thumbnails:** only on this screen, from memory. Gone when the screen closes.
- **Save as PDF:** see Q5.

### 1.6 Keep my photos (F29b, AD-36)

Only when the person ticked the box (§1.2):

1. Each of the three photos is face-hidden **on the phone** with anthro-collect's method (F6 Amendment C): MediaPipe face detector, boxes enlarged, plus a fixed head-zone cover from the pose landmarks, always. No head zone found → that photo is not uploaded (SEC-107).
2. The JPEG is made fresh from the canvas (no location or camera data).
3. Upload to the private R2 bucket `sc-research` through one Worker route that accepts only the face-hiding step's output and only while the agreement is on (SEC-100, T-BM-07).
4. A `research_photos` row links each photo to the measurement. Deleted with the account.

Without the agreement, no request carries image data during a whole capture (T-BM-07).

### 1.7 Deliberate differences from the prototype (D-list)

| # | Prototype | M5 | Why |
|---|---|---|---|
| D1 | MediaPipe from jsDelivr and Google storage | Served from our own address, hash-checked | AD-23, SEC-70, audit S-13 |
| D2 | Missing values filled with a typical value, flagged "estimated" | See Q2 | Contract rule: show `not_available` |
| D3 | No height kind, weight, age range | Asked (§1.2) | AD-22, AD-28 |
| D4 | Pose: prototype drawings | BodyM pose, anthro-collect drawings | AD-22 |
| D5 | Photos discarded | Kept face-hidden only with agreement | AD-36 |

---

## 2. How it works

### 2.1 Database (migration `m5_camera`)

- `profiles.age_range` (`18-24`, `25-34`, `35-44`, `45-54`, `55-64`, `65+`, or null). Walk-ins get the same column.
- `measurements.result jsonb`: the full `anthro-output/1` object for camera sets (null for other sources). Size-checked; only the owner and shared tailors read it (same RLS as the row).
- `save_measurement` / `save_client_measurement` accept `source = 'camera'` with `engine_id`, `engine_version`, `result`; the server checks `schema`, the codes against the catalogue and the ranges.
- **Build part with photos (Q1):** `research_photos` (measurement, view, size, faces found, tilt; no image, no name). Not readable by app users; the owner's separate key only (AD-36).

### 2.2 Camera files (AD-23)

- `@mediapipe/tasks-vision` (Apache-2.0), its WebAssembly files and `pose_landmarker_lite` served from R2 `sc-public/models/estimate-v0/<version>/…` (face detector added with §1.6).
- `models/manifest.json` lists each file with SHA-256 and size. One changed byte → the engine refuses to load (T-BM-06 / T-SEC-70).
- Cached by the service worker after the first use. Total size measured at build time and shown to the user.
- Loaded only when the camera opens, so the app's first load stays within the size budget.

### 2.3 Engine slot (AD-21)

- `MeasurementEngine` as in architecture §9.1. `estimate-v0` declares `views: front, side, back`. `bodym-r4` plugs in later (M8) with front and side.
- The prototype's camelCase names map to catalogue codes in one table (`shoulderWidth` → the shoulder code, etc.), tested.

### 2.4 Worker routes

- `POST /api/research-photos` (build part with photos only): signed-in user, agreement on, JPEG only, size limit, rate limit; writes to `sc-research`.

---

## 3. Owner setup

- R2: upload the camera files to `sc-public/models/estimate-v0/…` (script in the repo).
- Build part with photos: create the private `sc-research` bucket and the owner's read key.

---

## 4. Acceptance criteria (testable)

- [ ] Inventory §6 camera items and the §7 camera choice are ticked or changed by a recorded decision.
- [ ] At the AD-42 sizes the new screens fit with no sideways scrolling.
- [ ] A capture works on the owner's iPhone and a tester's Android; after the first download it works in airplane mode.
- [ ] Results show all four states from fixture JSON; `rough` never looks measured; warnings shown as written; a wrong `schema` gives a clear error.
- [ ] Height outside 100–230, weight outside 20–250, under 18, tilt above 5° are refused before measuring, on the phone and by the database where stored.
- [ ] A tampered camera file is refused.
- [ ] The wrapped estimator gives the prototype's numbers on recorded landmark fixtures, all `rough` (T-BM-10).
- [ ] Without "Keep my photos", no request carries image data during a full capture. With it, only face-hidden images reach `sc-research`; on the fixture photos no face is visible (build part with photos).
- [ ] A saved camera set shows "Camera · estimate" to the client and to tailors it is shared with, and can be edited with "edited" marks.
- [ ] CI is green; RLS tests cover the new columns and table (deny cases first).

## 5. Tests to write (from `TEST_STRATEGY.md`)

T-BM-01, 03, 04, 05, 06, 07, 07b, 07c, 08, 10; T-SEC-70, 100, 101, 107; database deny tests for `result`, `age_range`, `research_photos`; the name-map test; screen-size sweep.

## 6. Dependencies to approve

- `@mediapipe/tasks-vision` (Apache-2.0), self-hosted. Already used by the prototype from a CDN. See Q6.
- Nothing for the PDF if Q5 is answered "print".

## 7. Out of scope for M5

- `bodym-r4` (M8), and its cut-out model and ONNX Runtime Web.
- Showing the kept photos to anyone in the app.
- Measuring more than one person per capture.

---

## 8. Questions for the owner

**Q1. Build in two parts?** Recommended:
- **M5a:** intro, live camera, `estimate-v0`, results, save, camera files and hashes, tailor camera.
- **M5b:** Keep my photos (face hiding, `sc-research`, `research_photos`) and Save as PDF.

M5a is usable on its own; M5b carries the most sensitive data and gets its own review and phone test.

**Q2. Values the estimator cannot work out.** The prototype filled them with a typical value for the height and flagged them "estimated". The contract says such values are `not_available` and shown as "Not available, measure by hand".
- **A (recommended):** follow the contract: no made-up value.
- **B:** keep the prototype: a typical value, flagged.

**Q3. Phones without a level sensor** (or when the person refuses the iPhone motion permission).
- **A (recommended):** allow the capture for `estimate-v0`, record "tilt not checked", and show "Hold the phone straight" as a reminder. `bodym-r4` will require the sensor.
- **B:** refuse the camera without the sensor.

**Q4. Age range.** Asked once at the first camera use and kept on the profile (editable in Profile)? For walk-ins, the tailor picks it. Recommended: yes.

**Q5. Save as PDF** (M4 Q9: "the PDF comes with M5's single PDF design").
- **A (recommended):** a print-ready page of the set (name, date, source, values in the viewer's unit, quality, warnings), saved with the phone's "Print → Save as PDF". No new library.
- **B:** a PDF file built in the app (needs a library, about 100–300 KB, loaded only when used).

**Q6. Approve `@mediapipe/tasks-vision`** as a dependency (self-hosted files, hash-checked)?

**Q7. Tailor camera.** The tailor can use the camera for a walk-in or an in-app client standing in front of them (M4 Measure choice). The client's photo agreement (Keep my photos) is asked of the client on the tailor's phone. Recommended: yes.

---

## Change history

| Date | Change |
|---|---|
| 2026-12-08 | First draft |
