# M5: Camera measurement (estimate-v0)

**Status:** approved by the owner, 2026-12-08 ("plan and execute a single build"), with the answers in §9
**Milestone:** M5 (`docs/IMPLEMENTATION_ROADMAP.md`)
**Branch:** `m5-spec` (spec), then `m5-camera` (one build, owner)
**Implements:** F25–F28, F29b (F29 PDF dropped by the owner) · AD-21 (engine slot), AD-22 (capture flow), AD-23 (model delivery), AD-27, AD-28 (contract), AD-31 (three photos), AD-32 (no added warning), AD-35, AD-36 (face-hidden photos), AD-39, AD-42, AD-43 · SEC-70, SEC-100…107 · T-BM-01, 03, 04, 05, 06, 07, 07b, 07c, 08, 10 · inventory §6 camera items and §7 "Measure choice: camera"

## Goal (one sentence)

A client (or a tailor, for a client standing in front of them) takes three photos with the phone; each photo is checked and, if unusable, rejected with the reason so it can be retaken; the phone then works out a set of measurements and saves it like any other set.

---

## 1. Screens and flows

### 1.1 Where the camera starts

- **Client:** the "Live measurement" tile on the Measurements tab (today "Coming soon", M4 Q8).
- **Tailor:** "Camera" in the Measure choice of a client file, for walk-ins and in-app clients standing in front of them (owner, Q7).
- **Under 18:** the camera is not offered for a walk-in marked "Under 18" (M4 Q10); the tailor measures by tape or upload, as today. The camera intro says the camera works only for people 18 and older for now (owner). Sign-up is unchanged (owner: do not change it).

### 1.2 Camera intro (inventory §6)

Prototype: "Three photos, one minute", checklist (fitted clothes, two metres of space, phone at waist height), height 100–230 cm required, voice guide toggle with language, enter-by-hand fallback. Kept, with:

- **Height kind:** "Measured with a tape" / "My usual height" (contract `measured` / `stated`).
- **Weight (optional, kg)** with its kind ("Weighed on a scale" / "My usual weight"). Range 20–250.
- **Sex** comes from the set kind (women's / men's), as today. **No age question** (owner: Body M does not use age).
- "The camera works only for people 18 and older for now."
- **Keep my photos** (AD-36): a separate tick, off unless ticked: "Keep my photos, with my face hidden, to improve measurements." On the tailor's phone it is the client's choice, read to them.
- **First use:** the camera files download once (size shown, "use Wi-Fi if you can", progress). After that the camera works offline (T-BM-08).
- **Which camera:** the front (selfie) camera when a client measures themselves, as in the prototype; the back camera when a tailor measures someone.

### 1.3 Live camera (inventory §6)

Prototype: close, three-step indicator, voice on/off, outline guide, countdown, spoken and written instructions, loading text, camera-problem messages with "open in its own tab" and enter-by-hand. Kept, with:

- **Views:** front, side, back (AD-31), in the **BodyM pose** (front: arms a little away from the body, feet apart; side: arms hanging by the sides, feet together; back: as front).
- **Automatic shutter** as in the prototype: the live check (§1.4, first group) must pass and the person holds still, then "3, 2, 1".
- **Level bar** (owner, Q3): green when the phone is upright, amber when it leans more than 5°. It never blocks. The angles at the shutter are kept with the result. On phones without the sensor, or when the person refuses the iPhone motion permission, there is no bar and the angle is recorded as unknown.
- **Photos stay in memory only.** Nothing is written to the gallery, IndexedDB or cache (SEC-101).

### 1.4 Photo checks: rejected with the reason (owner, Q2)

Every photo is checked; an unusable one is rejected with a plain reason and retaken. No value is made up.

**Before the shutter (live, spoken and written, as in the prototype):** step into the picture; feet in the picture; head in the picture; come closer; move to the middle; face the phone / turn your back / turn to your side; arms a little away from the body; hold still; **only one person in the picture** (new).

**After the shutter (the photo is shown with the reason and "Take it again"):**

