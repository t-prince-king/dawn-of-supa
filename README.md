# Supabase Starter Pack

Create a new project with Supabase enabled

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/bafe66d9-0976-4c62-8b1d-d9f46d0b7a1c)

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Google sign-in setup

The sign-in page uses Supabase Auth's Google OAuth provider. To enable it:

1. In Google Cloud Console, create an OAuth 2.0 Client ID for a Web application.
2. Add `https://<your-supabase-project-ref>.supabase.co/auth/v1/callback` as an
   authorized redirect URI in Google Cloud Console.
3. In Supabase, open **Authentication → Providers → Google**, enable the
   provider, and enter the Google client ID and client secret.
4. In Supabase **Authentication → URL Configuration**, add your app URLs (for
   example `http://localhost:5173/auth` and `https://<your-app-domain>/auth`)
   to the allowed redirect URLs.

The app returns to `/auth` after Google authentication, then records the
user's current terms acceptance before continuing.
