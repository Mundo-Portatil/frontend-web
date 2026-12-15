export interface GiftKitItem {
  id: string;
  catalogId: string;
  sku: string;
  brand: string;
  model: string;
  categoryName: string;
  processor?: string | null;
  ramCapacity?: string | null;
  storageCapacity?: string | null;
  gpu?: string | null;
  screenSize?: string | null;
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
