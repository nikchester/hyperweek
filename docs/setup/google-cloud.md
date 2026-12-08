# Google Cloud setup (#3)

Creates the OAuth client used for Google sign-in and Drive `appDataFolder` access. Done once by the owner of the Google account; forks repeat it with their own account and origin.

Values for this deployment:

| Setting | Value |
|---|---|
| Project name | `hyperweek` |
| App name | `Hyperweek` |
| Audience | External |
| Home page | `https://hyperweek.nikchester.ru` |
| Authorised domain | `nikchester.ru` |
| Scope | `https://www.googleapis.com/auth/drive.appdata` (only this one) |
| Client type | Web application |
| Authorised JavaScript origin | `https://hyperweek.nikchester.ru` |
| Authorised redirect URI | `https://hyperweek.nikchester.ru/spikes/auth.html` |

## Steps

1. Open <https://console.cloud.google.com/projectcreate>, project name `hyperweek`, location "No organization" → **Create**. Make sure the new project is selected in the top bar for all following steps.
2. Open <https://console.cloud.google.com/apis/library/drive.googleapis.com> → **Enable**.
3. Open <https://console.cloud.google.com/auth/overview> → **Get started**:
   - App name `Hyperweek`, user support email — your address;
   - Audience — **External**;
   - Contact information — your address → agree to the policy → **Create**.
4. **Branding** (<https://console.cloud.google.com/auth/branding>):
   - Application home page `https://hyperweek.nikchester.ru`;
   - Authorised domains → **Add domain** → `nikchester.ru`;
   - **Do not upload a logo**: a logo requires brand verification;
   - Privacy policy: leave empty if the form allows it. If it is required, stop and tell the team — a `/privacy` page will be published first;
   - **Save**.
5. **Data access** (<https://console.cloud.google.com/auth/scopes>) → **Add or remove scopes** → in "Manually add scopes" paste `https://www.googleapis.com/auth/drive.appdata` → **Add to table** → **Update** → **Save**. It must appear under "Your non-sensitive scopes". Add no other scopes.
6. **Audience** (<https://console.cloud.google.com/auth/audience>) → **Publish app** → **Confirm**. Status must read **In production**. (In "Testing" refresh tokens expire after 7 days, which breaks the day-8 check.) If Google asks for verification before publishing, stop and tell the team.
7. **Clients** (<https://console.cloud.google.com/auth/clients>) → **Create client**:
   - Application type **Web application**, name `Hyperweek web`;
   - Authorised JavaScript origins → `https://hyperweek.nikchester.ru`;
   - Authorised redirect URIs → `https://hyperweek.nikchester.ru/spikes/auth.html`;
   - **Create**.
8. The dialog shows the **Client ID** and **Client secret**. The secret is shown only once:
   - Client ID (ends with `.apps.googleusercontent.com`) is public — send it to the team. It is stored as the GitHub Actions variable `VITE_GOOGLE_CLIENT_ID`.
   - Client secret is private — save it in your password manager. Do not paste it into chats, Paperclip, GitHub issues or commits. It is entered only in Cloudflare (see [cloudflare.md](cloudflare.md), step 5).

## Notes

- `drive.appdata` is a non-sensitive scope: the app can only see files it created in the hidden app folder, not the user's Drive.
- Brand verification (home page and privacy policy on a verified domain) is needed before public launch (#42), not for Stage 0.
- Secret rotation: Clients → `Hyperweek web` → **Add secret**, update the Worker secret, then disable the old secret.
