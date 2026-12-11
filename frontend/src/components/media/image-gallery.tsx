import Image from "next/image";
import { cn } from "@/lib/utils";

export interface GalleryImage {
  id: string;
  /** Backend URL such as /api/media/<uuid>.jpg (same origin through the /api rewrite). */
  url: string;
}

interface ImageGalleryProps {
  images: GalleryImage[];
  /** Used to build alt text: "<label>, image 1 of 3". */
  label: string;
  className?: string;
}

/**
 * Read-only grid of uploaded images (GEN-08). Reusable for blog posts, hotel
 * photos and activity images. Images are served unoptimized: the backend
 * already limits them to 5 MB JPEG/PNG and sets cache headers.
 */
export function ImageGallery({ images, label, className }: ImageGalleryProps) {
  if (images.length === 0) return null;

  const [first, ...rest] = images;
  return (
    <div className={cn("grid gap-2", className)}>
      <GalleryItem image={first} alt={altText(label, 0, images.length)} priority large />
      {rest.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {rest.map((image, index) => (
            <GalleryItem
              key={image.id}
              image={image}
              alt={altText(label, index + 1, images.length)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function GalleryItem({
  image,
  alt,
  large = false,
  priority = false,
}: {
  image: GalleryImage;
  alt: string;
  large?: boolean;
  priority?: boolean;
}) {
  return (
    <a
      href={image.url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "relative block overflow-hidden rounded-lg border border-border bg-muted",
        large ? "aspect-[16/9]" : "aspect-square",
      )}
    >
      <Image
        src={image.url}
        alt={alt}
        fill
        unoptimized
        priority={priority}
        sizes={large ? "(min-width: 768px) 768px, 100vw" : "(min-width: 640px) 25vw, 50vw"}
        className="object-cover"
      />
    </a>
  );
}

function altText(label: string, index: number, total: number): string {
  return total === 1 ? label : `${label}, image ${index + 1} of ${total}`;
}
