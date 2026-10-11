export interface CustomerFields {
  phone?: string;
  email?: string;
  gstin?: string;
  address?: string;
  notes?: string;
}

export interface CustomerDto extends CustomerFields {
  id: string;
  name: string;
  createdAt: string;
}

export interface CreateCustomerInput extends CustomerFields {
  name: string;
}

export interface UpdateCustomerInput extends CustomerFields {
  name?: string;
}

export interface ListCustomersQuery {
  q?: string;
  page: number;
  limit: number;
}
