/** URLs of the blog pages. Build links with these, never by hand. */
export const blogRoutes = {
  list: "/blog",
  post: (id: string) => `/blog/posts/${id}`,
  tag: (tag: string) => `/blog/tags/${encodeURIComponent(tag)}`,
  author: (id: string) => `/blog/authors/${id}`,
  authorPosts: (id: string) => `/blog?author=${id}`,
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
