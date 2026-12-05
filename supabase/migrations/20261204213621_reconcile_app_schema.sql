-- Reconcile the current application schema on the Supabase project configured
-- in supabase/config.toml. Safe to run more than once; existing rows are kept.
BEGIN;

DO $$
BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin', 'user');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name text,
  email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  photo_url text NOT NULL,
  category text NOT NULL,
  description text,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  status text NOT NULL DEFAULT 'available',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  pending_until timestamptz,
  is_free boolean NOT NULL DEFAULT true,
  price numeric(10, 2)
);

CREATE TABLE IF NOT EXISTS public.premium_interest (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  interested boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.terms_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tos_version text NOT NULL,
  privacy_version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, tos_version, privacy_version)
);

-- Add fields introduced after the initial listings migration.
ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS pending_until timestamptz,
  ADD COLUMN IF NOT EXISTS is_free boolean,
  ADD COLUMN IF NOT EXISTS price numeric(10, 2);

UPDATE public.listings
SET expires_at = COALESCE(expires_at, created_at + interval '7 days', now() + interval '7 days'),
    is_free = COALESCE(is_free, true),
    status = CASE
      WHEN status IN ('available', 'pending', 'taken') THEN status
      ELSE 'available'
    END;

ALTER TABLE public.listings
  ALTER COLUMN expires_at SET DEFAULT (now() + interval '7 days'),
  ALTER COLUMN expires_at SET NOT NULL,
  ALTER COLUMN is_free SET DEFAULT true,
  ALTER COLUMN is_free SET NOT NULL,
  ALTER COLUMN status SET DEFAULT 'available',
  ALTER COLUMN status SET NOT NULL;

ALTER TABLE public.listings
  DROP CONSTRAINT IF EXISTS listings_status_check,
  ADD CONSTRAINT listings_status_check
    CHECK (status IN ('available', 'pending', 'taken'));

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.listings
    WHERE NOT is_free AND (price IS NULL OR price <= 0)
  ) THEN
    RAISE EXCEPTION
      'Cannot apply listings_price_required_when_for_sale: set a positive price for each non-free listing first.';
  END IF;
END
$$;

ALTER TABLE public.listings
  DROP CONSTRAINT IF EXISTS listings_price_required_when_for_sale,
  ADD CONSTRAINT listings_price_required_when_for_sale
    CHECK (is_free OR (price IS NOT NULL AND price > 0));

CREATE INDEX IF NOT EXISTS listings_available_idx
  ON public.listings (status, expires_at DESC);
CREATE INDEX IF NOT EXISTS listings_user_created_idx
  ON public.listings (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (id, name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.email
  )
  ON CONFLICT (id) DO NOTHING;

  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin') THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

DROP TRIGGER IF EXISTS update_profiles_updated_at ON public.profiles;
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_listings_updated_at ON public.listings;
CREATE TRIGGER update_listings_updated_at
  BEFORE UPDATE ON public.listings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.profiles (id, name, email)
SELECT
  u.id,
  COALESCE(u.raw_user_meta_data->>'name', split_part(u.email, '@', 1)),
  u.email
FROM auth.users AS u
ON CONFLICT (id) DO NOTHING;

-- Preserve the app's first-user-is-admin behavior for projects whose users
-- existed before these tables or triggers were installed.
INSERT INTO public.user_roles (user_id, role)
SELECT u.id, 'admin'::public.app_role
FROM auth.users AS u
WHERE NOT EXISTS (
  SELECT 1 FROM public.user_roles WHERE role = 'admin'
)
ORDER BY u.created_at
LIMIT 1
ON CONFLICT (user_id, role) DO NOTHING;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.premium_interest ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.terms_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
GRANT SELECT ON public.listings TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.listings TO authenticated;
GRANT ALL ON public.listings TO service_role;
GRANT INSERT ON public.premium_interest TO anon;
GRANT SELECT, INSERT ON public.premium_interest TO authenticated;
GRANT ALL ON public.premium_interest TO service_role;
GRANT SELECT, INSERT ON public.terms_acceptances TO authenticated;
GRANT ALL ON public.terms_acceptances TO service_role;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

DROP POLICY IF EXISTS "Users can read their own roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can read all roles" ON public.user_roles;
CREATE POLICY "Users can read their own roles" ON public.user_roles
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Admins can read all roles" ON public.user_roles
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
CREATE POLICY "Users can view their own profile" ON public.profiles
  FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "Users can update their own profile" ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY "Admins can view all profiles" ON public.profiles
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Anyone can view available listings" ON public.listings;
DROP POLICY IF EXISTS "Anyone can view listings still up for grabs" ON public.listings;
DROP POLICY IF EXISTS "Signed-in users can create listings" ON public.listings;
DROP POLICY IF EXISTS "Owners can update their listings" ON public.listings;
DROP POLICY IF EXISTS "Owners and admins can delete listings" ON public.listings;
CREATE POLICY "Anyone can view listings still up for grabs" ON public.listings
  FOR SELECT TO anon, authenticated
  USING (
    (status <> 'taken' AND expires_at > now())
    OR auth.uid() = user_id
  );
CREATE POLICY "Signed-in users can create listings" ON public.listings
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Owners can update their listings" ON public.listings
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Owners and admins can delete listings" ON public.listings
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Anyone can answer the premium question" ON public.premium_interest;
DROP POLICY IF EXISTS "Admins can view premium interest" ON public.premium_interest;
CREATE POLICY "Anyone can answer the premium question" ON public.premium_interest
  FOR INSERT TO anon, authenticated
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());
CREATE POLICY "Admins can view premium interest" ON public.premium_interest
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Users can read their own terms acceptance" ON public.terms_acceptances;
DROP POLICY IF EXISTS "Users can record their own terms acceptance" ON public.terms_acceptances;
CREATE POLICY "Users can read their own terms acceptance" ON public.terms_acceptances
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can record their own terms acceptance" ON public.terms_acceptances
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

INSERT INTO storage.buckets (id, name, public)
VALUES ('listing-photos', 'listing-photos', false)
ON CONFLICT (id) DO UPDATE SET public = false;

GRANT SELECT ON storage.objects TO anon, authenticated;
GRANT INSERT, DELETE ON storage.objects TO authenticated;
GRANT ALL ON storage.objects TO service_role;

DROP POLICY IF EXISTS "Anyone can view listing photos" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can view photos of visible listings" ON storage.objects;
DROP POLICY IF EXISTS "Signed-in users can upload listing photos" ON storage.objects;
DROP POLICY IF EXISTS "Owners and admins can delete listing photos" ON storage.objects;
CREATE POLICY "Anyone can view photos of visible listings" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'listing-photos'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR EXISTS (
        SELECT 1
        FROM public.listings AS l
        WHERE l.photo_url = storage.objects.name
          AND (
            (l.status <> 'taken' AND l.expires_at > now())
            OR l.user_id = auth.uid()
          )
      )
    )
  );
CREATE POLICY "Signed-in users can upload listing photos" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'listing-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
CREATE POLICY "Owners and admins can delete listing photos" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'listing-photos'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.has_role(auth.uid(), 'admin')
    )
  );

COMMIT;
