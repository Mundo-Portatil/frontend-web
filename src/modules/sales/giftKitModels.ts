export interface GiftKitItem {
  id: string;
  catalogId: string;
  sku: string;
  brand: string;
  model: string;
  categoryName: string;
  isSerialized: boolean;
  catalogActive: boolean;
  quantity: number;
}

export interface GiftKit {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  items: GiftKitItem[];
}

export interface GiftKitItemInput {
  catalogId: string;
  quantity: number;
}

export interface CreateGiftKitInput {
  name: string;
  description?: string | null;
  active?: boolean;
  items: GiftKitItemInput[];
}

export interface UpdateGiftKitInput {
  name?: string;
  description?: string | null;
  active?: boolean;
  items?: GiftKitItemInput[];
}

export interface GiftKitQuery {
  active?: boolean;
  search?: string;
}
