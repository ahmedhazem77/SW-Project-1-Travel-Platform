import { apiFetch } from "@/lib/api";

export interface UploadedImage {
  id: string;
  url: string;
}

/** Uploads images to the shared media service (GEN-08) and returns their ids and URLs. */
export function uploadImages(files: File[]): Promise<UploadedImage[]> {
  const body = new FormData();
  for (const file of files) body.append("images", file);
  return apiFetch<UploadedImage[]>("/media/images", { method: "POST", body });
}
