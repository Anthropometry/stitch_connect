# M7: Device layouts

**Status:** approved by the owner, 2026-12-10 (AD-52). Extends AD-42.

## 1. Why

Laptop feedback: the app "did not seem like an app but like clicking pages". The owner asked to "detect the device and let the experience be tailored to the device, from a phone of different screen sizes to a tablet (iOS or Android) and a laptop or desktop display".

## 2. How the device is told

By the **screen width**, not the brand (`src/lib/useScreen.ts`; the same numbers in `src/styles/index.css`, "Device layouts"). A tablet turned sideways, a foldable or a small laptop window gets the layout that fits its width.

| Screen | Width | Navigation | Content |
|---|---|---|---|
| Phone | under 768 px | Bottom tab bar (prototype, unchanged) | One column |
| Tablet | 768–1199 px | Side rail on the left: icon over label, current tab shaded | Wider pages (lists up to 860 px); from 1024 px, tailor cards and client cards in two columns |
| Computer | 1200 px and up | Side menu: logo and "Stitch Connect", icon and label in a row, unread badge, current tab shaded | Wide pages up to 1160 px (Find a tailor, workshop, clients); forms stay a readable width; piece grid in four columns, tailor cards in two (three from 1600 px) |

## 3. Messages on a computer

The conversation list on the left (380 px) and the open chat on the right, like a desktop messaging app. With no chat open, the right side says "Choose a conversation on the left to read it here." The open conversation is shaded in the list. Phones and tablets keep one screen at a time.

## 4. Mouse and keyboard

- With a mouse or trackpad (not touch), cards and rows show a border and soft shadow on hover, pieces lift slightly, buttons brighten.
- Keyboard focus shows a gold outline everywhere.
- The menu is a labelled navigation ("Main menu") and marks the current tab for screen readers.

## 5. Not changed

Sheets (dialogs from 768 px), the welcome screen and the camera keep their AD-42 layouts. Phones look exactly as before.

## 6. Checks

- [x] 375 px (phone): unchanged, bottom tab bar; workshop names no longer cut by the NEW / SAMPLE tags.
- [x] 820 px (tablet): one column; 1400 px (computer): two columns on Find a tailor.
- [ ] Signed-in screens at 375, 820, 1024 and 1400 px with a sample account (side rail, side menu, Messages list beside chat): needs the owner to sign in.

## 7. Owner feedback (2026-12-10, after release)

| Owner said | Change |
|---|---|
| "The entire desktop screen was not fixed" and "on that laptop the colour is so dull" | The old prototype stylesheet also had an `.app-shell` rule (220 px left padding, greyer background) that shifted the whole computer layout; the frame is now `.sf-shell`. Menu text darker, menu background lighter, current tab solid with white text. Measurements and Profile use a wider page (1000 px on computers); Measurements shows its three ways in one row and saved sets in two columns |
| "i do not want signout on the cover, more like under it like at the othr end of where ad phoyto is" | Tailor profile: Sign out moved off the cover to the far end of the "Add a photo" row; only the cover button stays on the cover |
