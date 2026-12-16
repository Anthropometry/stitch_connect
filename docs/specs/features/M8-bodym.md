# M8: Body M r4 engine

**Status:** owner answers recorded 2026-12-10 (§9); all questions answered
**Milestone:** M8, separate track (`docs/IMPLEMENTATION_ROADMAP.md`)
**Branch:** `m8-bodym`
**Implements:** F37–F41 · AD-21 (engine slot), AD-23, AD-27 (ONNX Runtime Web), AD-28 (`anthro-output/1`), AD-29 (non-commercial), AD-31, AD-32, AD-46 · SEC-70 · T-BM-02, 06, 09, 11
**Model project:** `Anthropometry/Anthropometry_Accademic_Model`, spec `specs/s9-on-device/spec.md` (approved 8 Dec 2026), handover `web/anthro-device/README.md` (branch `s9-device-js`), decisions D-014, D-050 to D-056

## Goal (one sentence)

The camera measures with Body M r4 on the phone: the same three photos as M5, the front and side photos go through Body M, and the result is a set of measurements with an expected error for each value, without any photo leaving the phone.

---

## 1. Owner decisions (2026-12-09)

| # | Decision (owner's words in brackets) |
| --- | --- |
| O1 | **Missing weight:** the model uses a typical weight for the height and sex, the affected values are marked, and the model's warning is shown ("Allowed the weight with a warning") |
| O2 | **Tilt:** the phone's tilt is stored with the set, as in M5, and is not sent to the model, so it never refuses a photo for tilt ("If the model does not need the tilt, we just need to store the information") |
| O3 | **Download refused:** the person cannot use the camera and enters measurements by hand ("if the person refuses the download, then they cannot use the camera feature and have to fill their measurements manually") |
| O4 | **Phone too weak to run Body M:** same as O3: the camera says it cannot run on this phone and offers entry by hand (owner accepted the recommendation) |
| O5 | **Model files** are kept in the private R2 bucket `sc-models`, never in Git ("lets create the private storage bucket for SC-models"; model project rule D-014). Uploaded 2026-12-09, checksums verified |
| O6 | **`Model/` folder** in the repository root is in `.gitignore` |

## 2. Screens and flows

### 2.1 Camera intro (changes to M5 §1.2)

- Unchanged: height and its kind, optional weight and its kind, the 18+ note, Keep my photos, voice.
- **First use on this phone:** a download step before the camera opens: "The camera needs to download about 56 MB once. Use Wi-Fi if you can." Buttons **Download** and **Enter by hand**. Enter by hand goes to the type-in form (O3).
- Download shows progress, resumes after an interruption (T-BM-09), and can be cancelled (back to the intro).
- **Phone check** before the first download: if the browser lacks WebAssembly, or the phone reports less memory than needed (`navigator.deviceMemory`, where available), the camera says "The camera can't run on this phone. Please enter your measurements by hand." with **Enter by hand** (O4). If the model fails while running (out of memory), the same message.

### 2.2 Live camera (changes to M5 §1.3)

- **Higher resolution:** the camera asks for at least 1080 × 1920 so the photo's short side reaches 1024 px, as the cut-out tool needs (model project D-054). A phone that gives less: the photo is used at its own size and the result carries the model's note.
- Poses unchanged: they already match BodyM (front arms a little away and feet apart; side arms down and feet together, turning left; the model mirrors either side).
- The back photo is still taken (AD-31) and kept with Keep my photos; Body M uses front and side.

### 2.3 Photo checks

- M5's checks stay (pose, one person, whole body, light).
- Body M then cuts out each photo and runs its own checks (head or feet cut off, too far, more than one person, arms away in the side photo, arms or legs too wide). A refused photo goes back to that view with the reason, as in M5.
- Body M's reasons come in English. Each known reason maps to an `en.ts` / `fr.ts` key; an unknown reason is shown as written.

### 2.4 Results (changes to M5 §1.6)