| Check | Reason shown |
|---|---|
| No body outline found | "We could not see your outline clearly. Stand in front of a plain wall, in good light." |
| Picture too dark | "The picture is too dark. Turn on a light or face a window." |
| Outline too thin or broken at the chest, waist or hips | "We could not see your outline clearly. Wear fitted clothes and stand in front of a plain wall." |
| A value from this photo far from what is possible for the height (the prototype's limits, 0.55–1.7 × typical) | "This photo gave sizes that cannot be right. Check the pose and take it again." |
| Arms not found away from the body (front, back) | "Hold your arms a little away from your body." |

The side photo's girth depths are checked the same way. When all three photos pass, the measurements are worked out.

### 1.5 Working it out

- Loading state of a few seconds.
- `estimate-v0` runs on the phone: the prototype's method (MediaPipe pose + body outline + geometry), self-hosted (no CDN, audit S-13), wrapped to return `anthro-output/1` (AD-28). Every value: `quality: rough`, `source: geometry`.
- The app checks `schema === "anthro-output/1"`; anything else is a clear error (T-BM-01).

### 1.6 Results (inventory §6)

Prototype: photo thumbnails, values with "estimated" flags, text to check against the tape, "Save as", "Save as PDF", retake. Kept, with:

- **No "Save as PDF"** (owner: dropped; no export is the only restraint for now).
- Values grouped as on the type-in form, in the viewer's unit. Each value can be corrected before saving; corrected values keep the original in the result and show "edited".
- **Quality:** while the engine is `estimate-v0`, every value is `rough`; the screen says it once at the top ("Estimate from photos: confirm at the fitting") instead of a mark on every row, so the list stays clean. Rows show "± x cm" when the result has it.
- The result's `warnings` are shown as written, to client and tailor. The app adds no warning of its own (AD-32).
- The **four contract states** are handled for engines that return them (needed for `bodym-r4`, M8): success; retake recommended (retake offered first); partial (`not_available` rows say "Not available, measure by hand"); refused (back to the failing photo with every reason). With `estimate-v0`, the photo checks (§1.4) mean only success occurs.
- **Thumbnails** only on this screen, from memory.
- **Save as** (name) → saved set with `source = camera`; it appears in the list as "Camera · [date]" and can be sent to a tailor like any other set. Saved camera sets are not edited afterwards (M4a rule).

### 1.7 Keep my photos (F29b, AD-36)

Only when the tick is on:

1. After saving, each photo is face-hidden **on the phone** with anthro-collect's method (F6 Amendment C): the MediaPipe face detector (boxes enlarged about 40%) **and** a fixed head zone from the pose points, always covered with one flat colour. No head zone found → that photo is not uploaded (SEC-107).
2. The JPEG is made fresh from the canvas (no location or camera data), at most 4 MB.
3. Upload through `POST /api/research-photos` only; the upload code accepts only the face-hiding step's output (SEC-100).
4. The Worker accepts it only for a camera set the caller saved with the tick on, one photo per view, JPEG only, and stores it in the private R2 bucket `sc-research`. A `research_photos` row records the set, view, size and faces found; no image, no name.
5. When the person's account (or the tailor's walk-in record) is deleted, the photos are deleted by the daily clean-up.

Without the tick, no request carries image data during a whole capture (T-BM-07).

### 1.9 Photos from the gallery (AD-51, owner 2026-12-10)

- On the intro, under **Start camera**: **Use photos from my gallery**, for everyone (clients and tailors measuring a client; not for walk-ins marked Under 18, as for the camera).
- Same height, weight and "Keep my photos" answers as the camera.
- One step per view (front, back, side), with a body outline and how the person should stand. **Choose photo** opens the phone's gallery or files.
- Each photo is turned upright (EXIF), scaled to at most 2560 px on its long side, and checked like a live photo: one person, the whole body, the right way round, arms away from the body, light, outline (§1.4). A failed photo shows "This photo cannot be used." with the reason, and **Choose another photo**.
- A note asks for **recent photos** ("taken in the last few weeks"). If a photo's file date is more than 90 days old, a second note says so. Neither blocks.
- Photos stay in memory only and are cleared when the screen closes (SEC-101). "Keep my photos" applies as for camera photos (owner: "do not keep them out").
- The phone's tilt is not recorded for gallery photos.

