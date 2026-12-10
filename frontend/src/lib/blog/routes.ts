/** URLs of the blog pages. Build links with these, never by hand. */
export const blogRoutes = {
  list: "/blog",
  post: (id: string) => `/blog/posts/${id}`,
  tag: (tag: string) => `/blog/tags/${encodeURIComponent(tag)}`,
  author: (id: string) => `/blog/authors/${id}`,
  authorPosts: (id: string) => `/blog?author=${id}`,
  /** Logged-in author pages (BLG-01, BLG-03, BLG-04). */
  mine: "/blog/my",
  newPost: "/blog/new",
  edit: (id: string) => `/blog/posts/${id}/edit`,
};

/**
 * Pages owned by other members that the blog and homepage link to.
 * TODO: confirm each path with its owner (Members 3 and 5); change it here only.
 */
export const otherModuleRoutes = {
  flights: "/flights",
  hotels: "/hotels",
  itineraries: "/itineraries",
  publicItinerary: (id: string) => `/itineraries/public/${id}`,
};