- **No "estimate" note** for Body M results (owner, M5: the wording stays only while the engine is estimate-v0).
- Each value shows its **expected error** (`± x cm`) when the model gives one.
- **Quality:** `measured` and `derived` shown as values; `rough` marked "rough, check with a tape"; `not_available` shown as "Not available, measure by hand" (as in M5).
- **Definition marker:** a small mark next to values whose `definition_match` is `differs` or `presumed`.
- **Flags:** `weight_assumed` → "used a typical weight" next to the value (O1); other flags as short labels.
- **Warnings** shown as returned (AD-32).
- **Retake recommended** (`retake.flag`): offer a retake first; values shown as less certain.
- Editing, Save as, and Keep my photos unchanged.

### 2.5 Licence text

None in the app (owner, 2026-12-10: "List nothing about the licence. I know about it already"). AD-29 (non-commercial operation) and the F41 flag stay.

## 3. How it works

### 3.1 Files (AD-23; location amends AD-46 for Body M, proposed AD-47)

- Files in `sc-models` under `anthro/r4/`: `bodym_r4.fp16.onnx` (22.4 MB), `segmenter.fp16.onnx` (22.1 MB), `model_config.json`, `MANIFEST.json`. The fp16 files are the ones `MANIFEST.json` names under `use`; the int8 files failed their checks (model project).
- The Worker serves them at `/models/anthro/r4/<file>`, same origin, read-only, only names in an allow-list; long cache headers.
- **Trust anchor:** the SHA-256 of `MANIFEST.json` is built into the app (like AD-46). The app checks the manifest, then each file against it, before use; one changed byte stops the camera (SEC-70, T-BM-06).
- Cached by the service worker in `camera-files` after the first download; offline after that.
- **ONNX Runtime Web** (AD-27): one pinned version, its WebAssembly copied from `node_modules` at build and served from our address (AD-46 pattern). About 11 MB. Single-threaded first (multi-threading needs page-wide isolation headers); measured in T-BM-09.

### 3.2 Pipeline (model project S9 §"What runs on the phone")

1. MediaPipe pose: guidance and shutter, as in M5.
2. Cut-out tool `segmenter.fp16.onnx`: input `image` [1, 3, H, W] RGB 0–255, photo resized to short side 1024 px; output `person` probability.
3. Photo steps (`clean`, `check`, `facing`, `toBodym`, `cropPadResize`): the model project's JavaScript, stage 1, checked byte for byte against Python.
4. 25 outline features, corrected and standardised with `geo_fit` (stage 2, model project).
5. `bodym_r4.fp16.onnx`: input `x` [1, 5, img_h, img_w] and `g` [1, 25]; output `z` [1, 14]. **Image size read from `model_config.json` → `network.img_h`, `network.img_w`** (r4: 256 × 128, 2026-12-09); never hard-coded.
6. Formulas, routing, range and order checks, output `anthro-output/1` (stage 3, model project).
7. The app reads the result with `readOutput` and `stateOf`, as in M5.

- **Inputs sent:** height and kind, sex from the set kind, weight and kind if given. **Not sent:** tilt (O2), age range (no age question, M5 owner decision; the 18+ note stays).
- Runs in a Web Worker so the screen stays responsive.

### 3.3 Engine choice

`bodym-r4` replaces `estimate-v0` as the camera's engine once §5 passes. Whether `estimate-v0` stays anywhere: §8 Q1.

**Owner decision (2026-12-10): no switch.** "a switch is not necessary. everyone should be able to access it." Body M is the camera's engine for everyone from this release, and `estimate-v0` leaves the camera (A1); its photo checks (§2.3) stay. The only off position is `BODYM_ALLOWED` (§3.5): off → the camera says it is not available and offers entry by hand. The stage D speed test (T-BM-09) still runs on the owner's phone after release, but does not hold the release back. Phone check (O4): phones that report less than 2 GB of memory are refused (`navigator.deviceMemory`; phones that do not report it are allowed). Basis: on a computer, Body M used about 330 MB after loading and peaked near 480 MB while cutting out one photo, before the page, camera and MediaPipe; 1 GB is the next value phones report below 2 GB.

### 3.4 Database

None. `save_camera_set` already accepts `bodym-r4` (migration `m5_camera`).

### 3.5 Non-commercial flag (F41, AD-29)

