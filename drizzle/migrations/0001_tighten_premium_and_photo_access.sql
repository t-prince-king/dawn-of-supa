DROP POLICY "Anyone can answer the premium question" ON public.premium_interest;
CREATE POLICY "Anyone can answer the premium question" ON public.premium_interest
FOR INSERT TO anon, authenticated
WITH CHECK (user_id IS NULL OR user_id = auth.uid());

DROP POLICY "Anyone can view listing photos" ON storage.objects;
CREATE POLICY "Anyone can view photos of visible listings" ON storage.objects
FOR SELECT TO anon, authenticated
USING (
  bucket_id = 'listing-photos' AND (
    (storage.foldername(name))[1] = (auth.uid())::text
    OR EXISTS (SELECT 1 FROM public.listings l WHERE l.photo_url = storage.objects.name)
  )
);