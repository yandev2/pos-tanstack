import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { apiFetch, resolveApiUrl } from '@/lib/api-client';

interface PublicLayoutFaviconSlice {
  readonly cms?: {
    readonly logoUrl?: string | null;
  };
}

const DEFAULT_FAVICON_DATA_URI =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#0d2616"/><path d="M32 50V30m0 0c0-9-7-15-16-15 0 9 7 15 16 15zm0 0c0-8 6-14 14-14 0 8-6 14-14 14z" fill="none" stroke="#84cc16" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  );

function resolveSafeFaviconUrl(rawLogoUrl: string | null | undefined): string {
  const trimmed = rawLogoUrl?.trim();
  if (!trimmed) return DEFAULT_FAVICON_DATA_URI;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return resolveApiUrl(trimmed);
  return DEFAULT_FAVICON_DATA_URI;
}

function inferFaviconMimeType(href: string): string | undefined {
  if (href.startsWith('data:image/svg+xml')) return 'image/svg+xml';
  const cleanPath = href.split('?')[0]?.split('#')[0]?.toLowerCase() ?? '';
  if (cleanPath.endsWith('.svg')) return 'image/svg+xml';
  if (cleanPath.endsWith('.png')) return 'image/png';
  if (cleanPath.endsWith('.webp')) return 'image/webp';
  if (cleanPath.endsWith('.jpg') || cleanPath.endsWith('.jpeg')) return 'image/jpeg';
  if (cleanPath.endsWith('.ico')) return 'image/x-icon';
  if (cleanPath.endsWith('.gif')) return 'image/gif';
  return undefined;
}

function setManagedLink(rel: string, href: string, mimeType?: string) {
  const head = document.head;
  if (!head) return;

  const existing = head.querySelectorAll<HTMLLinkElement>(`link[data-cms-favicon="${rel}"]`);
  for (const el of existing) {
    el.remove();
  }

  const link = document.createElement('link');
  link.rel = rel;
  link.href = href;
  if (mimeType) {
    link.type = mimeType;
  }
  link.setAttribute('data-cms-favicon', rel);
  head.appendChild(link);
}

export function DynamicFavicon() {
  const layoutQuery = useQuery({
    queryKey: ['public-layout'],
    queryFn: () => apiFetch<PublicLayoutFaviconSlice>('/api/public/layout'),
    staleTime: 60_000,
    retry: false,
  });

  const logoUrl = layoutQuery.data?.cms?.logoUrl ?? null;

  useEffect(() => {
    const href = resolveSafeFaviconUrl(logoUrl);
    const mimeType = inferFaviconMimeType(href);

    setManagedLink('icon', href, mimeType);
    setManagedLink('shortcut icon', href, mimeType);
    setManagedLink('apple-touch-icon', href);
  }, [logoUrl]);

  return null;
}
