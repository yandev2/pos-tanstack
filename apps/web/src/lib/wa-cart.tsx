import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export interface WaCartItem {
  readonly productId: string;
  readonly slug: string;
  readonly name: string;
  readonly unit: string;
  readonly price: number;
  readonly qty: number;
  readonly ageNote?: string | undefined;
}

interface WaCartContextValue {
  readonly items: readonly WaCartItem[];
  readonly totalCount: number;
  readonly totalAmount: number;
  readonly isOpen: boolean;
  setIsOpen(open: boolean): void;
  addItem(item: WaCartItem): void;
  updateQty(productId: string, qty: number): void;
  removeItem(productId: string): void;
  clearCart(): void;
}

const STORAGE_KEY = 'pos_sawit_wa_cart_v1';

const WaCartContext = createContext<WaCartContextValue | null>(null);

export function WaCartProvider({ children }: { readonly children: ReactNode }) {
  const [items, setItems] = useState<WaCartItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          setItems(parsed as WaCartItem[]);
        }
      }
    } catch {
      // Ignore corrupted localStorage
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items]);

  const addItem = (incoming: WaCartItem) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.productId === incoming.productId);
      if (existing) {
        return prev.map((i) =>
          i.productId === incoming.productId
            ? { ...i, qty: i.qty + incoming.qty, ageNote: incoming.ageNote ?? i.ageNote }
            : i,
        );
      }
      return [...prev, incoming];
    });
    setIsOpen(true);
  };

  const updateQty = (productId: string, qty: number) => {
    if (qty <= 0) {
      setItems((prev) => prev.filter((i) => i.productId !== productId));
      return;
    }
    setItems((prev) => prev.map((i) => (i.productId === productId ? { ...i, qty } : i)));
  };

  const removeItem = (productId: string) => {
    setItems((prev) => prev.filter((i) => i.productId !== productId));
  };

  const clearCart = () => setItems([]);

  const totalCount = items.reduce((sum, i) => sum + i.qty, 0);
  const totalAmount = items.reduce((sum, i) => sum + i.qty * i.price, 0);

  return (
    <WaCartContext.Provider
      value={{
        items,
        totalCount,
        totalAmount,
        isOpen,
        setIsOpen,
        addItem,
        updateQty,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </WaCartContext.Provider>
  );
}

export function useWaCart(): WaCartContextValue {
  const ctx = useContext(WaCartContext);
  if (!ctx) {
    throw new Error('useWaCart must be used within WaCartProvider');
  }
  return ctx;
}
