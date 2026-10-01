export type ErrorDetails = Record<string, number | string[]>;

export interface ErrorBody {
  code: string;
  message: string;
}

export interface Meta {
  page: number;
  limit: number;
  total: number;
}
