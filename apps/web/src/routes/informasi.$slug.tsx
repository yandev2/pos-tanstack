import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { StorefrontLayout } from '../components/storefront-layout';
import { Card } from '../components/ui';
import { apiFetch } from '../lib/api-client';

interface PublicPageResponse {
  readonly item: {
    readonly id: string;
    readonly slug: string;
    readonly title: string;
    readonly content: string;
    readonly updatedAt: string;
  };
}

function sanitizeCmsHtml(raw: string): string {
  // Strip script/style/iframe tags and inline event handlers before rendering
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatInlineMarkdown(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

function renderMarkdownOrHtml(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/<[a-z][\s\S]*>/i.test(trimmed)) {
    return sanitizeCmsHtml(trimmed);
  }

  const lines = trimmed.split(/\r?\n/);
  const html: string[] = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) {
      html.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      html.push('</ol>');
      inOl = false;
    }
  };

  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      closeLists();
      continue;
    }
    if (/^#{1,4}\s+/.test(t)) {
      closeLists();
      const text = t.replace(/^#{1,4}\s+/, '');
      html.push(`<h3>${formatInlineMarkdown(text)}</h3>`);
      continue;
    }
    if (/^>\s+/.test(t)) {
      closeLists();
      html.push(`<blockquote>${formatInlineMarkdown(t.replace(/^>\s+/, ''))}</blockquote>`);
      continue;
    }
    if (/^[-*]\s+/.test(t)) {
      if (inOl) {
        html.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        html.push('<ul>');
        inUl = true;
      }
      html.push(`<li>${formatInlineMarkdown(t.replace(/^[-*]\s+/, ''))}</li>`);
      continue;
    }
    if (/^\d+\.\s+/.test(t)) {
      if (inUl) {
        html.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        html.push('<ol>');
        inOl = true;
      }
      html.push(`<li>${formatInlineMarkdown(t.replace(/^\d+\.\s+/, ''))}</li>`);
      continue;
    }
    closeLists();
    html.push(`<p>${formatInlineMarkdown(t)}</p>`);
  }
  closeLists();
  return sanitizeCmsHtml(html.join(''));
}

export const Route = createFileRoute('/informasi/$slug')({
  component: PublicInfoPage,
});

function PublicInfoPage() {
  const { slug } = Route.useParams();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['public-page', slug],
    staleTime: 60_000,
    queryFn: () => apiFetch<PublicPageResponse>(`/api/public/pages/${encodeURIComponent(slug)}`),
  });

  const item = data?.item;

  return (
    <StorefrontLayout>
      <div className="bg-gradient-to-b from-[#0a1f13] via-[#0c2617] to-[#08190f] py-8 text-white">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-lime-400 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Beranda
          </Link>

          {isLoading ? (
            <p className="mt-6 text-xs text-emerald-100/75">Memuat halaman informasi...</p>
          ) : isError || !item ? (
            <Card className="mt-6 border-emerald-800/60 bg-[#0e2718]/90 p-6 text-center text-xs text-emerald-100/75">
              Halaman informasi tidak ditemukan atau belum diterbitkan.
            </Card>
          ) : (
            <Card className="mt-4 space-y-4 border-emerald-800/60 bg-[#0e2718]/90 p-6 text-white">
              <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                {item.title}
              </h1>
              <div
                className="rich-content border-t border-emerald-800/60 pt-4 text-xs leading-relaxed text-emerald-100/85 sm:text-sm"
                dangerouslySetInnerHTML={{ __html: renderMarkdownOrHtml(item.content) }}
              />
            </Card>
          )}
        </div>
      </div>
    </StorefrontLayout>
  );
}