A configuration value `BODYM_ALLOWED` (Worker var, default on while the app is non-commercial). Off → the files route answers 404 and the camera offers entry by hand.

## 4. Delivery in stages

| Stage | What | Depends on |
| --- | --- | --- |
| B | ONNX Runtime Web, files route and checks, download step, phone check, higher resolution, cut-out tool on the phone, stage-1 photo code with its 10 test images | Spec approval |
| C | 25 features, model run, formulas and output, results screen changes, refusal mapping | The model project's stages 2 and 3 and `model_cases.json` |
| D | Speed test on a mid-range phone, switch on | Owner's phone |

Until stage D passes, the live camera keeps `estimate-v0`.

## 5. Acceptance criteria (testable)

- [ ] T-BM-02: photo code reproduces the model project's test images exactly (canvas pixel-identical; features within 1e-4 relative; final values within 0.1 cm of `model_cases.json`).
- [ ] T-BM-06: one changed byte in any file, or in the manifest → camera refuses to start.
- [ ] After the first download, measuring makes no network request (test intercepts fetch).
- [ ] Refused download and phone check → entry by hand (O3, O4).
- [ ] Missing weight → values flagged `weight_assumed` and the model's warning shown (O1).
- [ ] Tilt stored with the set, not passed to the model (O2).
- [ ] T-BM-09: time per measurement on a mid-range Android reported; target ≤ 10 s; download resumes; no tab crash.
- ~~T-BM-11: accuracy on pilot people~~ dropped by the owner (A6).
- [ ] `BODYM_ALLOWED` off → no model files served.
- [ ] Typecheck, lint, all tests, DB tests and build pass; 375 px and 320 px layouts checked.

## 6. Dependencies

- **New:** `onnxruntime-web` (pinned), under AD-27 (approved). No other.
- **Copied code:** the model project's `anthro-device` module (approved, §9 A3).

## 7. Out of scope

- The model project's `server` backend (photos leave the phone; not online). Unless the owner decides otherwise (§8 Q2).
- Training or calibrating the model on Stitch Connect data (AD-29, ethics).
- Commercial use of `bodym-r4`.

## 8. Questions for the owner

