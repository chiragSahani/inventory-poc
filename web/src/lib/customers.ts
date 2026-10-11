import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { getJson, sendJson } from "./http";
import type { List } from "./dashboard";

export interface Customer {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  gstin?: string;
  address?: string;
  notes?: string;
  createdAt: string;
}

export interface CustomerFields {
  name: string;
  phone?: string;
  email?: string;
  gstin?: string;
  address?: string;
  notes?: string;
}

export interface CustomerValues {
  name: string;
  phone: string;
  email: string;
  gstin: string;
  address: string;
  notes: string;
}

export const CUSTOMERS_KEY = ["customers"] as const;
export const CUSTOMER_PAGE_SIZE = 25;

export const customersOptions = (q: string, page: number) =>
  queryOptions({
    queryKey: [...CUSTOMERS_KEY, "list", q, page],
    queryFn: () => getJson<List<Customer>>(`/api/customers?${new URLSearchParams({ ...(q ? { q } : {}), page: String(page), limit: String(CUSTOMER_PAGE_SIZE) })}`),
    placeholderData: keepPreviousData,
  });

// The choices on the scan screen.
export const customerChoicesOptions = () =>
  queryOptions({
    queryKey: [...CUSTOMERS_KEY, "choices"],
    queryFn: () => getJson<List<Customer>>("/api/customers?page=1&limit=100"),
    staleTime: 60_000,
  });

export const createCustomer = (body: CustomerFields): Promise<Customer> => sendJson("/api/customers", "POST", body);

export const updateCustomer = (id: string, body: CustomerFields): Promise<Customer> =>
  sendJson(`/api/customers/${encodeURIComponent(id)}`, "PATCH", body);

export const deleteCustomer = async (id: string): Promise<void> => {
  await sendJson(`/api/customers/${encodeURIComponent(id)}`, "DELETE", undefined);
};

export const DUPLICATE_CUSTOMER = "You already have a customer with this name.";

export function validateCustomer(v: CustomerValues): Partial<Record<"name" | "email", string>> {
  const errors: Partial<Record<"name" | "email", string>> = {};
  if (v.name.trim() === "") errors.name = "Enter the customer's name.";
  if (v.email.trim() !== "" && !/^\S+@\S+\.\S+$/.test(v.email.trim())) errors.email = "Enter a valid email, like name@company.com.";
  return errors;
}

// Blank fields are left out, so the server never stores an empty string.
export function customerBody(v: CustomerValues): CustomerFields {
  const body: CustomerFields = { name: v.name.trim() };
  for (const key of ["phone", "email", "address", "notes"] as const) if (v[key].trim()) body[key] = v[key].trim();
  if (v.gstin.trim()) body.gstin = v.gstin.trim().toUpperCase();
  return body;
}