### 1.8 Deliberate differences from the prototype (D-list)

| # | Prototype | M5 | Why |
|---|---|---|---|
| D1 | MediaPipe from jsDelivr and Google storage | Served from our own address, hash-checked | AD-23, SEC-70, audit S-13 |
| D2 | Missing or impossible values replaced by a typical value, flagged "estimated" | The photo is rejected with the reason and retaken | Owner, Q2 |
| D3 | No height kind or weight | Asked (§1.2) | AD-22, AD-28 |
| D4 | Pose: prototype drawings | BodyM pose | AD-22 |
| D5 | Photos discarded | Kept face-hidden only with the tick | AD-36 |
| D6 | "Save as PDF" (saved a PDF with the set) | Removed | Owner |
| D7 | Front camera for the tailor too | Back camera when the tailor measures someone | Tailor holds the phone |

---

## 2. How it works

### 2.1 Database (migration `m5_camera`)

- `measurements` gets:
  - `result jsonb`: the `anthro-output/1` object for camera sets (null otherwise), at most 32 KB;
  - `capture jsonb`: height kind, weight kind, the phone angles per view (or unknown), at most 4 KB;
  - `keep_photos_at timestamptz`, `keep_photos_version text`: the Keep my photos agreement for this set.
- `save_camera_measurement(p_client, p_walk_in, p_label, p_height, p_weight, p_values, p_engine, p_engine_version, p_result, p_capture, p_keep_photos)`:
  - the client for themselves (both ids null), or a tailor for their client or walk-in (`is_client_of`, own walk-in);
  - refused for a minor walk-in;
  - checks height 100–230, weight 20–250 or none, `result.schema = 'anthro-output/1'` with a `measurements` object, the engine known (`estimate-v0`, `bodym-r4`), the values with `clean_values`, sizes;
  - `source = 'camera'`, `engine_id`, `engine_version` as given.
- `research_photos` (id, measurement_id → set null, owner_id → set null, walk_in_id → set null, view, key, bytes, faces, created_at). RLS on, no grants to app users. Rows with neither owner nor walk-in left are deleted with their file by the daily clean-up.
- Worker-only functions (service role): `research_photo_allowed` (a camera set the caller took, tick on, saved less than a day ago, view not yet stored), `add_research_photo`, `research_photos_to_delete`, `forget_research_photos`.

### 2.2 Camera files (AD-23, location per AD-46)