1. **estimate-v0 after the switch:** O3 and O4 send people to entry by hand, so `estimate-v0` is no longer a fallback. Remove it from the camera once Body M is on, or keep it for something else? (The roadmap says "kept as a fallback"; your answer updates it.)
2. **Server backend while the model project finishes stages 2 and 3:** skip it (recommended: it sends photos off the phone and is not online), or use it for testing?
3. **permission** to copy `anthro-device` into Stitch Connect's public repository (his code is "all rights reserved").
4. **About screen wording** for the licence and attribution (draft in §2.5), and whether anyone is credited.
5. **Warnings in French:** Body M's warnings are English sentences, shown as returned (AD-32). Ask the model project for French versions, or show them in English?
6. **Pilot people** for T-BM-11: who, and does the data stay with the model project (TEST_STRATEGY: owner's machine or the model project only)?
7. **Proposed AD-47:** Body M files in R2 `sc-models`, served by the Worker, manifest checksum built into the app (amends AD-46 for Body M only). Approve?

## 9. Owner answers (2026-12-10)

| # | Answer |
| --- | --- |
| A1 | `estimate-v0` is removed from the camera once Body M is switched on ("Yes") |
| A2 | No server backend ("yes", skip it) |
| A3 | Copying the model project's `anthro-device` code into this repository is approved ("The model team has approved the copying") |
| A4 | No licence text and no About screen (§2.5). No person named |
| A5 | Warnings: the app writes its own English and French text for each known model warning, same meaning; an unknown warning is shown as returned ("Can we create the english warnings from this side?"). Amends AD-32 (AD-48, approved: "Use our own english and french") |
| A6 | Accuracy check on pilot people (T-BM-11) dropped: "You can drop the M8 accuracy thing." |
| A7 | Model files stay in `sc-models`: AD-47 approved ("Yes keep the files in SC-models") |

## 10. Photo checks fixed (owner test photos, 2026-12-11)

Owner: "I want us to try and fix the upload image one and the the live camera. Yes I apporve the fixes".

1. **Before Body M, a photo is checked only for light** (and the pose rules below). The old outline check left from estimate-v0 is no longer used: its sizes were never kept (A1), and the pose tool's outline came back empty on the GPU path, so clear photos were refused with "We could not see your outline clearly". Body M checks the outline itself (head or feet touching the edge, body too small, arms in the side photo) with its own reasons. The pose tool no longer makes an outline.
2. **Pose rules:** the head is refused only when its top really reaches the edge (it was: nose in the top 8%); feet count as in view from an ankle score of 0.3 (was 0.5).
3. **Gallery photos only:** the facing direction and the arms gap are not checked (mirror and front-camera photos swap left and right), and the person may be smaller (35% of the height) and further from the centre (15–85%).
4. **Live voice:** a problem is said only once it has lasted 0.7 s, and a correction still being spoken stops once it is fixed. The head instruction now says to leave space above the head.
5. **Answers kept** (owner: "the number of heights and weights and those preferences should be held"): the camera's first-screen answers (height and how it was taken, weight and how it was taken, voice, keep photos) are kept in this browser tab, one draft per signed-in person and per person measured. They come back when the person returns to the camera or reloads, and a new by-hand set starts with that height (it can be changed). Kept in `sessionStorage` only: gone when the tab closes, removed once a set is saved, and all removed at sign-out. Never sent.

## 11. Photo upload only, live camera on hold (approved 2026-12-11)

Owner: "Approve, build it" (with drawn example pictures, Q1).

Owner (2026-12-11): "I am thiningk nw of putting th live camera on hold, and work on the upload images part as the way forwar"; "Yes hide the live camera, not delete it."; "for front, the what of how the image of frin tal upload suould e on the scren, and when the side and back time for upload comentthen the need to upload for those kind of psoture should shoe too"; "I think aa progress bar should be shown on the screen for processing"; "Let us still ask for the nack photo".

### 11.1 Decisions

| # | Decision | Status |
| --- | --- | --- |
| U1 | The live camera is hidden, not deleted. Its code and tests stay; one setting in the code (`LIVE_CAMERA = false`, `src/features/camera/mode.ts`) turns it back on (AD-54) | Owner, 2026-12-11 |
| U2 | Measuring from photos means uploading three photos: front, side, back | Owner, 2026-12-11 |
| U3 | Each upload step shows an example picture of the pose wanted for that photo | Owner, 2026-12-11 |
| U4 | A progress bar shows while the photos are processed | Owner, 2026-12-11 |
| U5 | The back photo is still asked for. Body M measures from the front and side photos only; the back photo is kept with the set only when "keep my photos" is on | Owner, 2026-12-11 |
| U6 | The pose tool (MediaPipe, about 21 MB) stays for uploads: it checks each photo as soon as it is chosen, and finds the face to hide when photos are kept | Owner, 2026-12-11: "Keep it" |

### 11.2 Screens

1. **First screen:** height, weight and "keep my photos" stay. The "Start camera" button and the voice option are hidden. One main button: "Choose photos". "Measure by hand" stays.
2. **Download (first time only):** one progress bar for everything the phone needs (Body M and the pose tool), with megabytes done and total, before the first photo is chosen. Later visits skip it.
3. **One step per photo, in order: front, side, back.** Each step shows:
   - the step chips (front, side, back) with a tick on the ones done;
   - a large example picture of the pose for that photo:
     - **front:** facing the camera, arms held a little away from the body, feet apart about hip width, whole body from head to feet;
     - **side:** one shoulder to the camera, arms hanging by the sides, feet together, whole body;
     - **back:** back to the camera, arms a little away from the body, feet apart about hip width, whole body;
   - one short line of text under the picture (the current `pick.how.*` text, shortened);
   - the button "Choose the front photo" (or side, back).
4. **After a photo is chosen:** "Checking the photo…" with a small spinner while the pose tool looks at it (a second or two). If accepted, the chosen photo is shown small next to the example with a tick, then the next step opens. If refused, the reason shows under the example and the button becomes "Choose another photo".
5. **Processing:** after the back photo, a screen with a progress bar and the current stage:
   1. Preparing the photos
   2. Reading the front photo
   3. Reading the side photo
   4. Working out the sizes

   Body M does not report its own progress, so the bar moves by stage and by the usual time each stage takes. It stops short of the end until the sizes are ready, and never shows "done" early. The copied model code is not changed for this.
6. **Refused by Body M:** back to the step of the photo it refused, with its reasons (as today).

### 11.3 Example pictures

Drawn outline figures (SVG) in the app's colours, one per view, made by me. They can be swapped later for real photos supplied by the owner (Q1). No person is shown in them.

### 11.2a Refused photo and discarding (owner, 2026-12-16)

Owner: "When the small model check the image, the error is show as a small red text. I want the thing to comme as a pop, up"; "On the save measurements page, a person should be able to discard measurment and move on without saving it."

1. A photo refused by the photo check opens a pop-up instead of a line of small red text. It holds the reason in its own box, the example picture and text for that photo ("A photo that works"), **Choose another photo** and **Enter measurements by hand**. Tapping outside closes it.
2. The results screen has **Discard** beside Save and Measure again. It asks first ("Discard these measurements?", **Discard** or **Keep them**). Discarding saves nothing, clears the kept answers of this measuring, and returns to the person's home screen. The measuring monitor (M10) has already counted the attempt; discarding sends nothing more.

3. A new set's name starts as how it was taken and the date: "Photos, 16 Dec 2026" (camera), "Typed, 16 Dec 2026" (typed by the person), "Tape, 16 Dec 2026" (typed by a tailor for a client). It can still be changed before saving. Uploaded files keep the file's name. Owner: "evey new measurment is saved as my meanusre and after 2 mesurements, there were 2 my mesuremnts"; "Yes, do both".
4. When there are two or more sets, the newest carries a **Latest** mark, in the person's own list and in a tailor's client file. Older sets are kept, not replaced.

### 11.4 Not changed

Body M, its checks and its results; the light check and the pose rules from §10; what is saved and where; the by-hand form; the photo clearing rules (SEC-101).

### 11.5 Acceptance criteria

1. With `LIVE_CAMERA = false`, no screen offers the live camera; with `true`, the camera works as before (existing tests pass).
2. Each upload step shows the example picture and text for its own view (test per view, EN and FR).
3. The owner's three test photos are accepted and measured, end to end, in the running app.
4. The processing screen shows a progress bar and the stage text, and moves to the results when Body M answers.
5. A refused photo returns to its own step with the reason.
6. The first-time download shows one bar with megabytes; a second visit does not download again.
7. Typecheck, lint, all tests, DB tests and build pass.

### 11.6 Questions for the owner

- **Q1:** answered: drawn example pictures (owner, "Approve, build it"); real photos can replace them later.
- **Q2:** answered: keep the pose tool (U6).

## Change history

| Date | Change |
| --- | --- |
| 2026-12-09 | First draft with owner decisions O1–O6 and seven questions |
| 2026-12-10 | A6: pilot accuracy check dropped; AD-48 approved |
| 2026-12-10 | Owner answers A1–A7: estimate-v0 removed after switch-on, no server backend, copying approved, no licence text, own EN/FR warning text, AD-47 approved |
| 2026-12-10 | Stages B–C built: model code copied (705cc25) with its tests in vitest, real r4 check within 0.1 cm (local), files route, trust anchor, resumable download, phone check, Web Worker, results and EN/FR text |
| 2026-12-10 | Owner: no switch, Body M for everyone; estimate-v0 removed from the camera (§3.3) |
| 2026-12-11 | §10.5: camera answers kept in the tab and the height passed to the by-hand form |
| 2026-12-11 | §10: photo checks fixed after the owner's test photos were refused (outline check removed, pose rules relaxed, voice steadied) |
| 2026-12-11 | §11 draft: photo upload only, live camera on hold (owner decisions U1–U6; Q1 open) |
| 2026-12-11 | §11 approved and built: upload steps with drawn examples, one download bar, measuring bar with stages, live camera hidden (AD-54) |
| 2026-12-16 | §11.2a: a refused photo opens a pop-up; Discard on the results screen (owner) |
| 2026-12-16 | §11.2a items 3–4: dated default set names; Latest mark on the newest set (owner) |
