/** CompanyResponseDto serialized by the Companies API. */
export interface Company {
  id: string;
  name: string;
  ruc: string;
  address: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCompanyInput {
  name: string;
  ruc: string;
  address: string;
  active?: boolean;
}

export interface UpdateCompanyInput {
  name?: string;
  ruc?: string;
  address?: string;
  active?: boolean;
}

export interface CompanyQuery {
  active?: boolean;
  search?: string;
}