- `@mediapipe/tasks-vision` 1.3.0 (Apache-2.0) from npm. Its WebAssembly files are copied from `node_modules` before each build (`scripts/camera-files.mjs`); `pose_landmarker_lite.task` and `blaze_face_short_range.tflite` (from Google's MediaPipe model store, copied once) are kept in the repository. All four are the app's static files under `/models/estimate-v0/<version>/`.
- `src/features/camera/files.json` lists every file with SHA-256 and size and is built into the app (`node scripts/camera-files.mjs --hash` after changing a file). The app checks each file before use; one changed byte → the camera refuses to load (T-BM-06 / T-SEC-70). The checked WebAssembly is handed over from memory (CSP `connect-src` adds `blob:`).
- The files are cached by the service worker on first use (own cache `camera-files`, not precached), so the first app load stays within budget.

### 2.3 Engine slot (AD-21)

- `MeasurementEngine` as in architecture §9.1. `estimate-v0` declares `views: front, side, back`. `bodym-r4` plugs in later (M8) with front and side.
- The prototype's names map to catalogue codes in one table (`neck` → `neck_girth`, `bust` → `bust_girth` or `chest_girth`, …), tested.

### 2.4 Worker routes

- `POST /api/research-photos?m=<set>&view=<front|side|back>`: signed in; the set is a camera set the caller saved with the tick on; view not yet stored (so at most three photos per set, within a day of saving); JPEG by its first bytes; at most 4 MB. 503 until `sc-research` is bound.

---

## 3. Owner setup

1. Create the private R2 bucket `sc-research` and bind it as `RESEARCH_BUCKET` (wrangler config is in the PR).
2. Give the model team read access to `sc-research` with a separate R2 token (AD-36).

---

## 4. Acceptance criteria (testable)

- [ ] Inventory §6 camera items and the §7 camera choice are ticked or changed by a recorded decision.
- [ ] At the AD-42 sizes the new screens fit with no sideways scrolling.
- [ ] A capture works on the owner's iPhone and a tester's Android; after the first download it works in airplane mode.
- [ ] Each §1.4 check rejects a bad photo with its reason; a good photo passes.
- [ ] Results render all four contract states from fixture JSON; warnings shown as written; a wrong `schema` gives a clear error.
- [ ] Height outside 100–230, weight outside 20–250 and a minor walk-in are refused on the phone and by the database.
- [ ] A tampered camera file is refused.
- [ ] The wrapped estimator gives the prototype's numbers on recorded landmark fixtures, all `rough` (T-BM-10).
- [ ] Without "Keep my photos", no request carries image data during a full capture. With it, only face-hidden images reach `sc-research`; on fixture photos no face is visible; no head zone → not uploaded.
- [ ] A saved camera set shows in the client's list and the tailor's client file, and can be sent to a tailor.
- [ ] CI is green; RLS tests cover the new columns, functions and table (deny cases first).

## 5. Tests to write (from `TEST_STRATEGY.md`)

T-BM-01, 03, 04, 05, 06, 07, 07b, 07c, 08 (manual), 10; T-SEC-70, 100, 101, 107; database deny tests for `save_camera_measurement`, `research_photos` and the Worker-only functions; Worker route tests for `/api/research-photos`; the name-map test; photo-check tests on fixture masks; screen-size sweep.

## 6. Dependencies

- `@mediapipe/tasks-vision` (Apache-2.0): approved by the owner (Q6).

## 7. Out of scope for M5

- `bodym-r4` (M8), its cut-out model and ONNX Runtime Web.
- Save as PDF (dropped).
- Showing kept photos to anyone in the app.
- More than one person per capture.
- An age step at sign-up (owner: unchanged).

---

## 8. Questions for the owner (first draft)

Q1–Q7 are answered in §9.

---

## 9. Owner answers (2026-12-08)

- **Q1 (two parts):** one build.
- **Q2 (values the camera cannot work out):** each photo is checked and **rejected with the reason**, so the person retakes a better photo. No made-up values.
- **Q3 (level):** collect the angle; a soft bar that does not block (as in Data_Collector set 2).
- **Q4 (age range):** not asked. Body M does not use age in its calculations.
- **Q5 (Save as PDF):** dropped. An easy export could take clients away from the app's tailors.
- **Q6:** `@mediapipe/tasks-vision` approved.
- **Q7:** approved. The tailor can use the camera for a client standing in front of them.
- **Keep my photos:** a separate tick at the camera step, as in AD-36. No change to the legal drafts.
- **Keeping clients with the app's tailors:** no export is the only restraint for now. The goal of the platform is not estimates; the "estimate" wording stays only while the engine is `estimate-v0`.
- **Age:** the camera intro says it works only for people 18 and older for now; tailors measure minors by hand and save, as today. **Sign-up is not changed.**

---

## Change history

| Date | Change |
|---|---|
| 2026-12-08 | Build: camera files as static files (§2.2, AD-46); §2.1 function names and engine parameters; §2.4 limit is one photo per view per set |
| 2026-12-08 | Spec revised with all owner answers; approved for one build ("plan and execute a single build") |
| 2026-12-08 | Owner answers (§9) |
| 2026-12-08 | First draft |
