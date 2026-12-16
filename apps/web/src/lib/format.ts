const rupiahFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

export function formatRupiah(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return 'Rp 0';
  const num = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(num)) return 'Rp 0';
  return rupiahFormatter.format(num);
}

export function formatQty(value: number | string): string {
  const num = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, '');
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function buildWhatsAppOrderUrl(params: {
  readonly adminWhatsapp: string;
  readonly customerName: string;
  readonly customerWhatsapp: string;
  readonly deliveryType: 'PICKUP' | 'DELIVERY';
  readonly address: string;
  readonly items: readonly {
    readonly name: string;
    readonly qty: number;
    readonly unit: string;
    readonly price: number;
    readonly ageNote?: string | undefined;
  }[];
}): string {
  const cleanPhone = params.adminWhatsapp.replace(/\D/g, '');
  const lines: string[] = [
    'Halo Admin, saya ingin memesan produk berikut:',
    '',
    ...params.items.map((item, idx) => {
      const subtotal = item.qty * item.price;
      const ageSuffix = item.ageNote ? ` (${item.ageNote})` : '';
      return `${String(idx + 1)}. ${item.name}${ageSuffix} — ${String(item.qty)} ${item.unit} x ${formatRupiah(item.price)} = ${formatRupiah(subtotal)}`;
    }),
    '',
    `Total Estimasi: ${formatRupiah(params.items.reduce((sum, i) => sum + i.qty * i.price, 0))}`,
    `Nama: ${params.customerName}`,
    `No. WA: ${params.customerWhatsapp}`,
    `Pengambilan: ${params.deliveryType === 'DELIVERY' ? `Diantar ke ${params.address}` : 'Ambil Sendiri di Lokasi'}`,
  ];

  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(lines.join('\n'))}`;
}
