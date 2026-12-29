import { Link } from '@tanstack/react-router';
import { Package, Sprout, Star } from 'lucide-react';
import {
  StorefrontCategoryBadge,
  StorefrontStockBadge,
  storefrontPhotoBadgeClass,
} from '@/components/shared/storefront-badges';
import { Button, Card } from '@/components/ui';
import { resolveApiUrl } from '@/lib/api-client';
import { formatRupiah } from '@/lib/format';

export interface StorefrontProductCardItem {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly productType: string;
  readonly baseUnit: string;
  readonly sellingPrice: string;
  readonly compareAtPrice?: string | null;
  readonly badgeLabel: string | null;
  readonly stockBadge: string;
  readonly shortDescription: string | null;
  readonly imageUrl: string | null;
  readonly avgRating: number | null;
  readonly reviewsCount: number;
}

export interface StorefrontProductCardProps {
  readonly product: StorefrontProductCardItem;
  readonly onAddToCart: () => void;
}

export function StorefrontProductCard({ product, onAddToCart }: StorefrontProductCardProps) {
  const isSawit = product.productType === 'BIBIT_SAWIT';
  const hasCompareAtPrice =
    Boolean(product.compareAtPrice) &&
    Number(product.compareAtPrice) > Number(product.sellingPrice);

  return (
    <Card className="group flex flex-col justify-between overflow-hidden border-emerald-800/60 bg-[#0b2114]/90 p-0 text-white transition-all duration-200 hover:-translate-y-1 hover:border-lime-400/45 hover:shadow-lg motion-reduce:transform-none">
      <div>
        <Link
          to="/produk/$slug"
          params={{ slug: product.slug }}
          className="relative block h-32 w-full overflow-hidden bg-emerald-950 sm:h-40"
        >
          {product.imageUrl ? (
            <img
              src={resolveApiUrl(product.imageUrl)}
              alt={product.name}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105 motion-reduce:transform-none"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-emerald-900 to-emerald-950 text-lime-400/75">
              {isSawit ? (
                <Sprout className="h-8 w-8 sm:h-9 sm:w-9" />
              ) : (
                <Package className="h-8 w-8 sm:h-9 sm:w-9" />
              )}
            </div>
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#081a0f]/80 via-[#081a0f]/30 to-transparent"
          />
          {product.badgeLabel ? (
            <span
              className={`absolute left-2 top-2 sm:left-2.5 sm:top-2.5 ${storefrontPhotoBadgeClass('default')}`}
            >
              {product.badgeLabel}
            </span>
          ) : null}
          <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-1 sm:inset-x-2.5 sm:bottom-2.5 sm:gap-1.5">
            <StorefrontCategoryBadge
              productType={product.productType}
              variant="overlay"
              className="min-w-0"
            />
            <StorefrontStockBadge
              stockBadge={product.stockBadge}
              variant="overlay"
              className="shrink-0"
            />
          </div>
        </Link>

        <div className="p-2.5 sm:p-3.5">
          <Link
            to="/produk/$slug"
            params={{ slug: product.slug }}
            title={product.name}
            className="block truncate text-xs font-semibold leading-snug text-white transition-colors group-hover:text-lime-300 sm:text-sm"
          >
            {product.name}
          </Link>
          {product.reviewsCount > 0 && product.avgRating !== null ? (
            <div className="mt-1 inline-flex items-center gap-1 text-[10.5px] text-emerald-100/80 sm:text-[11px]">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
              <span className="font-semibold text-white">{product.avgRating.toFixed(1)}</span>
              <span>({String(product.reviewsCount)})</span>
            </div>
          ) : null}
          <p className="mt-1.5 hidden text-xs leading-relaxed text-emerald-100/75 sm:line-clamp-2">
            {product.shortDescription ?? 'Tersedia untuk pembelian eceran maupun partai kebun.'}
          </p>
        </div>
      </div>

      <div className="border-t border-emerald-800/60 bg-[#091a10]/70 p-2.5 sm:p-3.5">
        <div className="flex flex-wrap items-baseline gap-1.5">
          <p className="text-sm font-bold tabular-nums text-lime-400 sm:text-base">
            {formatRupiah(product.sellingPrice)}
            <span className="text-[10px] font-normal text-emerald-200/70 sm:text-[11px]">
              {' '}
              / {product.baseUnit}
            </span>
          </p>
          {hasCompareAtPrice && product.compareAtPrice ? (
            <span className="hidden text-[11px] tabular-nums text-emerald-200/55 line-through sm:inline">
              {formatRupiah(product.compareAtPrice)}
            </span>
          ) : null}
        </div>
        <Button
          size="sm"
          className="mt-2 w-full bg-lime-500 px-2 text-[11px] font-bold text-slate-950 hover:bg-lime-400 sm:mt-2.5 sm:px-3 sm:text-xs"
          disabled={product.stockBadge === 'HABIS'}
          onClick={onAddToCart}
        >
          <span className="sm:hidden">+ Keranjang</span>
          <span className="hidden sm:inline">Tambah ke Keranjang WA</span>
        </Button>
      </div>
    </Card>
  );
}

