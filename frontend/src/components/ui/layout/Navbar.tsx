// MISSING (other member): <NotificationBell /> (GEN-01). Assumed named export at the path below; adjust the import to the real one.
import Link from "next/link";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { VerifyEmailBanner } from "@/components/ui/layout/VerifyEmailBanner";
import { UserMenu } from "@/components/ui/layout/UserMenu";
import { getCurrentUser } from "@/lib/auth";
import {
  AIRLINE_MODERATOR_HOME,
  FLIGHT_SEARCH_PATH,
  HOTEL_MODERATOR_HOME,
  HOTEL_SEARCH_PATH,
  ITINERARIES_PATH,
  MY_BOOKINGS_PATH,
  BLOG_PATH,
} from "@/lib/teammate-routes";

type NavLink = { href: string; label: string };

const LINK_CLASS = "rounded-md px-3 py-2 text-sm hover:bg-muted";

export async function Navbar() {
  const user = await getCurrentUser();

  const links: NavLink[] = [
    { href: FLIGHT_SEARCH_PATH, label: "Flights" },
    { href: HOTEL_SEARCH_PATH, label: "Hotels" },
    { href: ITINERARIES_PATH, label: "Itineraries" },
    { href: BLOG_PATH, label: "Blog" },
  ];
  if (user?.role === "traveler") {
    links.push({ href: MY_BOOKINGS_PATH, label: "My flights" });
    links.push({ href: "/hotels/bookings", label: "My hotel bookings" });
    links.push({ href: "/favourites", label: "Favourites" });
  }
  if (user?.role === "hotel_moderator") {
    links.push({ href: HOTEL_MODERATOR_HOME, label: "Dashboard" });
  }
  if (user?.role === "airline_moderator") {
    links.push({ href: AIRLINE_MODERATOR_HOME, label: "Dashboard" });
  }
  if (user?.role === "admin") {
    links.push({ href: "/admin/accounts", label: "Administration" });
  }

  return (
    <>
    {user && user.emailVerified === false && <VerifyEmailBanner email={user.email} />}
    <header className="border-b">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link href="/" className="font-semibold">
            Travel Platform
          </Link>
          <nav aria-label="Main" className="flex flex-wrap gap-1">
            {links.map((link) => (
              <Link key={link.label} href={link.href} className={LINK_CLASS}>
                {link.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {user ? (
            <>
              <NotificationBell />
              <UserMenu name={user.name} email={user.email} role={user.role} />
            </>
          ) : (
            <>
              <Link href="/login" className={LINK_CLASS}>
                Log in
              </Link>
              <Link
                href="/register"
                className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm text-primary-foreground hover:opacity-90"
              >
                Register
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
    </>
  );
}