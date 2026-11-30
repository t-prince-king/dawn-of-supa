// About page: explains what Scrap Request is, for visitors and search engines.
import { createFileRoute, Link } from "@tanstack/react-router";
import { Header } from "@/components/Header";
import { Button } from "@/components/ui/button";

const URL = "https://dawn-of-supa.lovable.app/about";
const TITLE = "About Scrap Request — Local Scrap & Reusable Item Sharing in Pittsburgh";
const DESCRIPTION =
  "Scrap Request is a Pittsburgh-born community platform connecting people with unwanted scrap and useful items to nearby collectors who reuse, recycle or resell them.";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:url", content: URL },
      { property: "og:site_name", content: "Scrap Request" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: URL }],
  }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="mx-auto max-w-2xl px-4 py-10 text-foreground">
        <h1 className="text-3xl font-bold">About Scrap Request</h1>
        <p className="mt-4 text-muted-foreground">
          Scrap Request is a community-focused startup that began in Pittsburgh, Pennsylvania. It
          connects people who have unwanted scrap and other useful items with nearby people who want
          to collect, reuse or recycle them.
        </p>

        <h2 className="mt-8 text-xl font-semibold">A simple idea</h2>
        <p className="mt-2 text-muted-foreground">
          Someone nearby might need or want something that another person no longer needs. Scrap
          Request makes it easy to find each other.
        </p>

        <h2 className="mt-8 text-xl font-semibold">Who it helps</h2>
        <ul className="mt-2 list-disc space-y-2 pl-5 text-muted-foreground">
          <li>Homeowners and residents looking for an easier way to get rid of unwanted items.</li>
          <li>Local scrap collectors discovering nearby collection opportunities.</li>
          <li>
            Independent collectors finding materials they may be able to recycle or sell to earn
            money and support their families.
          </li>
          <li>Communities reducing waste by helping useful materials find another purpose.</li>
          <li>People connecting locally instead of throwing away things someone else could use.</li>
        </ul>

        <h2 className="mt-8 text-xl font-semibold">How it works</h2>
        <p className="mt-2 text-muted-foreground">
          People can post items, browse nearby listings on a map, view photos, and contact or
          arrange collection with the person who posted them. Some listings are free, while others
          may be offered for sale.
        </p>

        <h2 className="mt-8 text-xl font-semibold">Where we're going</h2>
        <p className="mt-2 text-muted-foreground">
          Our starting point is Pittsburgh, but our long-term goal is to make Scrap Request
          available to communities beyond Pittsburgh.
        </p>

        <div className="mt-10 flex flex-wrap gap-3">
          <Button asChild>
            <Link to="/post">Post an item</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/find">Find items</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
