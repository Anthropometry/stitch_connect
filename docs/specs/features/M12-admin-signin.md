# M12: Separate sign-in for the admin

**Status:** approved by the owner on 2026-12-16 ("Approve and build"). The owner asked for it on 2026-12-16 ("if asked to login as admin and i choose client before goiung there. that seems unot well built"; "yes write it"). Decision AD-59 (approved).
**Branch:** `admin-signin`

## Goal (one sentence)

The admin reaches the admin pages from their own sign-in screen, without being asked "client or tailor?".

## 1. What stays the same

- Admin is still a permission, not a role: a row in `public.admins`, added only by the database owner (M6). No screen in the app makes anyone an admin.
- Every admin action is still checked again on the server with `is_admin()` and logged. The new screen changes how the admin gets in, not what protects the data.
- The normal sign-in and sign-up (`/sign-in`, `/join`) stay as they are, with the client or tailor choice. They get no admin link.
- An admin who signs in the normal way can still open Admin from Profile.

## 2. The admin sign-in screen

| Who opens `/admin` | What they see |
| --- | --- |
| Signed out | "Admin sign-in": a title, one line ("For Stitch Connect administrators only."), and **Continue with Google**. No client or tailor choice, no sign-up, no PIN. |
| Signed in, admin | The admin pages, as today. |
| Signed in, not admin | "This account has no admin access." and a button back to Home. Today this sends them to Profile without a word. |

- Google only, because the admin account is a Google account. The phone + PIN and email-code ways stay on the normal sign-in screen.
- Google always shows its account chooser (as on the normal screen), so the admin picks the right account.
- After Google, the app returns to `/admin`, not to Home. The page to return to is kept for this sign-in only (in `sessionStorage`), and only the fixed value `/admin` is accepted, so no other address can be slipped in.
- If the Google account has no Stitch Connect profile or is not an admin, the screen says "This account has no admin access.", signs it out, and offers to try another account. It never shows the "Finish your account" form, so nobody creates an account from this screen.
- Nothing links to `/admin` for people who are signed out. The address is not a secret; the protection is the server check in §1.

## 3. Words (English and French in `en.ts` and `fr.ts`)

- `adminSignin.title`: "Admin sign-in" / "Connexion administrateur"
- `adminSignin.lead`: "For Stitch Connect administrators only." / "Réservé aux administrateurs de Stitch Connect."
- `adminSignin.denied`: "This account has no admin access." / "Ce compte n'a pas d'accès administrateur."
- `adminSignin.other`: "Use another account" / "Utiliser un autre compte"
- `adminSignin.home`: "Go to Home" / "Aller à l'accueil" (the button for a signed-in non-admin)

## 4. Out of scope

- A separate admin-only kind of account. The admin account keeps its client profile, unused, because every account is a client or a tailor.
- Stronger sign-in for admins (for example a second factor). Google's own 2-Step Verification on the admin's Gmail covers this for now.

## 5. Tests

1. Signed out, `/admin` shows the admin sign-in screen with Google only and no client or tailor choice.
2. Continue with Google asks for the account chooser and keeps `/admin` as the page to return to.
3. After the callback, an admin lands on `/admin`.
4. After the callback, a non-admin, or an account with no profile, sees "no admin access", is signed out, and never sees "Finish your account".
5. Signed in as a non-admin, `/admin` shows "no admin access" instead of jumping to Profile.
6. A return page other than `/admin` in `sessionStorage` is ignored (the app goes to Home).
7. The normal sign-in and sign-up screens are unchanged (existing tests pass).
