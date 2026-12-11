/**
 * Response shapes of the blog API (backend/src/blog, backend/src/comments).
 * Dates arrive as ISO strings. Safe to import from server and client code.
 */

export type PostStatus = "draft" | "published";

export type PostSort =
  | "newest"
  | "oldest"
  | "most_liked"
  | "most_commented"
  | "relevance";

export interface Paginated<T> {
  data: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PublicAuthor {
  id: string;
  /** null when the account no longer exists. */
  displayName: string | null;
  avatarUrl: string | null;
  memberSince: string | null;
}

export interface PostImage {
  id: string;
  url: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
}

interface PostBase {
  id: string;
  title: string;
  author: PublicAuthor;
  status: PostStatus;
  tags: string[];
  images: PostImage[];
  likeCount: number;
  commentCount: number;
  /** Only when the caller is logged in. */
  likedByMe?: boolean;
  /** Only shown to the author. */
  isHidden?: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PostSummary extends PostBase {
  excerpt: string;
}

export interface PostItinerary {
  id: string;
  title: string;
  dayCount: number;
  startDate: string;
  visibility: "public" | "private";
}

export interface PostDetail extends PostBase {
  content: string;
  itinerary?: PostItinerary | null;
}

export interface TagCount {
  tag: string;
  count: number;
}

export interface AuthorItinerary {
  _id: string;
  title: string;
  countryIds: string[];
  startDate: string;
  dayCount: number;
}

export interface AuthorProfile extends Paginated<PostSummary> {
  author: PublicAuthor;
  publishedPostCount: number;
  publicItineraries: Paginated<AuthorItinerary>;
}

export interface Comment {
  id: string;
  postId: string;
  author: PublicAuthor;
  content: string;
  editedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
