"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ImageOff } from "lucide-react";
import { isSafeImageDisplayUrl } from "@/lib/url-safety";

interface SafeImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  fallbackContent?: ReactNode;
  loading?: "lazy" | "eager";
}

export function SafeImage({
  src,
  alt,
  className = "h-full w-full object-cover",
  fallbackClassName = "flex h-full w-full items-center justify-center bg-surface-muted text-ink-muted",
  fallbackContent,
  loading = "lazy",
}: SafeImageProps) {
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [src]);

  const safe = isSafeImageDisplayUrl(src, { allowAnyHttps: false }) && !errored;

  if (!safe || !src) {
    return (
      <div className={fallbackClassName} role="img" aria-label={alt}>
        {fallbackContent ?? (
          <ImageOff className="h-6 w-6 opacity-60" strokeWidth={1.75} />
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setErrored(true)}
      className={className}
    />
  );
}
