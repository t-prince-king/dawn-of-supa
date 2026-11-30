// Item details: big photo, description and a Get Directions button.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, Navigation, Clock, Share2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getCategoryIcon } from "@/lib/categories";
import {
  formatPrice,
  formatTimeLeft,
  getListing,
  getListingState,
  getPhotoUrl,
  getPhotoUrls,
  holdListingForPickup,
  markListingTaken,
  PICKUP_HOLD_MINUTES,
  type Listing,
} from "@/lib/listings";
import { Header } from "@/components/Header";
import { ImageViewer } from "@/components/ImageViewer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getSharePreview } from "@/lib/share-preview.functions";

const SITE_URL = "https://dawn-of-supa.lovable.app";

export const Route = createFileRoute("/item/$id")({
  // Runs on the server, so link previews (Facebook, WhatsApp…) see the real photo.
  loader: async ({ params }) => {
    try {
      return await getSharePreview({ data: { id: params.id } });
    } catch {
      return null;
    }
  },
  head: ({ params, loaderData }) => {
    const pageUrl = `${SITE_URL}/item/${params.id}`;
    const title = loaderData?.title ?? "Item details — Scrap Request";
    const description =
      loaderData?.description ??
      "See the photo, description and approximate location of a free item on Scrap Request.";
    const image = loaderData?.image ?? `${SITE_URL}/icons/icon-512.png`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "article" },
        { property: "og:url", content: pageUrl },
        { property: "og:site_name", content: "Scrap Request" },
        { property: "og:image", content: image },
        { name: "twitter:card", content: loaderData?.image ? "summary_large_image" : "summary" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: image },
      ],
      links: [{ rel: "canonical", href: pageUrl }],
    };
  },
  errorComponent: () => <p className="p-8 text-center text-sm">This item didn't load.</p>,
  notFoundComponent: () => <p className="p-8 text-center text-sm">Item not found.</p>,
  component: ItemPage,
});

function ItemPage() {
  const { id } = Route.useParams();
  const [listing, setListing] = useState<Listing | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);

  // Loads this one item plus its photo link.
  useEffect(() => {
    async function load() {
      // The listing and the sign-in check don't depend on each other.
      const [found, { data }] = await Promise.all([
        getListing(id),
        supabase.auth.getSession(),
      ]);
      setListing(found);
      setUserId(data.session?.user.id ?? null);
      if (found) {
        const urls = await getPhotoUrls([found.photo_url]);
        setPhotoUrl(urls[found.photo_url]);
      }
      setLoading(false);
    }
    load();
  }, [id]);

  // Poster closes their own listing.
  async function markTaken() {
    if (!listing || busy) return;
    setBusy(true);
    try {
      await markListingTaken(listing.id);
      setListing({ ...listing, status: "taken", pending_until: null });
      toast.success("Marked as taken.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update it.");
    }
    setBusy(false);
  }

  // Someone says they're on their way — short hold only.
  async function holdPickup() {
    if (!listing || busy) return;
    setBusy(true);
    try {
      await holdListingForPickup(listing.id);
      const until = new Date(Date.now() + PICKUP_HOLD_MINUTES * 60 * 1000).toISOString();
      setListing({ ...listing, status: "pending", pending_until: until });
      toast.success(`Held for ${PICKUP_HOLD_MINUTES} minutes.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not hold it.");
    }
    setBusy(false);
  }

  // Opens the phone's or computer's own maps app with directions to the pin.
  function openDirections() {
    if (!listing) return;
    const destination = `${listing.latitude},${listing.longitude}`;
    const isApple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
    const url = isApple
      ? `https://maps.apple.com/?daddr=${destination}&dirflg=d`
      : `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  // Shares this listing's link using the phone's share sheet, or copies it.
  async function shareListing() {
    if (!listing) return;
    const url = `${window.location.origin}/item/${listing.id}`;
    const title = `${listing.category} on Scrap Request`;
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title, text: title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.success("Link copied.");
    } catch {
      // Someone cancelling the share sheet is not an error worth showing.
    }
  }

  const CategoryIcon = getCategoryIcon(listing?.category ?? "Other");
  const state = listing ? getListingState(listing) : null;
  const isOwner = Boolean(listing && userId && listing.user_id === userId);


  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="mx-auto max-w-md px-4 py-6">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/find">
            <ArrowLeft className="h-4 w-4" />
            Back to items
          </Link>
        </Button>

        {loading && <p className="mt-8 text-center text-sm text-muted-foreground">Loading…</p>}

        {!loading && !listing && (
          <Card className="mt-6 p-6 text-center text-sm text-muted-foreground">
            This item is no longer available.
          </Card>
        )}

        {listing && (
          <div className="mt-4">
            {photoUrl ? (
              <button
                type="button"
                onClick={() => setViewerOpen(true)}
                aria-label="Enlarge photo"
                className="flex h-64 w-full items-center justify-center overflow-hidden rounded-xl bg-muted"
              >
                <img
                  src={photoUrl}
                  alt={listing.category}
                  onError={async () => {
                    // Viewing links are temporary: fetch a fresh one once.
                    const fresh = await getPhotoUrl(listing.photo_url);
                    if (fresh && fresh !== photoUrl) setPhotoUrl(fresh);
                  }}
                  className="max-h-full max-w-full object-contain"
                />
              </button>
            ) : (
              <div className="flex h-64 w-full items-center justify-center rounded-xl bg-muted">
                <CategoryIcon className="h-10 w-10 text-muted-foreground" />
              </div>
            )}

            <h1 className="mt-4 flex items-center gap-2 text-2xl font-bold text-foreground">
              <CategoryIcon className="h-6 w-6 text-primary" />
              {listing.category}
            </h1>

            <div className="mt-2 flex items-center gap-2">
              <span className="text-xl font-bold text-primary">{formatPrice(listing)}</span>
              <Badge variant="secondary">{state}</Badge>
            </div>

            {listing.description && (
              <p className="mt-2 text-sm text-muted-foreground">{listing.description}</p>
            )}

            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5" />
              {state === "Expired"
                ? "This listing has expired."
                : `${formatTimeLeft(listing.expires_at)} · expires ${new Date(
                    listing.expires_at,
                  ).toLocaleString()}`}
            </p>

            <p className="mt-4 text-xs text-muted-foreground">
              The pin shows the pickup spot the poster chose. Have a look around the area when you
              arrive.
            </p>

            <Button className="mt-5 w-full" size="lg" onClick={openDirections}>
              <Navigation className="h-5 w-5" />
              Get directions
            </Button>

            <Button className="mt-3 w-full" size="lg" variant="outline" onClick={shareListing}>
              <Share2 className="h-5 w-5" />
              Share this listing
            </Button>


            {isOwner ? (
              state !== "Taken" && (
                <Button
                  className="mt-3 w-full"
                  size="lg"
                  variant="outline"
                  onClick={markTaken}
                  disabled={busy}
                >
                  Mark as taken
                </Button>
              )
            ) : (
              state === "Available" && (
                <Button
                  className="mt-3 w-full"
                  size="lg"
                  variant="outline"
                  onClick={holdPickup}
                  disabled={busy}
                >
                  I'm on my way (holds {PICKUP_HOLD_MINUTES} min)
                </Button>
              )
            )}

            {viewerOpen && photoUrl && (
              <ImageViewer
                src={photoUrl}
                alt={listing.category}
                onClose={() => setViewerOpen(false)}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
