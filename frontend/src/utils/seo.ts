import { useEffect } from 'react';

interface PageSeoOptions {
  title: string;
  description: string;
  path?: string;
}

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let tag = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

export function applyPageSeo({ title, description, path }: PageSeoOptions): void {
  if (typeof document === 'undefined') return;
  document.title = title;
  upsertMetaTag('name', 'description', description);
  upsertMetaTag('property', 'og:title', title);
  upsertMetaTag('property', 'og:description', description);
  upsertMetaTag('property', 'og:type', 'website');
  if (path && typeof window !== 'undefined' && window.location?.origin) {
    upsertMetaTag('property', 'og:url', `${window.location.origin}${path}`);
  }
}

export function usePageSeo(options: PageSeoOptions): void {
  useEffect(() => {
    applyPageSeo(options);
  }, [options.title, options.description, options.path]);
}
