// Builds the link-preview details (title, short text, photo) for one listing,
// so Facebook, WhatsApp and others show the real item photo when shared.
// Read-only: uses the public key, so it only sees what any visitor can see.
// Never includes the location or anything about the poster.
import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

export interface SharePreview {
  title: string;
  description: string;
  image: string | null;
}

export const getSharePreview = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }): Promise<SharePreview | null> => {
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) return null;
    const client = createClient(url, key, { auth: { persistSession: false } });

    const { data: row } = await client
      .from("listings")
      .select("category, description, photo_url, is_free, price")
      .eq("id", data.id)
      .maybeSingle();
    if (!row) return null;

    const price = row.is_free ? "Free" : row.price != null ? `$${row.price}` : "For sale";
    const text = (row.description ?? "").trim().replace(/\s+/g, " ");
    const short = text.length > 150 ? `${text.slice(0, 147)}…` : text;

    let image: string | null = null;
    if (row.photo_url) {
      // Long-lived link so the preview keeps working after it's been scraped.
      const { data: signed } = await client.storage
        .from("listing-photos")
        .createSignedUrl(row.photo_url, 60 * 60 * 24 * 30);
      image = signed?.signedUrl ?? null;
    }

    return {
      title: `${row.category} (${price}) — Scrap Request`,
      description: short || `${price} ${row.category.toLowerCase()} available for pickup on Scrap Request.`,
      image,
    };
  });
