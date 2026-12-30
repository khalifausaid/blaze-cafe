import { createContext, useContext, useState, type Dispatch, type SetStateAction } from 'react';
import type { Cart } from './cart';

export const CartContext = createContext<[Cart, Dispatch<SetStateAction<Cart>>] | null>(null);

export function useCart() {
  const shared = useContext(CartContext);
  // The login route renders outside the signed-in tab navigator.
  const local = useState<Cart>({});
  return shared ?? local;
}
