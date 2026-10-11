import { toCustomerDto } from "../mappers/customer.mapper.js";
import {
  deactivateCustomer,
  findActiveCustomerById,
  insertCustomer,
  listCustomers as listCustomersInDb,
  updateCustomer as updateCustomerInDb,
} from "../repositories/customer.repository.js";
import type {
  CreateCustomerInput,
  CustomerDto,
  ListCustomersQuery,
  UpdateCustomerInput,
} from "../types/customer.types.js";
import { AppError } from "../util/app-error.js";

function notFound(): AppError {
  return new AppError("NOT_FOUND", 404, "Customer not found.");
}

async function mapDuplicate<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (err) {
    if ((err as { code?: number }).code === 11000)
      throw new AppError("CUSTOMER_EXISTS", 409, "A customer with this name already exists.");
    throw err;
  }
}

export async function createCustomer(input: CreateCustomerInput): Promise<CustomerDto> {
  return toCustomerDto(await mapDuplicate(insertCustomer(input)));
}

export async function getCustomer(id: string): Promise<CustomerDto> {
  const doc = await findActiveCustomerById(id);
  if (!doc) throw notFound();
  return toCustomerDto(doc);
}

export async function listCustomers(
  query: ListCustomersQuery,
): Promise<{ items: CustomerDto[]; total: number; page: number; limit: number }> {
  const { docs, total } = await listCustomersInDb(query.q, query.page, query.limit);
  return { items: docs.map(toCustomerDto), total, page: query.page, limit: query.limit };
}

export async function updateCustomer(id: string, input: UpdateCustomerInput): Promise<CustomerDto> {
  const doc = await mapDuplicate(updateCustomerInDb(id, input));
  if (!doc) throw notFound();
  return toCustomerDto(doc);
}

export async function deleteCustomer(id: string): Promise<void> {
  if (!(await deactivateCustomer(id))) throw notFound();
}
